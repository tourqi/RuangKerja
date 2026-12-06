import { describe, expect, it } from 'vitest';
import {
  sumPayments,
  determineInvoiceStatus,
  isPastDue,
  validatePaymentAmount,
  parseInvoiceSequence,
  formatInvoiceNumber,
  isManualInvoiceStatus,
  isActiveInvoice,
  activeInvoices,
  canDeleteInvoice,
  canCancelInvoice,
} from './invoiceCalculations';

describe('sumPayments', () => {
  it('sums payment amounts', () => {
    expect(sumPayments([{ amount: 100000 }, { amount: 50000 }])).toBe(150000);
  });

  it('returns 0 for no payments', () => {
    expect(sumPayments([])).toBe(0);
  });
});

describe('determineInvoiceStatus', () => {
  const now = new Date(2026, 6, 15, 10, 0, 0); // 15 Juli 2026, waktu lokal

  it('is paid when totalPaid covers totalAmount exactly', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 1000000, totalAmount: 1000000, dueDate: null, now })
    ).toBe('paid');
  });

  it('is paid when totalPaid exceeds totalAmount (overpayment)', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 1200000, totalAmount: 1000000, dueDate: null, now })
    ).toBe('paid');
  });

  it('is paid when the shortfall is only rounding (< Rp1)', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 999999.5, totalAmount: 1000000, dueDate: null, now })
    ).toBe('paid');
  });

  it('paid wins over a past due date', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 1000000, totalAmount: 1000000, dueDate: '2026-01-01', now })
    ).toBe('paid');
  });

  it('is not paid when totalAmount is 0 even if totalPaid is 0 (avoids false "paid" on empty invoice)', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 0, dueDate: null, currentStatus: 'draft', now })
    ).toBe('draft');
  });

  it('is partial when some but not all has been paid', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 400000, totalAmount: 1000000, dueDate: null, now })
    ).toBe('partial');
  });

  it('is overdue when partially paid and the due date has passed', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 400000, totalAmount: 1000000, dueDate: '2026-01-01', now })
    ).toBe('overdue');
  });

  it('is overdue when nothing paid and due date has passed', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: new Date(2026, 0, 1), now })
    ).toBe('overdue');
  });

  it('is not overdue on the due date itself', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: '2026-07-15', currentStatus: 'sent', now })
    ).toBe('sent');
  });

  it('is not overdue when nothing paid but due date is in the future', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: '2026-12-01', currentStatus: 'sent', now })
    ).toBe('sent');
  });

  it('falls back to draft when nothing paid, no due date, and current status is draft', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: null, currentStatus: 'draft', now })
    ).toBe('draft');
  });

  it('preserves sent status when nothing paid, no due date, and current status is sent', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: null, currentStatus: 'sent', now })
    ).toBe('sent');
  });

  it('goes back to sent (not draft) when the only payment of a partial invoice is deleted', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: null, currentStatus: 'partial', now })
    ).toBe('sent');
  });

  it('goes back to sent when an overdue invoice gets a later due date', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: '2026-12-01', currentStatus: 'overdue', now })
    ).toBe('sent');
  });
});

describe('isPastDue', () => {
  const now = new Date(2026, 6, 15, 23, 30, 0);
  it('is false with no due date', () => expect(isPastDue(null, now)).toBe(false));
  it('is false on the due date', () => expect(isPastDue('2026-07-15', now)).toBe(false));
  it('is true the day after', () => expect(isPastDue('2026-07-14', now)).toBe(true));
});

