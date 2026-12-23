import type { MetricData, GroundTruthDataPoint } from '@/lib/types';

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }

    if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
      continue;
    }

    current += char;
  }

  values.push(current.trim());
  return values;
}

/** A calendar day as YYYY-MM-DD, or null when the text is not a real date. */
function toIsoDay(text: string | undefined): string | null {
  if (!text) return null;
  // Only year-first dates: 05/06/2025 is 5 June in India and 6 May in the US.
  const day = text.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/)?.[1];
  const parsed = new Date(`${day}T00:00Z`);
  // 2025-02-31 would otherwise become 3 March.
  return day && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day)
    ? day
    : null;
}

export function parseCsv(
  csvText: string,
  t: (key: string) => string
): GroundTruthDataPoint[] | { error: string } {
  try {
    const rows = csvText.trim().split(/\r?\n/);
    const header = parseCsvLine((rows.shift() || '').toLowerCase());
    const dateIndex = header.indexOf('date');
    const valueIndex = header.indexOf('value');

    if (dateIndex === -1 || valueIndex === -1) {
      return { error: t('dashboard.csv.error.columns') };
    }

    const points = rows.flatMap((row) => {
      const columns = parseCsvLine(row);
      const date = toIsoDay(columns[dateIndex]);
      const value = Number.parseFloat(columns[valueIndex]);
      return date && Number.isFinite(value) ? [{ date, value }] : [];
    });
    return points.length > 0 ? points : { error: t('dashboard.csv.error.parse') };
  } catch {
    return { error: t('dashboard.csv.error.parse') };
  }
}

/**
 * Escapes a value for CSV to prevent CSV injection (DDE) and handle special characters.
 */
function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Prevent CSV Injection (DDE): escape leading dangerous characters,
  // but leave plain negative numbers alone so spreadsheets can still add them up
  if (/^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }

  // Handle commas, quotes, and newlines
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/** Builds a CSV file from rows of raw values. Use this for every export. */
export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(escapeCsvValue).join(',')).join('\n');
}

export function generateCsv(data: MetricData[], t: (key: string) => string): string {
  if (!data.length) return '';

  return toCsv([
    [
      t('dashboard.metrics.table.metric'),
      t('dashboard.metrics.table.start'),
      t('dashboard.metrics.table.end'),
      t('dashboard.metrics.table.change'),
      t('dashboard.metrics.table.points'),
    ],
    ...data.map((metric) => [
      metric.name,
      metric.firstValue?.toFixed(4) ?? 'N/A',
      metric.lastValue?.toFixed(4) ?? 'N/A',
      metric.percentageChange?.toFixed(2) ?? 'N/A',
      metric.n,
    ]),
  ]);
}

export function downloadFile(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
