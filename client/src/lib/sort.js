import { useMemo, useState } from 'react';

/**
 * Click-to-sort for a table. `accessors` maps a column id to a function returning the value to
 * compare; missing values sort last whichever way the table is ordered. Clicking the active
 * column flips the direction; a new column starts at `firstDir` (numbers and dates: newest or
 * highest first).
 */
export function useSort(rows, accessors, initial) {
  const [sort, setSort] = useState(initial);
  const sorted = useMemo(() => {
    const get = accessors[sort.column];
    if (!get) return rows;
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sign;
    });
    // accessors is a module-level constant in callers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const onSort = (column) =>
    setSort((s) =>
      s.column === column
        ? { column, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { column, dir: typeof accessors[column]?.(rows[0] ?? {}) === 'string' ? 'asc' : 'desc' },
    );
  return { sorted, sort, onSort };
}
