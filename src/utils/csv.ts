/**
 * CSV for the guest-list export (DEC-23). Guest-typed text can start with = + - @ or a tab/CR; a
 * spreadsheet would run that as a formula, so such cells get a leading apostrophe (OWASP "CSV injection").
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // The BOM makes Excel read the file as UTF-8 (names with accents).
  return '\uFEFF' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
