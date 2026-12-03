// One severity scale for alerts and (later) risk bands.
export function severityBand(severity) {
  if (!severity) return null;
  if (severity >= 80) return { label: 'Critical', className: 'bg-red-500/20 text-red-300' };
  if (severity >= 60) return { label: 'High', className: 'bg-orange-500/20 text-orange-300' };
  if (severity >= 30) return { label: 'Medium', className: 'bg-amber-500/20 text-amber-200' };
  return { label: 'Low', className: 'bg-sky-500/20 text-sky-300' };
}

export const when = (value) => (value ? new Date(value).toLocaleString() : 'never');

const BAND_FLOOR = { Low: 1, Medium: 30, High: 60, Critical: 80 };
export const bandClass = (band) => severityBand(BAND_FLOOR[band])?.className ?? 'bg-slate-800';
export const words = (value) => String(value).replaceAll('_', ' ');
