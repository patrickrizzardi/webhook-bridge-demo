import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const MIGRATIONS_FOLDER = 'server/database/migrations';
const MIGRATION_EXTENSION = '.ts';
const LAST_NUMBERED_MIGRATION = null;
const INDEX_FILE_NAME = `index${MIGRATION_EXTENSION}`;
const MIGRATION_NAME_PATTERN = /^(\d{4}_\d{2}_\d{2}_\d{6})_([a-z][a-z0-9]*(?:_[a-z0-9]+)*)$/;
const STAMP_LIKE_PATTERN = /^\d{4}_\d{2}(?:_|$)/;
const NUMBERED_NAME_PATTERN = /^(\d+)(?:[_.-].+)?$/;
const INDEX_ENTRY_PATTERN = /^\s*'([^']+)':\s*await import\('\.\/([^']+)'\),?\s*$/gm;
const NUMBERED_NOTE =
  LAST_NUMBERED_MIGRATION === null
    ? ''
    : ` A new migration numbered above ${LAST_NUMBERED_MIGRATION} is renamed to a YYYY_MM_DD_HHMMSS_snake_name stamp; the files numbered up to ${LAST_NUMBERED_MIGRATION} are applied and are never renamed.`;
const RAISED_CAP_NOTE = LAST_NUMBERED_MIGRATION === null ? '' : ' raising LAST_NUMBERED_MIGRATION,';
const FAILED_MESSAGE = [
  'migration names are broken (see above).',
  `Fix the root cause: name every migration file YYYY_MM_DD_HHMMSS_snake_name${MIGRATION_EXTENSION}, with the UTC time you create it, so parallel branches never pick the same name, and, where the folder has ${INDEX_FILE_NAME}, register it there under the same name as its file (without ${MIGRATION_EXTENSION}) importing that file.${NUMBERED_NOTE}`,
  `These are not fixes: renumbering to a sequence, copying a timestamp from another migration, loosening the pattern in this check,${RAISED_CAP_NOTE} or leaving a migration out of the index.`,
].join('\n');

const isRealUtcTimestamp = (timestamp) => {
  const digits = timestamp.replaceAll('_', '');
  const [, year, month, day, hour, minute, second] =
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(digits) ?? [];
  const parsed = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().replaceAll(/[-:T]|\.000Z/g, '') === digits
  );
};

const sequenceNumberOf = (name) => {
  if (LAST_NUMBERED_MIGRATION === null || STAMP_LIKE_PATTERN.test(name)) return null;
  const match = NUMBERED_NAME_PATTERN.exec(name);
  return match === null ? null : Number(match[1]);
};

const listProblems = (rootDirectory) => {
  const folder = path.join(rootDirectory, MIGRATIONS_FOLDER);
  if (!existsSync(folder)) return [];
  const migrationFiles = readdirSync(folder).filter(
    (name) => name !== INDEX_FILE_NAME && !name.startsWith('.'),
  );
  const problems = [];
  const fileNamesByTimestamp = new Map();

  for (const fileName of migrationFiles) {
    const name = fileName.endsWith(MIGRATION_EXTENSION)
      ? fileName.slice(0, -MIGRATION_EXTENSION.length)
      : null;
    const match = name === null ? null : MIGRATION_NAME_PATTERN.exec(name);
    const sequenceNumber = name === null || match !== null ? null : sequenceNumberOf(name);
    if (sequenceNumber !== null) {
      if (sequenceNumber > LAST_NUMBERED_MIGRATION) {
        problems.push(
          `${MIGRATIONS_FOLDER}/${fileName}: sequence number ${sequenceNumber} is above LAST_NUMBERED_MIGRATION (${LAST_NUMBERED_MIGRATION}); rename it to YYYY_MM_DD_HHMMSS_snake_name${MIGRATION_EXTENSION}`,
        );
      }
      continue;
    }
    if (match === null) {
      problems.push(
        `${MIGRATIONS_FOLDER}/${fileName}: not named YYYY_MM_DD_HHMMSS_snake_name${MIGRATION_EXTENSION}`,
      );
      continue;
    }
    const timestamp = match[1];
    if (!isRealUtcTimestamp(timestamp)) {
      problems.push(
        `${MIGRATIONS_FOLDER}/${fileName}: ${timestamp} is not a real UTC date and time`,
      );
    }
    fileNamesByTimestamp.set(timestamp, [...(fileNamesByTimestamp.get(timestamp) ?? []), fileName]);
  }
  for (const [timestamp, fileNames] of fileNamesByTimestamp) {
    if (fileNames.length > 1) {
      problems.push(
        `${MIGRATIONS_FOLDER}: timestamp ${timestamp} is shared by ${fileNames.join(', ')}`,
      );
    }
  }

  const indexPath = path.join(folder, INDEX_FILE_NAME);
  if (!existsSync(indexPath)) return problems;
  const entries = [...readFileSync(indexPath, 'utf8').matchAll(INDEX_ENTRY_PATTERN)].map(
    (match) => ({ key: match[1], importedFile: match[2] }),
  );
  const keys = entries.map((entry) => entry.key);
  for (const { key, importedFile } of entries) {
    if (importedFile !== `${key}${MIGRATION_EXTENSION}`) {
      problems.push(
        `${MIGRATIONS_FOLDER}/${INDEX_FILE_NAME}: key '${key}' imports './${importedFile}', not './${key}${MIGRATION_EXTENSION}'`,
      );
    }
    if (!migrationFiles.includes(importedFile)) {
      problems.push(
        `${MIGRATIONS_FOLDER}/${INDEX_FILE_NAME}: key '${key}' imports './${importedFile}', which does not exist`,
      );
    }
  }
  for (const fileName of migrationFiles) {
    if (!keys.includes(fileName.slice(0, -MIGRATION_EXTENSION.length))) {
      problems.push(
        `${MIGRATIONS_FOLDER}/${fileName}: has no entry under its own name in ${INDEX_FILE_NAME}`,
      );
    }
  }
  return problems;
};

const problems = listProblems(process.argv[2] ?? '.');
for (const problem of problems) {
  console.error(problem);
}
if (problems.length > 0) {
  console.error(FAILED_MESSAGE);
}
process.exit(problems.length === 0 ? 0 : 1);
