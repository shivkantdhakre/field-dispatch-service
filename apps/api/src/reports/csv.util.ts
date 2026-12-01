const FORMULA_TRIGGER_PATTERN = /^[\t\r\n ]*[=+\-@]|^[\t\r\n]/;

/**
 * Neutralizes untrusted spreadsheet text fields against CSV/formula injection
 * by prefixing an apostrophe when a cell begins with formula-triggering
 * characters (=, +, -, @, tab, CR, LF), including after leading whitespace.
 */
export function sanitizeCsvTextCell(value: string): string {
  if (!value) {
    return '';
  }
  if (FORMULA_TRIGGER_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Formats a single CSV cell per RFC 4180, quoting values containing commas,
 * double quotes, CR, or LF and escaping embedded double quotes.
 */
export function formatCsvField(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  if (
    value.includes('"') ||
    value.includes(',') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }

  return value;
}

export function serializeCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
): string {
  const lines: string[] = [headers.map((h) => formatCsvField(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => formatCsvField(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
