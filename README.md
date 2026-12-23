![Events landing in the admin page, a Sheets outage retrying, then recovering](docs/demo.gif)

# Webhook bridge

**Every Stripe payment and Square sale reaches your Slack, your Google Sheet and a log file, once, even when one of them is down.**

A small, tested TypeScript service (Bun, Hono, SQLite) that receives Stripe and Square webhooks and forwards each one to the places your team already looks.

## What it promises

- **Never sends or charges twice.** An event is recorded under its provider id. A repeat delivery is acknowledged and ignored, so nothing is forwarded twice.
- **Nothing is lost if Google Sheets is down.** Each destination is retried on its own, with growing waits. The other destinations are not held up, and the event stays in the database until every destination has it.
- **Rejects fake requests.** A request whose signature does not match the provider's secret is answered `401` and stored nowhere.

When a destination keeps failing, the event moves to a dead-letter list. Fix the cause, press **Replay** on the admin page, and it is delivered.

## Try it in 30 seconds

No account and no API key needed.

```sh
git clone <this repository's URL>
cd webhook-bridge-demo
bun install && bun run demo
```

Then open <http://127.0.0.1:3000/admin>.

The demo signs sample Stripe and Square events with throwaway local keys and replays them, including a repeat delivery, a forged request, and a simulated Google Sheets outage that recovers on the third try. The events arrive one at a time over about six seconds, and the admin page refreshes every 2 seconds, so open it right away to watch them land and the retry succeed. Set `PORT` to use another port.

## How it works

```mermaid
flowchart LR
  Stripe -->|webhook| Verify
  Square -->|webhook| Verify
  Verify{{"Signature OK?"}} -->|no| Reject["401, nothing stored"]
  Verify -->|yes| Store[("SQLite: events and deliveries")]
  Store -->|already seen| Ack["200 duplicate, nothing re-sent"]
  Store --> Worker["Delivery worker: retry with backoff"]
  Worker --> Console["Console"]
  Worker --> File["File"]
  Worker --> Slack["Slack (if configured)"]
  Worker --> Sheets["Google Sheets (if configured)"]
  Worker -->|all attempts used| Dead["Dead-letter, Replay from admin"]
```

- **Stripe** `checkout.session.completed` becomes "Payment of $49.00 received from Ada Lovelace".
- **Square** `payment.created` becomes a review-request message for the customer that contains your Google review link.
- **Delivery** is retried per destination: the first retry waits 30 seconds and each next wait doubles. After 6 failed attempts the event is dead-lettered.
- **Admin page** at `/admin` is one read-only table: status, per-destination attempts, the next retry time, and a Replay button on dead events.

### Endpoints

| Method and path                 | Meaning                                                                   |
| ------------------------------- | ------------------------------------------------------------------------- |
| `POST /webhooks/stripe`         | Stripe endpoint. `401` bad signature, `400` bad payload, `200` otherwise. |
| `POST /webhooks/square`         | Square endpoint, same answers.                                            |
| `GET /admin`                    | Events table.                                                             |
| `POST /admin/events/:id/replay` | Replay a dead event. `404` unknown id, `409` event is not dead.           |
| `GET /health`                   | Liveness check.                                                           |

A webhook answers `200` with `{"status":"accepted"}`, `{"status":"duplicate"}` or `{"status":"ignored"}` for an event type the bridge does not handle.

## Run it for real

A connector turns on when its credential is present. There is no separate on/off switch.

| Variable                      | Turns on                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `STRIPE_WEBHOOK_SECRET`       | The Stripe connector (the `whsec_...` signing secret of your endpoint).              |
| `SQUARE_SIGNATURE_KEY`        | The Square connector. Needs the next two as well.                                    |
| `SQUARE_NOTIFICATION_URL`     | The exact public URL of your Square endpoint (Square signs it).                      |
| `GOOGLE_PLACE_ID`             | Your business's Google Place ID, used to build the review link.                      |
| `SLACK_WEBHOOK_URL`           | The Slack sink (an incoming webhook URL).                                            |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | The Google Sheets sink: the service account key file contents. Needs a sheet id.     |
| `GOOGLE_SHEET_ID`             | The spreadsheet that receives one row per event.                                     |
| `PORT`                        | Port to listen on. Default `3000`.                                                   |
| `HOST`                        | Address to bind. Default `127.0.0.1`.                                                |
| `DATA_DIRECTORY`              | Where the SQLite database and `outbox.jsonl` (the file sink) live. Default `./data`. |

```sh
STRIPE_WEBHOOK_SECRET=whsec_... bun run start
```

The console and file sinks are always on. The service refuses to start with no connector configured, or with a connector or Sheets credential that is only partly set, and says which variable is missing.

## Honest notes

- **Reviews are not posted automatically.** Google has no API for submitting a review. The Square connector only builds the message, with your review link, for you to send to the customer. Nothing is posted anywhere.
- **The admin page has no login.** It is read-only apart from Replay, and the server binds to `127.0.0.1` by default. Put it behind your own proxy and authentication before exposing it.
- **Delivery is at-least-once.** If the process crashes after a destination accepted a message and before the database records it, that one message can be sent again on restart.
- **Retry timing** is fixed in `PRODUCTION_POLICY` in `server/modules/delivery/deliveryPolicy.ts`. The demo uses a faster policy so the retry is visible.

## How to add a connector

Say you want a Shopify `orders/paid` connector.

1. **Describe the payload** with a zod schema in `shared/validation/`, next to `stripeEvent.ts` and `squareEvent.ts`. Parse only the fields you use.
2. **Write the connector** in `server/modules/connectors/`. It implements `Connector` from `connector.ts`: verify the signature over the raw body, parse it, and return the provider event id, the event type, and a `BridgeMessage` (or `null` for an event type to ignore). Return failures as values: `401` for a bad signature, `400` for a bad payload. Export it from `index.ts` there.
3. **Register it.** Add the provider name to `shared/validation/bridgeMessage.ts`, its credentials to `server/config.ts` (the connector is on when they are present), and the connector to `buildConnectors` in `server/composition.ts`. The route `POST /webhooks/<provider>` appears on its own.
4. **Add fixtures and a test.** Put a sample payload in `fixtures/`, then copy the shape of the tests in `server/modules/connectors/connectors.test.ts` and `server/transport/webhooks.test.ts`: a signed request is processed, a forged one is rejected.

## Develop

```sh
bun test                 # unit and integration tests
bun run validate         # types, lint, format, spelling, dead code, duplicates
```

## License

MIT. See [LICENSE](LICENSE).
