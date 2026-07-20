require('dotenv').config();
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);

const db = require('./db');
const voiceRoutes = require('./routes/voice');
const smsRoutes = require('./routes/sms');
const bookingRoutes = require('./routes/booking');
const dashboardRoutes = require('./routes/dashboard');
const billingRoutes = require('./routes/billing');
const onboardingRoutes = require('./routes/onboarding');
const authRoutes = require('./routes/auth');
const sessionRoutes = require('./routes/session');
const { startReminderCron } = require('./cron/reminders');

const app = express();

// Render/Railway/most hosts terminate HTTPS at a proxy and forward plain HTTP
// internally. Without this, Express sees the request as http:// and both the
// Twilio signature check and secure cookies would break in production.
app.set('trust proxy', true);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Paddle webhook needs the raw body for signature verification, so mount it
// before the JSON/urlencoded body parsers touch the request.
app.use('/webhooks/paddle', express.raw({ type: 'application/json' }));

app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

app.use(session({
  store: new pgSession({ pool: db.pool, tableName: 'session', createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true, secure: process.env.NODE_ENV === 'production' },
}));

app.get('/', (req, res) => res.render('index'));

app.use('/webhooks', voiceRoutes); // /webhooks/voice/:businessId, /webhooks/voice/:businessId/dial-status
app.use('/webhooks', smsRoutes);   // /webhooks/sms/:businessId
app.use(bookingRoutes);    // /book/:businessId
app.use(dashboardRoutes);  // /dashboard, /dashboard/appointments, /dashboard/messages, /dashboard/settings
app.use(billingRoutes);    // /pricing, /checkout, /webhooks/paddle
app.use(onboardingRoutes); // /onboarding
app.use(authRoutes);       // /auth/google, /auth/google/callback
app.use(sessionRoutes);    // /login, /logout

const PORT = process.env.PORT || 3000;

db.initSchema()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`AI Receptionist running on port ${PORT}`);
      startReminderCron();
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database schema:', err.message);
    process.exit(1);
  });
