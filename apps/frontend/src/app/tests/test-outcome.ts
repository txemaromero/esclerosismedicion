import { type TestMode, type TestSubmissionMap, type TestType } from '@esclerosismedicion/shared';

/** Score shown on the result card. */
export interface DisplayScore {
  score: number | null;
  maxScore: number | null;
  /** BVMT-R: waits for the professional's correction. */
  pending: boolean;
}

/** What a test component emits when the patient finishes. */
export interface TestOutcome<T extends TestType = TestType> {
  type: T;
  mode: TestMode;
  /** Raw data for the server (real tests only; the server recomputes the score). */
  submission: TestSubmissionMap[T] | null;
  /** Score computed locally with the shared algorithms (shown for trials). */
  local: DisplayScore;
  /** BVMT-R images (data URLs) for the result card. */
  images?: { grid: string; drawing: string };
}
