import { NavLink, Outlet } from 'react-router-dom';

const links = [
  ['/live', 'Live Events'],
  ['/connectors', 'Connectors'],
  ['/incidents', 'Incidents'],
];

export default function Layout() {
  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-6 border-b border-slate-800 px-6 py-3">
        <span className="font-semibold tracking-tight text-cyan-400">CyberSentinel</span>
        <nav className="flex gap-1">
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
      </header>
      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}
