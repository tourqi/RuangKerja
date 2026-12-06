import { describe, it, expect } from 'vitest';
import type { Client, Invoice, Project } from '@/types/db';
import {
  agingBucket,
  daysPastDue,
  buildReceivables,
  summarizeAging,
  buildReminderMessage,
  isReceivable,
} from './receivableAging';
import { whatsappUrl } from './whatsapp';

const inv = (o: Partial<Invoice>): Invoice => ({
  id: o.id ?? 'i1',
  invoice_number: o.invoice_number ?? 'INV-001',
  total_amount: 1_000_000,
  paid_amount: 0,
  status: 'sent',
  ...o,
});

const clients: Client[] = [{ id: 'c1', name: 'Budi', phone: '0812-3456-7890' } as Client];
const projects: Project[] = [{ id: 'p1', name: 'Kitchen Set', client_id: 'c1' } as Project];

describe('daysPastDue / agingBucket', () => {
  it('menghitung hari telat dan mengabaikan yang belum jatuh tempo', () => {
    expect(daysPastDue('2026-12-01', '2026-12-06')).toBe(5);
    expect(daysPastDue('2026-12-10', '2026-12-06')).toBe(0);
    expect(daysPastDue(undefined, '2026-12-06')).toBe(0);
    expect(daysPastDue('2026-02-28', '2026-03-01')).toBe(1);
  });

  it('memasukkan ke kelompok umur yang benar di batasnya', () => {
    expect(agingBucket(0)).toBe('belum');
    expect(agingBucket(1)).toBe('1-30');
    expect(agingBucket(30)).toBe('1-30');
    expect(agingBucket(31)).toBe('31-60');
    expect(agingBucket(60)).toBe('31-60');
    expect(agingBucket(90)).toBe('61-90');
    expect(agingBucket(91)).toBe('90+');
  });
});

describe('buildReceivables', () => {
  it('hanya invoice terkirim yang belum lunas, klien diambil lewat project', () => {
    const rows = buildReceivables(
      [
        inv({ id: 'a', status: 'draft' }),
        inv({ id: 'b', status: 'paid', paid_amount: 1_000_000 }),
        inv({ id: 'c', status: 'cancelled' }),
        inv({ id: 'd', status: 'partial', paid_amount: 400_000, project_id: 'p1', due_date: '2026-10-01' }),
        inv({ id: 'e', status: 'sent', due_date: '2026-12-20', invoice_number: 'INV-002' }),
      ],
      { clients, projects },
      '2026-12-06'
    );
    expect(rows.map((r) => r.invoice.id)).toEqual(['d', 'e']);
    expect(rows[0]).toMatchObject({ remaining: 600_000, daysLate: 66, bucket: '61-90' });
    expect(rows[0].client?.name).toBe('Budi');
    expect(rows[1].bucket).toBe('belum');
  });

  it('isReceivable menolak sisa 0', () => {
    expect(isReceivable({ status: 'overdue', total_amount: 100, paid_amount: 100 })).toBe(false);
  });
});

describe('summarizeAging', () => {
  it('menjumlah per kelompok dan total telat', () => {
    const rows = buildReceivables(
      [
        inv({ id: 'a', due_date: '2026-11-30' }),
        inv({ id: 'b', due_date: '2026-12-30', total_amount: 500_000 }),
      ],
      { clients, projects },
      '2026-12-06'
    );
    const s = summarizeAging(rows);
    expect(s.total).toBe(1_500_000);
    expect(s.overdueTotal).toBe(1_000_000);
    expect(s.overdueCount).toBe(1);
    expect(s.byBucket['1-30']).toEqual({ total: 1_000_000, count: 1 });
    expect(s.byBucket.belum).toEqual({ total: 500_000, count: 1 });
  });
});

describe('pesan pengingat', () => {
  it('berisi nomor invoice, sisa tagihan, dan keterangan telat', () => {
    const [row] = buildReceivables([inv({ project_id: 'p1', due_date: '2026-12-01' })], { clients, projects }, '2026-12-06');
    const msg = buildReminderMessage(row);
    expect(msg).toContain('Halo Bapak/Ibu Budi');
    expect(msg).toContain('INV-001 untuk Kitchen Set');
    expect(msg).toContain('Rp 1.000.000');
    expect(msg).toContain('sudah lewat 5 hari');
  });

  it('whatsappUrl menyertakan teks yang di-encode', () => {
    expect(whatsappUrl('081234567890', 'Halo & terima kasih')).toBe('https://wa.me/6281234567890?text=Halo%20%26%20terima%20kasih');
    expect(whatsappUrl('021555555', 'x')).toBeNull();
  });
});
