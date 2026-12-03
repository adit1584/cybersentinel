import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Button, Card, ErrorNote, inputClass } from '../ui.jsx';

export default function UsersCard() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ email: '', password: '', role: 'analyst' });
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api('/auth/users').then((r) => r.users),
  });
  const add = useMutation({
    mutationFn: () => api('/auth/register', { method: 'POST', body: form }),
    onSuccess: () => {
      setForm({ email: '', password: '', role: 'analyst' });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Card title="Users">
      <ul className="text-sm">
        {users.data?.map((u) => (
          <li key={u.id}>
            {u.email} <span className="text-xs text-slate-500">{u.role}</span>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <input
          aria-label="New user email"
          className={inputClass}
          type="email"
          placeholder="Email"
          required
          value={form.email}
          onChange={set('email')}
        />
        <input
          aria-label="New user password"
          className={inputClass}
          type="password"
          placeholder="Password (10+ characters)"
          minLength={10}
          autoComplete="new-password"
          required
          value={form.password}
          onChange={set('password')}
        />
        <div className="flex gap-2">
          <select aria-label="Role" className={inputClass} value={form.role} onChange={set('role')}>
            <option value="analyst">analyst</option>
            <option value="admin">admin</option>
          </select>
          <Button type="submit" variant="primary" disabled={add.isPending}>
            Add user
          </Button>
        </div>
      </form>
      <ErrorNote error={add.error ?? users.error} />
    </Card>
  );
}
