// Plain dot-path lookup. Deliberately not JSONPath: no expressions, no evaluation (spec §7.4).
export function dotPath(object, path) {
  let current = object;
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}
