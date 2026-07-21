const express = require('express');
const { DateTime } = require('luxon');
const requireAuth = require('../middleware/requireAuth');
const Business = require('../models/business');
const Call = require('../models/call');
const Appointment = require('../models/appointment');
const Message = require('../models/message');
const { normalizePhone } = require('../services/phoneService');

const router = express.Router();
router.use('/dashboard', requireAuth);

// Appointment/message timestamps are stored as absolute instants (correct regardless
// of server timezone). Format them in the business's own timezone for display, rather
// than the server's - Render/Railway/Fly.io all default to UTC, which would otherwise
// show every time 4-8 hours off from what a US business/customer actually expects.
function withDisplayTime(rows, tz, field) {
  return rows.map((row) => ({
    ...row,
    display_time: DateTime.fromJSDate(new Date(row[field])).setZone(tz).toFormat('EEE M/d/yyyy, h:mm a'),
  }));
}

async function getStats(business) {
  const [totalCalls, missedCalls, recoveredCalls, totalAppointments, completed, noShows] = await Promise.all([
    Call.countTotal(business.id),
    Call.countMissed(business.id),
    Call.countRecovered(business.id),
    Appointment.countTotal(business.id),
    Appointment.countByStatus(business.id, 'completed'),
    Appointment.countByStatus(business.id, 'no_show'),
  ]);

  const finished = completed + noShows;
  const noShowRate = finished > 0 ? Math.round((noShows / finished) * 100) : 0;
  const estimatedRevenueRecovered = recoveredCalls * Number(business.avg_ticket_value || 100);

  return { totalCalls, missedCalls, recoveredCalls, totalAppointments, noShowRate, estimatedRevenueRecovered };
}

router.get('/dashboard', async (req, res) => {
  const business = req.business;
  const [stats, upcomingAppointments, recentMessages] = await Promise.all([
    getStats(business),
    Appointment.listUpcoming(business.id, 10),
    Message.listByBusiness(business.id, 10),
  ]);

  res.render('dashboard-overview', {
    business,
    stats,
    upcomingAppointments: withDisplayTime(upcomingAppointments, business.timezone, 'appointment_time'),
    recentMessages: withDisplayTime(recentMessages, business.timezone, 'created_at'),
    calendarConnected: req.query.calendar === 'connected',
  });
});

router.get('/dashboard/appointments', async (req, res) => {
  const business = req.business;
  const [all, pastNeedingConfirmation] = await Promise.all([
    Appointment.listAll(business.id),
    Appointment.listPastNeedingConfirmation(business.id),
  ]);
  const upcomingCount = all.filter((a) => new Date(a.appointment_time) >= new Date()).length;
  res.render('dashboard-appointments', {
    business,
    allAppointments: withDisplayTime(all, business.timezone, 'appointment_time'),
    pastNeedingConfirmation: withDisplayTime(pastNeedingConfirmation, business.timezone, 'appointment_time'),
    upcomingCount,
  });
});

// Message.listByBusiness() returns newest-first across every patient - fine for the
// Overview widget's quick glance, but unreadable as a conversation. Group by phone
// number, flip each group to oldest-first, and order threads by most recently active.
function groupMessagesIntoConversations(messages) {
  const byPhone = new Map();
  for (const m of messages) {
    if (!byPhone.has(m.phone_number)) byPhone.set(m.phone_number, []);
    byPhone.get(m.phone_number).push(m);
  }
  return Array.from(byPhone.entries())
    .map(([phone_number, msgs]) => ({
      phone_number,
      lastMessageAt: msgs[0].created_at,
      messages: msgs.slice().reverse(),
    }))
    .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
}

router.get('/dashboard/messages', async (req, res) => {
  const business = req.business;
  const messages = await Message.listByBusiness(business.id);
  const conversations = groupMessagesIntoConversations(withDisplayTime(messages, business.timezone, 'created_at'));

  // Messages only store phone_number - borrow a name from that number's most
  // recent booking, if any, so the thread list reads like a real inbox.
  await Promise.all(conversations.map(async (conv) => {
    const match = await Appointment.findLatestByPhone(business.id, conv.phone_number);
    conv.customer_name = match?.customer_name || null;
    conv.preview = conv.messages[conv.messages.length - 1]?.body || '';
  }));

  const activePhone = req.query.phone || conversations[0]?.phone_number || null;
  const activeConversation = conversations.find((c) => c.phone_number === activePhone) || null;

  res.render('dashboard-messages', { business, conversations, activeConversation });
});

router.get('/dashboard/messages/:phone/export', async (req, res) => {
  const business = req.business;
  const messages = await Message.listByBusiness(business.id);
  const conversations = groupMessagesIntoConversations(withDisplayTime(messages, business.timezone, 'created_at'));
  const conv = conversations.find((c) => c.phone_number === req.params.phone);
  if (!conv) return res.status(404).send('Conversation not found');

  const text = conv.messages.map((m) => `[${m.display_time}] ${m.direction === 'in' ? conv.phone_number : business.name}: ${m.body}`).join('\n');
  res.set('Content-Type', 'text/plain').set('Content-Disposition', `attachment; filename="conversation-${conv.phone_number}.txt"`).send(text);
});

router.get('/dashboard/settings', (req, res) => {
  res.render('dashboard-settings', { business: req.business });
});

router.post('/dashboard/appointments/:appointmentId/status', async (req, res) => {
  const { status } = req.body; // 'completed' | 'no_show' | 'cancelled'
  if (!['completed', 'no_show', 'cancelled'].includes(status)) {
    return res.status(400).send('Invalid status');
  }
  await Appointment.updateStatus(req.params.appointmentId, req.business.id, status);
  res.redirect('/dashboard/appointments');
});

router.post('/dashboard/settings', async (req, res) => {
  const { forward_to_number, avg_ticket_value, open_hour, close_hour, open_days, slot_minutes, faq } = req.body;
  const openDaysList = Array.isArray(open_days) ? open_days : (open_days ? [open_days] : []);
  await Business.update(req.business.id, {
    forward_to_number: normalizePhone(forward_to_number),
    avg_ticket_value: Number(avg_ticket_value),
    open_hour: Number(open_hour),
    close_hour: Number(close_hour),
    open_days: openDaysList.join(','),
    slot_minutes: Number(slot_minutes),
    faq,
  });
  res.redirect('/dashboard/settings');
});

module.exports = router;
