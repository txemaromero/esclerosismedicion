// Runs the backend tests with Vitest. Workaround for D-034 (docs/DECISIONES.md): on Windows a
// Vitest process occasionally dies with a native abort (exit code 3221226505 / 0xC0000409) that
// is unrelated to the code under test. It is much rarer with one test file per process, so on
// Windows each file runs in its own Vitest process, one after another, and ONLY a file that hits
// that exact abort is run again (at most twice). Real test failures are reported as usual. With
// arguments (a file, --coverage…) or on other platforms, Vitest runs once over everything.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const NATIVE_ABORT = /exit code 3221226505|code 3221226505/;
const ABORT_CODES = new Set([3221226505, -1073740791]);
const MAX_ATTEMPTS = 3;
const extraArgs = process.argv.slice(2);

function vitest(args) {
  return new Promise((resolve) => {
    const child = spawn('npx', ['vitest', 'run', ...args], {
      shell: true,
      stdio: ['inherit', 'pipe', 'pipe'],
    });
    let output = '';
    const tee = (target) => (chunk) => {
      output += chunk.toString();
      target.write(chunk);
    };
    child.stdout.on('data', tee(process.stdout));
    child.stderr.on('data', tee(process.stderr));
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}

const aborted = ({ code, output }) => ABORT_CODES.has(code) || NATIVE_ABORT.test(output);

function testFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return testFiles(path);
    return entry.name.endsWith('.test.ts') ? [relative('.', path).replaceAll('\\', '/')] : [];
  });
}

if (process.platform !== 'win32' || extraArgs.length > 0) {
  process.exit((await vitest(extraArgs)).code);
}

const files = [...testFiles('src'), ...testFiles('test')].sort();
const failed = [];
for (const file of files) {
  for (let attempt = 1; ; attempt++) {
    const result = await vitest([file]);
    if (result.code === 0) break;
    if (attempt < MAX_ATTEMPTS && aborted(result)) {
      process.stderr.write(
        `\n[run-tests] Native abort on Windows (D-034) in ${file}, not a test failure. ` +
          `Running it again (${attempt + 1}/${MAX_ATTEMPTS})…\n\n`,
      );
      continue;
    }
    failed.push(file);
    break;
  }
}
process.stdout.write(
  `\n[run-tests] ${files.length - failed.length} of ${files.length} test files passed` +
    (failed.length > 0 ? `; failed: ${failed.join(', ')}` : '') +
    '.\n',
);
process.exit(failed.length > 0 ? 1 : 0);
