import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every route of the API is documented in docs/openapi.yaml, and nothing else is. */
describe('docs/openapi.yaml', () => {
  const routesSource = readFileSync(resolve(import.meta.dirname, '../src/routes/index.ts'), 'utf8');
  const openapi = readFileSync(resolve(import.meta.dirname, '../../../docs/openapi.yaml'), 'utf8');

  // router.get('/patients/:recordId', …) → "get /patients/{recordId}"
  const routes = [...routesSource.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)]
    .map(([, method = '', path = '']) => `${method} ${path.replace(/:(\w+)/g, '{$1}')}`)
    .sort();

  // Paths are the two-space-indented keys under `paths:`; methods are four-space keys below them.
  const documented: string[] = [];
  let section = '';
  let path: string | null = null;
  for (const line of openapi.split(/\r?\n/)) {
    const topLevel = /^(\w+):/.exec(line);
    if (topLevel) section = topLevel[1] ?? '';
    if (section !== 'paths') continue;
    const pathKey = /^ {2}(\/\S*):\s*$/.exec(line);
    if (pathKey) path = pathKey[1] ?? null;
    const methodKey = /^ {4}(get|post|put|patch|delete):/.exec(line);
    if (methodKey && path) documented.push(`${methodKey[1] ?? ''} ${path}`);
  }

  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(10);
  });

  it('documents exactly the routes the API serves', () => {
    expect(documented.sort()).toEqual(routes);
  });
});
