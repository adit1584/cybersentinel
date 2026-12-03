import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from './error.js';

export const COOKIE = 'cs_token';
export const CSRF_HEADER = 'x-cs-request';

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: env.COOKIE_SECURE,
  path: '/api',
});

export function setSession(res, user) {
  const token = jwt.sign({ sub: String(user._id) }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
  const { exp } = jwt.decode(token);
  res.cookie(COOKIE, token, { ...cookieOptions(), expires: new Date(exp * 1000) });
}

export const clearSession = (res) => res.clearCookie(COOKIE, cookieOptions());

/** The signed-in user, or null. The role is read from the database, so changes apply at once. */
export async function sessionUser(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  let claims;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  const user = await User.findById(claims.sub).lean();
  return user && { id: String(user._id), email: user.email, role: user.role, exp: claims.exp };
}

export async function requireAuth(req, _res, next) {
  req.user = await sessionUser(req);
  if (!req.user) throw new AppError(401, 'unauthenticated', 'Sign in required');
  next();
}

export const requireRole = (role) => (req, _res, next) => {
  if (req.user?.role !== role) throw new AppError(403, 'forbidden', `Requires the ${role} role`);
  next();
};

/**
 * A page on another origin cannot add a custom header without a CORS preflight, which only
 * CLIENT_URL passes. Together with SameSite=Strict this blocks cross-site form posts.
 */
export function requireCsrfHeader(req, _res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.get(CSRF_HEADER)) {
    throw new AppError(403, 'csrf_header_missing', `Missing ${CSRF_HEADER} header`);
  }
  next();
}
