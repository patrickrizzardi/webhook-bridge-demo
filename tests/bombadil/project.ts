export const DESTRUCTIVE_NAME_PATTERN = /^\s*(sign out|log out|logout|delete account)\s*$/i;

interface ExpectedFailedRequest {
  readonly status: number;
  readonly urlPattern: RegExp;
}

export const EXPECTED_FAILED_REQUESTS: ReadonlyArray<ExpectedFailedRequest> = [];
