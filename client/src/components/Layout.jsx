import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../lib/api.js';
import { BrandMark, Button, Logo, PageLoading } from './ui.jsx';

// Everyone sees these; "Admin" is added for admins only.
const links = [
  ['/overview', 'Overview'],
  ['/live', 'Live Events'],
  ['/incidents', 'Incidents'],
  ['/response', 'Response'],
  ['/reports', 'Reports'],
  ['/data', 'Data'],
];

function Shell({ children }) {
  return <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6">{children}</div>;
}

export default function Layout() {
  const { user, loading, error } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const mainRef = useRef(null);
  const firstPath = useRef(location.pathname);
  const navRef = useRef(null);
  const [moreRight, setMoreRight] = useState(false);

  // After moving to another page, put keyboard and screen-reader focus on the new content.
  useEffect(() => {
    if (location.pathname === firstPath.current) return;
    firstPath.current = null;
    mainRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // On narrow screens the menu scrolls sideways; a fade on the right shows there is more.
  const checkOverflow = useCallback(() => {
    const nav = navRef.current;
    if (nav) setMoreRight(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
  }, []);
  useEffect(() => {
    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [checkOverflow, user]);

  if (loading)
    return (
      <Shell>
        <div className="py-8">
          <PageLoading />
        </div>
      </Shell>
    );
  if (error && error.status !== 401) {
    return (
      <Shell>
        <div className="mt-16 max-w-lg rounded-xl border border-red-400/20 bg-red-500/10 p-5 text-sm text-red-200">
          <p className="font-medium">Cannot reach the API</p>
          <p className="mt-1 text-red-200/80">{error.message}</p>
          <p className="mt-3 text-red-200/60">
            Check that <code className="font-mono">npm run dev</code> is running, then reload.
          </p>
        </div>
      </Shell>
    );
  }
  // A failed refetch keeps the old data, so check the status as well.
  if (!user || error?.status === 401) return <Navigate to="/login" replace />;

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' });
    navigate('/login');
    queryClient.clear();
  };

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-cyan-500 px-3 py-2 text-sm font-medium text-slate-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {/*
        Three separate pieces: the logo at the top left, the rounded menu bar centred on the page,
        and the account (initial + Sign out) at the top right. The 1fr side columns are equal, so
        the menu stays truly centred. On smaller screens the menu drops to its own row.
      */}
      <header className="pointer-events-none sticky top-0 z-40 bg-gradient-to-b from-slate-950 from-75% to-transparent px-3 pt-3 pb-4 sm:px-6">
        <div className="grid grid-cols-[1fr_auto] items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
          <NavLink
            to="/overview"
            aria-label="CyberSentinel home"
            className="pointer-events-auto flex items-center justify-self-start rounded-2xl py-1.5 pr-2 transition-opacity hover:opacity-80"
          >
            <span className="hidden sm:inline-flex lg:hidden xl:inline-flex">
              <Logo size="size-9" text="text-base" />
            </span>
            <span className="sm:hidden lg:inline-flex xl:hidden">
              <BrandMark className="size-9" />
            </span>
          </NavLink>

          <div className="pointer-events-auto relative col-span-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:justify-self-center">
            <nav
              ref={navRef}
              onScroll={checkOverflow}
              aria-label="Main"
              className="flex min-w-0 gap-0.5 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/85 p-1.5 shadow-panel backdrop-blur-md [scrollbar-width:none]"
            >
              {[...links, ...(user.role === 'admin' ? [['/admin', 'Admin']] : [])].map(
                ([to, label]) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      `flex h-9 shrink-0 items-center rounded-xl px-3 text-sm whitespace-nowrap transition-colors duration-200 ${
                        isActive
                          ? 'bg-cyan-500 font-medium text-white shadow-sm'
                          : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-50'
                      }`
                    }
                  >
                    {label}
                  </NavLink>
                ),
              )}
            </nav>
            <span
              aria-hidden
              className={`pointer-events-none absolute inset-y-px right-px w-12 rounded-r-2xl bg-gradient-to-l from-slate-900 to-transparent transition-opacity duration-200 ${moreRight ? 'opacity-100' : 'opacity-0'}`}
            />
          </div>

          <div className="pointer-events-auto flex items-center gap-1 justify-self-end rounded-2xl border border-slate-800 bg-slate-900/85 p-1.5 shadow-panel backdrop-blur-md lg:col-start-3 lg:row-start-1">
            <span
              className="flex items-center gap-2 rounded-xl px-1 py-0.5"
              title={`${user.email} (${user.role})`}
            >
              <span
                aria-hidden
                className={`grid size-8 place-items-center rounded-xl font-mono text-xs uppercase ${
                  user.role === 'admin'
                    ? 'bg-cyan-900 text-cyan-200'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {user.email[0]}
              </span>
              <span className="hidden flex-col leading-tight 2xl:flex">
                <span className="max-w-40 truncate text-xs text-slate-200">{user.email}</span>
                <span className="text-[0.6875rem] text-slate-500">{user.role}</span>
              </span>
              <span className="sr-only">
                Signed in as {user.email}, {user.role}
              </span>
            </span>
            <Button variant="ghost" className="h-9 rounded-xl" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="focus:outline-none">
        <Shell>
          <div key={location.pathname} className="rise py-6 pb-16">
            <Outlet context={{ user }} />
          </div>
        </Shell>
      </main>
    </div>
  );
}
