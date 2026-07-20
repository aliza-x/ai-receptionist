const twilio = require('twilio');

const client = (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN)
  ? twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
  : null;

async function sendSms({ to, from, body }) {
  if (!client) {
    console.warn('[twilioService] Twilio not configured, skipping SMS send:', { to, body });
    return null;
  }
  return client.messages.create({ to, from, body });
}

module.exports = { client, sendSms };
