import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';

import type { DeliverySummary, EventSummary } from '../../modules/events/index.ts';

const REFRESH_SECONDS = 2;

const PAGE_STYLE = `
  body { font: 14px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 70rem; padding: 0 1rem; color: #1f2933; }
  h1 { font-size: 1.4rem; margin-bottom: 0.2rem; }
  p.hint { color: #52606d; margin-top: 0; }
  .table-scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; min-width: 40rem; table-layout: fixed; }
  th:nth-child(1) { width: 7rem; }
  th:nth-child(2) { width: 4.5rem; }
  th:nth-child(3) { width: 15rem; }
  th:nth-child(4) { width: 5.5rem; }
  th:nth-child(6) { width: 5rem; }
  td { overflow-wrap: anywhere; }
  th, td { text-align: left; padding: 0.5rem 0.6rem; border-bottom: 1px solid #e4e7eb; vertical-align: top; }
  th { background: #f5f7fa; font-weight: 600; }
  .badge { display: inline-block; padding: 0 0.55rem; border-radius: 999px; font-weight: 600; font-size: 12px; }
  .processed { background: #d6f5e3; color: #0b6b3a; }
  .pending { background: #fff3c4; color: #8d5a00; }
  .dead { background: #ffd6d6; color: #a61b1b; }
  .ignored { background: #e4e7eb; color: #52606d; }
  .delivery { font-size: 12px; color: #52606d; }
  .error { color: #a61b1b; }
  code { font-size: 12px; }
  button { cursor: pointer; }
`;

const describeDelivery = (
  delivery: DeliverySummary,
  nowMs: number,
): HtmlEscapedString | Promise<HtmlEscapedString> => {
  const retryNote =
    delivery.status === 'pending' && delivery.attempts > 0
      ? ` retry in ${Math.max(0, Math.ceil((delivery.nextAttemptAt - nowMs) / 1000))}s`
      : '';
  const errorNote = delivery.lastError === null ? '' : ` ${delivery.lastError}`;
  return html`<div class="delivery">
    <strong>${delivery.sink}</strong>: ${delivery.status}, ${delivery.attempts}
    attempt${delivery.attempts === 1 ? '' : 's'}${retryNote}<span class="error">${errorNote}</span>
  </div>`;
};

const renderRow = (
  event: EventSummary,
  nowMs: number,
): HtmlEscapedString | Promise<HtmlEscapedString> =>
  html` <tr>
    <td>${event.receivedAt.slice(11, 19)} UTC</td>
    <td>${event.provider}</td>
    <td>${event.eventType}<br /><code>${event.providerEventId}</code></td>
    <td><span class="badge ${event.status}">${event.status}</span></td>
    <td>${event.deliveries.map(async (delivery) => describeDelivery(delivery, nowMs))}</td>
    <td>
      ${
        event.status === 'dead'
          ? html`<form method="post" action="/admin/events/${event.id}/replay">
              <button type="submit">Replay</button>
            </form>`
          : ''
      }
    </td>
  </tr>`;

export const renderAdminPage = (
  events: ReadonlyArray<EventSummary>,
  nowMs: number,
): HtmlEscapedString | Promise<HtmlEscapedString> =>
  html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="refresh" content="${REFRESH_SECONDS}" />
        <title>Webhook bridge: events</title>
        <style>
          ${PAGE_STYLE}
        </style>
      </head>
      <body>
        <h1>Webhook bridge</h1>
        <p class="hint">
          Latest events, newest first. This page refreshes every ${REFRESH_SECONDS} seconds.
        </p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Received</th>
                <th>Provider</th>
                <th>Event</th>
                <th>Status</th>
                <th>Deliveries</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${
                events.length === 0
                  ? html`<tr>
                      <td colspan="6">No events yet.</td>
                    </tr>`
                  : events.map(async (event) => renderRow(event, nowMs))
              }
            </tbody>
          </table>
        </div>
      </body>
    </html>`;
