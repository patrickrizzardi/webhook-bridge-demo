export const failWith = (message, exitCode) => {
  console.error(message);
  return process.exit(exitCode);
};

export const finish = (problems, fixText) => {
  for (const problem of problems) console.error(problem);
  if (problems.length > 0 && fixText !== undefined) console.error(fixText);
  return process.exit(problems.length === 0 ? 0 : 1);
};
