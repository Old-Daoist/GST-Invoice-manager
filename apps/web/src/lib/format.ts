export function formatMoney(value: string): string {
  const [whole, fraction = '00'] = value.split('.');
  const formattedRupees = new Intl.NumberFormat('en-IN').format(BigInt(whole || '0'));
  return `₹${formattedRupees}.${fraction.padEnd(2, '0')}`;
}

export function sumMoney(values: readonly string[]): string {
  const totalPaise = values.reduce((total, value) => {
    const [whole, fraction = ''] = value.split('.');
    return total + BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  }, 0n);
  return `${totalPaise / 100n}.${String(totalPaise % 100n).padStart(2, '0')}`;
}

export function today(): string {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}
