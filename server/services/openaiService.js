const OpenAI = require('openai');

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

async function generateReceptionistReply({ business, incomingMessage, bookingUrl }) {
  const fallback = `Thanks for reaching out to ${business.name}! Book a time here: ${bookingUrl}`;

  if (!openai) {
    console.warn('[openaiService] OpenAI not configured, using fallback reply');
    return fallback;
  }

  const systemPrompt = `You are the AI receptionist for "${business.name}", a small business.
Business hours: ${business.business_hours || 'not specified'}.
FAQ / context: ${business.faq || 'none provided'}.
A customer just texted the business number. Reply in under 320 characters, warm and concise, in plain text (no markdown).
If they want to book, mention this booking link: ${bookingUrl}
If you don't know the answer, tell them the team will follow up shortly, and still include the booking link if relevant.`;

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: incomingMessage },
      ],
      max_tokens: 150,
      temperature: 0.4,
    });
    return completion.choices[0]?.message?.content?.trim() || fallback;
  } catch (err) {
    console.error('[openaiService] generateReceptionistReply error:', err.message);
    return fallback;
  }
}

module.exports = { generateReceptionistReply };
