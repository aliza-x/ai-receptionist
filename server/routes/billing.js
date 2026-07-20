const express = require('express');
const { v4: uuid } = require('uuid');
const { EventName } = require('@paddle/paddle-node-sdk');
const Business = require('../models/business');
const { paddle, PLANS, createCheckoutTransaction } = require('../services/paddleService');

const router = express.Router();

router.get('/pricing', (req, res) => {
  res.render('pricing', { plans: PLANS });
});

router.post('/checkout', async (req, res) => {
  const { plan, email } = req.body;
  if (!PLANS[plan]) return res.status(400).send('Unknown plan');
  if (!email) return res.status(400).send('Email required');

  try {
    // Create the business row up front so we have a stable id to correlate the
    // Paddle transaction/webhook back to, and to redirect into onboarding with.
    let business = await Business.findByEmail(email);
    if (!business) {
      business = await Business.insert({ id: uuid(), name: 'New Business', owner_email: email });
    }

    const transaction = await createCheckoutTransaction({
      plan,
      email,
      businessId: business.id,
      successUrl: `${process.env.BASE_URL}/onboarding?business_id=${business.id}`,
    });

    res.redirect(303, transaction.checkout.url);
  } catch (err) {
    console.error('[billing] checkout error:', err.message);
    res.status(500).send('Could not start checkout. Please try again.');
  }
});

// Paddle webhook must use the raw body, mounted separately in index.js with express.raw()
router.post('/webhooks/paddle', async (req, res) => {
  if (!paddle) return res.status(500).send('Paddle not configured');

  let event;
  try {
    event = await paddle.webhooks.unmarshal(
      req.body.toString(),
      process.env.PADDLE_WEBHOOK_SECRET,
      req.headers['paddle-signature']
    );
  } catch (err) {
    console.error('[billing] webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.eventType === EventName.SubscriptionCreated) {
    const subscription = event.data;
    const businessId = subscription.customData?.businessId;
    const business = businessId ? await Business.findById(businessId) : await Business.findByEmail(subscription.customer?.email);

    if (business) {
      await Business.update(business.id, {
        paddle_customer_id: subscription.customerId,
        paddle_subscription_id: subscription.id,
        subscription_status: 'active',
        plan: subscription.customData?.plan,
      });
    } else {
      console.error('[billing] subscription.created but no matching business found for', businessId);
    }
  }

  if (event.eventType === EventName.SubscriptionCanceled) {
    const subscription = event.data;
    const business = await Business.findByPaddleSubscriptionId(subscription.id);
    if (business) await Business.update(business.id, { subscription_status: 'cancelled' });
  }

  res.json({ received: true });
});

module.exports = router;
