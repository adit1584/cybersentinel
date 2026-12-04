import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { Button, ErrorNote } from '../components/ui.jsx';
import AuthShell from '../components/auth/AuthShell.jsx';
import { Field, PasswordInput, TextInput } from '../components/auth/fields.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['auth-status'], queryFn: () => api('/auth/status') });

  const submit = useMutation({
    mutationFn: () => api('/auth/login', { method: 'POST', body: { email, password } }),
    onSuccess: () => {
      queryClient.clear();
      navigate('/overview');
    },
  });

  // No accounts yet: the first one is created on the sign-up page.
  if (status.data?.needsSetup) return <Navigate to="/signup" replace />;

  return (
    <AuthShell>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-50">Welcome back</h1>
      <p className="mt-1.5 text-sm text-slate-400">Sign in to your security console.</p>

      <form
        className="mt-8 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <Field label="Email">
          {(id, d) => (
            <TextInput
              id={id}
              describedBy={d}
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password">
          {(id, d) => (
            <PasswordInput
              id={id}
              describedBy={d}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          className="h-10"
          disabled={submit.isPending || status.isPending}
        >
          {submit.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
        <ErrorNote error={submit.error ?? status.error} />
      </form>

      <p className="mt-8 border-t border-slate-800/80 pt-6 text-sm text-slate-400">
        New here?{' '}
        <Link
          to="/signup"
          className="font-medium text-cyan-300 transition-colors hover:text-cyan-200"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
