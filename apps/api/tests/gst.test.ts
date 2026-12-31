import { describe, expect, it } from 'vitest';
import { calculateInvoice, calculateInvoiceItem } from '../src/domain/gst.js';
import { decimalToScaled, roundHalfUp } from '../src/domain/money.js';
import { normalizeState } from '../src/domain/states.js';
import { invoiceInputSchema } from '../src/domain/validation.js';

describe('GST calculations', () => {
  it('matches the assignment rounding example for intra-state and interstate invoices', () => {
    const items = [
      {
        description: 'Visiting cards',
        unit: 'unit',
        quantity: '3',
        unitPrice: '249.50',
        gstRate: 18 as const,
      },
      {
        description: 'Paper bags',
        unit: 'unit',
        quantity: '10',
        unitPrice: '42.00',
        gstRate: 5 as const,
      },
    ];

    const maharashtra = calculateInvoice(items, 'Maharashtra');
    const karnataka = calculateInvoice(items, 'Karnataka');

    expect(maharashtra.subtotalPaise).toBe(116850n);
    expect(maharashtra.items.reduce((sum, item) => sum + item.cgstPaise, 0n)).toBe(7787n);
    expect(maharashtra.items.reduce((sum, item) => sum + item.sgstPaise, 0n)).toBe(7787n);
    expect(maharashtra.totalPaise).toBe(132424n);
    expect(karnataka.items.reduce((sum, item) => sum + item.igstPaise, 0n)).toBe(15573n);
    expect(karnataka.totalPaise).toBe(132423n);
  });

  it('splits Maharashtra GST into separately rounded CGST and SGST', () => {
    const result = calculateInvoiceItem({
      description: 'Item',
      unit: 'unit',
      quantity: '1',
      unitPrice: '100.00',
      gstRate: 18,
    }, true);

    expect(result.taxablePaise).toBe(10000n);
    expect(result.cgstPaise).toBe(900n);
    expect(result.sgstPaise).toBe(900n);
    expect(result.totalPaise).toBe(11800n);
  });

  it('applies full IGST to an interstate sale', () => {
    const result = calculateInvoiceItem({
      description: 'Item',
      unit: 'unit',
      quantity: '1',
      unitPrice: '100.00',
      gstRate: 18,
    }, false);

    expect(result.cgstPaise).toBe(0n);
    expect(result.sgstPaise).toBe(0n);
    expect(result.igstPaise).toBe(1800n);
    expect(result.totalPaise).toBe(11800n);
  });

  it('rounds taxable value before computing per-item tax', () => {
    const result = calculateInvoiceItem({
      description: 'Rounding item',
      unit: 'kg',
      quantity: '1.005',
      unitPrice: '1.00',
      gstRate: 18,
    }, true);

    expect(result.taxablePaise).toBe(101n);
    expect(result.cgstPaise).toBe(9n);
    expect(result.sgstPaise).toBe(9n);
    expect(result.totalPaise).toBe(119n);
  });

  it('uses half-up rounding for exact ties', () => {
    expect(roundHalfUp(5n, 2n)).toBe(3n);
    expect(decimalToScaled('2.5', 2)).toBe(250n);
  });
});

describe('state and invoice validation', () => {
  it('normalizes state names and common aliases', () => {
    expect(normalizeState('  mH ')).toBe('Maharashtra');
    expect(normalizeState('KARNATAKA')).toBe('Karnataka');
    expect(normalizeState('not a state')).toBeUndefined();
  });

  it('rejects invalid quantities, prices, rates, and empty item lists', () => {
    const base = {
      customerName: 'Customer',
      customerState: 'Maharashtra',
      invoiceDate: '2026-12-29',
      items: [{
        description: 'Item',
        quantity: '1',
        unitPrice: '10.00',
        gstRate: 18,
      }],
    };

    expect(invoiceInputSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(invoiceInputSchema.safeParse({
      ...base,
      items: [{ ...base.items[0], quantity: '0' }],
    }).success).toBe(false);
    expect(invoiceInputSchema.safeParse({
      ...base,
      items: [{ ...base.items[0], quantity: '1.0001' }],
    }).success).toBe(false);
    expect(invoiceInputSchema.safeParse({
      ...base,
      items: [{ ...base.items[0], unitPrice: '0' }],
    }).success).toBe(false);
    expect(invoiceInputSchema.safeParse({
      ...base,
      items: [{ ...base.items[0], gstRate: 12 }],
    }).success).toBe(false);
    expect(invoiceInputSchema.safeParse({
      ...base,
      items: [{ ...base.items[0], quantity: '2147483.648' }],
    }).success).toBe(false);
  });
});
