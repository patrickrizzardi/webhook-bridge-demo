import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const MAX_GIT_OUTPUT_BYTES = 2 ** 28;

export const git = (gitArguments, { cwd } = {}) => {
  try {
    return execFileSync('git', gitArguments, {
      cwd,
      encoding: 'utf8',
      maxBuffer: MAX_GIT_OUTPUT_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new Error(
      `git ${gitArguments.join(' ')} failed: ${String(error.stderr ?? error.message).trim()}`,
    );
  }
};

export const listTrackedAndNewFiles = (pathspecs = [], { cwd = '.' } = {}) => {
  const pathspecArguments = pathspecs.length === 0 ? [] : ['--', ...pathspecs];
  const output = git(
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', ...pathspecArguments],
    { cwd },
  );
  return output.split('\0').filter((file) => file !== '' && existsSync(path.join(cwd, file)));
};
