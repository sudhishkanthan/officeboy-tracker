import * as XLSX from 'xlsx';

export interface SheetConfig {
  name: string;
  rows: Record<string, any>[];
}

/**
 * Creates and downloads a real Microsoft Excel (.xlsx) workbook with multiple sheets.
 * Each sheet is sanitized to valid Excel worksheet names (max 31 characters, no invalid chars).
 * Columns are auto-dimensioned for neat readability.
 */
export function exportMultiSheetExcel(filename: string, sheets: SheetConfig[]): void {
  if (!sheets || sheets.length === 0) return;

  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach((sheet, idx) => {
    // Sanitize sheet name: max 31 chars, remove invalid characters: \ / ? * : [ ]
    let baseName = (sheet.name || `Sheet${idx + 1}`)
      .replace(/[\\/?*:[\]]/g, '')
      .trim();

    if (!baseName) baseName = `Sheet${idx + 1}`;
    baseName = baseName.slice(0, 31);

    // Ensure unique sheet name in workbook
    let safeName = baseName;
    let counter = 1;
    while (usedNames.has(safeName.toLowerCase())) {
      const suffix = `_${counter}`;
      safeName = `${baseName.slice(0, 31 - suffix.length)}${suffix}`;
      counter++;
    }
    usedNames.add(safeName.toLowerCase());

    const rows = sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records found for this period' }];
    const ws = XLSX.utils.json_to_sheet(rows);

    // Auto-calculate column widths
    const keys = Object.keys(rows[0]);
    ws['!cols'] = keys.map((key) => {
      let maxLen = key.length;
      for (let i = 0; i < Math.min(rows.length, 60); i++) {
        const val = String(rows[i][key] ?? '');
        if (val.length > maxLen) maxLen = val.length;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
    });

    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });

  const finalFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalFilename);
}

