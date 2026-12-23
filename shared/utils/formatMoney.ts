const FRACTION_DIGIT_BASE = 10;

export const formatMoney = (amountMinor: number, currencyCode: string): string => {
  const currency = currencyCode.toUpperCase();
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const { maximumFractionDigits } = formatter.resolvedOptions();
  return formatter.format(amountMinor / FRACTION_DIGIT_BASE ** (maximumFractionDigits ?? 2));
};
