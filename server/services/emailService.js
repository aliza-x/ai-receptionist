const { Resend } = require('resend');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// resend.dev's shared test address works with no domain verification - fine for
// an MVP. Swap for a verified sending domain before relying on this in production.
const FROM_ADDRESS = process.env.NOTIFICATION_FROM_EMAIL || 'AI Receptionist <onboarding@resend.dev>';

async function sendAppointmentAlert(business, appointment) {
  if (!resend || !business.notification_email) return;

  const { error } = await resend.emails.send({
    from: FROM_ADDRESS,
    to: [business.notification_email],
    subject: `New booking: ${appointment.customer_name} - ${business.name}`,
    html: `
      <p>You've got a new appointment booked at <strong>${business.name}</strong>.</p>
      <p><strong>Patient:</strong> ${appointment.customer_name}<br/>
      <strong>Phone:</strong> ${appointment.customer_phone}<br/>
      <strong>Reason:</strong> ${appointment.reason || 'Not given'}</p>
    `,
  });

  if (error) console.error('[emailService] failed to send appointment alert:', error.message || error);
}

module.exports = { sendAppointmentAlert };
