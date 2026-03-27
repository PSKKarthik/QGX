/**
 * Jest global setup — sets required environment variables before any test runs.
 * This keeps tests independent of a .env file.
 */

process.env.NODE_ENV          = 'test';
process.env.JWT_SECRET        = 'test_jwt_secret_at_least_32_characters_long__';
process.env.MONGODB_URI       = 'mongodb://localhost:27017/qgx_test';
process.env.ADMIN_USERNAME    = 'admin';
process.env.ADMIN_PASSWORD_HASH = '$2b$12$XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'; // placeholder
process.env.EMAIL_USER        = 'test@example.com';
process.env.EMAIL_PASS        = 'testpass';
process.env.VAPID_PUBLIC_KEY  = 'BK_test_vapid_public_key_placeholder_value_here_';
process.env.VAPID_PRIVATE_KEY = 'test_vapid_private_key_placeholder_value_here_x';
process.env.VAPID_MAILTO      = 'mailto:test@example.com';
process.env.PORT              = '5001';
