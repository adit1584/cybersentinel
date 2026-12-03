import { Background, Controls, ReactFlow } from '@xyflow/react';
import '@xyflow/react/style.css';
import { severityBand } from '../../lib/format.js';

const ROW = 90;
const BORDER = { Critical: '#f87171', High: '#fb923c', Medium: '#fbbf24', Low: '#38bdf8' };
const EDGE = {
  causal_hint: { stroke: '#fb923c', strokeWidth: 2 },
  temporal_next: { stroke: '#64748b' },
  targets: { stroke: '#a78bfa' },
};

const box = (border, background = '#0f172a') => ({
  background,
  color: '#e2e8f0',
  border: `1px solid ${border}`,
  borderRadius: 6,
  fontSize: 12,
  width: 190,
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
        style: box(BORDER[band] ?? '#334155'),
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
      style: box('#475569', '#1e293b'),
    };
  });

  const drawn = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: e.type === 'causal_hint',
    style: EDGE[e.type] ?? { stroke: '#334155', strokeDasharray: '4 4' },
  }));
  return { placed, drawn };
}

export default function AttackGraph({ graph, onSelect }) {
  const { placed, drawn } = layout(graph);
  const eventsOf = new Map(graph.nodes.map((n) => [n.id, n.eventIds]));
  return (
    <div className="h-[32rem] rounded border border-slate-800">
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
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
