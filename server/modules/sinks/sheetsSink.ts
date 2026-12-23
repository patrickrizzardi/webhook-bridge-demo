import { attempt } from '@shared/utils/result.ts';

import { createAccessTokenProvider } from './googleAccessToken.ts';
import type { ServiceAccount } from './googleAccessToken.ts';
import { postBody } from './postJson.ts';
import type { FetchFunction, Sink } from './sink.ts';

const SHEETS_API_BASE_URL = 'https://sheets.googleapis.com';

export interface SheetsSinkOptions {
  readonly serviceAccount: ServiceAccount;
  readonly sheetId: string;
  readonly fetchFunction: FetchFunction;
  readonly now: () => number;
}

export const createSheetsSink = (options: SheetsSinkOptions): Sink => {
  const { serviceAccount, sheetId, fetchFunction, now } = options;
  const tokens = createAccessTokenProvider(serviceAccount, fetchFunction, now);
  const appendUrl = `${SHEETS_API_BASE_URL}/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  return {
    name: 'sheets',
    send: async (message) =>
      attempt(async () => {
        const token = await tokens.getToken();
        if (!token.ok) {
          throw new Error(token.error);
        }
        const row = [
          message.occurredAt,
          message.provider,
          message.providerEventId,
          message.kind,
          message.amountMinor,
          message.currency,
          message.text,
        ];
        const response = await postBody(fetchFunction, {
          url: appendUrl,
          headers: { authorization: `Bearer ${token.value}` },
          body: JSON.stringify({ values: [row] }),
          contentType: 'application/json',
        });
        if (!response.ok) {
          throw new Error(response.error);
        }
      }),
  };
};
