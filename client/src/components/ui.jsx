import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { severityBand } from '../lib/format.js';

export function SeverityBadge({ severity }) {
  const band = severityBand(severity);
  if (!band) return <span className="text-slate-500">—</span>;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${band.className}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${band.dot}`} />
      {band.label}
      <span className="font-mono tabular-nums opacity-80">{severity}</span>
    </span>
  );
}

export function Card({ title, aside, children, className = '' }) {
  return (
    <section
      className={`rounded-xl border border-slate-800/80 bg-slate-900 p-5 shadow-panel ${className}`}
    >
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[0.9375rem] font-semibold text-slate-100">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const variants = {
  primary:
    'bg-cyan-500 text-white font-medium shadow-[0_1px_2px_oklch(0.35_0.07_180/0.35),inset_0_1px_0_oklch(1_0_0/0.18)] hover:bg-cyan-400',
  plain:
    'bg-slate-800/80 text-slate-200 ring-1 ring-inset ring-slate-700/70 hover:bg-slate-800 hover:text-slate-50',
  danger:
    'bg-red-950/60 text-red-200 ring-1 ring-inset ring-red-500/25 hover:bg-red-900/60 hover:text-red-100',
  ghost: 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-50',
};

export const Button = forwardRef(function Button(
  { variant = 'plain', className = '', type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-[background-color,color,transform,box-shadow] duration-200 active:translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${className}`}
      {...props}
    />
  );
});

export const inputClass =
  'rounded-md border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 text-sm text-slate-100 transition-colors placeholder:text-slate-500 hover:border-slate-600 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20';

export function ErrorNote({ error }) {
  if (!error) return null;
  return (
    <p
      role="alert"
      className="mt-2 flex items-start gap-2 rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-200 ring-1 ring-inset ring-red-400/20"
    >
      <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-red-400" />
      {error.message}
    </p>
  );
}

/** Small uppercase-free label used above figures. */
export function Eyebrow({ children, className = '' }) {
  return <p className={`text-xs font-medium text-slate-500 ${className}`}>{children}</p>;
}

/** Placeholder blocks shaped like the content that is loading. */
export function Skeleton({ className = '' }) {
  return <span aria-hidden className={`skeleton block ${className}`} />;
}

export function PageLoading({ rows = 3 }) {
  return (
    <div role="status" aria-label="Loading" className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-40 rounded-xl" />
      ))}
    </div>
  );
}

/** A composed empty state instead of a bare sentence. */
export function EmptyState({ title, children, action }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-slate-800 px-5 py-6">
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {children && <p className="max-w-prose text-sm text-slate-500">{children}</p>}
      {action}
    </div>
  );
}

/**
 * The CyberSentinel mark: an "S" drawn as two linked scan arcs on a pine tile. It starts at a
 * watch node (the sentinel) and ends at a coral dot (the threat it caught). Same artwork as
 * client/public/favicon.svg; keep the two in step.
 */
