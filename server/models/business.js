const db = require('../db');

const COLUMNS = [
  'name', 'owner_email', 'password_hash', 'forward_to_number', 'twilio_number', 'address',
  'notification_email', 'sms_text_back_enabled', 'paused',
  'avg_ticket_value', 'business_hours', 'open_days', 'open_hour', 'close_hour',
  'slot_minutes', 'timezone', 'faq', 'google_refresh_token', 'google_calendar_id',
  'paddle_customer_id', 'paddle_subscription_id', 'subscription_status', 'plan',
];

const INSERT_DEFAULTS = {
  avg_ticket_value: 100,
  business_hours: 'Mon-Fri 9am-5pm',
  open_days: 'Mon,Tue,Wed,Thu,Fri',
  open_hour: 9,
  close_hour: 17,
  slot_minutes: 30,
  timezone: 'America/New_York',
  faq: '',
  subscription_status: 'inactive',
  sms_text_back_enabled: true,
  paused: false,
};

async function findById(id) {
  const { rows } = await db.query('SELECT * FROM businesses WHERE id = $1', [id]);
  return rows[0] || null;
}

async function findByEmail(email) {
  const { rows } = await db.query('SELECT * FROM businesses WHERE owner_email = $1', [email]);
  return rows[0] || null;
}

async function findByPaddleSubscriptionId(subscriptionId) {
  const { rows } = await db.query('SELECT * FROM businesses WHERE paddle_subscription_id = $1', [subscriptionId]);
  return rows[0] || null;
}

async function insert(fields) {
  const merged = { ...INSERT_DEFAULTS, ...fields, created_at: new Date() };
  const keys = Object.keys(merged).filter((k) => k === 'id' || k === 'created_at' || COLUMNS.includes(k));
  const values = keys.map((k) => merged[k]);
  const placeholders = keys.map((_, i) => `$${i + 1}`);
  const { rows } = await db.query(
    `INSERT INTO businesses (${keys.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
    values
  );
  return rows[0];
}

async function update(id, fields) {
  const keys = Object.keys(fields).filter((k) => COLUMNS.includes(k));
  if (!keys.length) return findById(id);
  const setClause = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const values = [id, ...keys.map((k) => fields[k])];
  const { rows } = await db.query(
    `UPDATE businesses SET ${setClause} WHERE id = $1 RETURNING *`,
    values
  );
  return rows[0];
}

module.exports = { findById, findByEmail, findByPaddleSubscriptionId, insert, update };
