import { severityBand } from '../lib/format.js';

export function SeverityBadge({ severity }) {
  const band = severityBand(severity);
  if (!band) return <span className="text-slate-600">—</span>;
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${band.className}`}>
      {band.label} {severity}
    </span>
  );
}

export function Card({ title, aside, children }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const variants = {
  primary: 'bg-cyan-600 text-white hover:bg-cyan-500',
  plain: 'bg-slate-800 text-slate-200 hover:bg-slate-700',
  danger: 'bg-red-900/60 text-red-200 hover:bg-red-800',
};

export function Button({ variant = 'plain', className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`rounded px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export const inputClass =
  'rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none';

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-red-300">
      {error.message}
    </p>
  );
}
