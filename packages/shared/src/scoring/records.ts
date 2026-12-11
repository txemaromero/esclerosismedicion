/**
 * Turns a validated raw submission into the fields stored for that test. This is THE function
 * the backend uses to (re)compute scores, so client-sent totals can never reach the database.
 */
import { type TestType } from '../constants.js';
import { CLNT_MANIFEST } from '../data/index.js';
import { type TestSubmissionMap } from '../schemas/submissions.js';
import { type TestRecordBase, type TestRecordMap } from '../types/records.js';
import { scoreClnt } from './clnt.js';
import { scoreCowat } from './cowat.js';
import { scoreJlo } from './jlo.js';
import { scorePasat } from './pasat.js';
import { scoreSdmt } from './sdmt.js';

/** Everything stored for a test except `record_id`, `test_id` and `date` (set by the server). */
export type TestRecordFields<T extends TestType> = Omit<TestRecordMap[T], keyof TestRecordBase>;

type FieldComputers = {
  [K in TestType]: (submission: TestSubmissionMap[K]) => TestRecordFields<K>;
};

export const computeTestRecordFields: FieldComputers = {
  pasat: (submission) => ({
    ...scorePasat(submission),
    stimuli: [...submission.stimuli],
    answers: [...submission.answers],
  }),
  sdmt: (submission) => ({
    ...scoreSdmt(submission),
    symbolNumberMap: submission.symbolNumberMap.map((pair) => ({ ...pair })),
    items: [...submission.items],
    answers: submission.answers.map((answer) => answer.value),
  }),
  clnt: (submission) => scoreClnt(submission.responses, CLNT_MANIFEST.items),
  cowat: (submission) => scoreCowat(submission),
  bvmt: (submission) => ({
    figureIds: [...submission.figureIds],
    grid_image: { ...submission.grid_image },
    result_image: { ...submission.result_image },
    corrected: false,
    correct: null,
    correct_badPlaced: null,
    similar_correctPlaced: null,
    errors: null,
    result: null,
    corrected_by: null,
    corrected_at: null,
  }),
  jlo: (submission) => scoreJlo(submission.items),
};
