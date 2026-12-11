import { config } from 'zod/v4/core';
import './zod-config';

describe('zod configuration', () => {
  it('runs zod without eval (strict Content-Security-Policy)', () => {
    expect(config().jitless).toBe(true);
  });
});
