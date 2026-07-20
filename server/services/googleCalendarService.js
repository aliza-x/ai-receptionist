const { google } = require('googleapis');

function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

function getAuthUrl(businessId) {
  const oauth2Client = getOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/calendar'],
    state: businessId,
  });
}

async function exchangeCodeForTokens(code) {
  const oauth2Client = getOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  return tokens; // includes refresh_token on first consent
}

function getCalendarClient(refreshToken) {
  const oauth2Client = getOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return google.calendar({ version: 'v3', auth: oauth2Client });
}

async function getBusySlots(refreshToken, calendarId, timeMin, timeMax) {
  const calendar = getCalendarClient(refreshToken);
  const res = await calendar.freebusy.query({
    requestBody: {
      timeMin,
      timeMax,
      items: [{ id: calendarId || 'primary' }],
    },
  });
  const key = calendarId || 'primary';
  return res.data.calendars[key]?.busy || [];
}

async function createEvent(refreshToken, calendarId, { summary, description, startTime, endTime, attendeeEmail }) {
  const calendar = getCalendarClient(refreshToken);
  const event = {
    summary,
    description,
    start: { dateTime: startTime },
    end: { dateTime: endTime },
  };
  if (attendeeEmail) {
    event.attendees = [{ email: attendeeEmail }];
  }
  const res = await calendar.events.insert({
    calendarId: calendarId || 'primary',
    requestBody: event,
  });
  return res.data;
}

module.exports = { getAuthUrl, exchangeCodeForTokens, getBusySlots, createEvent };
