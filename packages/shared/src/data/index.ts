/**
 * Editable data files (word lists, CLNT-II manifest). They live in `shared` because the backend
 * needs them to re-score COWAT and CLNT-II; the frontend bundles the same files. They are
 * validated at load time so that a malformed edit fails fast instead of mis-scoring tests.
 */
import * as z from 'zod';
import { CLNT_CONFIG } from '../test-config.js';
import animalesJson from './animales.json' with { type: 'json' };
import clntManifestJson from './clnt-manifest.json' with { type: 'json' };
import nombresPropiosJson from './nombres-propios-p.json' with { type: 'json' };

export const CLNT_CATEGORIES = [
  'cuerpo',
  'naturaleza_objetos',
  'animales',
  'colores',
  'acciones',
] as const;

export type ClntCategory = (typeof CLNT_CATEGORIES)[number];

const nonEmpty = z.string().trim().min(1);

export const clntItemSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,60}$/),
  category: z.enum(CLNT_CATEGORIES),
  question: nonEmpty,
  image: nonEmpty,
  answer: nonEmpty,
  acceptedAnswers: z.array(nonEmpty),
});

export type ClntItem = z.infer<typeof clntItemSchema>;

export const clntManifestSchema = z
  .object({
    version: z.number().int().positive(),
    items: z.array(clntItemSchema).length(CLNT_CONFIG.real.items),
    trialItems: z.array(clntItemSchema).length(CLNT_CONFIG.trial.items),
  })
  .refine(
    (manifest) => {
      const ids = [...manifest.items, ...manifest.trialItems].map((item) => item.id);
      return new Set(ids).size === ids.length;
    },
    { error: 'CLNT manifest ids must be unique' },
  );

export type ClntManifest = z.infer<typeof clntManifestSchema>;

const animalListSchema = z.object({
  animals: z.array(z.object({ singular: nonEmpty, plural: nonEmpty })).min(1),
});

const properNamesSchema = z.object({ names: z.array(nonEmpty).min(1) });

export const CLNT_MANIFEST: ClntManifest = clntManifestSchema.parse(clntManifestJson);

/** Animal names, singular and plural, as written in the data file. */
export const ANIMAL_NAMES: readonly string[] = animalListSchema
  .parse(animalesJson)
  .animals.flatMap((animal) => [animal.singular, animal.plural]);

/** Proper nouns starting with P, as written in the data file. */
export const PROPER_NAMES_P: readonly string[] = properNamesSchema.parse(nombresPropiosJson).names;
