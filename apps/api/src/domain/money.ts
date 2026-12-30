export function decimalToScaled(value: string, scale: number): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10n ** BigInt(scale) +
    BigInt((fraction + '0'.repeat(scale)).slice(0, scale));
}

export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}

export function formatPaise(value: bigint): string {
  const rupees = value / 100n;
  const paise = (value % 100n).toString().padStart(2, '0');
  return `${rupees}.${paise}`;
}

export function formatMilli(value: number): string {
  const whole = Math.floor(value / 1000);
  const fractional = (value % 1000).toString().padStart(3, '0').replace(/0+$/, '');
  return fractional ? `${whole}.${fractional}` : whole.toString();
}
