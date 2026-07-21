const express = require('express');
const twilio = require('twilio');
const { v4: uuid } = require('uuid');
const Business = require('../models/business');
const Message = require('../models/message');
const { generateReceptionistReply } = require('../services/openaiService');

const router = express.Router();
const MessagingResponse = twilio.twiml.MessagingResponse;

// Rejects any request whose X-Twilio-Signature doesn't match - see voice.js for why this matters.
const validateTwilioRequest = twilio.webhook(process.env.TWILIO_AUTH_TOKEN);

router.post('/sms/:businessId', validateTwilioRequest, async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  const twiml = new MessagingResponse();

  if (!business) {
    return res.type('text/xml').send(twiml.toString());
  }

  const fromNumber = req.body.From;
  const incomingBody = req.body.Body || '';

  await Message.insert({
    id: uuid(),
    business_id: business.id,
    direction: 'in',
    phone_number: fromNumber,
    body: incomingBody,
    type: 'other',
  });

  // Paused businesses still receive and log texts (an owner may want the history),
  // they just don't get an automated AI reply while paused.
  if (business.paused) {
    return res.type('text/xml').send(twiml.toString());
  }

  const bookingUrl = `${process.env.BASE_URL}/book/${business.id}`;
  const replyText = await generateReceptionistReply({ business, incomingMessage: incomingBody, bookingUrl });

  await Message.insert({
    id: uuid(),
    business_id: business.id,
    direction: 'out',
    phone_number: fromNumber,
    body: replyText,
    type: 'ai_reply',
  });

  twiml.message(replyText);
  res.type('text/xml').send(twiml.toString());
});

module.exports = router;
