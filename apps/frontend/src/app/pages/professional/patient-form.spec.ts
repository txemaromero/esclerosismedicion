import {
  createPatientRequestSchema,
  type PatientListItem,
  updatePatientRequestSchema,
} from '@esclerosismedicion/shared';
import { validateWith } from '../../core/validation';
import { formatCalendarDate } from '../../shared/date-field';
import {
  ageOn,
  buildCreateRequest,
  buildUpdateRequest,
  EDSS_OPTIONS,
  filterPatients,
  formatEdss,
  type PatientFormValue,
} from './patient-form';

const item = (record_id: number, nombre: string, apellidos: string): PatientListItem => ({
  record_id,
  nombre,
  apellidos,
  last_activity: null,
  bvmt_pendiente: false,
  fecha_baja: null,
});

const list = [
  item(3, 'Zoe', 'Ficticia Alba'),
  item(12, 'Ángel', 'Ficticio Benito'),
  item(21, 'María José', 'Ficticia Castro'),
];

const emptyForm: PatientFormValue = {
  nombre: '',
  apellidos: '',
  sexo: '',
  nacimiento: '',
  EDSS: null,
  email: '',
  telefono: '',
  otros_sintomas: '',
};

describe('filterPatients', () => {
  it('returns everything for an empty query, keeping the order', () => {
    expect(filterPatients(list, '  ').map((p) => p.record_id)).toEqual([3, 12, 21]);
  });

  it('matches name and surnames ignoring case and accents', () => {
    expect(filterPatients(list, 'angel').map((p) => p.nombre)).toEqual(['Ángel']);
    expect(filterPatients(list, 'JOSE CASTRO').map((p) => p.nombre)).toEqual(['María José']);
    expect(filterPatients(list, 'ficticia').map((p) => p.record_id)).toEqual([3, 21]);
  });

  it('matches the ID', () => {
    expect(filterPatients(list, '12').map((p) => p.record_id)).toEqual([12]);
    expect(filterPatients(list, '2').map((p) => p.record_id)).toEqual([12, 21]);
  });
});

describe('EDSS options', () => {
  it('go from 0 to 10 in steps of 0.5, shown with a decimal comma', () => {
    expect(EDSS_OPTIONS).toHaveLength(21);
    expect(EDSS_OPTIONS[0]).toBe(0);
    expect(EDSS_OPTIONS.at(-1)).toBe(10);
    expect(EDSS_OPTIONS[7]).toBe(3.5);
    expect(formatEdss(3.5)).toBe('3,5');
    expect(formatEdss(6)).toBe('6');
  });
});

describe('buildCreateRequest', () => {
  it('omits empty optional fields and trims text', () => {
    expect(
      buildCreateRequest({
        ...emptyForm,
        nombre: ' Ana ',
        apellidos: 'Ficticia',
        sexo: 'Mujer',
        nacimiento: '1980-05-17',
        EDSS: 2.5,
        password: 'Temporal#1',
      }),
    ).toEqual({
      nombre: 'Ana',
      apellidos: 'Ficticia',
      sexo: 'Mujer',
      nacimiento: '1980-05-17',
      EDSS: 2.5,
      password: 'Temporal#1',
    });
  });

  it('lets the shared schema report every missing required field', () => {
    const codes = validateWith(
      createPatientRequestSchema,
      buildCreateRequest({ ...emptyForm, password: '' }),
    ).map((issue) => `${issue.path}:${issue.code}`);
    expect(codes).toEqual(
      expect.arrayContaining([
        'nombre:REQUIRED',
        'apellidos:REQUIRED',
        'sexo:SEXO_INVALID',
        'nacimiento:DATE_INVALID',
        'EDSS:EDSS_INVALID',
        'password:PASSWORD_TOO_SHORT',
      ]),
    );
  });
});

describe('buildUpdateRequest', () => {
  it('only includes the fields that were filled in', () => {
    expect(buildUpdateRequest({ ...emptyForm, EDSS: 4, username: '', password: '' })).toEqual({
      EDSS: 4,
    });
    expect(buildUpdateRequest({ ...emptyForm, username: '', password: '' })).toEqual({});
  });

  it('includes a credentials reset when requested', () => {
    const body = buildUpdateRequest({
      ...emptyForm,
      username: ' Nuevo.Usuario ',
      password: 'Reset#123',
    });
    expect(body).toEqual({ username: 'Nuevo.Usuario', password: 'Reset#123' });
    expect(updatePatientRequestSchema.parse(body)).toEqual({
      username: 'nuevo.usuario',
      password: 'Reset#123',
    });
  });

  it('accepts every field at once', () => {
    const body = buildUpdateRequest({
      nombre: 'N',
      apellidos: 'A',
      sexo: 'Otro',
      nacimiento: '1975-01-02',
      EDSS: 6.5,
      email: 'x@example.test',
      telefono: '+34 600 000 000',
      otros_sintomas: 'Notas',
      username: '',
      password: '',
    });
    expect(validateWith(updatePatientRequestSchema, body)).toEqual([]);
    expect(Object.keys(body)).toHaveLength(8);
  });
});

describe('dates', () => {
  it('ageOn counts whole years, before and after the birthday', () => {
    expect(ageOn('1980-05-17T00:00:00.000Z', new Date('2026-05-16T12:00:00Z'))).toBe(45);
    expect(ageOn('1980-05-17T00:00:00.000Z', new Date('2026-05-17T12:00:00Z'))).toBe(46);
  });

  it('formatCalendarDate shows dd/MM/yyyy without time-zone shifts', () => {
    expect(formatCalendarDate('1980-05-17')).toBe('17/05/1980');
    expect(formatCalendarDate('1980-05-17T00:00:00.000Z')).toBe('17/05/1980');
  });
});
