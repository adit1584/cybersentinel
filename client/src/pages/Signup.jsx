import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { Button, ErrorNote, Skeleton } from '../components/ui.jsx';
import AuthShell from '../components/auth/AuthShell.jsx';
import { Field, PasswordInput, StrengthMeter, TextInput } from '../components/auth/fields.jsx';

const MIN = 10;
const MAX_BYTES = 72;

function validate({ email, password, confirm }) {
  const errors = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
  if (password.length < MIN) errors.password = `Use at least ${MIN} characters.`;
  else if (new TextEncoder().encode(password).length > MAX_BYTES)
    errors.password = 'That password is too long (72 bytes at most).';
  if (confirm !== password) errors.confirm = 'The passwords do not match.';
  return errors;
}

function Closed() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
        Accounts are invite-only
      </h1>
      <p className="mt-2 text-sm text-slate-400">
        This console does not allow self sign-up. Ask an administrator to create an account for you
        under <span className="text-slate-200">Admin → People</span>.
      </p>
      <div className="mt-6 rounded-lg border border-slate-800 bg-slate-900 p-4 text-xs text-slate-500">
        Administrators can open sign-up by setting{' '}
        <code className="font-mono text-slate-300">ALLOW_SIGNUP=true</code> in{' '}
        <code className="font-mono text-slate-300">.env</code> and restarting the server. New
        accounts are always analysts.
      </div>
      <Link
        to="/login"
        className="mt-8 inline-flex h-10 w-full items-center justify-center rounded-md bg-slate-800/80 text-sm text-slate-100 ring-1 ring-slate-700/70 transition-colors ring-inset hover:bg-slate-700/80"
      >
        Back to sign in
      </Link>
    </>
  );
}

export default function Signup() {
  const [form, setForm] = useState({ email: '', password: '', confirm: '' });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['auth-status'], queryFn: () => api('/auth/status') });
  const setup = status.data?.needsSetup;

  const submit = useMutation({
    mutationFn: () =>
      api('/auth/register', {
        method: 'POST',
        body: { email: form.email, password: form.password },
      }),
    onSuccess: () => {
      queryClient.clear();
      navigate(setup ? '/admin' : '/overview');
    },
  });

  if (status.isPending)
    return (
      <AuthShell>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-3 h-4 w-64" />
        <Skeleton className="mt-8 h-64 w-full rounded-lg" />
      </AuthShell>
    );
  if (status.data && !setup && !status.data.signupOpen)
    return (
      <AuthShell>
        <Closed />
      </AuthShell>
    );

  const errors = validate(form);
  const show = (k) => (submitted || touched[k]) && errors[k];
  const bind = (k) => ({
    value: form[k],
    onChange: (e) => setForm({ ...form, [k]: e.target.value }),
    onBlur: () => setTouched({ ...touched, [k]: true }),
    invalid: Boolean(show(k)),
  });

  return (
    <AuthShell>
      {setup && (
        <span className="mb-4 inline-flex items-center gap-1.5 rounded-[4px] bg-cyan-500/10 px-2 py-1 text-xs font-medium text-cyan-300 ring-1 ring-cyan-400/20 ring-inset">
          First-time setup
        </span>
      )}
      <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
        {setup ? 'Create the admin account' : 'Create your account'}
      </h1>
      <p className="mt-1.5 text-sm text-slate-400">
        {setup
          ? 'You are the first person here, so this account will manage connectors and users.'
          : 'You will join as an analyst: you can investigate and review, but not change connectors or users.'}
      </p>

      <form
        noValidate
        className="mt-8 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(true);
          if (Object.keys(errors).length === 0) submit.mutate();
        }}
      >
        <Field label="Work email" error={show('email')}>
          {(id, d) => (
            <TextInput
              id={id}
              describedBy={d}
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              autoFocus
              {...bind('email')}
            />
          )}
        </Field>
        <Field label="Password" error={show('password')} hint={`At least ${MIN} characters.`}>
          {(id, d) => (
            <div className="flex flex-col gap-2">
              <PasswordInput
                id={id}
                describedBy={d}
                autoComplete="new-password"
                {...bind('password')}
              />
              <StrengthMeter value={form.password} />
            </div>
          )}
        </Field>
        <Field label="Confirm password" error={show('confirm')}>
          {(id, d) => (
            <PasswordInput
              id={id}
              describedBy={d}
              autoComplete="new-password"
              {...bind('confirm')}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" className="h-10" disabled={submit.isPending}>
          {submit.isPending
            ? 'Creating account…'
            : setup
              ? 'Create admin account'
              : 'Create account'}
        </Button>
        <ErrorNote error={submit.error ?? status.error} />
      </form>

      {!setup && (
        <p className="mt-8 border-t border-slate-800/80 pt-6 text-sm text-slate-400">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-cyan-300 transition-colors hover:text-cyan-200"
          >
            Sign in
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
