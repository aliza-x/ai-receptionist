const express = require('express');
const Business = require('../models/business');
const { verifyPassword } = require('../services/authService');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session?.businessId) return res.redirect('/dashboard');
  res.render('login', { error: null });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const business = await Business.findByEmail(email || '');
  const valid = business && (await verifyPassword(password || '', business.password_hash));

  if (!valid) {
    return res.render('login', { error: 'Invalid email or password.' });
  }

  req.session.businessId = business.id;
  res.redirect('/dashboard');
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

module.exports = router;
