import { z } from 'zod';

import { describeError, fail, succeed } from '@shared/utils/result.ts';
import type { Result } from '@shared/utils/result.ts';

import type { SquareConnectorSettings } from './modules/connectors/index.ts';
import { serviceAccountSchema } from './modules/sinks/index.ts';
import type { ServiceAccount } from './modules/sinks/index.ts';

const DEFAULT_PORT = 3000;
const MAX_PORT = 65_535;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_DATA_DIRECTORY = './data';

export interface AppConfig {
  readonly port: number;
  readonly host: string;
  readonly dataDirectory: string;
  readonly stripeWebhookSecret: string | null;
  readonly square: SquareConnectorSettings | null;
  readonly slackWebhookUrl: string | null;
  readonly sheets: { readonly serviceAccount: ServiceAccount; readonly sheetId: string } | null;
}

const optionalText = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);

const environmentSchema = z.object({
  PORT: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
  ),
  HOST: z.string().min(1).default(DEFAULT_HOST),
  DATA_DIRECTORY: z.string().min(1).default(DEFAULT_DATA_DIRECTORY),
  STRIPE_WEBHOOK_SECRET: optionalText,
  SQUARE_SIGNATURE_KEY: optionalText,
  SQUARE_NOTIFICATION_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.url().optional(),
  ),
  GOOGLE_PLACE_ID: optionalText,
  SLACK_WEBHOOK_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.url().optional(),
  ),
  GOOGLE_SERVICE_ACCOUNT_JSON: optionalText,
  GOOGLE_SHEET_ID: optionalText,
});

type Environment = z.infer<typeof environmentSchema>;

const missingVariables = (
  environment: Environment,
  names: ReadonlyArray<keyof Environment>,
): Array<string> => names.filter((name) => environment[name] === undefined);

const SQUARE_VARIABLES = [
  'SQUARE_SIGNATURE_KEY',
  'SQUARE_NOTIFICATION_URL',
  'GOOGLE_PLACE_ID',
] as const;
const SHEETS_VARIABLES = ['GOOGLE_SERVICE_ACCOUNT_JSON', 'GOOGLE_SHEET_ID'] as const;

const buildSquare = (environment: Environment): Result<SquareConnectorSettings | null, string> => {
  const {
    SQUARE_SIGNATURE_KEY: signatureKey,
    SQUARE_NOTIFICATION_URL: notificationUrl,
    GOOGLE_PLACE_ID: googlePlaceId,
  } = environment;
  if (signatureKey !== undefined && notificationUrl !== undefined && googlePlaceId !== undefined) {
    return succeed({ signatureKey, notificationUrl, googlePlaceId });
  }
  const missing = missingVariables(environment, SQUARE_VARIABLES);
  return missing.length === SQUARE_VARIABLES.length
    ? succeed(null)
    : fail(`the Square connector is partly configured, also set: ${missing.join(', ')}`);
};

const buildSheets = (environment: Environment): Result<AppConfig['sheets'], string> => {
  const { GOOGLE_SERVICE_ACCOUNT_JSON: serviceAccountJson, GOOGLE_SHEET_ID: sheetId } = environment;
  if (serviceAccountJson === undefined || sheetId === undefined) {
    const missing = missingVariables(environment, SHEETS_VARIABLES);
    return missing.length === SHEETS_VARIABLES.length
      ? succeed(null)
      : fail(`Google Sheets is partly configured, also set: ${missing.join(', ')}`);
  }
  try {
    return succeed({
      serviceAccount: serviceAccountSchema.parse(JSON.parse(serviceAccountJson)),
      sheetId,
    });
  } catch (thrown) {
    return fail(
      `GOOGLE_SERVICE_ACCOUNT_JSON must be a service account key file (client_email, private_key, token_uri): ${describeError(thrown)}`,
    );
  }
};

export const loadConfig = (
  rawEnvironment: Record<string, string | undefined>,
): Result<AppConfig, string> => {
  const parsed = environmentSchema.safeParse(rawEnvironment);
  if (!parsed.success) {
    return fail(
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    );
  }
  const environment = parsed.data;
  const square = buildSquare(environment);
  if (!square.ok) {
    return fail(square.error);
  }
  const sheets = buildSheets(environment);
  if (!sheets.ok) {
    return fail(sheets.error);
  }
  const stripeWebhookSecret = environment.STRIPE_WEBHOOK_SECRET ?? null;
  if (stripeWebhookSecret === null && square.value === null) {
    return fail(
      'no connector is configured: set STRIPE_WEBHOOK_SECRET and/or SQUARE_SIGNATURE_KEY with SQUARE_NOTIFICATION_URL and GOOGLE_PLACE_ID (or run "bun run demo" for the keyless demo)',
    );
  }
  return succeed({
    port: environment.PORT,
    host: environment.HOST,
    dataDirectory: environment.DATA_DIRECTORY,
    stripeWebhookSecret,
    square: square.value,
    slackWebhookUrl: environment.SLACK_WEBHOOK_URL ?? null,
    sheets: sheets.value,
  });
};
