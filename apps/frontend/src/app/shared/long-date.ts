import { ES } from '../i18n/es';

const longDate = new Intl.DateTimeFormat(ES.dates.locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** «19 de junio de 2026»: dates written out for patients. */
export function formatLongDate(date: Date): string {
  return longDate.format(date);
}
