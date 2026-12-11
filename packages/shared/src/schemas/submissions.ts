/**
 * Raw data the patient's client sends when a REAL test ends (trials are never sent).
 * The server validates it with these schemas and re-scores it with `computeTestRecordFields`;
 * totals are never accepted from the client. Counts match the real-test configuration.
 */
import * as z from 'zod';
import { TEST_TYPES, type TestType } from '../constants.js';
import { CLNT_MANIFEST } from '../data/index.js';
import { bvmtCorrectionTotal } from '../scoring/bvmt.js';
import {
  BVMT_CONFIG,
  CLNT_CONFIG,
  COWAT_CONFIG,
  JLO_CONFIG,
  PASAT_CONFIG,
  SDMT_CONFIG,
} from '../test-config.js';

const intBetween = (min: number, max: number): z.ZodNumber =>
  z.number().int('OUT_OF_RANGE').min(min, 'OUT_OF_RANGE').max(max, 'OUT_OF_RANGE');

const assetIdSchema = z.string().regex(/^[a-z0-9-]{1,40}$/, 'ID_INVALID');

const allDistinct = (values: readonly unknown[]): boolean => new Set(values).size === values.length;

// --- PASAT ------------------------------------------------------------------------------------

const pasatSums = PASAT_CONFIG.real.digits - 1;

export const pasatSubmissionSchema = z
  .strictObject({
    stimuli: z
      .array(intBetween(PASAT_CONFIG.digitMin, PASAT_CONFIG.digitMax))
      .length(PASAT_CONFIG.real.digits, 'WRONG_LENGTH'),
    answers: z
      .array(intBetween(PASAT_CONFIG.answerMin, PASAT_CONFIG.answerMax).nullable())
      .length(pasatSums, 'WRONG_LENGTH'),
    responseMs: z
      .array(intBetween(0, PASAT_CONFIG.intervalMs - 1).nullable())
      .length(pasatSums, 'WRONG_LENGTH'),
  })
  .refine(
    (data) =>
      data.answers.every((answer, i) => (answer === null) === (data.responseMs[i] === null)),
    { error: 'PASAT_ANSWER_TIME_MISMATCH', path: ['responseMs'] },
  );

export type PasatSubmission = z.infer<typeof pasatSubmissionSchema>;

// --- SDMT -------------------------------------------------------------------------------------

export const sdmtSubmissionSchema = z
  .strictObject({
    symbolNumberMap: z
      .array(z.strictObject({ symbol: assetIdSchema, number: intBetween(1, 9) }))
      .length(SDMT_CONFIG.symbolsInKey, 'WRONG_LENGTH'),
    items: z.array(assetIdSchema).length(SDMT_CONFIG.real.items, 'WRONG_LENGTH'),
    answers: z
      .array(
        z.strictObject({
          value: intBetween(1, 9),
          elapsedMs: intBetween(0, SDMT_CONFIG.real.durationSeconds * 1000),
        }),
      )
      .max(SDMT_CONFIG.real.items, 'WRONG_LENGTH'),
  })
  .superRefine((data, ctx) => {
    const symbols = data.symbolNumberMap.map((pair) => pair.symbol);
    if (!allDistinct(symbols) || !allDistinct(data.symbolNumberMap.map((pair) => pair.number))) {
      ctx.addIssue({ code: 'custom', message: 'SDMT_INVALID_KEY', path: ['symbolNumberMap'] });
    }
    if (!data.items.every((item) => symbols.includes(item))) {
      ctx.addIssue({ code: 'custom', message: 'SDMT_UNKNOWN_SYMBOL', path: ['items'] });
    }
    if (
      data.answers.some(
        (answer, i) => i > 0 && answer.elapsedMs < (data.answers[i - 1]?.elapsedMs ?? 0),
      )
    ) {
      ctx.addIssue({ code: 'custom', message: 'SDMT_TIMES_NOT_ORDERED', path: ['answers'] });
    }
  });

export type SdmtSubmission = z.infer<typeof sdmtSubmissionSchema>;

// --- CLNT-II ----------------------------------------------------------------------------------

const clntRealIds = new Set(CLNT_MANIFEST.items.map((item) => item.id));

export const clntSubmissionSchema = z
  .strictObject({
    responses: z
      .array(
        z.strictObject({
          imageId: z.string().max(60, 'ID_INVALID'),
          patientAnswer: z.string().trim().max(CLNT_CONFIG.maxAnswerLength, 'TOO_LONG'),
          seconds: z
            .number('OUT_OF_RANGE')
            .min(0, 'OUT_OF_RANGE')
            .max(CLNT_CONFIG.maxSecondsPerImage, 'OUT_OF_RANGE'),
          hintShown: z.boolean(),
        }),
      )
      .length(CLNT_CONFIG.real.items, 'WRONG_LENGTH'),
  })
  .superRefine((data, ctx) => {
    const ids = data.responses.map((response) => response.imageId);
    if (!allDistinct(ids)) {
      ctx.addIssue({ code: 'custom', message: 'CLNT_DUPLICATE_IMAGE', path: ['responses'] });
    }
    if (!ids.every((id) => clntRealIds.has(id))) {
      ctx.addIssue({ code: 'custom', message: 'CLNT_UNKNOWN_IMAGE', path: ['responses'] });
    }
  });

