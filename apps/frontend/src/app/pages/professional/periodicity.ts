/**
 * Pure helpers of the periodicity card of the patient record (D-089): the choices offered for
 * each test and the periodicity sent to the server.
 */
import { type TestPeriodicity, type TestType } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';

/** `default`: the hospital's period; otherwise days as text (`ion-select` compares strings). */
export type PeriodChoice = 'default' | `${number}`;

export interface PeriodOption {
  value: PeriodChoice;
  label: string;
}

/** Usual periods, in days; 0 = no limit. */
export const PERIOD_PRESETS: readonly number[] = [0, 30, 90, 180, 365];

const L = ES.patientDetail.periodicity;

/** «Sin límite», «Cada 3 meses (90 días)», «Cada 45 días»… */
export function periodLabel(days: number): string {
  switch (days) {
    case 0:
      return L.noLimit;
    case 30:
      return L.everyMonth;
    case 90:
      return L.everyThreeMonths;
    case 180:
      return L.everySixMonths;
    case 365:
      return L.everyYear;
    default:
      return L.everyDays(days);
  }
}

/**
 * The choices of one test: the hospital's, the usual periods and, if the patient has another
 * (set through the API), that one too.
 */
export function periodOptions(defaultDays: number, current?: number): PeriodOption[] {
  const days =
    current === undefined || PERIOD_PRESETS.includes(current)
      ? PERIOD_PRESETS
      : [...PERIOD_PRESETS, current].sort((a, b) => a - b);
  return [
    { value: 'default', label: L.hospital(periodLabel(defaultDays)) },
    ...days.map((value) => ({ value: `${value}` as PeriodChoice, label: periodLabel(value) })),
  ];
}

/** The selected choice of a test. */
export function periodChoice(periodicity: TestPeriodicity, type: TestType): PeriodChoice {
  const days = periodicity[type];
  return days === undefined ? 'default' : `${days}`;
}

/** The whole periodicity to send after choosing `choice` for `type`. */
export function withPeriod(
  periodicity: TestPeriodicity,
  type: TestType,
  choice: PeriodChoice,
): TestPeriodicity {
  const { [type]: _previous, ...others } = periodicity;
  return choice === 'default' ? others : { ...others, [type]: Number(choice) };
}
