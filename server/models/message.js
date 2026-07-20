const db = require('../db');

async function insert({ id, business_id, direction, phone_number, body, type }) {
  const { rows } = await db.query(
    `INSERT INTO messages (id, business_id, direction, phone_number, body, type, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING *`,
    [id, business_id, direction, phone_number, body, type]
  );
  return rows[0];
}

async function listByBusiness(businessId, limit) {
  const query = limit
    ? `SELECT * FROM messages WHERE business_id = $1 ORDER BY created_at DESC LIMIT $2`
    : `SELECT * FROM messages WHERE business_id = $1 ORDER BY created_at DESC`;
  const params = limit ? [businessId, limit] : [businessId];
  const { rows } = await db.query(query, params);
  return rows;
}

module.exports = { insert, listByBusiness };
