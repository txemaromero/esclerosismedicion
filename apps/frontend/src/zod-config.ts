/**
 * zod must not probe `new Function`: the Content-Security-Policy forbids eval and the browser
 * would report a violation (D-076). zod reads its global configuration from
 * `globalThis.__zod_globalConfig`; setting it here, before zod loads, keeps zod itself out of the
 * initial bundle. The object is mutated, not replaced, so it also works if zod loaded first.
 */
const target = globalThis as { __zod_globalConfig?: Record<string, unknown> };
target.__zod_globalConfig = Object.assign(target.__zod_globalConfig ?? {}, { jitless: true });

export {};
