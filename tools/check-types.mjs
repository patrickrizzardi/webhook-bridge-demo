import { spawnSync } from 'node:child_process';

const TYPE_CHECKER_PATH = 'node_modules/.bin/tsc';
const TYPE_CHECK_ARGUMENTS = ['--build'];
const FAILED_MESSAGE = [
  'The type check failed (tsc --build, over every project the root tsconfig.json references).',
  'Fix the root cause: make the types, or the code they describe, correct at the line reported above.',
  'These are not fixes: `any` or an `as` cast to silence it, @ts-ignore or @ts-expect-error, excluding the file or the folder in a tsconfig, or switching an option off in tsconfig.base.json.',
].join('\n');

const run = spawnSync(TYPE_CHECKER_PATH, TYPE_CHECK_ARGUMENTS, { stdio: 'inherit' });
if (run.error !== undefined) {
  console.error(
    `Cannot run ${TYPE_CHECKER_PATH}: ${run.error.message}. Install the project's dependencies with its package manager's frozen-lockfile install; do not skip this check.`,
  );
  process.exit(2);
}
if (run.status !== 0) console.error(FAILED_MESSAGE);
process.exit(run.status ?? 1);
