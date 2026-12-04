import { Background, Controls, ReactFlow } from '@xyflow/react';
import '@xyflow/react/style.css';
import { severityBand } from '../../lib/format.js';

const ROW = 90;
// Theme colours (see index.css) so the graph matches the rest of the console.
const BORDER = {
  Critical: 'var(--color-red-400)',
  High: 'var(--color-orange-400)',
  Medium: 'var(--color-amber-300)',
  Low: 'var(--color-slate-500)',
};
const EDGE = {
  causal_hint: { stroke: 'var(--color-orange-400)', strokeWidth: 2 },
  temporal_next: { stroke: 'var(--color-slate-600)' },
  targets: { stroke: 'var(--color-cyan-500)' },
};

const box = (border, background = 'var(--color-slate-900)', glow = false) => ({
  background,
  color: 'var(--color-slate-100)',
  border: `1px solid ${border}`,
  borderRadius: 8,
  fontSize: 12,
  fontFamily: 'var(--font-mono)',
  width: 190,
  boxShadow: glow ? `0 0 18px -4px ${border}` : '0 2px 8px -4px oklch(0.45 0.06 55 / 0.25)',
});

/** Events run down the middle in time order; who and where sit either side. */
function layout({ nodes, edges }) {
  const events = nodes.filter((n) => n.type === 'event');
  const row = new Map(events.map((n, i) => [n.id, i]));
  const column = (n) => (n.type === 'ip' || n.type === 'host' ? 560 : 0);
  const used = new Map();

  const placed = nodes.map((n) => {
    if (n.type === 'event') {
      const band = severityBand(n.severity)?.label;
      return {
        id: n.id,
        position: { x: 280, y: row.get(n.id) * ROW },
        data: { label: n.label },
        style: box(BORDER[band] ?? 'var(--color-slate-700)', undefined, band === 'Critical'),
      };
    }
    // Beside the first event it touches, nudged down if that spot is taken.
    const rows = edges
      .filter((e) => e.source === n.id || e.target === n.id)
      .map((e) => row.get(e.source) ?? row.get(e.target))
      .filter((r) => r !== undefined);
    let y = Math.min(...rows, events.length) * ROW;
    while (used.has(`${column(n)}:${y}`)) y += ROW;
    used.set(`${column(n)}:${y}`, true);
    return {
      id: n.id,
      position: { x: column(n), y },
      data: { label: `${n.type}: ${n.label}` },
      style: box('oklch(0.47 0.08 180 / 0.5)', 'oklch(0.94 0.03 170)'),
    };
  });

  const drawn = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: e.type === 'causal_hint',
    style: EDGE[e.type] ?? { stroke: 'var(--color-slate-700)', strokeDasharray: '4 4' },
  }));
  return { placed, drawn };
}

export default function AttackGraph({ graph, onSelect }) {
  const { placed, drawn } = layout(graph);
  const eventsOf = new Map(graph.nodes.map((n) => [n.id, n.eventIds]));
  return (
    <div className="h-[32rem] overflow-hidden rounded-xl border border-slate-800/80 bg-slate-950/60">
      <ReactFlow
        // Remounted when the incident grows, so the view refits.
        key={`${placed.length}:${drawn.length}`}
        defaultNodes={placed}
        defaultEdges={drawn}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        minZoom={0.15}
        nodesConnectable={false}
        deleteKeyCode={null}
        onNodeClick={(_, node) => eventsOf.get(node.id) && onSelect(eventsOf.get(node.id)[0])}
      >
        <Background color="var(--color-slate-700)" gap={22} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
