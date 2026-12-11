import {
  passwordResetConfirmSchema,
  passwordResetLinkSchema,
  passwordResetRequestSchema,
} from '@esclerosismedicion/shared';
import { type RequestHandler } from 'express';
import { parseOrThrow } from '../errors.js';
import { clientIp } from '../http/context.js';
import { type PasswordResetService } from '../services/password-reset.service.js';

/** Password reset by email (D-087): public routes, limited per IP and per email. */
export class PasswordResetController {
  constructor(private readonly reset: PasswordResetService) {}

  /** Whether the login screen offers it. */
  status: RequestHandler = (_req, res) => {
    res.json(this.reset.status());
  };

  /** Always 202: the answer never says whether the email is in a record. */
  request: RequestHandler = (req, res) => {
    this.reset.assertEnabled();
    this.reset.request(parseOrThrow(passwordResetRequestSchema, req.body), clientIp(req));
    res.status(202).end();
  };

  check: RequestHandler = async (req, res) => {
    this.reset.assertEnabled();
    const { token } = parseOrThrow(passwordResetLinkSchema, req.body);
    res.json(await this.reset.inspect(token));
  };

  confirm: RequestHandler = async (req, res) => {
    this.reset.assertEnabled();
    await this.reset.confirm(parseOrThrow(passwordResetConfirmSchema, req.body), clientIp(req));
    res.status(204).end();
  };
}
