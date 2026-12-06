import { describe, it, expect, vi } from 'vitest';
import ExcelJS from 'exceljs';

const saved: { blob?: Blob; name?: string } = {};
vi.mock('file-saver', () => ({
  saveAs: (blob: Blob, name: string) => { saved.blob = blob; saved.name = name; },
}));

import { exportExcel } from './exportExcel';

describe('exportExcel', () => {
  it('menulis judul, header, angka uang, tanggal, dan baris total', async () => {
    type R = { d: string; n: string; v: number };
    await exportExcel('tes', [
      {
        name: 'Data',
        title: ['Judul', 'Periode'],
        totalRow: true,
        rows: [{ d: '2026-12-01', n: 'A', v: 1500 }, { d: '2026-12-02', n: 'B', v: 2500 }] as R[],
        columns: [
          { header: 'Tanggal', value: (r: R) => r.d, type: 'date' },
          { header: 'Nama', value: (r: R) => r.n },
          { header: 'Jumlah', value: (r: R) => r.v, type: 'money' },
        ],
      },
    ]);
    expect(saved.name).toBe('tes.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await saved.blob!.arrayBuffer());
    const ws = wb.getWorksheet('Data')!;
    expect(ws.getCell('A1').value).toBe('Judul');
    expect(ws.getRow(4).values).toEqual([, 'Tanggal', 'Nama', 'Jumlah']);
    expect(ws.getCell('C5').value).toBe(1500);
    expect(ws.getCell('A5').value).toBeInstanceOf(Date);
    expect(ws.getCell('A7').value).toBe('Total');
    expect((ws.getCell('C7').value as { formula: string }).formula).toBe('SUM(C5:C6)');
  });
});