describe('validatePaymentAmount', () => {
  it('accepts a payment within the outstanding amount', () => {
    expect(validatePaymentAmount({ amount: 400000, totalAmount: 1000000, totalPaid: 0 })).toBeNull();
  });

  it('accepts paying off exactly the remaining amount', () => {
    expect(validatePaymentAmount({ amount: 600000, totalAmount: 1000000, totalPaid: 400000 })).toBeNull();
  });

  it('rejects zero, negative, and non-numeric amounts', () => {
    expect(validatePaymentAmount({ amount: 0, totalAmount: 1000000, totalPaid: 0 })).toMatch(/lebih dari 0/);
    expect(validatePaymentAmount({ amount: -5, totalAmount: 1000000, totalPaid: 0 })).toMatch(/lebih dari 0/);
    expect(validatePaymentAmount({ amount: NaN, totalAmount: 1000000, totalPaid: 0 })).toMatch(/lebih dari 0/);
  });

  it('rejects a payment larger than the outstanding amount', () => {
    expect(validatePaymentAmount({ amount: 700000, totalAmount: 1000000, totalPaid: 400000 })).toMatch(/melebihi sisa tagihan/);
  });

  it('rejects any payment on an invoice that is already paid off', () => {
    expect(validatePaymentAmount({ amount: 1, totalAmount: 1000000, totalPaid: 1000000 })).toMatch(/sudah lunas/);
  });
});

describe('invoice numbering', () => {
  const prefix = 'INV-202612-';

  it('parses the sequence numerically, beyond 999', () => {
    expect(parseInvoiceSequence('INV-202612-007', prefix)).toBe(7);
    expect(parseInvoiceSequence('INV-202612-1004', prefix)).toBe(1004);
  });

  it('ignores numbers from another month or malformed ones', () => {
    expect(parseInvoiceSequence('INV-202611-050', prefix)).toBe(0);
    expect(parseInvoiceSequence('INV-202612-abc', prefix)).toBe(0);
  });

  it('pads to at least 3 digits', () => {
    expect(formatInvoiceNumber(prefix, 5)).toBe('INV-202612-005');
    expect(formatInvoiceNumber(prefix, 1000)).toBe('INV-202612-1000');
  });
});

describe('isManualInvoiceStatus', () => {
  it('only allows draft and sent to be set by hand', () => {
    expect(isManualInvoiceStatus('draft')).toBe(true);
    expect(isManualInvoiceStatus('sent')).toBe(true);
    expect(isManualInvoiceStatus('partial')).toBe(false);
    expect(isManualInvoiceStatus('paid')).toBe(false);
    expect(isManualInvoiceStatus('overdue')).toBe(false);
  });
});

describe('invoice cancellation rules', () => {
  const now = new Date(2026, 6, 15);

  it('keeps cancelled as final, regardless of payments or due date', () => {
    expect(
      determineInvoiceStatus({ totalPaid: 0, totalAmount: 1000000, dueDate: '2026-01-01', currentStatus: 'cancelled', now })
    ).toBe('cancelled');
  });

  it('excludes cancelled invoices from active lists', () => {
    const list = [
      { id: 'a', status: 'sent' as const },
      { id: 'b', status: 'cancelled' as const },
      { id: 'c', status: 'paid' as const },
    ];
    expect(activeInvoices(list).map((i) => i.id)).toEqual(['a', 'c']);
    expect(isActiveInvoice({ status: 'cancelled' })).toBe(false);
  });

  it('allows deleting only unpaid drafts', () => {
    expect(canDeleteInvoice({ status: 'draft', paid_amount: 0 })).toBe(true);
    expect(canDeleteInvoice({ status: 'sent', paid_amount: 0 })).toBe(false);
    expect(canDeleteInvoice({ status: 'overdue', paid_amount: 0 })).toBe(false);
    expect(canDeleteInvoice({ status: 'cancelled', paid_amount: 0 })).toBe(false);
  });

  it('allows cancelling any not-yet-cancelled invoice without payments', () => {
    expect(canCancelInvoice({ status: 'draft', paid_amount: 0 })).toBe(true);
    expect(canCancelInvoice({ status: 'overdue', paid_amount: 0 })).toBe(true);
    expect(canCancelInvoice({ status: 'partial', paid_amount: 500000 })).toBe(false);
    expect(canCancelInvoice({ status: 'cancelled', paid_amount: 0 })).toBe(false);
  });

  it('never offers cancelled as a manual status', () => {
    expect(isManualInvoiceStatus('cancelled')).toBe(false);
  });
});
