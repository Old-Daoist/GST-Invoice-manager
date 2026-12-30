import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Invoice } from './api';
import { sumMoney } from './format';

type PdfWithLastTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function pdfMoney(value: string): string {
  return `INR ${value}`;
}

function taxBreakdown(invoice: Invoice) {
  if (invoice.shop.state !== invoice.customerState) {
    return [{ label: 'IGST', amount: sumMoney(invoice.items.map((item) => item.igst)) }];
  }
  return [
    { label: 'CGST', amount: sumMoney(invoice.items.map((item) => item.cgst)) },
    { label: 'SGST', amount: sumMoney(invoice.items.map((item) => item.sgst)) },
  ];
}

export function invoiceShareText(invoice: Invoice): string {
  const shopLocation = [invoice.shop.address, invoice.shop.city, invoice.shop.state]
    .filter(Boolean)
    .join(', ');
  return [
    invoice.shop.name,
    shopLocation,
    `Tax invoice ${invoice.number}`,
    `Date: ${invoice.invoiceDate}`,
    `Bill to: ${invoice.customerName} (${invoice.customerState})`,
    `Total: ${pdfMoney(invoice.total)}`,
    `Paid: ${pdfMoney(invoice.paid)}`,
    `Balance due: ${pdfMoney(invoice.balance)}`,
  ].join('\n');
}

export function createInvoicePdf(invoice: Invoice): jsPDF {
  const doc = new jsPDF({ format: 'a4', unit: 'mm' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const right = pageWidth - 14;
  const shopNameLines = doc.splitTextToSize(invoice.shop.name, 96) as string[];
  const shopAddress = [invoice.shop.address, `${invoice.shop.city}, ${invoice.shop.state}`]
    .filter(Boolean)
    .flatMap((line) => doc.splitTextToSize(line, 96) as string[]);
  const headerBottom = Math.max(48, 23 + shopNameLines.length * 7 + shopAddress.length * 4 + 4);

  doc.setProperties({
    title: `Invoice ${invoice.number}`,
    subject: `Tax invoice for ${invoice.customerName}`,
    author: invoice.shop.name,
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(43, 39, 66);
  doc.text(shopNameLines, 14, 23);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(101, 94, 123);
  doc.text(shopAddress, 14, 23 + shopNameLines.length * 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(112, 81, 184);
  doc.text('TAX INVOICE', right, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(48, 43, 68);
  doc.text(`Invoice: ${invoice.number}`, right, 27, { align: 'right' });
  doc.text(`Date: ${invoice.invoiceDate}`, right, 33, { align: 'right' });
  doc.text(`Status: ${invoice.status}`, right, 39, { align: 'right' });
  doc.setDrawColor(220, 215, 234);
  doc.line(14, headerBottom, right, headerBottom);

  const partyTop = headerBottom + 6;
  doc.setFillColor(247, 249, 246);
  doc.roundedRect(14, partyTop, pageWidth - 28, 27, 2, 2, 'F');
  doc.setFontSize(8);
  doc.setTextColor(118, 92, 169);
  doc.text('BILL TO', 20, partyTop + 7);
  doc.text('INVOICE DATE', pageWidth / 2 + 5, partyTop + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(43, 39, 66);
  doc.text(invoice.customerName, 20, partyTop + 14);
  doc.text(invoice.invoiceDate, pageWidth / 2 + 5, partyTop + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(101, 94, 123);
  doc.text(invoice.customerState, 20, partyTop + 20);

  const rows = invoice.items.map((item) => {
    const taxDetails = invoice.shop.state !== invoice.customerState
      ? `IGST ${pdfMoney(item.igst)}`
      : `CGST ${pdfMoney(item.cgst)}\nSGST ${pdfMoney(item.sgst)}`;
    return [
      item.description,
      `${item.quantity} ${item.unit}`,
      `${pdfMoney(item.unitPrice)}/${item.unit}`,
      pdfMoney(item.taxable),
      `${item.gstRate}%\n${taxDetails}`,
      pdfMoney(item.total),
    ];
  });

  autoTable(doc, {
    startY: partyTop + 34,
    margin: { left: 14, right: 14 },
    head: [['Product / description', 'Quantity', 'Unit price', 'Taxable', 'GST / tax', 'Amount']],
    body: rows,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: [48, 43, 68], lineColor: [220, 215, 234], lineWidth: 0.1 },
    headStyles: { fillColor: [112, 81, 184], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  const tableBottom = (doc as PdfWithLastTable).lastAutoTable?.finalY ?? partyTop + 50;
  const totals = [
    ['Taxable value', pdfMoney(invoice.subtotal)],
    ...taxBreakdown(invoice).map((tax) => [tax.label, pdfMoney(tax.amount)]),
    ['Invoice total', pdfMoney(invoice.total)],
    ['Paid so far', pdfMoney(invoice.paid)],
    ['Balance due', pdfMoney(invoice.balance)],
  ];
  autoTable(doc, {
    startY: tableBottom + 6,
    margin: { left: 90, right: 14 },
    body: totals,
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.8, textColor: [101, 94, 123] },
    columnStyles: { 0: { cellWidth: 55 }, 1: { halign: 'right' } },
    didParseCell: (data) => {
      if (data.section === 'body' && [totals.length - 3, totals.length - 1].includes(data.row.index)) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [43, 39, 66];
      }
    },
  });

  const totalsBottom = (doc as PdfWithLastTable).lastAutoTable?.finalY ?? tableBottom + 36;
  if (invoice.payments.length > 0) {
    autoTable(doc, {
      startY: totalsBottom + 6,
      margin: { left: 14, right: 14 },
      head: [['Payment date', 'Amount received']],
      body: invoice.payments.map((payment) => [payment.paidAt, pdfMoney(payment.amount)]),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: [48, 43, 68], lineColor: [220, 215, 234], lineWidth: 0.1 },
      headStyles: { fillColor: [245, 242, 252], textColor: [112, 81, 184], fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'right' } },
    });
  }

  return doc;
}
