export function uniqueActiveEntries(entries = []) {
  const newestByEmployee = new Map();
  for (const entry of entries) {
    if (entry?.status !== 'active') continue;
    const key = String(entry.employee_email || entry.employee_name || entry.id || '').trim().toLowerCase();
    if (!key) continue;
    const current = newestByEmployee.get(key);
    if (!current || new Date(entry.clock_in).getTime() > new Date(current.clock_in).getTime()) {
      newestByEmployee.set(key, entry);
    }
  }
  return [...newestByEmployee.values()].sort(
    (left, right) => new Date(right.clock_in).getTime() - new Date(left.clock_in).getTime()
  );
}
