const express = require('express');
const Business = require('../models/business');
const { hashPassword } = require('../services/authService');
const { normalizePhone } = require('../services/phoneService');

const router = express.Router();

router.get('/onboarding', async (req, res) => {
  const { business_id: businessId } = req.query;
  if (!businessId) return res.status(400).send('Missing business_id');

  const business = await Business.findById(businessId);
  if (!business) return res.status(404).send('Business not found');

  // The Paddle webhook that flips subscription_status to 'active' can land a few
  // seconds after this redirect - don't block onboarding on that race.
  res.render('onboarding', { business, error: null });
});

router.post('/onboarding/:businessId', async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  if (!business) return res.status(404).send('Not found');

  const { name, password, twilio_number, forward_to_number, timezone, avg_ticket_value, open_hour, close_hour, open_days, slot_minutes, faq } = req.body;

  if (!password || password.length < 8) {
    return res.render('onboarding', { business, error: 'Password must be at least 8 characters.' });
  }

  const password_hash = await hashPassword(password);
  // open_days arrives as a single string when only one checkbox is checked, or an array when multiple are.
  const openDaysList = Array.isArray(open_days) ? open_days : (open_days ? [open_days] : []);

  await Business.update(business.id, {
    name, twilio_number: normalizePhone(twilio_number), forward_to_number: normalizePhone(forward_to_number), timezone,
    avg_ticket_value: Number(avg_ticket_value), open_hour: Number(open_hour), close_hour: Number(close_hour),
    open_days: openDaysList.join(','), slot_minutes: Number(slot_minutes),
    faq, password_hash,
  });

  req.session.businessId = business.id;
  res.redirect('/dashboard');
});

module.exports = router;
