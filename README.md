# mock-payment

A small Express + TypeScript service that creates Stripe Checkout sessions (currency: AED) and returns a payment link.

## Prerequisites

- Node.js 20 or later and npm
- A Stripe account with a **test** secret key (`sk_test_...`) from https://dashboard.stripe.com/test/apikeys
- Docker (only if you want to run it in a container)

## Configuration

Copy the example env file and fill in your key:

```bash
cp .env-example .env
```

| Variable            | Required | Default       | Description                                              |
| ------------------- | -------- | ------------- | -------------------------------------------------------- |
| `STRIPE_SECRET_KEY` | yes      | –             | Stripe secret key. Use a `sk_test_...` key for testing.  |
| `PORT`              | no       | `3000`        | Port the server listens on.                              |
| `LOG_LEVEL`         | no       | `info`        | `debug`, `info`, `warn` or `error`.                      |
| `NODE_ENV`          | no       | `development` | `production` switches logs to one JSON object per line.  |

`.env` is git-ignored; never commit real keys.

## Run locally (development)

```bash
npm install
npm run dev
```

The server restarts automatically when files in `src/` change.

## Run locally (production build)

```bash
npm install
npm run build
npm start
```

`npm run build` compiles TypeScript into `dist/`, and `npm start` runs `dist/server.js`.

## Run with Docker

```bash
docker compose up --build -d
```

The container reads `.env` at runtime (the key is not baked into the image). To expose it on a different host port, set `HOST_PORT`, e.g. `HOST_PORT=8080 docker compose up -d`.

View logs and stop it:

```bash
docker compose logs -f
docker compose down
```

## Using the API

### Create a payment

`POST /api/create-payment` with `name`, `email` and `amount` (a whole number of AED):

```bash
curl -X POST http://localhost:3000/api/create-payment \
  -H "Content-Type: application/json" \
  -d '{"name": "Jane Doe", "email": "jane@example.com", "amount": 100}'
```

Response:

```json
{
  "success": true,
  "customer": "Jane Doe",
  "email": "jane@example.com",
  "amount": 100,
  "payment_url": "https://checkout.stripe.com/c/pay/cs_test_...",
  "checkout_link": "http://localhost:3000/pay/cs_test_...",
  "session_id": "cs_test_..."
}
```

Open `checkout_link` in a browser. It redirects to the full Stripe Checkout page (long `payment_url`s often get cut off when clicked from a terminal). In test mode, pay with card `4242 4242 4242 4242`, any future expiry date and any CVC.

### Payment link redirect

`GET /pay/:sessionId` redirects to Stripe Checkout. It returns `410` if the session is already completed or expired, and `404` if it doesn't exist.

## Logging

Every request is logged with a request id, method, path, status and duration. The id is also returned in the `X-Request-Id` response header, so you can match a response to its log lines (send your own `X-Request-Id` header to set it).

- Development: readable lines, e.g.
  `2026-11-27T12:09:17.307Z INFO  Checkout session created requestId=... sessionId=cs_test_... email=ja***@example.com amount=100`
- Production (`NODE_ENV=production`): JSON lines, ready for log collectors.
- Warnings and errors go to stderr; everything else to stdout.
- Customer emails are masked, and secret keys are never logged. Stripe errors include their error code and Stripe request id; stack traces are only logged at `LOG_LEVEL=debug`.
