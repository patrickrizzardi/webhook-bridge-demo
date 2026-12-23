import { createConsoleSink } from './consoleSink.ts';
import { createFileSink } from './fileSink.ts';
import type { ServiceAccount } from './googleAccessToken.ts';
import { createSheetsSink } from './sheetsSink.ts';
import { createSlackSink } from './slackSink.ts';
import type { FetchFunction, Sink } from './sink.ts';

export interface SinkSettings {
  readonly outboxPath: string;
  readonly slackWebhookUrl: string | null;
  readonly sheets: { readonly serviceAccount: ServiceAccount; readonly sheetId: string } | null;
  readonly fetchFunction: FetchFunction;
  readonly now: () => number;
}

export const createSinks = (settings: SinkSettings): Array<Sink> => {
  const { outboxPath, slackWebhookUrl, sheets, fetchFunction, now } = settings;
  const sinks = [createConsoleSink(), createFileSink(outboxPath)];
  if (slackWebhookUrl !== null) {
    sinks.push(createSlackSink(slackWebhookUrl, fetchFunction));
  }
  if (sheets !== null) {
    sinks.push(
      createSheetsSink({
        serviceAccount: sheets.serviceAccount,
        sheetId: sheets.sheetId,
        fetchFunction,
        now,
      }),
    );
  }
  return sinks;
};

export type { Sink } from './sink.ts';
export { serviceAccountSchema } from './googleAccessToken.ts';
export type { ServiceAccount } from './googleAccessToken.ts';
