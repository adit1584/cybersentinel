// One severity scale for alerts and (later) risk bands.
export function severityBand(severity) {
  if (!severity) return null;
  if (severity >= 80)
    return {
      label: 'Critical',
      className: 'bg-red-500/15 text-red-300 ring-1 ring-inset ring-red-400/25',
      dot: 'bg-red-400',
    };
  if (severity >= 60)
    return {
      label: 'High',
      className: 'bg-orange-500/15 text-orange-300 ring-1 ring-inset ring-orange-400/20',
      dot: 'bg-orange-400',
    };
  if (severity >= 30)
    return {
      label: 'Medium',
      className: 'bg-amber-400/10 text-amber-200 ring-1 ring-inset ring-amber-300/20',
      dot: 'bg-amber-300',
    };
  return {
    label: 'Low',
    className: 'bg-slate-500/15 text-slate-300 ring-1 ring-inset ring-slate-400/20',
    dot: 'bg-slate-400',
  };
}

export const when = (value) => (value ? new Date(value).toLocaleString() : 'never');

const BAND_FLOOR = { Low: 1, Medium: 30, High: 60, Critical: 80 };
export const bandClass = (band) => severityBand(BAND_FLOOR[band])?.className ?? 'bg-slate-800';
export const statusTone = (status) =>
  ({
    new: 'red',
    investigating: 'cyan',
    awaiting_approval: 'amber',
    resolved: 'emerald',
    false_positive: 'slate',
  })[status] ?? 'slate';
export const words = (value) => String(value).replaceAll('_', ' ');
