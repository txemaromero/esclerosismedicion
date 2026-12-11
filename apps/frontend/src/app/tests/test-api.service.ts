import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  type PatientResultsResponse,
  type SaveTestResponse,
  type TestAvailabilityResponse,
  type TestSessionResponse,
  type TestSubmissionMap,
  type TestType,
} from '@esclerosismedicion/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

/** The patient's own tests: start and store a real test, read the simple results. */
@Injectable({ providedIn: 'root' })
export class TestApiService {
  private readonly http = inject(HttpClient);

  /** A real test starts with a session: the server issues the seed of its stimuli (D-085). */
  startSession(type: TestType): Promise<TestSessionResponse> {
    return firstValueFrom(
      this.http.post<TestSessionResponse>(`${environment.apiUrl}/me/test-sessions`, { type }),
    );
  }

  /** Stores the result of a session; sending it again returns the same result. */
  submit(sessionId: string, submission: TestSubmissionMap[TestType]): Promise<SaveTestResponse> {
    return firstValueFrom(
      this.http.post<SaveTestResponse>(
        `${environment.apiUrl}/me/test-sessions/${sessionId}/result`,
        submission,
      ),
    );
  }

  /** Which real tests can be started now (periodicity, D-086). */
  availability(): Promise<TestAvailabilityResponse> {
    return firstValueFrom(
      this.http.get<TestAvailabilityResponse>(`${environment.apiUrl}/me/test-availability`),
    );
  }

  results(): Promise<PatientResultsResponse> {
    return firstValueFrom(
      this.http.get<PatientResultsResponse>(`${environment.apiUrl}/me/results`),
    );
  }
}
