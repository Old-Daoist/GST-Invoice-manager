import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';

const app = createApp(prisma);

beforeEach(async () => {
  await prisma.payment.deleteMany();
  await prisma.invoiceItem.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.invoiceSequence.deleteMany();
  await prisma.shopSettings.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function configureShop(name = 'Corner Shop') {
  await request(app).put('/api/shop').send({
    name,
    address: '12 Market Road',
    city: 'Pune',
  }).expect(200);
}

function invoiceBody(customerName: string, unitPrice = '100.00', unit: 'unit' | 'kg' = 'unit') {
  return {
    customerName,
    customerState: 'Maharashtra',
    invoiceDate: '2026-12-29',
    items: [{
      description: 'Notebook',
      unit,
      quantity: '1',
      unitPrice,
      gstRate: 18,
    }],
  };
}

describe('invoice API', () => {
  it('serves the single shop workspace without account setup', async () => {
    await request(app).get('/api/shop').expect(200).expect(({ body }) => expect(body).toBeNull());
    await request(app).get('/api/invoices').expect(200).expect(({ body }) => expect(body).toEqual([]));
    await configureShop();
    const saved = await request(app).get('/api/shop').expect(200);
    expect(saved.body.name).toBe('Corner Shop');
  });

  it('validates before allocating and creates sequential invoices with shop details', async () => {
    await configureShop();
    await request(app).post('/api/invoices').send({
      ...invoiceBody('Invalid'),
      items: [],
    }).expect(400);

    const first = await request(app).post('/api/invoices').send(invoiceBody('Asha')).expect(201);
    const second = await request(app).post('/api/invoices').send(invoiceBody('Ravi', '100.00', 'kg')).expect(201);

    expect(first.body.number).toBe('INV-000001');
    expect(first.body.shop.name).toBe('Corner Shop');
    expect(first.body.items[0].unit).toBe('unit');
    expect(second.body.number).toBe('INV-000002');
    expect(second.body.items[0].unit).toBe('kg');
  });

  it('does not reuse a committed number after its invoice is deleted', async () => {
    await configureShop();
    const created = await request(app).post('/api/invoices').send(invoiceBody('Asha')).expect(201);
    await prisma.invoice.delete({ where: { id: created.body.id } });

    const next = await request(app).post('/api/invoices').send(invoiceBody('Ravi')).expect(201);
    expect(next.body.number).toBe('INV-000002');
  });

  it('keeps invoice numbers unique across concurrent creates', async () => {
    await configureShop();
    const responses = await Promise.all([
      request(app).post('/api/invoices').send(invoiceBody('Asha')),
      request(app).post('/api/invoices').send(invoiceBody('Ravi')),
    ]);

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect(new Set(responses.map((response) => response.body.number)).size).toBe(2);
  });

  it('records partial and full payments and rejects overpayment', async () => {
    await configureShop();
    const created = await request(app).post('/api/invoices').send(invoiceBody('Asha')).expect(201);
    expect(created.body.total).toBe('118.00');
    expect(created.body.status).toBe('Unpaid');

    await request(app).post(`/api/invoices/${created.body.id}/payments`)
      .send({ amount: '0' }).expect(400);
    await request(app).post(`/api/invoices/${created.body.id}/payments`)
      .send({ amount: '-1.00' }).expect(400);

    const partial = await request(app).post(`/api/invoices/${created.body.id}/payments`)
      .send({ amount: '50.00', paidAt: '2026-12-29' }).expect(201);
    expect(partial.body.status).toBe('Partially Paid');
    expect(partial.body.balance).toBe('68.00');

    await request(app).post(`/api/invoices/${created.body.id}/payments`)
      .send({ amount: '68.01' }).expect(400);
    const paid = await request(app).post(`/api/invoices/${created.body.id}/payments`)
      .send({ amount: '68.00' }).expect(201);
    expect(paid.body.status).toBe('Paid');
    expect(paid.body.balance).toBe('0.00');
  });

  it('searches and sorts invoices by amount', async () => {
    await configureShop();
    await request(app).post('/api/invoices').send(invoiceBody('Asha', '10.00')).expect(201);
    await request(app).post('/api/invoices').send(invoiceBody('Ravi', '100.00')).expect(201);

    const search = await request(app).get('/api/invoices').query({ search: 'asha' }).expect(200);
    expect(search.body).toHaveLength(1);
    expect(search.body[0].customerName).toBe('Asha');

    const sorted = await request(app).get('/api/invoices').query({ sort: 'total-asc' }).expect(200);
    expect(sorted.body.map((invoice: { customerName: string }) => invoice.customerName)).toEqual(['Asha', 'Ravi']);
  });
});
