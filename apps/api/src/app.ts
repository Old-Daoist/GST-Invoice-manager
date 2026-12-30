import { Prisma, type PrismaClient } from '@prisma/client';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { calculateInvoice } from './domain/gst.js';
import { decimalToScaled, formatMilli, formatPaise } from './domain/money.js';
import { INDIAN_STATES_AND_UTS } from './domain/states.js';
import { invoiceInputSchema, paymentInputSchema, shopInputSchema } from './domain/validation.js';

type InvoiceWithRelations = Prisma.InvoiceGetPayload<{
  include: { items: true; payments: true };
}>;

function invoiceDto(invoice: InvoiceWithRelations) {
  const paidPaise = invoice.payments.reduce((sum, payment) => sum + payment.amountPaise, 0n);
  const balancePaise = invoice.totalPaise - paidPaise;

  return {
    id: invoice.id,
    number: invoice.number,
    customerName: invoice.customerName,
    customerState: invoice.customerState,
    invoiceDate: invoice.invoiceDate.toISOString().slice(0, 10),
    subtotal: formatPaise(invoice.subtotalPaise),
    total: formatPaise(invoice.totalPaise),
    paid: formatPaise(paidPaise),
    balance: formatPaise(balancePaise),
    status: balancePaise === 0n ? 'Paid' : paidPaise === 0n ? 'Unpaid' : 'Partially Paid',
    shop: {
      name: invoice.shopName,
      address: invoice.shopAddress,
      city: invoice.shopCity,
      state: invoice.shopState,
    },
    items: invoice.items.map((item) => ({
      id: item.id,
      description: item.description,
      unit: item.unit,
      quantity: formatMilli(item.quantityMilli),
      unitPrice: formatPaise(item.unitPricePaise),
      gstRate: item.gstRate,
      taxable: formatPaise(item.taxablePaise),
      cgst: formatPaise(item.cgstPaise),
      sgst: formatPaise(item.sgstPaise),
      igst: formatPaise(item.igstPaise),
      total: formatPaise(item.totalPaise),
    })),
    payments: invoice.payments.map((payment) => ({
      id: payment.id,
      amount: formatPaise(payment.amountPaise),
      paidAt: payment.paidAt.toISOString().slice(0, 10),
    })),
  };
}

