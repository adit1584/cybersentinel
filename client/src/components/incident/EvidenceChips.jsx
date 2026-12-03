/** Every claim shows the evidence it cites; each chip opens it. */
export default function EvidenceChips({ labels, unknown = [], catalogue, onOpen }) {
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {labels.map((label) => {
        const item = catalogue.get(label);
        const count = item?.eventIds?.length;
        return (
          <button
            key={label}
            type="button"
            title={item?.line}
            className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-cyan-300 hover:bg-slate-700"
            onClick={() => item && onOpen(item)}
          >
            {label}
            {count > 1 && ` ×${count}`}
          </button>
        );
      })}
      {unknown.map((label) => (
        <span
          key={label}
          title="This evidence does not exist"
          className="rounded bg-red-950 px-1.5 py-0.5 font-mono text-xs text-red-300 line-through"
        >
          {label.slice(0, 20)}
        </span>
      ))}
    </span>
  );
}
