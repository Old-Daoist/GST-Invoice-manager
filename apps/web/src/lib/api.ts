export interface Shop {
  name: string;
  address: string;
  city: string;
  state: 'Maharashtra';
}

export interface InvoiceItem {
  id: number;
  description: string;
  unit: MeasureUnit;
  quantity: string;
  unitPrice: string;
  gstRate: number;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface Payment {
  id: number;
  amount: string;
  paidAt: string;
}

export interface Invoice {
  id: number;
  number: string;
  customerName: string;
  customerState: string;
  invoiceDate: string;
  subtotal: string;
  total: string;
  paid: string;
  balance: string;
  status: 'Unpaid' | 'Partially Paid' | 'Paid';
  shop: Shop;
  items: InvoiceItem[];
  payments: Payment[];
}

export interface InvoiceInput {
  customerName: string;
  customerState: string;
  invoiceDate: string;
  items: Array<{
    description: string;
    unit: MeasureUnit;
    quantity: string;
    unitPrice: string;
    gstRate: 0 | 5 | 18 | 40;
  }>;
}

export type MeasureUnit = 'unit' | 'kg' | 'g' | 'L' | 'mL' | 'box' | 'dozen';

export const MEASURE_UNITS: Array<{ value: MeasureUnit; label: string }> = [
  { value: 'unit', label: 'Unit / each' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'g', label: 'Gram (g)' },
  { value: 'L', label: 'Litre (L)' },
  { value: 'mL', label: 'Millilitre (mL)' },
  { value: 'box', label: 'Box' },
  { value: 'dozen', label: 'Dozen' },
];

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') ?? '';
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers,
  });
  const payload: unknown = await response.json();

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (typeof payload === 'object' && payload !== null && 'error' in payload) {
      message = String(payload.error);
      if ('details' in payload && Array.isArray(payload.details)) {
        const detailMessages = payload.details.flatMap((detail) => {
          if (typeof detail !== 'object' || detail === null ||
            !('message' in detail) || typeof detail.message !== 'string') {
            return [];
          }
          const field = 'field' in detail && typeof detail.field === 'string' ? `${detail.field}: ` : '';
          return [`${field}${detail.message}`];
        });
        if (detailMessages.length) message = detailMessages.join('; ');
      }
    }
    throw new Error(message);
  }
  return payload as T;
}
