import { z } from 'zod';
import { decimalToScaled } from './money.js';
import { normalizeState } from './states.js';

const quantitySchema = z.string()
  .trim()
  .regex(/^\d+(?:\.\d{1,3})?$/, 'Use a positive quantity with at most 3 decimal places')
  .refine((value) => decimalToScaled(value, 3) > 0n, 'Quantity must be greater than zero')
  .refine((value) => decimalToScaled(value, 3) <= 2147483647n, 'Quantity exceeds the supported limit');

const priceSchema = z.string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, 'Use a price with at most 2 decimal places')
  .refine((value) => decimalToScaled(value, 2) > 0n, 'Price must be greater than zero')
  .refine((value) => decimalToScaled(value, 2) <= 9223372036854775807n, 'Price exceeds the supported limit');

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid YYYY-MM-DD date')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a valid calendar date');

const stateSchema = z.string()
  .trim()
  .refine((value) => normalizeState(value) !== undefined, 'Select a valid Indian state or union territory')
  .transform((value) => normalizeState(value)!);

export const shopInputSchema = z.object({
  name: z.string().trim().min(1, 'Shop name is required').max(120),
  address: z.string().trim().min(1, 'Shop address is required').max(240),
  city: z.string().trim().min(1, 'City or district is required').max(120),
});

export const invoiceInputSchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required').max(120),
  customerState: stateSchema,
  invoiceDate: dateSchema,
  items: z.array(z.object({
    description: z.string().trim().min(1, 'Product name / description is required').max(160),
    unit: z.enum(['unit', 'kg', 'g', 'L', 'mL', 'box', 'dozen']).default('unit'),
    quantity: quantitySchema,
    unitPrice: priceSchema,
    gstRate: z.union([z.literal(0), z.literal(5), z.literal(18), z.literal(40)]),
  })).min(1, 'Add at least one invoice item').max(100),
});

export const paymentInputSchema = z.object({
  amount: priceSchema,
  paidAt: dateSchema.optional(),
});