function validationError(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

export function createApp(prisma: PrismaClient) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
  }));

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/api/states', (_request, response) => {
    response.json(INDIAN_STATES_AND_UTS);
  });

  app.get('/api/shop', async (_request, response) => {
    const shop = await prisma.shopSettings.findUnique({ where: { id: 1 } });
    response.json(shop ? {
      name: shop.name,
      address: shop.address,
      city: shop.city,
      state: shop.state,
    } : null);
  });

  app.put('/api/shop', async (request, response) => {
    const result = shopInputSchema.safeParse(request.body);
    if (!result.success) {
      response.status(400).json({ error: 'Invalid shop details', details: validationError(result.error) });
      return;
    }

    const shop = await prisma.shopSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...result.data, state: 'Maharashtra' },
      update: { ...result.data, state: 'Maharashtra' },
    });
    response.json({
      name: shop.name,
      address: shop.address,
      city: shop.city,
      state: shop.state,
    });
  });

  app.get('/api/invoices', async (request, response) => {
    const search = typeof request.query.search === 'string' ? request.query.search.trim() : '';
    const sort = typeof request.query.sort === 'string' ? request.query.sort : 'date-desc';
    const sortOrders: Record<string, Prisma.InvoiceOrderByWithRelationInput[]> = {
      'date-asc': [{ invoiceDate: 'asc' }, { id: 'asc' }],
      'date-desc': [{ invoiceDate: 'desc' }, { id: 'desc' }],
      'total-asc': [{ totalPaise: 'asc' }, { id: 'asc' }],
      'total-desc': [{ totalPaise: 'desc' }, { id: 'desc' }],
    };
    const ordering = sortOrders[sort] ?? [{ invoiceDate: 'desc' }, { id: 'desc' }];
    const searchPattern = `%${search.toLowerCase()}%`;
    const matchingInvoiceIds = search
      ? await prisma.$queryRaw<Array<{ id: number }>>(Prisma.sql`
          SELECT "id" FROM "Invoice"
          WHERE LOWER("number") LIKE ${searchPattern}
            OR LOWER("customerName") LIKE ${searchPattern}
        `)
      : undefined;

    const invoices = await prisma.invoice.findMany({
      where: matchingInvoiceIds
        ? { id: { in: matchingInvoiceIds.map((invoice) => invoice.id) } }
        : undefined,
      orderBy: ordering,
      include: { items: true, payments: true },
    });
    response.json(invoices.map(invoiceDto));
  });

  app.post('/api/invoices', async (request, response) => {
    const result = invoiceInputSchema.safeParse(request.body);
    if (!result.success) {
      response.status(400).json({ error: 'Invalid invoice', details: validationError(result.error) });
      return;
    }

    let calculated: ReturnType<typeof calculateInvoice>;
    try {
      calculated = calculateInvoice(result.data.items, result.data.customerState);
    } catch (error) {
      if (error instanceof RangeError) {
        response.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
    const invoice = await prisma.$transaction(async (transaction) => {
      const shop = await transaction.shopSettings.findUnique({ where: { id: 1 } });
      if (!shop) {
        return null;
      }

      const sequence = await transaction.invoiceSequence.upsert({
        where: { id: 1 },
        create: { id: 1, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
      });

      return transaction.invoice.create({
        data: {
          number: `INV-${sequence.lastNumber.toString().padStart(6, '0')}`,
          customerName: result.data.customerName,
          customerState: result.data.customerState,
          invoiceDate: new Date(`${result.data.invoiceDate}T00:00:00.000Z`),
          subtotalPaise: calculated.subtotalPaise,
          totalPaise: calculated.totalPaise,
          shopName: shop.name,
          shopAddress: shop.address,
          shopCity: shop.city,
          shopState: shop.state,
          items: { create: calculated.items },
        },
        include: { items: true, payments: true },
      });
    });

    if (!invoice) {
      response.status(409).json({ error: 'Complete shop setup before creating an invoice' });
      return;
    }
    response.status(201).json(invoiceDto(invoice));
  });

  app.get('/api/invoices/:id', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      response.status(400).json({ error: 'Invalid invoice id' });
      return;
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!invoice) {
      response.status(404).json({ error: 'Invoice not found' });
      return;
    }
    response.json(invoiceDto(invoice));
  });

  app.post('/api/invoices/:id/payments', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      response.status(400).json({ error: 'Invalid invoice id' });
      return;
    }
    const result = paymentInputSchema.safeParse(request.body);
    if (!result.success) {
      response.status(400).json({ error: 'Invalid payment', details: validationError(result.error) });
      return;
    }

    const invoice = await prisma.$transaction(async (transaction) => {
      const current = await transaction.invoice.findUnique({
        where: { id },
        include: { items: true, payments: true },
      });
      if (!current) {
        return { kind: 'missing' as const };
      }

      const amountPaise = decimalToScaled(result.data.amount, 2);
      const paidPaise = current.payments.reduce((sum, payment) => sum + payment.amountPaise, 0n);
      if (amountPaise > current.totalPaise - paidPaise) {
        return { kind: 'overpayment' as const };
      }

      await transaction.payment.create({
        data: {
          invoiceId: id,
          amountPaise,
          paidAt: result.data.paidAt
            ? new Date(`${result.data.paidAt}T00:00:00.000Z`)
            : new Date(),
        },
      });
      const updated = await transaction.invoice.findUniqueOrThrow({
        where: { id },
        include: { items: true, payments: true },
      });
      return { kind: 'created' as const, invoice: updated };
    });

    if (invoice.kind === 'missing') {
      response.status(404).json({ error: 'Invoice not found' });
      return;
    }
    if (invoice.kind === 'overpayment') {
      response.status(400).json({ error: 'Payment cannot exceed the remaining balance' });
      return;
    }
    response.status(201).json(invoiceDto(invoice.invoice));
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      response.status(409).json({ error: 'A record with that value already exists' });
      return;
    }
    console.error(error);
    response.status(500).json({
      error: process.env.NODE_ENV === 'production' || !(error instanceof Error)
        ? 'Internal server error'
        : error.message,
    });
  };
  app.use(errorHandler);

  return app;
}
