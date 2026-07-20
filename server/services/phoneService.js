const { parsePhoneNumberWithError } = require('libphonenumber-js');

// Normalizes to E.164 (matching Twilio's own format for `From`) so a customer typing
// "(555) 666-7777" into the booking form matches the "+15556667777" Twilio logged for
// their missed call, and so Twilio always receives a deliverable number. Falls back to
// the raw input on anything unparseable rather than blocking the booking.
function normalizePhone(raw, defaultCountry = 'US') {
  if (!raw) return raw;
  try {
    const parsed = parsePhoneNumberWithError(raw, defaultCountry);
    return parsed.isValid() ? parsed.number : raw;
  } catch {
    return raw;
  }
}

module.exports = { normalizePhone };
