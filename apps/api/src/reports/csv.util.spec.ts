import {
  formatCsvField,
  sanitizeCsvTextCell,
  serializeCsvDocument,
} from './csv.util';

describe('RFC 4180 CSV Serialization & Formula-Injection Protection', () => {
  it('neutralizes formula-triggering text values without altering numeric columns', () => {
    expect(sanitizeCsvTextCell('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(sanitizeCsvTextCell('+1+1')).toBe('\'+1+1');
    expect(sanitizeCsvTextCell('-2+3')).toBe('\'-2+3');
    expect(sanitizeCsvTextCell('@SUM(A1:A2)')).toBe('\'@SUM(A1:A2)');
    expect(sanitizeCsvTextCell('\t=1+1')).toBe('\'\t=1+1');
    expect(sanitizeCsvTextCell('\r=1+1')).toBe('\'\r=1+1');
    expect(sanitizeCsvTextCell('\n=1+1')).toBe('\'\n=1+1');
    expect(sanitizeCsvTextCell('\n+2+2')).toBe('\'\n+2+2');
    expect(sanitizeCsvTextCell('  \n=1+1')).toBe('\'  \n=1+1');
    expect(sanitizeCsvTextCell('\nLeading LF')).toBe('\'\nLeading LF');
    expect(sanitizeCsvTextCell('  =1+1')).toBe('\'  =1+1');

    expect(sanitizeCsvTextCell('Acme Corp')).toBe('Acme Corp');
    expect(sanitizeCsvTextCell('')).toBe('');

    // Legitimate numeric columns stay unquoted raw numbers
    expect(formatCsvField(90)).toBe('90');
    expect(formatCsvField(120)).toBe('120');
  });

  it('escapes quotes, commas, CRLF, newlines, and preserves UTF-8 text per RFC 4180', () => {
    const csv = serializeCsvDocument(
      ['Customer', 'Minutes', 'Notes'],
      [
        [
          sanitizeCsvTextCell('Sharma, "AC" Specialists'),
          60,
          sanitizeCsvTextCell('Line 1\nLine 2\r\nLine 3 — दिल्ली'),
        ],
        [sanitizeCsvTextCell('=HYPERLINK("http://evil")'), 45, ''],
      ],
    );

    expect(csv).toBe(
      'Customer,Minutes,Notes\r\n' +
        '"Sharma, ""AC"" Specialists",60,"Line 1\nLine 2\r\nLine 3 — दिल्ली"\r\n' +
        '"\'=HYPERLINK(""http://evil"")",45,\r\n',
    );
  });
});
