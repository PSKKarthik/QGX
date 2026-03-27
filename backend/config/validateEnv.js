/**
 * QGX — Environment Variable Validation
 *
 * Called at server startup. If any CRITICAL variable is missing or empty,
 * the process exits immediately with a clear error message.
 * WARNING variables are logged but do not prevent startup.
 */

const REQUIRED = [
  { key: 'MONGODB_URI',          hint: 'MongoDB connection string (mongodb+srv://...)' },
  { key: 'JWT_SECRET',           hint: 'Random 64-char hex string. Run: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"' },
  { key: 'ADMIN_USERNAME',       hint: 'Admin login username' },
  { key: 'ADMIN_PASSWORD_HASH',  hint: 'Bcrypt hash of admin password. Run: node scripts/hash-admin-password.js' },
  { key: 'EMAIL_USER',           hint: 'Gmail address used to send OTPs and notifications' },
  { key: 'EMAIL_PASS',           hint: 'Gmail App Password (not your regular password)' },
  { key: 'VAPID_PUBLIC_KEY',     hint: 'VAPID public key. Run: npx web-push generate-vapid-keys' },
  { key: 'VAPID_PRIVATE_KEY',    hint: 'VAPID private key. Run: npx web-push generate-vapid-keys' },
  { key: 'VAPID_MAILTO',         hint: 'mailto:you@example.com — used in VAPID subject' },
];

const WARNED = [
  { key: 'GROQ_API_KEY',    hint: 'Groq API key for AI question generation. Get at https://console.groq.com/keys' },
  { key: 'FRONTEND_URL',    hint: 'Frontend origin for CORS (e.g. http://localhost:3000)' },
  { key: 'PORT',            hint: 'HTTP port (defaults to 5000 if omitted)' },
];

// Validation rules beyond "non-empty"
const VALIDATORS = {
  JWT_SECRET: (v) => v.length >= 32 || 'JWT_SECRET must be at least 32 characters long',
  ADMIN_PASSWORD_HASH: (v) => v.startsWith('$2') || 'ADMIN_PASSWORD_HASH does not look like a bcrypt hash (should start with $2b$ or $2a$)',
  VAPID_MAILTO: (v) => v.startsWith('mailto:') || 'VAPID_MAILTO must start with "mailto:"',
};

module.exports = function validateEnv() {
  let hasError = false;

  for (const { key, hint } of REQUIRED) {
    const value = process.env[key];
    if (!value || value.trim() === '') {
      console.error(`\n❌ [ENV] Missing required variable: ${key}`);
      console.error(`   → ${hint}`);
      hasError = true;
      continue;
    }

    if (VALIDATORS[key]) {
      const result = VALIDATORS[key](value.trim());
      if (result !== true) {
        console.error(`\n❌ [ENV] Invalid value for ${key}: ${result}`);
        hasError = true;
      }
    }
  }

  for (const { key, hint } of WARNED) {
    if (!process.env[key] || process.env[key].trim() === '') {
      console.warn(`⚠️  [ENV] Optional variable not set: ${key} — ${hint}`);
    }
  }

  if (hasError) {
    console.error('\n🚫 Server refused to start due to missing/invalid environment variables.');
    console.error('   Copy backend/.env.example to backend/.env and fill in all values.\n');
    process.exit(1);
  }

  console.log('✓ Environment variables validated');
};
