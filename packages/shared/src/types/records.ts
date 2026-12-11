/**
 * Shape of the stored test documents as the API returns them (dates as ISO 8601 strings).
 * Field names follow the original data model (original design, tables 4–9) plus the traceability fields
 * added by this project.
 */
import { type TestType } from '../constants.js';
import { type ClntScore } from '../scoring/clnt.js';
import { type CowatScore } from '../scoring/cowat.js';
import { type JloScore } from '../scoring/jlo.js';
import { type PasatScore } from '../scoring/pasat.js';
import { type SdmtScore, type SymbolNumberPair } from '../scoring/sdmt.js';

export interface TestRecordBase {
  record_id: number;
  /** Sequential per patient and test type, starting at 1. */
  test_id: number;
  /** ISO 8601. */
  date: string;
}

export type PasatRecord = TestRecordBase &
  PasatScore & {
    stimuli: number[];
    answers: (number | null)[];
  };

export type SdmtRecord = TestRecordBase &
  SdmtScore & {
    symbolNumberMap: SymbolNumberPair[];
    items: string[];
    answers: number[];
  };

export type ClntRecord = TestRecordBase & ClntScore;

export type CowatRecord = TestRecordBase & CowatScore;

export interface JpegImage {
  contentType: 'image/jpeg';
  /** Base64 without the `data:` prefix. */
  data: string;
}

export interface BvmtRecord extends TestRecordBase {
  /** Figure ids in grid order (row by row). */
  figureIds: string[];
  grid_image: JpegImage;
  result_image: JpegImage;
  corrected: boolean;
  /** The correction fields stay `null` until the professional corrects the test. */
  correct: number | null;
  correct_badPlaced: number | null;
  similar_correctPlaced: number | null;
  errors: number | null;
  result: number | null;
  corrected_by: number | null;
  corrected_at: string | null;
}

export type JloRecord = TestRecordBase & JloScore;

export interface TestRecordMap {
  pasat: PasatRecord;
  sdmt: SdmtRecord;
  clnt: ClntRecord;
  cowat: CowatRecord;
  bvmt: BvmtRecord;
  jlo: JloRecord;
}

export type TestRecord<T extends TestType = TestType> = TestRecordMap[T];

/** A record tagged with its type, so a `switch` on `type` narrows `record`. */
export type TypedTestRecord = {
  [K in TestType]: { type: K; record: TestRecordMap[K] };
}[TestType];
