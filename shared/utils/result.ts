export interface Success<Value> {
  readonly ok: true;
  readonly value: Value;
}

export interface Failure<ErrorValue> {
  readonly ok: false;
  readonly error: ErrorValue;
}

export type Result<Value, ErrorValue> = Success<Value> | Failure<ErrorValue>;

export const succeed = <Value>(value: Value): Success<Value> => ({ ok: true, value });

export const fail = <ErrorValue>(error: ErrorValue): Failure<ErrorValue> => ({ ok: false, error });

export const describeError = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);

export const attempt = async (work: () => Promise<void>): Promise<Result<void, string>> => {
  try {
    await work();
    return succeed(undefined);
  } catch (thrown) {
    return fail(describeError(thrown));
  }
};
