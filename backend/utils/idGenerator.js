const Counter = require('../models/Counter');

/**
 * Generates a unique QGX ID for a user.
 *
 * Format: [YY]QGX[R][SERIAL]
 *   YY     = last 2 digits of year (e.g., 26 for 2026)
 *   R      = role letter: S (student) or T (teacher)
 *   SERIAL = 4-character incrementing code
 *
 * Serial progression:
 *   0001 → 9999 (numeric)
 *   A001 → A999 (alpha-numeric)
 *   B001 → Z999
 *   AA01 → ZZ99 (if needed)
 *
 * Examples: 26QGXS0001, 26QGXT0042, 26QGXSA001
 */

function serialToString(num) {
  // 0001-9999: pure numeric (9999 IDs)
  if (num <= 9999) {
    return String(num).padStart(4, '0');
  }

  // A001-Z999: 1 letter + 3 digits (26 * 999 = 25,974 IDs)
  num -= 9999;
  if (num <= 25974) {
    const letterIndex = Math.floor((num - 1) / 999);
    const digitPart = ((num - 1) % 999) + 1;
    const letter = String.fromCharCode(65 + letterIndex); // A-Z
    return letter + String(digitPart).padStart(3, '0');
  }

  // AA01-ZZ99: 2 letters + 2 digits (26 * 26 * 99 = 66,924 IDs)
  num -= 25974;
  if (num <= 66924) {
    const firstIndex = Math.floor((num - 1) / (26 * 99));
    const remainder = (num - 1) % (26 * 99);
    const secondIndex = Math.floor(remainder / 99);
    const digitPart = (remainder % 99) + 1;
    const first = String.fromCharCode(65 + firstIndex);
    const second = String.fromCharCode(65 + secondIndex);
    return first + second + String(digitPart).padStart(2, '0');
  }

  throw new Error('QGX ID serial limit exceeded');
}

async function generateQGXId(role) {
  const year = new Date().getFullYear().toString().slice(-2); // "26"
  const roleLetter = role === 'student' ? 'S' : 'T';
  const key = `${year}${roleLetter}`; // e.g., "26S" or "26T"

  // Atomically increment the counter
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );

  const serial = serialToString(counter.seq);
  return `${year}QGX${roleLetter}${serial}`;
}

module.exports = { generateQGXId };
