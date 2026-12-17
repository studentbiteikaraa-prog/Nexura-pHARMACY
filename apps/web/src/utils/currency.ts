import { CURRENCY_CONFIG, type SupportedLanguage } from '@pharmacy-erp/shared';

export function formatPKR(amount: number, lang: SupportedLanguage = 'en'): string {
  const formatted = amount.toLocaleString(CURRENCY_CONFIG.locale, {
    minimumFractionDigits: CURRENCY_CONFIG.decimalPlaces,
    maximumFractionDigits: CURRENCY_CONFIG.decimalPlaces,
  });
  return lang === 'ur' ? `روپے ${formatted}` : `${CURRENCY_CONFIG.symbol} ${formatted}`;
}

export function formatNumber(value: number, lang: SupportedLanguage = 'en'): string {
  return value.toLocaleString(lang === 'ur' ? 'ur-PK' : 'en-PK');
}
