import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  clearSession,
  requireAuth,
  requireRole,
  sessionUser,
  setSession,
} from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { User } from '../models/User.js';

const ROUNDS = 12;
// Compared against when the email is unknown, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', ROUNDS);

const email = z.email().max(254).toLowerCase();
const registerBody = z.strictObject({
  email,
  password: z
    .string()
    .min(10, 'Use at least 10 characters')
    .refine((v) => Buffer.byteLength(v) <= 72, 'Use at most 72 bytes'),
  role: z.enum(['analyst', 'admin']).default('analyst'),
});
const loginBody = z.strictObject({ email, password: z.string().min(1).max(200) });

const publicUser = (u) => ({ id: String(u._id ?? u.id), email: u.email, role: u.role });

export function authRouter({ allowSignup = false } = {}) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many attempts; try again later' } },
  });

  router.get('/status', async (_req, res) => {
    res.json({ needsSetup: (await User.countDocuments()) === 0, signupOpen: allowSignup });
  });

  // The first account becomes the admin. After that only an admin can create accounts,
  // unless open signup is on: then anyone may create an analyst account for themselves.
  router.post('/register', limiter, validate(registerBody), async (req, res) => {
    const first = (await User.countDocuments()) === 0;
    let selfSignup = false;
    if (!first) {
      const actor = await sessionUser(req);
      if (actor?.role !== 'admin') {
        if (!allowSignup) {
          throw new AppError(403, 'forbidden', 'Only an admin can create accounts');
        }
        if (req.valid.body.role !== 'analyst') {
          throw new AppError(403, 'forbidden', 'Only an admin can create admin accounts');
        }
        selfSignup = true;
      }
    }
    const { email: address, password, role } = req.valid.body;
    let user;
    try {
      user = await User.create({
        email: address,
        passwordHash: await bcrypt.hash(password, ROUNDS),
        role: first ? 'admin' : role,
      });
    } catch (err) {
      if (err.code === 11000) throw new AppError(409, 'email_taken', 'That email is registered');
      throw err;
    }
    if (first || selfSignup) setSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  router.post('/login', limiter, validate(loginBody), async (req, res) => {
    const { email: address, password } = req.valid.body;
    const user = await User.findOne({ email: address }).select('+passwordHash').lean();
    const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !matches) throw new AppError(401, 'bad_credentials', 'Wrong email or password');
    setSession(res, user);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', (_req, res) => {
    clearSession(res);
    res.status(204).end();
  });

  router.get('/users', requireAuth, requireRole('admin'), async (_req, res) => {
    const users = await User.find().sort({ createdAt: 1 }).lean();
    res.json({ users: users.map(publicUser) });
  });

  router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  return router;
}
