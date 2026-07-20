# AI Receptionist

Missed-call text-back, AI SMS receptionist, calendar booking, no-show reminders, ROI dashboard, and Paddle billing — for local businesses (dentists, salons, contractors, etc).

## What's built

- **Real accounts**: email/password login per business, sessions stored in Postgres (not a URL token).
- **Missed-call text-back**: business's Twilio number rings their real phone; if unanswered, the caller instantly gets a text with a booking link, and the call is logged.
- **AI SMS receptionist**: inbound texts get an AI-generated reply (OpenAI) using the business's hours/FAQ as context, nudging toward the booking link.
- **Calendar booking + sync**: public booking page reads real availability from the business's Google Calendar (freebusy) and creates the event on booking.
- **No-show reduction**: a cron job sends an SMS reminder ~24h before each appointment with a reschedule link. Owners mark past appointments completed/no-show from the dashboard.
- **ROI dashboard**: calls, missed calls, calls recovered via text-back, bookings, no-show rate, and estimated $ recovered (recovered calls × avg ticket value).
- **Paddle billing**: pricing page → Paddle hosted checkout → webhook activates the account → onboarding form (sets business details + password) → dashboard. Paddle acts as merchant of record, so there's no requirement to have your own registered business or payment-processor account to start charging customers.

**Not yet built:** live conversational voice AI (caller talks, AI answers in real time — needs Twilio Media Streams + a realtime voice model over WebSockets, a separate bigger build), multi-staff accounts per business, two-way/multi-provider calendar sync, admin panel, automated tests.

## Architecture

- Node.js + Express, server-rendered EJS views (no build step).
- **Postgres** (`pg`) — real relational database, one `businesses` row per paying customer (multi-tenant).
- **Sessions**: `express-session` + `connect-pg-simple`, stored in Postgres, not in-memory (survives restarts, safe for multiple server instances).
- **Auth**: `bcryptjs` password hashing, email/password login.
- Twilio — voice forwarding/missed-call detection + SMS.
- OpenAI — SMS auto-replies.
- Google Calendar API (OAuth2) — availability + booking.
- Paddle — subscription billing, merchant of record (handles global tax/compliance for you).
- `node-cron` — appointment reminders, runs every 15 min in-process.

## Setup

### 1. Get a Postgres database

Any of these free tiers work — just copy the connection string they give you:
- Render → New → PostgreSQL (free tier)
- Neon (neon.tech) — generous free tier, good default if you're not already on Render
- Supabase (supabase.com) — free tier, gives you a Postgres connection string under Project Settings → Database

### 2. Install and configure

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

| Var | Where to get it |
|---|---|
| `DATABASE_URL` | the Postgres connection string from step 1 |
| `SESSION_SECRET` | any long random string (`openssl rand -hex 32`) |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` | twilio.com/console |
| `OPENAI_API_KEY` | platform.openai.com/api-keys |
| `PADDLE_API_KEY` | vendors.paddle.com → Developer Tools → Authentication |
| `PADDLE_WEBHOOK_SECRET` | vendors.paddle.com → Developer Tools → Notifications (after adding the endpoint below) |
| `PADDLE_PRICE_ID_STARTER` / `PADDLE_PRICE_ID_GROWTH` | Paddle → Catalog → Products → create 2 recurring prices |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google Cloud Console → Credentials → OAuth Client (type: Web application) |
| `BASE_URL` | your deployed URL, e.g. `https://your-app.onrender.com` |

In Google Cloud Console, enable the **Google Calendar API** and add `{BASE_URL}/auth/google/callback` as an authorized redirect URI.

In Paddle, add a notification destination pointing to `{BASE_URL}/webhooks/paddle`, subscribed to `subscription.created` and `subscription.canceled`. Start with `PADDLE_ENVIRONMENT=sandbox` and Paddle's sandbox dashboard/test cards until you've confirmed the full flow, then switch to `production` and live keys.

**Selling to US customers as an individual with no registered business (India or elsewhere):** Paddle is a merchant of record — it's legally the seller, handles the actual card processing, tax, and compliance, and pays you out (in USD, monthly, once your balance clears the payout threshold). That's why this app uses Paddle instead of Stripe: Stripe requires a registered business entity in most countries including India, which blocks individuals/students from signing up at all. Paddle accepts individual sellers directly.

The database schema (businesses, calls, appointments, messages, session tables) is created automatically on first boot — no migration step needed.

### 3. Run locally

```bash
npm run dev
```

Visit `http://localhost:3000`.

### 4. Deploy

Render, Railway, or Fly.io all work well for this (plain Node web service, no special config beyond the env vars above). Point `BASE_URL`, the Google OAuth redirect URI, and the Paddle notification destination at your live deployment URL once it's up.

## Selling this to a business (per-customer setup)

1. They subscribe via `/pricing` → Paddle's hosted checkout → land on `/onboarding` → set business name, password, real phone number, hours, avg ticket value.
2. They're logged in immediately and land on `/dashboard`.
3. Buy a Twilio number for them (or have them port one), and set its **Voice webhook** to `{BASE_URL}/webhooks/voice/{businessId}` and **SMS webhook** to `{BASE_URL}/webhooks/sms/{businessId}` (both shown on their Settings page).
4. They click "Connect Google Calendar" on the dashboard to sync availability.
5. Done — missed calls now text back, bookings sync to their calendar, reminders go out automatically, and the dashboard shows recovered revenue.

Going forward they log in at `/login` with their email + password like any normal SaaS product.

## A note on testing the Twilio webhooks locally

`/webhooks/voice/*` and `/webhooks/sms/*` verify Twilio's `X-Twilio-Signature` header using `TWILIO_AUTH_TOKEN` — any request without a valid signature gets rejected (400/403), including your own `curl`/Postman test requests. This is intentional: the `businessId` in those URLs is the same one texted to every customer in the booking link, so without this check anyone who saw a booking text could POST fake call/message events straight to your server. To test these two routes for real, either point a real Twilio number at an `ngrok` tunnel of your local server, or use Twilio's console webhook tester — plain `curl` won't get past the signature check, which is the point.

## Known limitations to know about before you sell hard

- No multi-user/staff accounts per business — one login per business.
- Booking slot generation assumes a single, simple daily hour range (no lunch breaks, no per-day overrides).
- No password-reset flow yet (if an owner forgets their password, you'd reset it manually in the database for now).
- No retry/dead-letter handling if an SMS or calendar call fails — it logs and moves on.
- No automated tests.
- The Paddle integration was built from Paddle's documentation without a live Paddle account to test against (unlike the rest of this app, which was verified end-to-end). Test the full `/pricing` → checkout → `/onboarding` → webhook flow yourself in Paddle's **sandbox** environment before flipping `PADDLE_ENVIRONMENT` to `production` - particularly double-check that `subscription.created` webhook events actually carry `customData.businessId` the way `paddleService.js` expects.
