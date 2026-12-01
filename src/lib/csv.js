// CSV cell escaping shared by every export path. Quotes and delimiters are
// escaped as usual, and a cell that would be read as a formula by a spreadsheet
// (leading =, +, -, @, tab or carriage return) is prefixed so it stays text.
export function escapeCsv(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}