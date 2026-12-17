import type { SupportedLanguage } from '@pharmacy-erp/shared';

export type DateFormatPreset = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MMM-YYYY';

export function formatDisplayDate(
  input: Date | string,
  lang: SupportedLanguage = 'en',
  preset: DateFormatPreset = 'DD/MM/YYYY',
): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '-';

  const locale = lang === 'ur' ? 'ur-PK' : 'en-PK';
  if (preset === 'YYYY-MM-DD') {
    return date.toISOString().slice(0, 10);
  }
  if (preset === 'DD-MMM-YYYY') {
    return date.toLocaleDateString(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Karachi',
    });
  }
  return date.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  });
}
