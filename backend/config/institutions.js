/**
 * QGX — Institution Configuration
 *
 * KNOWN_INSTITUTIONS is the authoritative list of institutions whose users
 * are considered "trusted" at registration time.
 *
 * HOW IT WORKS:
 *  - When a user registers, their institution field is compared against this list.
 *  - A match increments their trust score, which influences how quickly admins
 *    should approve their account.
 *  - A non-match does NOT block registration — it only means the account will
 *    show as "untrusted" in the admin approval queue for manual review.
 *  - Admins can still approve any user regardless of institution.
 *
 * HOW TO CONFIGURE PER DEPLOYMENT:
 *  Option A — Edit this file directly (requires redeploy).
 *  Option B — Set KNOWN_INSTITUTIONS in your .env as a comma-separated list:
 *             KNOWN_INSTITUTIONS="Aditya Engineering College (AEC),My College Name"
 *             The env var takes precedence over the defaults below if set.
 *
 * WHAT IS "UNTRUSTED"?
 *  An institution that does not appear in this list. The account is still
 *  valid — it just requires closer admin scrutiny before approval.
 *  Reasons a known institution might be legitimate but unlisted:
 *   - New partner institution not yet added to this list
 *   - User typed the name slightly differently
 *  Admins should use the "Unrecognized Institution Code" rejection reason when
 *  the institution cannot be verified at all.
 */

const DEFAULT_KNOWN_INSTITUTIONS = [
  'Aditya Engineering College (AEC)',
  'Aditya College of Engineering & Technology (ACET)',
  'SNS School',
];

/**
 * Get the list of known/trusted institutions.
 * Reads KNOWN_INSTITUTIONS env var first; falls back to defaults.
 * @returns {string[]}
 */
function getKnownInstitutions() {
  const envVal = process.env.KNOWN_INSTITUTIONS;
  if (envVal && envVal.trim()) {
    return envVal.split(',').map(s => s.trim()).filter(Boolean);
  }
  return DEFAULT_KNOWN_INSTITUTIONS;
}

/**
 * Check whether an institution name is on the trusted list.
 * Comparison is case-insensitive and trims whitespace.
 * @param {string} institution
 * @returns {boolean}
 */
function isKnownInstitution(institution) {
  if (!institution) return false;
  const known = getKnownInstitutions().map(s => s.toLowerCase());
  return known.includes(institution.trim().toLowerCase());
}

module.exports = { getKnownInstitutions, isKnownInstitution };
