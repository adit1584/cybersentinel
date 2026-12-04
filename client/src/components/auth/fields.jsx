import { useId, useState } from 'react';
import { inputClass } from '../ui.jsx';

export function Field({ label, hint, error, children }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-300">
        {label}
      </label>
      {children(id, error ? `${id}-err` : hint ? `${id}-hint` : undefined)}
      {error ? (
        <p id={`${id}-err`} className="text-xs text-red-300">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextInput({ id, describedBy, invalid, className = '', ...props }) {
  return (
    <input
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={`${inputClass} h-10 w-full ${invalid ? 'border-red-400/60' : ''} ${className}`}
      {...props}
    />
  );
}

export function PasswordInput({ id, describedBy, invalid, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <TextInput
        id={id}
        describedBy={describedBy}
        invalid={invalid}
        type={shown ? 'text' : 'password'}
        className="pr-16"
        {...props}
      />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-pressed={shown}
        aria-label={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-1 right-1 rounded px-2 text-xs text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

/** Rough strength from length and character variety; the server only enforces 10+ characters. */
export function passwordScore(value) {
  if (!value) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(value)).length;
  let score = value.length >= 10 ? 1 : 0;
  if (value.length >= 14) score += 1;
  if (kinds >= 3) score += 1;
  if (value.length >= 18 && kinds >= 2) score += 1;
  return Math.min(score, 4);
}

const LEVELS = [
  ['Too short', 'bg-red-400'],
  ['Weak', 'bg-orange-400'],
  ['Fair', 'bg-amber-300'],
  ['Good', 'bg-cyan-400'],
  ['Strong', 'bg-emerald-400'],
];

export function StrengthMeter({ value }) {
  if (!value) return null;
  const score = passwordScore(value);
  const [label, color] = LEVELS[score];
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <div className="grid flex-1 grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((n) => (
          <span
            key={n}
            className={`h-1 rounded-full transition-colors duration-300 ${n <= score ? color : 'bg-slate-800'}`}
          />
        ))}
      </div>
      <span className="w-16 text-right text-xs text-slate-400">{label}</span>
    </div>
  );
}