export type ClntSubmission = z.infer<typeof clntSubmissionSchema>;

// --- COWAT ------------------------------------------------------------------------------------

const cowatChunksSchema = z
  .array(z.string().max(COWAT_CONFIG.maxChunkLength, 'TOO_LONG'))
  .max(COWAT_CONFIG.maxChunksPerCategory, 'TOO_LONG');

export const cowatSubmissionSchema = z.strictObject({
  categoryOrder: z
    .array(z.enum(COWAT_CONFIG.realCategories, 'COWAT_INVALID_ORDER'))
    .length(COWAT_CONFIG.realCategories.length, 'COWAT_INVALID_ORDER')
    .refine(allDistinct, 'COWAT_INVALID_ORDER'),
  responses: z.strictObject({
    animales: cowatChunksSchema,
    palabrasP: cowatChunksSchema,
    palabrasPsinE: cowatChunksSchema,
  }),
});

export type CowatSubmission = z.infer<typeof cowatSubmissionSchema>;

// --- BVMT-R -----------------------------------------------------------------------------------

/** Base64 JPEG (it must start with the FF D8 FF magic bytes, "/9j/" in base64). */
export const jpegImageSchema = z.strictObject({
  contentType: z.literal('image/jpeg', 'IMAGE_NOT_JPEG'),
  data: z
    .string('IMAGE_INVALID')
    .max(BVMT_CONFIG.image.maxBase64Length, 'IMAGE_TOO_LARGE')
    .pipe(z.base64('IMAGE_INVALID'))
    .refine((data) => data.startsWith('/9j/'), 'IMAGE_NOT_JPEG'),
});

export const bvmtSubmissionSchema = z.strictObject({
  figureIds: z
    .array(assetIdSchema)
    .length(BVMT_CONFIG.figures, 'WRONG_LENGTH')
    .refine(allDistinct, 'BVMT_DUPLICATE_FIGURE'),
  grid_image: jpegImageSchema,
  result_image: jpegImageSchema,
});

export type BvmtSubmission = z.infer<typeof bvmtSubmissionSchema>;

const figureCount = intBetween(0, BVMT_CONFIG.figures);

/** The professional's correction: the four counts must add up to the 6 figures. */
export const bvmtCorrectionSchema = z
  .strictObject({
    correct: figureCount,
    correct_badPlaced: figureCount,
    similar_correctPlaced: figureCount,
    errors: figureCount,
  })
  .refine(
    (correction) => bvmtCorrectionTotal(correction) === BVMT_CONFIG.figures,
    'BVMT_SUM_MUST_BE_6',
  );

export type BvmtCorrectionRequest = z.infer<typeof bvmtCorrectionSchema>;

// --- JLO --------------------------------------------------------------------------------------

const jloLineSchema = intBetween(1, JLO_CONFIG.lines);

const jloLinePairSchema = z
  .tuple([jloLineSchema, jloLineSchema])
  .refine(([a, b]) => a !== b, 'JLO_SAME_LINE_TWICE');

export const jloSubmissionSchema = z.strictObject({
  items: z
    .array(z.strictObject({ correctLines: jloLinePairSchema, selectedLines: jloLinePairSchema }))
    .length(JLO_CONFIG.real.items, 'WRONG_LENGTH'),
});

export type JloSubmission = z.infer<typeof jloSubmissionSchema>;

// --- By test type -----------------------------------------------------------------------------

export const testSubmissionSchemas = {
  pasat: pasatSubmissionSchema,
  sdmt: sdmtSubmissionSchema,
  clnt: clntSubmissionSchema,
  cowat: cowatSubmissionSchema,
  bvmt: bvmtSubmissionSchema,
  jlo: jloSubmissionSchema,
} as const satisfies Record<TestType, z.ZodType>;

export type TestSubmissionMap = {
  [K in TestType]: z.infer<(typeof testSubmissionSchemas)[K]>;
};

export type TestSubmission<T extends TestType = TestType> = TestSubmissionMap[T];

/** Starts a real test session (D-085). */
export const testSessionRequestSchema = z.strictObject({
  type: z.enum(TEST_TYPES, 'TEST_TYPE_INVALID'),
});

export type TestSessionRequest = z.infer<typeof testSessionRequestSchema>;
