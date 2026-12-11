import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PatientsService } from './patients.service';

describe('PatientsService', () => {
  let service: PatientsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PatientsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lists with the chosen order', async () => {
    const result = service.list('activity');
    const req = http.expectOne((r) => r.url === '/api/patients');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('sort')).toBe('activity');
    req.flush([]);
    await expect(result).resolves.toEqual([]);
  });

  it('creates, reads, updates and summarises one patient', async () => {
    const created = service.create({
      nombre: 'A',
      apellidos: 'B',
      sexo: 'Mujer',
      nacimiento: '1980-01-01',
      EDSS: 1,
      password: 'Temporal#1',
    });
    const post = http.expectOne({ method: 'POST', url: '/api/patients' });
    expect(post.request.body).toMatchObject({ nombre: 'A' });
    post.flush({ credentials: { username: '9', password: 'Temporal#1' } });
    await expect(created).resolves.toMatchObject({ credentials: { username: '9' } });

    void service.get(7);
    http.expectOne({ method: 'GET', url: '/api/patients/7' }).flush({});
    void service.update(7, { EDSS: 2 });
    const put = http.expectOne({ method: 'PUT', url: '/api/patients/7' });
    expect(put.request.body).toEqual({ EDSS: 2 });
    put.flush({});
    void service.summary(7);
    http.expectOne({ method: 'GET', url: '/api/patients/7/summary' }).flush({});
  });

  it('lists the tests of one type and corrects a BVMT-R', async () => {
    const tests = service.tests(7, 'jlo');
    http.expectOne({ method: 'GET', url: '/api/patients/7/tests/jlo' }).flush([]);
    await expect(tests).resolves.toEqual([]);

    const correction = { correct: 3, correct_badPlaced: 1, similar_correctPlaced: 1, errors: 1 };
    const corrected = service.correctBvmt(7, 2, correction);
    const post = http.expectOne({ method: 'POST', url: '/api/patients/7/tests/bvmt/2/correct' });
    expect(post.request.body).toEqual(correction);
    post.flush({ test_id: 2, corrected: true, result: 8 });
    await expect(corrected).resolves.toMatchObject({ corrected: true, result: 8 });
  });
});
