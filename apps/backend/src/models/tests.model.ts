/**
 * The six test collections (original design, tables 4–9) plus traceability fields.
 * Raw-data fields (`stimuli`, `answers`, `items`…) default to `undefined` so documents imported
 * from the original prototype, which never stored them, stay valid.
 */
import { TEST_TYPES, type TestType } from '@esclerosismedicion/shared';
import { model, type Model, Schema, type SchemaDefinition, type Types } from 'mongoose';

export interface TestDocBase {
  record_id: number;
  test_id: number;
  date: Date;
}

/** Test documents are handled generically; their exact shape is checked by the shared types. */
export type AnyTestDoc = TestDocBase & Record<string, unknown>;

const optionalArray = <T>(type: T) => ({ type: [type], default: undefined });

function testSchema(definition: SchemaDefinition, collection: string): Schema {
  const schema = new Schema(
    {
      record_id: { type: Number, required: true, index: true },
      test_id: { type: Number, required: true, min: 1 },
      date: { type: Date, required: true },
      ...definition,
    },
    {
      collection,
      timestamps: true,
      versionKey: false,
      strict: 'throw',
      // `errors` (CLNT-II, BVMT-R) is a field of the original data model. Documents are read
      // lean, so Mongoose's own `doc.errors` is never relied upon.
      suppressReservedKeysWarning: true,
    },
  );
  schema.index({ record_id: 1, test_id: 1 }, { unique: true });
  return schema;
}

const image = {
  type: new Schema(
    { data: { type: Buffer, required: true }, contentType: { type: String, required: true } },
    { _id: false },
  ),
  required: true,
};

const pasatSchema = testSchema(
  {
    total_result: { type: Number, required: true },
    times: [String],
    result_increment: [Number],
    sums_1min: Number,
    sums_2min: Number,
    sums_3min: Number,
    total_no_responses: Number,
    no_responses_1min: Number,
    no_responses_2min: Number,
    no_responses_3min: Number,
    total_mistakes: Number,
    mistakes_1min: Number,
    mistakes_2min: Number,
    mistakes_3min: Number,
    stimuli: optionalArray(Number),
    answers: optionalArray(Number),
  },
  'pasats',
);

const sdmtSchema = testSchema(
  {
    total_result: { type: Number, required: true },
    total_mistakes: Number,
    times: [String],
    result_increment: [Number],
    symbolNumberMap: [new Schema({ symbol: String, number: Number }, { _id: false })],
    symbol_mistakes: [
      new Schema(
        { symbol: String, expected: Number, entered: Number, confusedWith: String },
        { _id: false },
      ),
    ],
    items: optionalArray(String),
    answers: optionalArray(Number),
  },
  'sdmts',
);

const clntSchema = testSchema(
  {
    total_result: { type: Number, required: true },
    responses_les_5s: Number,
    responses_les_20s: Number,
    indications: Number,
    errors: Number,
    responses: [
      new Schema(
        {
          imageId: String,
          category: String,
          question: String,
          correctAnswer: String,
          acceptedAnswers: [String],
          patientAnswer: String,
          seconds: Number,
          type: { type: String, enum: ['lt5', '5to20', 'indication', 'incorrect'] },
        },
        { _id: false },
      ),
    ],
  },
  'clnts',
);

const cowatSchema = testSchema(
  {
    responses: {
      animales: [String],
      palabrasP: [String],
      palabrasPsinE: [String],
    },
    animales: [String],
    animalesCount: Number,
    palabrasP: [String],
    palabrasPCount: Number,
    palabrasPsinE: [String],
    palabrasPsinECount: Number,
    categoryOrder: optionalArray(String),
  },
  'cowats',
);

const bvmtSchema = testSchema(
  {
    grid_image: image,
    result_image: image,
    figureIds: optionalArray(String),
    corrected: { type: Boolean, required: true, default: false, index: true },
    correct: { type: Number, default: null },
    correct_badPlaced: { type: Number, default: null },
    similar_correctPlaced: { type: Number, default: null },
    errors: { type: Number, default: null },
    result: { type: Number, default: null },
    corrected_by: { type: Number, default: null },
    corrected_at: { type: Date, default: null },
  },
  'bvmts',
);

const jloSchema = testSchema(
  {
    result: { type: Number, required: true },
    totalSelectedLines: { type: [[Number]], default: [] },
    totalCorrectLines: { type: [[Number]], default: [] },
    fully_correct_items: { type: Number, default: undefined },
  },
  'jlos',
);

const asTestModel = (name: string, schema: Schema): Model<AnyTestDoc> =>
  model(name, schema) as unknown as Model<AnyTestDoc>;

export const TEST_MODELS: Record<TestType, Model<AnyTestDoc>> = {
  pasat: asTestModel('Pasat', pasatSchema),
  sdmt: asTestModel('Sdmt', sdmtSchema),
  clnt: asTestModel('Clnt', clntSchema),
  cowat: asTestModel('Cowat', cowatSchema),
  bvmt: asTestModel('Bvmt', bvmtSchema),
  jlo: asTestModel('Jlo', jloSchema),
};

export const Bvmt = TEST_MODELS.bvmt;

/**
 * `test_sessions` (D-085): one per real test started. Its seed fixes the stimuli the patient
 * sees, and the server checks the result against it; each session saves one test at most.
 * MongoDB deletes it once `expiresAt` passes.
 */
export interface TestSessionDoc {
  _id: Types.ObjectId;
  record_id: number;
  type: TestType;
  /** 32-bit seed of the stimuli (`realStimuliFor` in shared). */
  seed: number;
  expiresAt: Date;
  /** Set while its result is being saved, and for good once saved. */
  usedAt: Date | null;
  /** The test it saved: asking again returns that same result. */
  test_id: number | null;
  createdAt?: Date;
}

const testSessionSchema = new Schema<TestSessionDoc>(
  {
    record_id: { type: Number, required: true },
    type: { type: String, enum: TEST_TYPES, required: true },
    seed: { type: Number, required: true, min: 0, max: 2 ** 32 - 1 },
    // TTL index: MongoDB deletes the session when it expires.
    expiresAt: { type: Date, required: true, expires: 0 },
    usedAt: { type: Date, default: null },
    test_id: { type: Number, default: null },
  },
  {
    collection: 'test_sessions',
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    strict: 'throw',
  },
);
testSessionSchema.index({ record_id: 1, type: 1 });

export const TestSession = model<TestSessionDoc>('TestSession', testSessionSchema);
