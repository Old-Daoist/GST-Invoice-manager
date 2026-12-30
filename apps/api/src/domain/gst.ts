import { decimalToScaled, roundHalfUp } from './money.js';

const MAX_SQLITE_BIGINT = 9223372036854775807n;

export interface InvoiceItemInput {
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  gstRate: 0 | 5 | 18 | 40;
}

export interface CalculatedItem {
  description: string;
  unit: string;
  quantityMilli: number;
  unitPricePaise: bigint;
  gstRate: number;
  taxablePaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  totalPaise: bigint;
}

export function calculateInvoiceItem(
  item: InvoiceItemInput,
  isIntraState: boolean,
): CalculatedItem {
  const quantityMilli = decimalToScaled(item.quantity, 3);
  const unitPricePaise = decimalToScaled(item.unitPrice, 2);
  const taxablePaise = roundHalfUp(quantityMilli * unitPricePaise, 1000n);
  const taxRate = BigInt(item.gstRate);
  const cgstPaise = isIntraState ? roundHalfUp(taxablePaise * taxRate, 200n) : 0n;
  const sgstPaise = isIntraState ? roundHalfUp(taxablePaise * taxRate, 200n) : 0n;
  const igstPaise = isIntraState ? 0n : roundHalfUp(taxablePaise * taxRate, 100n);
  const totalPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise;

  if (taxablePaise > MAX_SQLITE_BIGINT || totalPaise > MAX_SQLITE_BIGINT) {
    throw new RangeError('Invoice amount exceeds the supported storage limit');
  }

  return {
    description: item.description,
    unit: item.unit,
    quantityMilli: Number(quantityMilli),
    unitPricePaise,
    gstRate: item.gstRate,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise,
  };
}

export function calculateInvoice(
  items: InvoiceItemInput[],
  customerState: string,
): { items: CalculatedItem[]; subtotalPaise: bigint; totalPaise: bigint } {
  const isIntraState = customerState === 'Maharashtra';
  const calculatedItems = items.map((item) => calculateInvoiceItem(item, isIntraState));
  const subtotalPaise = calculatedItems.reduce((sum, item) => sum + item.taxablePaise, 0n);
  const totalPaise = calculatedItems.reduce((sum, item) => sum + item.totalPaise, 0n);
  if (subtotalPaise > MAX_SQLITE_BIGINT || totalPaise > MAX_SQLITE_BIGINT) {
    throw new RangeError('Invoice amount exceeds the supported storage limit');
  }

  return {
    items: calculatedItems,
    subtotalPaise,
    totalPaise,
  };
}
