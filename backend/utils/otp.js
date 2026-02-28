/**
 * Generates a random 6-digit OTP code.
 * Returns a string like "482917"
 */
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Returns a Date object 10 minutes from now.
 * Used as expiry time for OTP/PIN codes.
 */
function getOTPExpiry() {
  return new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
}

module.exports = { generateOTP, getOTPExpiry };
