const { Paddle, Environment } = require('@paddle/paddle-node-sdk');

const paddle = process.env.PADDLE_API_KEY
  ? new Paddle(process.env.PADDLE_API_KEY, {
      environment: process.env.PADDLE_ENVIRONMENT === 'production' ? Environment.production : Environment.sandbox,
    })
  : null;

const PLANS = {
  starter: {
    name: 'Starter',
    priceId: process.env.PADDLE_PRICE_ID_STARTER,
    price: 199,
    features: ['Missed-call text-back', 'Web booking page + calendar sync', 'No-show reminders'],
  },
  growth: {
    name: 'Growth',
    priceId: process.env.PADDLE_PRICE_ID_GROWTH,
    price: 399,
    features: ['Everything in Starter', 'AI SMS receptionist (Q&A + booking)', 'ROI / analytics dashboard'],
  },
};

// Paddle rejects a second customer with the same email (customer_already_exists) -
// on retry (failed checkout, re-visiting pricing), reuse the existing customer instead.
async function findOrCreateCustomer(email) {
  try {
    return await paddle.customers.create({ email });
  } catch (err) {
    if (String(err?.code) !== 'customer_already_exists') throw err;
    const existing = await paddle.customers.list({ email: [email] });
    const first = existing?.data?.[0] ?? (await existing?.next?.());
    if (!first) throw err;
    return first;
  }
}

async function createCheckoutTransaction({ plan, email, businessId, successUrl }) {
  if (!paddle) throw new Error('Paddle not configured');
  const planConfig = PLANS[plan];
  if (!planConfig || !planConfig.priceId) throw new Error(`Unknown or unconfigured plan: ${plan}`);

  const customer = await findOrCreateCustomer(email);

  const transaction = await paddle.transactions.create({
    items: [{ priceId: planConfig.priceId, quantity: 1 }],
    customerId: customer.id,
    customData: { businessId, plan },
    checkout: { url: successUrl },
  });

  return transaction; // transaction.checkout.url is the hosted page to redirect to
}

module.exports = { paddle, PLANS, createCheckoutTransaction };
