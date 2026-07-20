const db = require('../db');

async function insert({ id, business_id, customer_name, customer_phone, appointment_time, calendar_event_id, source, reason }) {
  const { rows } = await db.query(
    `INSERT INTO appointments (id, business_id, customer_name, customer_phone, appointment_time, calendar_event_id, source, reason, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled', now()) RETURNING *`,
    [id, business_id, customer_name, customer_phone, appointment_time, calendar_event_id || null, source || 'web', reason || null]
  );
  return rows[0];
}

async function countTotal(businessId) {
  const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM appointments WHERE business_id = $1`, [businessId]);
  return rows[0].n;
}

async function countByStatus(businessId, status) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n FROM appointments WHERE business_id = $1 AND status = $2`,
    [businessId, status]
  );
  return rows[0].n;
}

async function listUpcoming(businessId, limit) {
  const query = limit
    ? `SELECT * FROM appointments WHERE business_id = $1 AND appointment_time >= now() ORDER BY appointment_time ASC LIMIT $2`
    : `SELECT * FROM appointments WHERE business_id = $1 AND appointment_time >= now() ORDER BY appointment_time ASC`;
  const params = limit ? [businessId, limit] : [businessId];
  const { rows } = await db.query(query, params);
  return rows;
}

async function listPastNeedingConfirmation(businessId) {
  const { rows } = await db.query(
    `SELECT * FROM appointments WHERE business_id = $1 AND appointment_time < now() AND status IN ('scheduled', 'reminded')
     ORDER BY appointment_time DESC`,
    [businessId]
  );
  return rows;
}

async function updateStatus(id, businessId, status) {
  const { rows } = await db.query(
    `UPDATE appointments SET status = $3 WHERE id = $1 AND business_id = $2 RETURNING *`,
    [id, businessId, status]
  );
  return rows[0];
}

// Appointments in the next 23-25h with no reminder sent yet. Postgres does the
// timezone-correct comparison server-side, regardless of how appointment_time was written.
async function listDueForReminder() {
  const { rows } = await db.query(
    `SELECT a.*, b.name AS business_name, b.twilio_number, b.timezone
     FROM appointments a
     JOIN businesses b ON b.id = a.business_id
     WHERE a.status = 'scheduled' AND a.reminder_sent_at IS NULL
       AND a.appointment_time BETWEEN now() + interval '23 hours' AND now() + interval '25 hours'`
  );
  return rows;
}

async function markReminded(id) {
  await db.query(`UPDATE appointments SET status = 'reminded', reminder_sent_at = now() WHERE id = $1`, [id]);
}

module.exports = {
  insert, countTotal, countByStatus, listUpcoming, listPastNeedingConfirmation,
  updateStatus, listDueForReminder, markReminded,
};
