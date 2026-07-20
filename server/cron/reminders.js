const cron = require('node-cron');
const { DateTime } = require('luxon');
const { v4: uuid } = require('uuid');
const Appointment = require('../models/appointment');
const Message = require('../models/message');
const { sendSms } = require('../services/twilioService');

async function sendDueReminders() {
  const due = await Appointment.listDueForReminder();

  for (const appt of due) {
    const time = DateTime.fromJSDate(new Date(appt.appointment_time)).setZone(appt.timezone).toFormat("EEE MMM d 'at' h:mm a");
    const rescheduleUrl = `${process.env.BASE_URL}/book/${appt.business_id}`;
    const body = `Just a reminder - your visit at ${appt.business_name} is tomorrow, ${time}. See you then! Need to change it? ${rescheduleUrl}`;

    try {
      await sendSms({ to: appt.customer_phone, from: appt.twilio_number, body });
      await Appointment.markReminded(appt.id);
      await Message.insert({
        id: uuid(),
        business_id: appt.business_id,
        direction: 'out',
        phone_number: appt.customer_phone,
        body,
        type: 'reminder',
      });
    } catch (err) {
      console.error('[reminders] failed to send reminder for appointment', appt.id, err.message);
    }
  }

  if (due.length) console.log(`[reminders] sent ${due.length} appointment reminder(s)`);
}

function startReminderCron() {
  // Runs every 15 minutes
  cron.schedule('*/15 * * * *', () => {
    sendDueReminders().catch((err) => console.error('[reminders] cron run failed:', err.message));
  });
  console.log('[reminders] cron scheduled (every 15 min)');
}

module.exports = { startReminderCron, sendDueReminders };
