import { ES } from '../../i18n/es';
import { periodChoice, periodLabel, periodOptions, withPeriod } from './periodicity';

const L = ES.patientDetail.periodicity;

describe('periodicity helpers (D-089)', () => {
  it('names the usual periods and any other', () => {
    expect(periodLabel(0)).toBe(L.noLimit);
    expect(periodLabel(90)).toBe(L.everyThreeMonths);
    expect(periodLabel(45)).toBe('Cada 45 días');
  });

  it('offers the hospital period, the usual ones and the current one', () => {
    const options = periodOptions(365);
    expect(options[0]).toEqual({
      value: 'default',
      label: 'Como el hospital: cada año (365 días)',
    });
    expect(options.map((option) => option.value)).toEqual([
      'default',
      '0',
      '30',
      '90',
      '180',
      '365',
    ]);
    expect(periodOptions(0, 45).map((option) => option.value)).toEqual([
      'default',
      '0',
      '30',
      '45',
      '90',
      '180',
      '365',
    ]);
    expect(periodOptions(0)[0]?.label).toBe('Como el hospital: sin límite');
  });

  it('reads and changes the choice of one test, keeping the others', () => {
    const periodicity = { sdmt: 90, jlo: 0 };
    expect(periodChoice(periodicity, 'sdmt')).toBe('90');
    expect(periodChoice(periodicity, 'jlo')).toBe('0');
    expect(periodChoice(periodicity, 'pasat')).toBe('default');
    expect(withPeriod(periodicity, 'pasat', '365')).toEqual({ sdmt: 90, jlo: 0, pasat: 365 });
    expect(withPeriod(periodicity, 'sdmt', 'default')).toEqual({ jlo: 0 });
    expect(periodicity).toEqual({ sdmt: 90, jlo: 0 });
  });
});
