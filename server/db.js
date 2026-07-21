const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: false },
});

// node-postgres emits 'error' on the pool when an idle client hits a backend/network
// error. With no listener, Node treats that as an uncaught exception and crashes the
// whole process over a single transient connection blip - log it and keep running.
pool.on('error', (err) => {
  console.error('[db] unexpected error on idle Postgres client:', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

// Defaults are applied in the model layer at insert time rather than via SQL
// DEFAULT clauses, so every row is created with explicit, predictable values.
async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS businesses (
      id UUID PRIMARY KEY,
      name TEXT NOT NULL,
      owner_email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      forward_to_number TEXT,
      twilio_number TEXT,
      address TEXT,
      notification_email TEXT,
      sms_text_back_enabled BOOLEAN,
      paused BOOLEAN,
      avg_ticket_value NUMERIC,
      business_hours TEXT,
      open_days TEXT,
      open_hour INTEGER,
      close_hour INTEGER,
      slot_minutes INTEGER,
      timezone TEXT,
      faq TEXT,
      google_refresh_token TEXT,
      google_calendar_id TEXT,
      paddle_customer_id TEXT,
      paddle_subscription_id TEXT,
      subscription_status TEXT,
      plan TEXT,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calls (
      id UUID PRIMARY KEY,
      business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      from_number TEXT,
      status TEXT NOT NULL,
      recovered BOOLEAN NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id UUID PRIMARY KEY,
      business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      customer_name TEXT,
      customer_phone TEXT,
      appointment_time TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL,
      source TEXT NOT NULL,
      calendar_event_id TEXT,
      reason TEXT,
      reminder_sent_at TIMESTAMPTZ,
      review_requested_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id UUID PRIMARY KEY,
      business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      direction TEXT NOT NULL,
      phone_number TEXT,
      body TEXT,
      type TEXT,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_calls_business ON calls(business_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_business ON appointments(business_id);
    CREATE INDEX IF NOT EXISTS idx_appointments_time ON appointments(appointment_time);
    CREATE INDEX IF NOT EXISTS idx_messages_business ON messages(business_id);
  `);
}

module.exports = { pool, query, initSchema };
