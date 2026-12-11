import { type z } from 'zod';
import { type IssueDetail, issueMessages } from './api/api-error';

/**
 * Validates a form value with the SAME zod schema the backend uses, returning issue codes
 * (`{path, code}`) that `issueMessages` turns into Spanish texts. Empty array = valid.
 */
export function validateWith(schema: z.ZodType, value: unknown): IssueDetail[] {
  const result = schema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    code: /^[A-Z][A-Z0-9_]+$/.test(issue.message) ? issue.message : issue.code.toUpperCase(),
  }));
}

/** Codes of the issues for one field. */
export function issuesFor(issues: readonly IssueDetail[], path: string): string[] {
  return issues.filter((issue) => issue.path === path).map((issue) => issue.code);
}

/** Spanish texts of the issues of one field (for messages under each input). */
export function fieldMessages(issues: readonly IssueDetail[], path: string): string[] {
  return issueMessages(issues.filter((issue) => issue.path === path));
}
