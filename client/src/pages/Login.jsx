import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { Button, ErrorNote, inputClass } from '../components/ui.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['auth-status'], queryFn: () => api('/auth/status') });
  const setup = status.data?.needsSetup;

  const submit = useMutation({
    mutationFn: () =>
      api(setup ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: { email, password },
      }),
    onSuccess: () => {
      queryClient.clear();
      navigate('/live');
    },
  });

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        className="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <h1 className="text-xl font-semibold text-cyan-400">CyberSentinel</h1>
        <p className="text-sm text-slate-400">
          {setup
            ? 'Create the first account. It will be the administrator.'
            : 'Sign in to continue.'}
        </p>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            className={inputClass}
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            className={inputClass}
            type="password"
            autoComplete={setup ? 'new-password' : 'current-password'}
            minLength={setup ? 10 : 1}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <Button type="submit" variant="primary" disabled={submit.isPending || status.isPending}>
          {setup ? 'Create admin account' : 'Sign in'}
        </Button>
        <ErrorNote error={submit.error ?? status.error} />
      </form>
    </div>
  );
}
