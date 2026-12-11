import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  type BvmtCorrectionRequest,
  type BvmtRecord,
  type CreatePatientRequest,
  type CreatePatientResponse,
  type PatientDto,
  type PatientExport,
  type PatientListItem,
  type PatientSort,
  type PatientStatus,
  type PatientSummaryResponse,
  type TestRecordMap,
  type TestType,
  type UpdatePatientRequest,
} from '@esclerosismedicion/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Professional's patient management (`/api/patients`). The server scopes everything. */
@Injectable({ providedIn: 'root' })
export class PatientsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/patients`;

  list(sort: PatientSort, status: PatientStatus = 'active'): Promise<PatientListItem[]> {
    const params = new HttpParams().set('sort', sort).set('status', status);
    return firstValueFrom(this.http.get<PatientListItem[]>(this.base, { params }));
  }

  create(body: CreatePatientRequest): Promise<CreatePatientResponse> {
    return firstValueFrom(this.http.post<CreatePatientResponse>(this.base, body));
  }

  get(recordId: number): Promise<PatientDto> {
    return firstValueFrom(this.http.get<PatientDto>(`${this.base}/${recordId}`));
  }

  update(recordId: number, body: UpdatePatientRequest): Promise<PatientDto> {
    return firstValueFrom(this.http.put<PatientDto>(`${this.base}/${recordId}`, body));
  }

  summary(recordId: number): Promise<PatientSummaryResponse> {
    return firstValueFrom(
      this.http.get<PatientSummaryResponse>(`${this.base}/${recordId}/summary`),
    );
  }

  /** Every test of one type, ordered by `test_id`. */
  tests<T extends TestType>(recordId: number, type: T): Promise<TestRecordMap[T][]> {
    return firstValueFrom(
      this.http.get<TestRecordMap[T][]>(`${this.base}/${recordId}/tests/${type}`),
    );
  }

  /** Manual BVMT-R correction; the server computes the result and returns the updated test. */
  correctBvmt(recordId: number, testId: number, body: BvmtCorrectionRequest): Promise<BvmtRecord> {
    return firstValueFrom(
      this.http.post<BvmtRecord>(`${this.base}/${recordId}/tests/bvmt/${testId}/correct`, body),
    );
  }

  /** Discharge from follow-up (D-088): no more logins; the data stays. */
  deactivate(recordId: number): Promise<PatientDto> {
    return firstValueFrom(this.http.post<PatientDto>(`${this.base}/${recordId}/deactivate`, {}));
  }

  /** Back to follow-up, with the same credentials. */
  reactivate(recordId: number): Promise<PatientDto> {
    return firstValueFrom(this.http.post<PatientDto>(`${this.base}/${recordId}/reactivate`, {}));
  }

  /** Everything stored about the patient, for the rights of access and portability (D-084). */
  exportData(recordId: number): Promise<PatientExport> {
    return firstValueFrom(this.http.get<PatientExport>(`${this.base}/${recordId}/export`));
  }
}
