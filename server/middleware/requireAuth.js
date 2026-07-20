const Business = require('../models/business');

async function requireAuth(req, res, next) {
  if (!req.session || !req.session.businessId) {
    return res.redirect('/login');
  }
  const business = await Business.findById(req.session.businessId);
  if (!business) {
    return req.session.destroy(() => res.redirect('/login'));
  }
  req.business = business;
  next();
}

module.exports = requireAuth;
