import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../lib/api.js';
import { Button } from './ui.jsx';

const links = [
  ['/overview', 'Overview'],
  ['/live', 'Live Events'],
  ['/connectors', 'Connectors'],
  ['/incidents', 'Incidents'],
  ['/response', 'Response'],
  ['/reports', 'Reports'],
];

export default function Layout() {
  const { user, loading, error } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  if (loading) return <div className="p-6 text-slate-400">Loading…</div>;
  if (error && error.status !== 401) {
    return <div className="p-6 text-red-300">Cannot reach the API: {error.message}</div>;
  }
  // A failed refetch keeps the old data, so check the status as well.
  if (!user || error?.status === 401) return <Navigate to="/login" replace />;

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' });
    navigate('/login');
    queryClient.clear();
  };

  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center gap-6 border-b border-slate-800 px-6 py-3">
        <span className="font-semibold tracking-tight text-cyan-400">CyberSentinel</span>
        <nav className="flex flex-wrap gap-1">
          {links.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `rounded px-3 py-1.5 text-sm ${isActive ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm text-slate-400">
          <span>
            {user.email} · {user.role}
          </span>
          <Button onClick={signOut}>Sign out</Button>
        </div>
      </header>
      <main className="p-6">
        <Outlet context={{ user }} />
      </main>
    </div>
  );
}
