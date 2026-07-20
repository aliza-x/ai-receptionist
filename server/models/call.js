const db = require('../db');

async function insert({ id, business_id, from_number, status }) {
  const { rows } = await db.query(
    `INSERT INTO calls (id, business_id, from_number, status, recovered, created_at)
     VALUES ($1, $2, $3, $4, false, now()) RETURNING *`,
    [id, business_id, from_number, status]
  );
  return rows[0];
}

async function countTotal(businessId) {
  const { rows } = await db.query(`SELECT COUNT(*)::int AS n FROM calls WHERE business_id = $1`, [businessId]);
  return rows[0].n;
}

async function countMissed(businessId) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n FROM calls WHERE business_id = $1 AND status = 'missed'`,
    [businessId]
  );
  return rows[0].n;
}

async function countRecovered(businessId) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n FROM calls WHERE business_id = $1 AND recovered = true`,
    [businessId]
  );
  return rows[0].n;
}

async function findRecentMissedUnrecovered(businessId, fromNumber) {
  const { rows } = await db.query(
    `SELECT * FROM calls WHERE business_id = $1 AND from_number = $2 AND status = 'missed' AND recovered = false
     ORDER BY created_at DESC LIMIT 1`,
    [businessId, fromNumber]
  );
  return rows[0] || null;
}

async function markRecovered(id) {
  await db.query(`UPDATE calls SET recovered = true WHERE id = $1`, [id]);
}

module.exports = { insert, countTotal, countMissed, countRecovered, findRecentMissedUnrecovered, markRecovered };
