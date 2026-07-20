const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const Business = require('../models/business');
const { getAuthUrl, exchangeCodeForTokens } = require('../services/googleCalendarService');

const router = express.Router();

router.get('/auth/google', requireAuth, (req, res) => {
  res.redirect(getAuthUrl(req.business.id));
});

router.get('/auth/google/callback', async (req, res) => {
  const { code, state: businessId } = req.query;
  if (!code || !businessId) return res.status(400).send('Missing code or state');

  try {
    const tokens = await exchangeCodeForTokens(code);
    if (tokens.refresh_token) {
      await Business.update(businessId, { google_refresh_token: tokens.refresh_token, google_calendar_id: 'primary' });
    }
    res.redirect('/dashboard?calendar=connected');
  } catch (err) {
    console.error('[auth] Google OAuth callback error:', err.message);
    res.status(500).send('Failed to connect Google Calendar. Please try again.');
  }
});

module.exports = router;
