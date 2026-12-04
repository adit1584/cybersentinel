import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, Card, Chip, ErrorNote, inputClass } from '../ui.jsx';

const ROLES = [
  [
    'analyst',
    'Analyst',
    'Watches events, investigates incidents, approves actions, uploads files.',
  ],
  [
    'admin',
    'Admin',
    'Everything an analyst can do, plus users, data sources and detection settings.',
  ],
];

export default function UsersCard({ me }) {
  const queryClient = useQueryClient();
  const empty = { email: '', password: '', role: 'analyst' };
  const [form, setForm] = useState(empty);
  const [added, setAdded] = useState(null);
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api('/auth/users').then((r) => r.users),
  });
  const add = useMutation({
    mutationFn: () => api('/auth/register', { method: 'POST', body: form }),
    onSuccess: (data) => {
      setAdded(data.user.email);
      setForm(empty);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Card
      title="People"
      aside={<span className="font-mono text-xs text-slate-500">{users.data?.length ?? ''}</span>}
    >
      <ul className="space-y-1.5">
        {users.data?.map((u) => (
          <li
            key={u.id}
            className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm"
          >
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-cyan-900 font-mono text-xs text-cyan-200 uppercase"
            >
              {u.email[0]}
            </span>
            <span className="min-w-0 flex-1 truncate text-slate-100">
              {u.email}
              {u.email === me?.email && (
                <span className="ml-1.5 text-xs text-slate-500">(you)</span>
              )}
            </span>
            <Chip tone={u.role === 'admin' ? 'cyan' : 'slate'}>{u.role}</Chip>
          </li>
        ))}
      </ul>

      <form
        className="mt-5 space-y-3 border-t border-slate-800 pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          setAdded(null);
          add.mutate();
        }}
      >
        <p className="text-sm font-medium text-slate-100">Add a person</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            aria-label="Email"
            className={`${inputClass} h-10`}
            type="email"
            placeholder="name@company.com"
            required
            value={form.email}
            onChange={set('email')}
          />
          <input
            aria-label="Temporary password"
            className={`${inputClass} h-10`}
            type="password"
            placeholder="Temporary password (10+ characters)"
            minLength={10}
            autoComplete="new-password"
            required
            value={form.password}
            onChange={set('password')}
          />
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Role</legend>
          {ROLES.map(([value, label, hint]) => (
            <label
              key={value}
              className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 text-sm transition-colors ${
                form.role === value
                  ? 'border-cyan-400 bg-cyan-900/40'
                  : 'border-slate-800 bg-slate-950 hover:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="role"
                value={value}
                checked={form.role === value}
                onChange={set('role')}
                className="mt-0.5 accent-[var(--color-cyan-500)]"
              />
              <span>
                <span className="block font-medium text-slate-100">{label}</span>
                <span className="text-xs text-slate-500">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" variant="primary" className="h-10 w-full" disabled={add.isPending}>
          {add.isPending ? 'Adding…' : 'Add person'}
        </Button>
        {added && (
          <p className="rounded-lg bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300 ring-1 ring-emerald-400/20 ring-inset">
            Added {added}. Share the temporary password with them privately.
          </p>
        )}
      </form>
      <ErrorNote error={add.error ?? users.error} />
    </Card>
  );
}
