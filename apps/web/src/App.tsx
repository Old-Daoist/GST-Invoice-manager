import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  api,
  MEASURE_UNITS,
  type Invoice,
  type InvoiceInput,
  type Shop,
} from './lib/api';
import { formatMoney, sumMoney, today } from './lib/format';
import invoiceMark from './assets/invoice-mark.svg';

type Page = 'invoices' | 'new' | 'settings';
type InvoiceItemInput = InvoiceInput['items'][number];
const GST_RATES = [0, 5, 18, 40] as const;

function isGstRate(value: number): value is InvoiceItemInput['gstRate'] {
  return GST_RATES.some((rate) => rate === value);
}

const EMPTY_SHOP: Shop = {
  name: '',
  address: '',
  city: '',
  state: 'Maharashtra',
};

function App() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [states, setStates] = useState<string[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [page, setPage] = useState<Page>('invoices');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('date-desc');
  const [invoiceListRefresh, setInvoiceListRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [initialLoadFailed, setInitialLoadFailed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api<Shop | null>('/api/shop'), api<string[]>('/api/states')])
      .then(([savedShop, availableStates]) => {
        if (!active) return;
        setShop(savedShop);
        setStates(availableStates);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : 'Unable to load the app';
        setError(message);
        setInitialLoadFailed(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!shop) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ sort });
      if (search.trim()) params.set('search', search.trim());
      api<Invoice[]>(`/api/invoices?${params}`)
        .then((result) => {
          if (active) setInvoices(result);
        })
        .catch((cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause.message : 'Unable to load invoices');
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [shop, search, sort, invoiceListRefresh]);

  useEffect(() => {
    if (!shop) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        setInvoiceListRefresh((current) => current + 1);
      }
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [shop]);

  async function saveShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError('');
    try {
      const saved = await api<Shop>('/api/shop', {
        method: 'PUT',
        body: JSON.stringify({
          name: formData.get('name'),
          address: formData.get('address'),
          city: formData.get('city'),
        }),
      });
      setShop(saved);
      setPage('invoices');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save shop details');
    }
  }

  async function createInvoice(input: InvoiceInput) {
    setError('');
    try {
      const created = await api<Invoice>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setActiveInvoice(created);
      setSearch('');
      setInvoiceListRefresh((current) => current + 1);
      setPage('invoices');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create invoice');
      throw cause;
    }
  }

  async function openInvoice(id: number) {
    setError('');
    try {
      setActiveInvoice(await api<Invoice>(`/api/invoices/${id}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open invoice');
    }
  }

  async function addPayment(invoiceId: number, amount: string, paidAt: string) {
    setError('');
    try {
      const updated = await api<Invoice>(`/api/invoices/${invoiceId}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount, paidAt }),
      });
      setActiveInvoice(updated);
      setInvoices((current) => current.map((invoice) => invoice.id === updated.id ? updated : invoice));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record payment');
      throw cause;
    }
  }

  const counts = useMemo(() => ({
    total: invoices.length,
    outstanding: invoices.filter((invoice) => invoice.status !== 'Paid').length,
    paid: invoices.filter((invoice) => invoice.status === 'Paid').length,
  }), [invoices]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading your workspace…</div>;
  }

  if (initialLoadFailed) {
    return (
      <main className="grid min-h-screen place-items-center px-4 py-10">
        <section className="w-full max-w-xl rounded-2xl border border-[#d7d2e6] bg-[#fcfbff] p-6 shadow-[0_12px_40px_rgba(41,37,64,0.1)] sm:p-9">
          <h1 className="font-serif text-2xl font-semibold text-[#2b2742]">Workspace unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{error}</p>
          <button className="button-primary mt-6" onClick={() => window.location.reload()} type="button">Try again</button>
        </section>
      </main>
    );
  }

  if (!shop || page === 'settings') {
    return (
      <ShopSetup
        initialShop={shop ?? EMPTY_SHOP}
        isFirstSetup={!shop}
        error={error}
        onSubmit={saveShop}
        onCancel={shop ? () => setPage('invoices') : undefined}
      />
    );
  }

  return (
    <div className="min-h-screen lg:flex">
      <aside className="flex w-full shrink-0 flex-col border-b border-[#494362] bg-[#292540] text-white lg:fixed lg:inset-y-0 lg:w-[248px] lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-3 px-5 py-5 lg:px-7 lg:py-7">
          <img alt="" className="size-10 shrink-0" src={invoiceMark} />
          <div>
            <p className="text-[17px] font-semibold tracking-tight text-[#f6f3ff]">Invoice Manager</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#c8c3dc]">GST invoicing</p>
          </div>
        </div>
        <div className="mx-5 rounded-xl border border-[#4b4667] bg-[#34304e] px-4 py-3 lg:mx-4">
          <p className="truncate text-sm font-semibold text-[#f6f3ff]">{shop.name}</p>
          <p className="mt-0.5 truncate text-xs text-[#c9c4dd]">{shop.city}, Maharashtra</p>
        </div>
        <nav className="flex flex-wrap gap-2 px-4 py-4 lg:flex-col lg:gap-1">
          <NavButton active={page === 'invoices'} onClick={() => setPage('invoices')}>Invoices</NavButton>
          <NavButton active={page === 'new'} onClick={() => setPage('new')}>Create invoice</NavButton>
          <NavButton active={false} onClick={() => setPage('settings')}>Shop settings</NavButton>
        </nav>
        <div className="hidden px-4 pb-5 lg:mt-auto lg:block">
          <Calculator />
          <p className="mt-4 px-2 text-[11px] leading-5 text-slate-400">Tax calculations are verified and recorded by the server.</p>
        </div>
      </aside>

      <main className={`min-w-0 flex-1 px-4 pb-10 pt-5 sm:px-7 lg:ml-[248px] lg:px-10 lg:pt-9 ${page === 'invoices' ? 'lg:flex lg:h-screen lg:flex-col lg:overflow-hidden' : ''}`}>
        <header className="mb-7 flex shrink-0 flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#8069b1]">
              {page === 'new' ? 'SALES DESK' : 'INVOICE DESK'}
            </p>
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#2b2742] sm:text-[30px]">
              {page === 'new' ? 'Create invoice' : 'Invoices'}
            </h1>
          </div>
        </header>

        {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
        {page === 'new' ? (
          <>
            <InvoiceForm states={states} onSubmit={createInvoice} />
            <div className="mt-6 lg:hidden">
              <Calculator />
            </div>
          </>
        ) : (
          <>
            <div className="mb-6 grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
              <SummaryCard label="Invoices shown" value={String(counts.total)} hint="All matching records" />
              <SummaryCard label="Awaiting payment" value={String(counts.outstanding)} hint="Unpaid or partially paid" />
              <SummaryCard label="Paid in full" value={String(counts.paid)} hint="Settled invoices" />
            </div>
            <div className="grid items-start gap-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,0.85fr)_minmax(360px,1.15fr)] lg:items-stretch">
              <InvoiceList
                invoices={invoices}
                search={search}
                sort={sort}
                selectedId={activeInvoice?.id}
                onSearch={setSearch}
                onSort={setSort}
                onSelect={openInvoice}
              />
              <InvoiceDetails invoice={activeInvoice} onPayment={addPayment} />
            </div>
            <div className="mt-6 lg:hidden">
              <Calculator />
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function NavButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-sm font-medium transition ${
        active ? 'bg-[#e3dbff] text-[#2b2445]' : 'text-[#d0cce3] hover:bg-[#3b3658] hover:text-white'
      }`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function ShopSetup({
  initialShop,
  isFirstSetup,
  error,
  onSubmit,
  onCancel,
}: {
  initialShop: Shop;
  isFirstSetup: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel?: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <section className="w-full max-w-xl rounded-2xl border border-[#d7d2e6] bg-[#fcfbff] p-6 shadow-[0_12px_40px_rgba(41,37,64,0.1)] sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <img alt="" className="size-11 shrink-0" src={invoiceMark} />
          <div>
            <p className="font-semibold text-[#2b2742]">Invoice Manager</p>
            <p className="text-xs text-slate-400">GST invoice manager</p>
          </div>
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#765ca9]">
          {isFirstSetup ? 'First-time setup' : 'Shop profile'}
        </p>
        <h1 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-[#2b2742]">
          {isFirstSetup ? 'Set up your shop' : 'Shop settings'}
        </h1>
        <p className="mb-7 mt-2 text-sm leading-6 text-slate-500">
          These details are saved locally and printed on new invoices.
        </p>
        {error && <ErrorBanner message={error} />}
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="Shop name">
            <input className="input" defaultValue={initialShop.name} name="name" required maxLength={120} />
          </Field>
          <Field label="Street / shop address">
            <input className="input" defaultValue={initialShop.address} name="address" required maxLength={240} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City / district">
              <input className="input" defaultValue={initialShop.city} name="city" required maxLength={120} />
            </Field>
            <Field label="State">
              <input className="input bg-slate-50 text-slate-500" value="Maharashtra" readOnly />
            </Field>
          </div>
          <div className="flex justify-end gap-3 pt-3">
            {onCancel && <button className="button-secondary" onClick={onCancel} type="button">Cancel</button>}
            <button className="button-primary" type="submit">{isFirstSetup ? 'Save shop details' : 'Save changes'}</button>
          </div>
        </form>
      </section>
    </main>
  );
}

function InvoiceForm({
  states,
  onSubmit,
}: {
  states: string[];
  onSubmit: (input: InvoiceInput) => Promise<void>;
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerState, setCustomerState] = useState('Maharashtra');
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [items, setItems] = useState<InvoiceItemInput[]>([
    { description: '', unit: 'unit', quantity: '1', unitPrice: '', gstRate: 18 },
  ]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function updateItem(index: number, field: keyof InvoiceItemInput, value: string) {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      if (field === 'gstRate') {
        const rate = Number(value);
        return isGstRate(rate) ? { ...item, gstRate: rate } : item;
      }
      if (field === 'unit') {
        const unit = MEASURE_UNITS.find((option) => option.value === value);
        return unit ? { ...item, unit: unit.value } : item;
      }
      return { ...item, [field]: value };
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSubmit({ customerName, customerState, invoiceDate, items });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create invoice');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="mx-auto max-w-4xl space-y-5" onSubmit={submit}>
      {error && <ErrorBanner message={error} />}
      <section className="panel p-5 sm:p-7">
        <SectionHeading eyebrow="Customer" title="Who is this invoice for?" />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Field label="Customer name">
            <input className="input" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required maxLength={120} />
          </Field>
          <Field label="Customer state / UT">
            <select className="input" value={customerState} onChange={(event) => setCustomerState(event.target.value)} required>
              {states.map((state) => <option key={state} value={state}>{state}</option>)}
            </select>
          </Field>
          <Field label="Invoice date">
            <input className="input" type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} required />
          </Field>
        </div>
      </section>

      <section className="panel p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionHeading eyebrow="Line items" title="Add products" />
          <button
            className="button-secondary text-xs"
            onClick={() => setItems((current) => [...current, { description: '', unit: 'unit', quantity: '1', unitPrice: '', gstRate: 18 }])}
            type="button"
          >
            + Add item
          </button>
        </div>
        <div className="mt-6 space-y-4">
          {items.map((item, index) => (
            <div className="rounded-xl border border-[#dedaf0] bg-[#f9f7ff] p-4" key={index}>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">Item {String(index + 1).padStart(2, '0')}</p>
                {items.length > 1 && (
                  <button
                    className="text-xs font-medium text-rose-600 hover:text-rose-700"
                    onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    type="button"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
                <Field className="sm:col-span-2 lg:col-span-1" label="Product name / description">
                  <input
                    className="input"
                    placeholder="Product name"
                    value={item.description}
                    onChange={(event) => updateItem(index, 'description', event.target.value)}
                    required
                    maxLength={160}
                  />
                </Field>
                <Field label="Quantity">
                  <input className="input" inputMode="decimal" value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} required />
                  <small className="field-note">Up to 3 decimal places</small>
                </Field>
                <Field label="Unit">
                  <select className="input" value={item.unit} onChange={(event) => updateItem(index, 'unit', event.target.value)}>
                    {MEASURE_UNITS.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                  </select>
                </Field>
                <Field label={`Price per ${item.unit === 'unit' ? 'unit' : item.unit} (₹)`}>
                  <input className="input" inputMode="decimal" value={item.unitPrice} onChange={(event) => updateItem(index, 'unitPrice', event.target.value)} required />
                  <small className="field-note">Up to 2 decimal places</small>
                </Field>
                <Field label="GST rate">
                  <select className="input" value={item.gstRate} onChange={(event) => updateItem(index, 'gstRate', event.target.value)}>
                    {GST_RATES.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                  </select>
                </Field>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-400">
          GST is calculated on the server. Maharashtra sales use CGST + SGST; other states use IGST.
        </p>
      </section>
      <div className="flex justify-end">
        <button className="button-primary min-w-40 justify-center" disabled={saving} type="submit">
          {saving ? 'Creating…' : 'Create invoice'}
        </button>
      </div>
    </form>
  );
}

function InvoiceList({
  invoices,
  search,
  sort,
  selectedId,
  onSearch,
  onSort,
  onSelect,
}: {
  invoices: Invoice[];
  search: string;
  sort: string;
  selectedId?: number;
  onSearch: (value: string) => void;
  onSort: (value: string) => void;
  onSelect: (id: number) => void;
}) {
  return (
    <section className="panel min-w-0 overflow-hidden lg:flex lg:min-h-0 lg:flex-col">
      <div className="shrink-0 border-b border-[#e5e1f0] p-4 sm:p-5">
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search invoices</span>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m16 16 4 4" strokeLinecap="round" />
            </svg>
            <input className="input search-input" placeholder="Search number or customer" value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
          <select className="input w-full sm:w-auto" value={sort} onChange={(event) => onSort(event.target.value)} aria-label="Sort invoices">
            <option value="date-desc">Newest first</option>
            <option value="date-asc">Oldest first</option>
            <option value="total-desc">Highest total</option>
            <option value="total-asc">Lowest total</option>
          </select>
        </div>
      </div>
      {invoices.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-[#ebe7f7] text-xl text-[#765ca9]">↗</div>
          <p className="text-sm font-semibold text-slate-700">{search ? 'No matching invoices' : 'No invoices yet'}</p>
          <p className="mt-1 text-xs text-slate-400">{search ? 'Try another invoice number or customer name.' : 'Create your first invoice to see it here.'}</p>
        </div>
      ) : (
        <div className="divide-y divide-[#e8e4f0] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {invoices.map((invoice) => (
            <button
              className={`flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-[#f8f6fc] sm:px-5 ${
                selectedId === invoice.id ? 'bg-[#f0edfa]' : ''
              }`}
              key={invoice.id}
              onClick={() => onSelect(invoice.id)}
              type="button"
            >
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#ebe7f7] text-xs font-semibold text-[#65558b]">
                {invoice.customerName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold text-slate-800">{invoice.number}</span>
                  <StatusBadge status={invoice.status} />
                </div>
                <p className="mt-1 truncate text-xs text-slate-500">{invoice.customerName} · {invoice.invoiceDate}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold text-slate-800">{formatMoney(invoice.total)}</p>
                <p className="mt-1 text-[11px] text-slate-400">Due {formatMoney(invoice.balance)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function InvoiceDetails({
  invoice,
  onPayment,
}: {
  invoice: Invoice | null;
  onPayment: (invoiceId: number, amount: string, paidAt: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState('');
  const [paidAt, setPaidAt] = useState(today());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setAmount('');
    setError('');
    setActionMessage('');
    setActionError('');
  }, [invoice?.id, invoice?.paid]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    setSaving(true);
    setError('');
    try {
      await onPayment(invoice.id, amount, paidAt);
      setAmount('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record payment');
    } finally {
      setSaving(false);
    }
  }

  if (!invoice) {
    return (
      <section className="panel grid min-h-[360px] place-items-center p-8 text-center">
        <div>
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-[#ebe7f7] text-xl text-[#765ca9]">↖</div>
          <p className="text-sm font-semibold text-slate-700">Invoice details</p>
          <p className="mt-1 text-xs text-slate-400">Select an invoice to view its items and payments.</p>
        </div>
      </section>
    );
  }

  const selectedInvoice = invoice;

  async function downloadPdf() {
    setActionError('');
    setActionMessage('Preparing invoice PDF…');
    try {
      const { createInvoicePdf } = await import('./lib/invoicePdf');
      createInvoicePdf(selectedInvoice).save(`${selectedInvoice.number}.pdf`);
      setActionMessage('Invoice PDF downloaded.');
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not download the invoice PDF');
    }
  }

  async function shareInvoice() {
    setActionError('');
    setActionMessage('Preparing invoice to share…');
    try {
      const { createInvoicePdf, invoiceShareText } = await import('./lib/invoicePdf');
      const text = invoiceShareText(selectedInvoice);
      const file = new File([createInvoicePdf(selectedInvoice).output('blob')], `${selectedInvoice.number}.pdf`, {
        type: 'application/pdf',
      });
      if (typeof navigator.share === 'function') {
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `Invoice ${selectedInvoice.number}`,
            text,
          });
          setActionMessage('Invoice PDF shared.');
        } else {
          await navigator.share({ title: `Invoice ${selectedInvoice.number}`, text });
          setActionMessage('Invoice details shared. Download the PDF to share the complete document.');
        }
        return;
      }

      if (!navigator.clipboard) {
        throw new Error('Sharing is not supported in this browser. Download the PDF to share the invoice.');
      }
      await navigator.clipboard.writeText(text);
      setActionMessage('Invoice summary copied. Download the PDF to share the complete document.');
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        setActionMessage('');
        return;
      }
      setActionError(cause instanceof Error ? cause.message : 'Could not share the invoice');
    }
  }

  return (
    <section className="invoice-details-panel panel min-w-0 overflow-hidden lg:min-h-0 lg:overflow-y-auto">
      <div className="invoice-actions no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e1f0] p-4">
        <p className="text-sm font-semibold text-slate-700">Invoice preview</p>
        <div className="flex flex-wrap gap-2">
          <button className="button-secondary text-xs" onClick={() => window.print()} type="button">Print</button>
          <button className="button-secondary text-xs" onClick={() => void downloadPdf()} type="button">Download PDF</button>
          <button className="button-primary text-xs" onClick={() => void shareInvoice()} type="button">Share</button>
        </div>
      </div>
      {(actionMessage || actionError) && (
        <p className={`no-print px-5 pt-3 text-xs ${actionError ? 'text-rose-600' : 'text-emerald-700'}`} role={actionError ? 'alert' : 'status'} aria-live="polite">
          {actionError || actionMessage}
        </p>
      )}
      <InvoiceDocument invoice={invoice} />
      {invoice.status !== 'Paid' && (
        <form className="no-print border-t border-[#e5e1f0] bg-[#f7f5fc] p-5" onSubmit={submit}>
          <p className="mb-3 text-xs font-semibold text-slate-700">Record a payment</p>
          {error && <p className="mb-3 text-xs text-rose-600">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)">
              <input
                className="input"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                onInvalid={(event) => event.currentTarget.setCustomValidity('Enter a payment amount before saving.')}
                onInput={(event) => event.currentTarget.setCustomValidity('')}
                required
              />
              <small className="field-note">A payment amount is required to record a payment. Unpaid invoices are valid.</small>
            </Field>
            <Field label="Payment date">
              <input className="input" type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} required />
            </Field>
          </div>
          <button className="button-primary mt-4 w-full justify-center" disabled={saving} type="submit">
            {saving ? 'Saving…' : 'Save payment'}
          </button>
        </form>
      )}
    </section>
  );
}

function InvoiceDocument({ invoice }: { invoice: Invoice }) {
  const isInterState = invoice.shop.state !== invoice.customerState;
  const taxes = isInterState
    ? [{ label: 'IGST', amount: sumMoney(invoice.items.map((item) => item.igst)) }]
    : [
        { label: 'CGST', amount: sumMoney(invoice.items.map((item) => item.cgst)) },
        { label: 'SGST', amount: sumMoney(invoice.items.map((item) => item.sgst)) },
      ];

  return (
    <article className="invoice-document p-5 sm:p-7" id="invoice-print">
      <header className="flex flex-wrap justify-between gap-5 border-b border-[#dedaf0] pb-5">
        <div className="min-w-0">
          <p className="text-xl font-semibold tracking-tight text-[#2b2742]">{invoice.shop.name}</p>
          <address className="mt-1 whitespace-pre-line text-xs not-italic leading-5 text-slate-500">
            {invoice.shop.address}<br />{invoice.shop.city}, {invoice.shop.state}
          </address>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#765ca9]">Tax invoice</p>
          <p className="mt-1 text-lg font-semibold text-[#2d2946]">{invoice.number}</p>
          <p className="mt-1 text-xs text-slate-500">Date: {invoice.invoiceDate}</p>
          <div className="mt-2 sm:flex sm:justify-end"><StatusBadge status={invoice.status} /></div>
        </div>
      </header>

      <section className="invoice-print-avoid-break my-5 grid gap-4 rounded-xl border border-[#dedaf0] bg-[#f7f5fc] p-4 text-xs sm:grid-cols-2">
        <div>
          <p className="font-semibold uppercase tracking-[0.1em] text-slate-400">Bill to</p>
          <p className="mt-2 font-semibold text-slate-800">{invoice.customerName}</p>
          <p className="mt-1 text-slate-500">{invoice.customerState}</p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-[0.1em] text-slate-400">Invoice summary</p>
          <p className="mt-2 text-slate-600">Invoice date <span className="float-right font-medium text-slate-700">{invoice.invoiceDate}</span></p>
          <p className="mt-1 text-slate-600">Payment status <span className="float-right font-medium text-slate-700">{invoice.status}</span></p>
        </div>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[550px] text-left text-xs">
          <thead className="border-b border-[#dedaf0] text-[10px] uppercase tracking-[0.1em] text-slate-400">
            <tr>
              <th className="pb-3 pr-2 font-medium">Product / description</th>
              <th className="pb-3 text-right font-medium">Qty</th>
              <th className="pb-3 text-right font-medium">Unit price</th>
              <th className="pb-3 text-right font-medium">Taxable</th>
              <th className="pb-3 text-right font-medium">GST / tax</th>
              <th className="pb-3 pl-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5e1f0]">
            {invoice.items.map((item) => (
              <tr key={item.id}>
                <td className="py-3 pr-2 font-medium text-slate-700">{item.description}</td>
                <td className="py-3 text-right text-slate-500">{item.quantity} {item.unit}</td>
                <td className="py-3 text-right text-slate-500">{formatMoney(item.unitPrice)}</td>
                <td className="py-3 text-right text-slate-500">{formatMoney(item.taxable)}</td>
                <td className="py-3 text-right text-slate-500">
                  <p>{item.gstRate}%</p>
                  {isInterState
                    ? <p>IGST {formatMoney(item.igst)}</p>
                    : <><p>CGST {formatMoney(item.cgst)}</p><p>SGST {formatMoney(item.sgst)}</p></>}
                </td>
                <td className="py-3 pl-2 text-right font-semibold text-slate-700">{formatMoney(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="invoice-print-avoid-break ml-auto mt-5 w-full max-w-sm border-t border-[#dedaf0] pt-4">
        <div className="space-y-2 text-xs">
          <AmountRow label="Taxable value" amount={invoice.subtotal} />
          {taxes.map((tax) => <AmountRow key={tax.label} label={tax.label} amount={tax.amount} />)}
          <AmountRow label="Invoice total" amount={invoice.total} strong />
          <AmountRow label="Paid so far" amount={invoice.paid} />
          <AmountRow label="Balance due" amount={invoice.balance} strong />
        </div>
      </section>

      <section className="invoice-print-avoid-break mt-6 border-t border-[#e5e1f0] pt-4">
        <h3 className="text-xs font-semibold text-slate-700">Payment history</h3>
        {invoice.payments.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No payments recorded.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {invoice.payments.map((payment) => (
              <li className="flex justify-between text-xs" key={payment.id}>
                <span className="text-slate-500">{payment.paidAt}</span>
                <span className="font-medium text-slate-700">{formatMoney(payment.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-8 border-t border-[#e5e1f0] pt-4 text-center text-[11px] text-slate-400">Thank you for your business.</p>
    </article>
  );
}

function Calculator() {
  const [display, setDisplay] = useState('0');
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [replaceDisplay, setReplaceDisplay] = useState(false);
  const [lastEquation, setLastEquation] = useState('');

  function formatNumber(value: number): string {
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 8 }).format(value);
  }

  function append(value: string) {
    setLastEquation('');
    if (replaceDisplay) {
      setDisplay(value === '.' ? '0.' : value);
      setReplaceDisplay(false);
      return;
    }
    setDisplay((current) => {
      if (value === '.' && current.includes('.')) return current;
      return current === '0' && value !== '.' ? value : current + value;
    });
  }

  function calculate(left: number, right: number, operation: string): number | null {
    if (operation === '+') return left + right;
    if (operation === '−') return left - right;
    if (operation === '×') return left * right;
    if (operation === '÷') return right === 0 ? null : left / right;
    return right;
  }

  function chooseOperator(nextOperator: string) {
    const currentValue = Number(display);
    setLastEquation('');
    if (operator && storedValue !== null && !replaceDisplay) {
      const result = calculate(storedValue, currentValue, operator);
      if (result === null) {
        setLastEquation(`${formatNumber(storedValue)} ${operator} ${formatNumber(currentValue)} = Error`);
        setDisplay('Cannot divide by 0');
        setStoredValue(null);
        setOperator(null);
        setReplaceDisplay(true);
        return;
      }
      setStoredValue(result);
      setDisplay(String(Number(result.toPrecision(10))));
    } else {
      setStoredValue(currentValue);
    }
    setOperator(nextOperator);
    setReplaceDisplay(true);
  }

  function equals() {
    if (operator === null || storedValue === null) return;
    const rightValue = Number(display);
    const result = calculate(storedValue, rightValue, operator);
    setLastEquation(
      `${formatNumber(storedValue)} ${operator} ${formatNumber(rightValue)} = ${
        result === null ? 'Error' : formatNumber(result)
      }`,
    );
    setDisplay(result === null ? 'Cannot divide by 0' : String(Number(result.toPrecision(10))));
    setStoredValue(null);
    setOperator(null);
    setReplaceDisplay(true);
  }

  function percent() {
    const currentValue = Number(display);
    if (!Number.isFinite(currentValue)) return;

    const result = storedValue !== null && (operator === '+' || operator === '−')
      ? storedValue * currentValue / 100
      : currentValue / 100;
    if (!Number.isFinite(result)) return;

    setLastEquation(`${formatNumber(currentValue)}% = ${formatNumber(result)}`);
    setDisplay(String(Number(result.toPrecision(10))));
    setReplaceDisplay(true);
  }

  function clear() {
    setDisplay('0');
    setStoredValue(null);
    setOperator(null);
    setReplaceDisplay(false);
    setLastEquation('');
  }

  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '+'];
  return (
    <section className="rounded-xl border border-[#dedaf0] bg-[#fcfbff] p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-700">Quick calculator</p>
        <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400">Basic math</span>
      </div>
      <div className="mb-1 min-h-5 truncate text-right font-mono text-[11px] text-slate-500" aria-live="polite">
        {storedValue !== null && operator
          ? `${formatNumber(storedValue)} ${operator} ${replaceDisplay ? '…' : formatNumber(Number(display))}`
          : lastEquation || 'Your calculation appears here'}
      </div>
      <div className="mb-2 overflow-hidden rounded-lg bg-[#f1eff9] px-3 py-3 text-right font-mono text-lg text-[#302a4b]" aria-live="polite">
        {display}
      </div>
      <div className="mb-1.5 grid grid-cols-2 gap-1.5">
        <button
          aria-label="Clear calculator"
          className="rounded-md bg-[#f5f5f4] py-2 text-sm font-medium text-slate-500 hover:bg-slate-100"
          onClick={clear}
          type="button"
        >
          C
        </button>
        <button
          className="rounded-md bg-[#e9e3fa] py-2 text-sm font-medium text-[#62489e] hover:bg-[#ded6f5]"
          onClick={percent}
          type="button"
        >
          %
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {keys.map((key) => (
          <button
            className={`rounded-md py-2 text-sm font-medium ${key === '0' ? 'col-span-2' : ''} ${
              ['÷', '×', '−', '+'].includes(key)
                ? 'bg-[#e9e3fa] text-[#62489e] hover:bg-[#ded6f5]'
                : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
            key={key}
            onClick={() => ['÷', '×', '−', '+'].includes(key) ? chooseOperator(key) : append(key)}
            type="button"
          >
            {key}
          </button>
        ))}
        <button className="col-span-4 rounded-md bg-[#7051b8] py-2 text-sm font-semibold text-white hover:bg-[#5e429f]" onClick={equals} type="button">=</button>
      </div>
    </section>
  );
}

function SummaryCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <section className="summary-card panel px-5 py-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="text-2xl font-semibold tracking-tight text-[#2d2946]">{value}</p>
        <p className="pb-1 text-[10px] text-slate-400">{hint}</p>
      </div>
    </section>
  );
}

function StatusBadge({ status }: { status: Invoice['status'] }) {
  const color = status === 'Paid'
    ? 'bg-emerald-50 text-emerald-700'
    : status === 'Partially Paid'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-slate-100 text-slate-600';
  return <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${color}`}>{status}</span>;
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8069b1]">{eyebrow}</p>
      <h2 className="mt-1 font-serif text-base font-semibold text-[#302a4b]">{title}</h2>
    </div>
  );
}

function Field({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

function AmountRow({ label, amount, strong = false }: { label: string; amount: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-slate-800' : 'text-slate-500'}`}>
      <span className={strong ? 'font-semibold' : ''}>{label}</span>
      <span className={strong ? 'font-semibold' : 'font-medium'}>{formatMoney(amount)}</span>
    </div>
  );
}

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-4 rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
      <span>{message}</span>
      {onDismiss && <button className="text-rose-500 hover:text-rose-800" onClick={onDismiss} type="button" aria-label="Dismiss error">×</button>}
    </div>
  );
}

export default App;
