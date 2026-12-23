import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");
const RUN_EVERYTHING_FILES = [
  /(^|\/)package\.json$/,
  /^bun\.lockb?$/,
  /^bunfig\.toml$/,
  /(^|\/)tsconfig[^/]*\.json$/,
  /^scripts\/test-affected\.ts$/,
];
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const TEST_FILE = /[._](test|spec)\.[cm]?[jt]sx?$/;

function git(args: string[]): string {
  const result = Bun.spawnSync(["git", ...args], { cwd: repoRoot });
  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr.toString().trim()}`);
  }
  return result.stdout.toString();
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line.length > 0);
}

function findBaseCommit(): { baseName: string; baseCommit: string } {
  const candidates = [process.env.BASE_REF, "origin/main", "main"].filter(
    (name): name is string => Boolean(name),
  );
  for (const baseName of candidates) {
    const probe = Bun.spawnSync(["git", "merge-base", baseName, "HEAD"], { cwd: repoRoot });
    if (probe.exitCode === 0) {
      return { baseName, baseCommit: probe.stdout.toString().trim() };
    }
  }
  throw new Error(
    `test:affected: no base branch found (tried ${candidates.join(", ")}). Set BASE_REF to the branch your PR targets. Do not fall back to running tests by hand: that misses dependents.`,
  );
}

function listExistingFiles(): string[] {
  return lines(git(["ls-files", "--cached", "--others", "--exclude-standard"])).filter((file) =>
    existsSync(join(repoRoot, file)),
  );
}

function resolveLocalImport(specifier: string, importerDirectory: string): string | null {
  try {
    const resolved = Bun.resolveSync(specifier, importerDirectory);
    if (resolved.startsWith("bun:") || resolved.includes("/node_modules/")) return null;
    if (!resolved.startsWith(repoRoot + "/")) return null;
    return relative(repoRoot, resolved);
  } catch {
    return null;
  }
}

type FileGraph = {
  importersByFile: Map<string, Set<string>>;
  importersOfMissingFile: Map<string, Set<string>>;
};

function addToSet(map: Map<string, Set<string>>, key: string, value: string) {
  const values = map.get(key) ?? new Set<string>();
  values.add(value);
  map.set(key, values);
}

function loaderFor(file: string): "ts" | "tsx" | "js" | "jsx" {
  const isTypeScript = /\.[cm]?ts/.test(file);
  const hasJsx = file.endsWith("x");
  if (isTypeScript) return hasJsx ? "tsx" : "ts";
  return hasJsx ? "jsx" : "js";
}

function buildGraph(files: string[]): FileGraph {
  const importersByFile = new Map<string, Set<string>>();
  const importersOfMissingFile = new Map<string, Set<string>>();
  for (const file of files.filter((candidate) => SOURCE_FILE.test(candidate))) {
    const transpiler = new Bun.Transpiler({ loader: loaderFor(file) });
    const importerDirectory = dirname(join(repoRoot, file));
    const text = readFileSync(join(repoRoot, file), "utf8").replace(/^#![^\n]*\n/, "\n");
    for (const { path: specifier } of transpiler.scanImports(text)) {
      const target = resolveLocalImport(specifier, importerDirectory);
      if (target) {
        addToSet(importersByFile, target, file);
      } else if (specifier.startsWith(".")) {
        addToSet(importersOfMissingFile, relative(repoRoot, resolve(importerDirectory, specifier)), file);
      }
    }
  }
  return { importersByFile, importersOfMissingFile };
}

function withoutExtension(file: string): string {
  return file.replace(/\.[cm]?[jt]sx?$/, "");
}

function runTests(testFiles: string[]): number {
  const command = ["bun", "run", "test", ...testFiles.map((file) => `./${file}`)];
  console.log(`  $ ${command.join(" ")}`);
  return Bun.spawnSync(command, { cwd: repoRoot, stdout: "inherit", stderr: "inherit" }).exitCode;
}

function selectAndRun(): number {
  const { baseName, baseCommit } = findBaseCommit();
  const changedFiles = [
    ...new Set([
      ...lines(git(["diff", "--name-only", "--no-renames", "--diff-filter=d", baseCommit])),
      ...lines(git(["ls-files", "--others", "--exclude-standard"])),
    ]),
  ].sort();
  const deletedFiles = lines(git(["diff", "--name-only", "--no-renames", "--diff-filter=D", baseCommit]));
  console.log(
    `test:affected: base ${baseName} (${baseCommit.slice(0, 8)}), ${changedFiles.length} changed, ${deletedFiles.length} deleted`,
  );

  const runEverythingTrigger = [...changedFiles, ...deletedFiles].find((file) =>
    RUN_EVERYTHING_FILES.some((pattern) => pattern.test(file)),
  );
  if (runEverythingTrigger) {
    console.log(`  RUN ALL: ${runEverythingTrigger} changed (config, lockfile or manifest affects every test)`);
    return runTests([]);
  }

  const graph = buildGraph(listExistingFiles());
  const reasonByFile = new Map<string, string>();
  const queue: string[] = [];
  const reach = (file: string, reason: string) => {
    if (reasonByFile.has(file)) return;
    reasonByFile.set(file, reason);
    queue.push(file);
  };
  for (const file of changedFiles) reach(file, "changed");
  for (const deletedFile of deletedFiles) {
    const importers =
      graph.importersOfMissingFile.get(withoutExtension(deletedFile)) ??
      graph.importersOfMissingFile.get(deletedFile);
    for (const importer of importers ?? []) reach(importer, `imports deleted ${deletedFile}`);
  }
  while (queue.length > 0) {
    const file = queue.shift() as string;
    for (const importer of graph.importersByFile.get(file) ?? []) {
      reach(importer, `imports ${file} (${reasonByFile.get(file)})`);
    }
  }

  for (const file of changedFiles) {
    if (!TEST_FILE.test(file) && !graph.importersByFile.has(file)) {
      console.log(`  note: ${file} changed, no test file imports it`);
    }
  }
  const selectedTests = [...reasonByFile.keys()].filter((file) => TEST_FILE.test(file)).sort();
  if (selectedTests.length === 0) {
    console.log("  no affected tests: nothing to run");
    return 0;
  }
  for (const test of selectedTests) console.log(`  ${test}  <- ${reasonByFile.get(test)}`);
  return runTests(selectedTests);
}

process.exit(selectAndRun());
