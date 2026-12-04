import { Logo } from '../ui.jsx';

// Fixed layout for the decorative network: hosts (nodes) and links between them.
const NODES = [
  [80, 90],
  [210, 60],
  [330, 140],
  [150, 210],
  [290, 270],
  [420, 230],
  [60, 320],
  [200, 380],
  [380, 390],
  [470, 110],
];
const EDGES = [
  [0, 1],
  [1, 2],
  [0, 3],
  [3, 2],
  [2, 5],
  [3, 4],
  [4, 5],
  [3, 6],
  [6, 7],
  [7, 4],
  [4, 8],
  [5, 9],
  [2, 9],
  [7, 8],
];
// The highlighted attack path: entry → pivot → target.
const PATH = [6, 3, 4, 5];
const HOT = new Set(PATH);

function ThreatNetwork() {
  const pathD = PATH.map((i, n) => `${n ? 'L' : 'M'}${NODES[i][0]} ${NODES[i][1]}`).join(' ');
  return (
    <svg viewBox="0 0 520 440" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="sweep" cx="0" cy="0" r="1">
          <stop offset="0" stopColor="oklch(0.47 0.08 180)" stopOpacity="0.2" />
          <stop offset="1" stopColor="oklch(0.47 0.08 180)" stopOpacity="0" />
        </radialGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Radar rings and a rotating sweep centred on the network. */}
      <g transform="translate(270 230)">
        {[60, 120, 180].map((r) => (
          <circle
            key={r}
            r={r}
            fill="none"
            stroke="oklch(0.69 0.022 68 / 0.5)"
            strokeDasharray="2 6"
          />
        ))}
        <g className="radar-sweep">
          <path d="M0 0 L190 0 A190 190 0 0 0 134 -134 Z" fill="url(#sweep)" />
        </g>
      </g>

      {EDGES.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={NODES[a][0]}
          y1={NODES[a][1]}
          x2={NODES[b][0]}
          y2={NODES[b][1]}
          stroke="oklch(0.74 0.025 70 / 0.8)"
          strokeWidth="1"
        />
      ))}

      {/* Attack path: dashed red line with a packet travelling along it. */}
      <path
        d={pathD}
        fill="none"
        stroke="oklch(0.6 0.2 25)"
        strokeWidth="1.6"
        className="attack-dash"
        filter="url(#glow)"
      />
      <circle r="4" fill="oklch(0.8 0.15 25)" filter="url(#glow)">
        <animateMotion dur="4.5s" repeatCount="indefinite" path={pathD} />
      </circle>

      {NODES.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          {HOT.has(i) && (
            <circle
              r="14"
              fill="none"
              stroke="oklch(0.7 0.19 25 / 0.5)"
              className="node-ping"
              style={{ animationDelay: `${i * 0.35}s` }}
            />
          )}
          <circle
            r={HOT.has(i) ? 6 : 4.5}
            fill={HOT.has(i) ? 'oklch(0.63 0.2 25)' : 'oklch(0.985 0.011 85)'}
            stroke={HOT.has(i) ? 'oklch(0.97 0.02 25)' : 'oklch(0.47 0.08 180 / 0.85)'}
            strokeWidth="1.5"
          />
        </g>
      ))}
    </svg>
  );
}

const FEATURES = [
  ['12', 'detection rules, from brute force to data exfiltration'],
  ['7', 'investigating agents that cite the events behind every claim'],
  ['0', 'actions taken without a person approving them'],
];

/** Split screen: brand panel with a live-looking network on the left, the form on the right. */
export default function AuthShell({ children }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-slate-800/70 bg-slate-950 lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(var(--color-slate-800)_1px,transparent_1px),linear-gradient(90deg,var(--color-slate-800)_1px,transparent_1px)] bg-[size:44px_44px] opacity-25 [mask-image:radial-gradient(ellipse_at_60%_45%,black_10%,transparent_75%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -left-40 size-[36rem] rounded-full bg-cyan-500/10 blur-3xl"
        />
        <div className="relative flex items-center gap-2.5 p-10">
          <Logo size="size-9" text="text-lg" />
          <span className="ml-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs text-emerald-300 ring-1 ring-emerald-400/20">
            <span className="live-dot size-1.5 rounded-full bg-emerald-400" />
            monitoring
          </span>
        </div>

        <div className="relative mx-10 min-h-0 flex-1">
          <ThreatNetwork />
          <div className="absolute top-[18%] right-[4%] rounded-lg border border-red-400/25 bg-slate-950/80 px-3 py-2 font-mono text-[0.6875rem] text-red-200 shadow-panel backdrop-blur">
            <p className="text-red-300">R002 · login after 14 failures</p>
            <p className="text-slate-500">203.0.113.45 → alice</p>
          </div>
        </div>

        <div className="relative p-10 pt-4">
          <h2 className="max-w-md text-3xl leading-tight font-semibold tracking-tight text-slate-50">
            See the attack as one story, <span className="text-cyan-300">not forty alerts.</span>
          </h2>
          <ul className="mt-6 grid max-w-md gap-3">
            {FEATURES.map(([n, text]) => (
              <li key={text} className="flex items-baseline gap-3 text-sm text-slate-400">
                <span className="w-6 shrink-0 text-right font-mono text-base text-cyan-300">
                  {n}
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="relative flex items-center justify-center p-6 sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_24rem_at_50%_0%,oklch(0.88_0.06_60/0.35),transparent_70%)]"
        />
        <div className="rise relative w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo size="size-9" text="text-lg" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