export function BrandMark({ className = 'size-7' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden fill="none">
      <defs>
        <linearGradient id={`${id}g`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2f7d6d" />
          <stop offset="1" stopColor="#174b42" />
        </linearGradient>
        <radialGradient
          id={`${id}h`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(9 5) rotate(50) scale(22)"
        >
          <stop stopColor="#fff" stopOpacity=".28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}g)`} />
      <rect width="32" height="32" rx="9" fill={`url(#${id}h)`} />
      <rect x=".5" y=".5" width="31" height="31" rx="8.5" stroke="#fff" strokeOpacity=".14" />
      <path
        d="M20.4 11.6a4.4 4.4 0 1 0-4.4 4.4a4.4 4.4 0 1 1-4.4 4.4"
        stroke="#fdf8ef"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <circle cx="20.4" cy="11.6" r="2.2" fill="#1d5a4e" stroke="#fdf8ef" strokeWidth="1.7" />
      <circle cx="11.6" cy="20.4" r="2.9" fill="#f47a5d" stroke="#195045" strokeWidth="1.1" />
    </svg>
  );
}

/** Mark plus the two-weight name. */
export function Logo({ size = 'size-7', text = 'text-[0.9375rem]' }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark className={size} />
      <span className={`${text} tracking-tight text-slate-50`}>
        <span className="font-semibold">Cyber</span>
        <span className="font-normal text-slate-300">Sentinel</span>
      </span>
    </span>
  );
}

/** Title row for each page: heading, one line of context, actions on the right. */
export function PageHeader({ title, description, actions, eyebrow }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Connection indicator for server-sent event streams. */
export function LivePill({ connected, paused = false }) {
  const [label, tone, dot] = paused
    ? ['Paused', 'bg-amber-400/10 text-amber-200 ring-amber-300/20', 'bg-amber-300']
    : connected
      ? [
          'Live',
          'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20',
          'bg-emerald-400 live-dot',
        ]
      : [
          'Reconnecting',
          'bg-amber-400/10 text-amber-200 ring-amber-300/20',
          'bg-amber-300 live-dot',
        ];
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${tone}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

/** Small neutral tag, e.g. an event source or a status. */
export function Chip({ children, tone = 'slate', className = '' }) {
  const tones = {
    slate: 'bg-slate-800/80 text-slate-300 ring-slate-700/60',
    cyan: 'bg-cyan-500/10 text-cyan-300 ring-cyan-400/20',
    amber: 'bg-amber-400/10 text-amber-200 ring-amber-300/20',
    emerald: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20',
    red: 'bg-red-500/10 text-red-300 ring-red-400/20',
  };
  return (
    <span
      className={`inline-flex items-center rounded-[4px] px-1.5 py-0.5 text-xs whitespace-nowrap ring-1 ring-inset ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * A destructive button that asks in place instead of a browser pop-up: the first click shows
 * the question with Confirm and Cancel beside it. Escape or Cancel backs out.
 */
export function ConfirmButton({
  children,
  question,
  confirmLabel = 'Confirm',
  onConfirm,
  disabled,
}) {
  const [asking, setAsking] = useState(false);
  const confirmRef = useRef(null);
  useEffect(() => {
    if (asking) confirmRef.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <Button variant="danger" disabled={disabled} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  return (
    <div
      role="group"
      aria-label={question}
      className="rise flex w-full flex-wrap items-center gap-2 rounded-lg bg-red-500/10 px-3 py-2 ring-1 ring-red-400/25 ring-inset"
      onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}
    >
      <p className="mr-auto text-sm text-red-200">{question}</p>
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" onClick={() => setAsking(false)}>
          Cancel
        </Button>
        <Button
          ref={confirmRef}
          variant="danger"
          className="font-medium"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

/** Column header that sorts its table; aria-sort tells screen readers the current order. */
export function SortTh({ label, column, sort, onSort, className = '' }) {
  const active = sort.column === column;
  return (
    <th
      className={`${table.th} ${className}`}
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-1 transition-colors hover:text-slate-100 ${active ? 'text-slate-200' : ''}`}
      >
        {label}
        <svg viewBox="0 0 12 12" className={`size-3 ${active ? '' : 'opacity-35'}`} aria-hidden>
          <path
            d={active && sort.dir === 'asc' ? 'M3 7.5 6 4.5l3 3' : 'M3 4.5 6 7.5l3-3'}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </th>
  );
}

/** Shared table styling. */
export const table = {
  wrap: 'overflow-x-auto rounded-lg border border-slate-800/80',
  table: 'w-full text-left text-sm',
  head: 'bg-slate-900/80 text-xs text-slate-500',
  th: 'px-3 py-2.5 font-medium whitespace-nowrap',
  row: 'border-t border-slate-800/70 transition-colors hover:bg-slate-800/40',
  td: 'px-3 py-2.5',
};
