const express = require('express');
const twilio = require('twilio');
const { v4: uuid } = require('uuid');
const Business = require('../models/business');
const Call = require('../models/call');
const Message = require('../models/message');
const { sendSms } = require('../services/twilioService');

const router = express.Router();
const VoiceResponse = twilio.twiml.VoiceResponse;

// Rejects any request whose X-Twilio-Signature doesn't match - without this,
// anyone who has a business's booking-link UUID (texted to every customer)
// could POST fake call events straight to these endpoints.
const validateTwilioRequest = twilio.webhook(process.env.TWILIO_AUTH_TOKEN);

// Twilio hits this when a call comes in to the business's Twilio number.
router.post('/voice/:businessId', validateTwilioRequest, async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  const twiml = new VoiceResponse();

  if (!business || !business.forward_to_number) {
    twiml.say('Sorry, this number is not currently set up. Goodbye.');
    twiml.hangup();
    return res.type('text/xml').send(twiml.toString());
  }

  const dial = twiml.dial({
    timeout: 20,
    action: `${process.env.BASE_URL}/webhooks/voice/${business.id}/dial-status`,
    answerOnBridge: true,
  });
  dial.number(business.forward_to_number);

  res.type('text/xml').send(twiml.toString());
});

// Twilio hits this after the Dial completes, no-answer, busy, or fails.
router.post('/voice/:businessId/dial-status', validateTwilioRequest, async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  const twiml = new VoiceResponse();

  if (!business) {
    twiml.hangup();
    return res.type('text/xml').send(twiml.toString());
  }

  const dialStatus = req.body.DialCallStatus; // completed | no-answer | busy | failed
  const fromNumber = req.body.From;
  const answered = dialStatus === 'completed';

  await Call.insert({
    id: uuid(),
    business_id: business.id,
    from_number: fromNumber,
    status: answered ? 'answered' : 'missed',
  });

  // Pausing the AI receptionist or turning off the text-back automation still
  // lets the call ring through to forward_to_number above - only this automated
  // follow-up is skipped.
  if (!answered && !business.paused && business.sms_text_back_enabled !== false) {
    const bookingUrl = `${process.env.BASE_URL}/book/${business.id}`;
    const body = `Hi! Sorry we missed your call at ${business.name}. We'd love to see you - pick a time that works for you here: ${bookingUrl}`;

    try {
      await sendSms({ to: fromNumber, from: business.twilio_number, body });
      await Message.insert({
        id: uuid(),
        business_id: business.id,
        direction: 'out',
        phone_number: fromNumber,
        body,
        type: 'missed_call_text',
      });
    } catch (err) {
      console.error('[voice] failed to send missed-call text-back:', err.message);
    }

    twiml.say("Sorry we're not able to take your call right now. We've just texted you a link to book a time.");
  }

  twiml.hangup();
  res.type('text/xml').send(twiml.toString());
});

module.exports = router;
