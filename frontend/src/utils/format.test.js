import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDateTime, formatNumber, formatShortDate } from './format';

describe('format helpers', () => {
  it('formats currency values and tolerates invalid input', () => {
    expect(formatCurrency(1234.5)).toBe('$1,234.50');
    expect(formatCurrency('60')).toBe('$60.00');
    expect(formatCurrency(undefined)).toBe('$0.00');
  });

  it('formats numbers with thousands separators', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber('not-a-number')).toBe('0');
  });

  it('treats zone-less backend timestamps as UTC', () => {
    const formatted = formatDateTime('2026-12-16T12:00:00');
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/Dec/);
    expect(formatDateTime(null)).toBe('—');
  });

  it('formats short chart dates', () => {
    expect(formatShortDate('2026-12-16T00:00:00Z')).toBe('Dec 16');
  });
});
