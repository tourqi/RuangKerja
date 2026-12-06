export type ExcelColumnType = 'text' | 'money' | 'date' | 'number';

export interface ExcelColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  type?: ExcelColumnType;
  width?: number;
}

export interface ExcelSheet<T = unknown> {
  name: string;
  /** Baris judul di atas tabel, misal nama laporan dan periode. */
  title?: string[];
  columns: ExcelColumn<T>[];
  rows: T[];
  /** Jumlahkan kolom uang di baris terakhir. */
  totalRow?: boolean;
}

/** Tanggal YYYY-MM-DD → Date lokal (supaya Excel mengenalinya sebagai tanggal, bukan teks). */
function toExcelDate(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Buat file .xlsx dari satu atau beberapa tabel lalu unduh.
 * Uang disimpan sebagai angka (bisa dijumlah di Excel) dengan format ribuan.
 */
export async function exportExcel(filename: string, sheets: ExcelSheet<any>[]): Promise<void> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [{ default: ExcelJS }, { saveAs }] = await Promise.all([import('exceljs'), import('file-saver')]);
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31));
    for (const line of sheet.title ?? []) {
      const r = ws.addRow([line]);
      r.font = { bold: ws.rowCount === 1, size: ws.rowCount === 1 ? 13 : 11 };
    }
    if (sheet.title?.length) ws.addRow([]);

    const headerRow = ws.addRow(sheet.columns.map((c) => c.header));
    headerRow.font = { bold: true };
    headerRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F3F6' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFD4D7DD' } } };
    });
    const firstDataRow = ws.rowCount + 1;

    for (const row of sheet.rows) {
      ws.addRow(
        sheet.columns.map((c) => {
          const v = c.value(row);
          if (v == null || v === '') return null;
          if (c.type === 'date' && typeof v === 'string') return toExcelDate(v);
          return v;
        })
      );
    }
    const lastDataRow = ws.rowCount;

    if (sheet.totalRow && sheet.rows.length > 0) {
      const total = ws.addRow(
        sheet.columns.map((c, i) => {
          if (i === 0) return 'Total';
          if (c.type !== 'money') return null;
          const col = ws.getColumn(i + 1).letter;
          return { formula: `SUM(${col}${firstDataRow}:${col}${lastDataRow})` };
        })
      );
      total.font = { bold: true };
      total.eachCell((cell) => { cell.border = { top: { style: 'thin' } }; });
    }

    sheet.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? (c.type === 'money' ? 16 : c.type === 'date' ? 12 : 24);
      if (c.type === 'money') col.numFmt = '#,##0;-#,##0';
      if (c.type === 'number') col.numFmt = '#,##0;-#,##0';
      if (c.type === 'date') col.numFmt = 'dd/mm/yyyy';
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${filename}.xlsx`
  );
}
