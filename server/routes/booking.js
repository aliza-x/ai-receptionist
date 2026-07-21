const express = require('express');
const { DateTime } = require('luxon');
const { v4: uuid } = require('uuid');
const Business = require('../models/business');
const Call = require('../models/call');
const Appointment = require('../models/appointment');
const { getBusySlots, createEvent } = require('../services/googleCalendarService');
const { sendSms } = require('../services/twilioService');
const { normalizePhone } = require('../services/phoneService');
const { sendAppointmentAlert } = require('../services/emailService');

const router = express.Router();
const DAY_LOOKAHEAD = 7;
const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

async function computeAvailableSlots(business) {
  const openDays = (business.open_days || 'Mon,Tue,Wed,Thu,Fri').split(',').map((d) => d.trim());
  const tz = business.timezone || 'America/New_York';
  const now = DateTime.now().setZone(tz);
  const rangeStart = now.toUTC().toISO();
  const rangeEnd = now.plus({ days: DAY_LOOKAHEAD }).toUTC().toISO();

  let busy = [];
  if (business.google_refresh_token) {
    try {
      busy = await getBusySlots(business.google_refresh_token, business.google_calendar_id, rangeStart, rangeEnd);
    } catch (err) {
      console.error('[booking] freebusy lookup failed, showing all slots as open:', err.message);
    }
  }

  const busyIntervals = busy.map((b) => ({
    start: DateTime.fromISO(b.start),
    end: DateTime.fromISO(b.end),
  }));

  const slots = [];
  for (let d = 0; d < DAY_LOOKAHEAD; d++) {
    const day = now.plus({ days: d });
    if (!openDays.includes(DAY_ABBR[day.weekday % 7])) continue;

    let cursor = day.set({ hour: business.open_hour, minute: 0, second: 0, millisecond: 0 });
    const closeTime = day.set({ hour: business.close_hour, minute: 0, second: 0, millisecond: 0 });

    while (cursor < closeTime) {
      const slotEnd = cursor.plus({ minutes: business.slot_minutes });
      const isPast = cursor < now;
      const overlapsBusy = busyIntervals.some((b) => cursor < b.end && slotEnd > b.start);

      if (!isPast && !overlapsBusy) {
        slots.push({ start: cursor.toISO(), label: cursor.toFormat('EEE MMM d, h:mm a') });
      }
      cursor = slotEnd;
    }
  }

  return slots.slice(0, 40);
}

router.get('/book/:businessId', async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  if (!business) return res.status(404).send('Business not found');

  const slots = await computeAvailableSlots(business);
  res.render('booking', { business, slots });
});

router.post('/book/:businessId', async (req, res) => {
  const business = await Business.findById(req.params.businessId);
  if (!business) return res.status(404).send('Business not found');

  const { customerName, slotStart, reason } = req.body;
  const customerPhone = normalizePhone(req.body.customerPhone);
  if (!customerName || !customerPhone || !slotStart) {
    return res.status(400).send('Missing required fields');
  }

  const start = DateTime.fromISO(slotStart);
  const end = start.plus({ minutes: business.slot_minutes });
  let calendarEventId = null;

  if (business.google_refresh_token) {
    try {
      const event = await createEvent(business.google_refresh_token, business.google_calendar_id, {
        summary: `${customerName} - ${business.name}`,
        description: `Booked via AI receptionist. Phone: ${customerPhone}${reason ? `. Reason for visit: ${reason}` : ''}`,
        startTime: start.toISO(),
        endTime: end.toISO(),
      });
      calendarEventId = event.id;
    } catch (err) {
      console.error('[booking] failed to create calendar event:', err.message);
    }
  }

  const appointment = await Appointment.insert({
    id: uuid(),
    business_id: business.id,
    customer_name: customerName,
    customer_phone: customerPhone,
    appointment_time: start.toISO(),
    calendar_event_id: calendarEventId,
    source: 'web',
    reason: reason || null,
  });

  sendAppointmentAlert(business, appointment).catch((err) => console.error('[booking] failed to send notification email:', err.message));

  // If this phone number had a recent missed call, mark it recovered for ROI tracking.
  const recentMissedCall = await Call.findRecentMissedUnrecovered(business.id, customerPhone);
  if (recentMissedCall) {
    await Call.markRecovered(recentMissedCall.id);
  }

  const displayStart = start.setZone(business.timezone);
  const confirmBody = `You're all set! Your visit at ${business.name} is confirmed for ${displayStart.toFormat('EEE MMM d, h:mm a')}. Reply RESCHEDULE if you need to change it.`;
  try {
    await sendSms({ to: customerPhone, from: business.twilio_number, body: confirmBody });
  } catch (err) {
    console.error('[booking] failed to send confirmation SMS:', err.message);
  }

  res.render('booking-confirmed', { business, start: displayStart.toFormat('EEEE, MMMM d \'at\' h:mm a') });
});

module.exports = router;
