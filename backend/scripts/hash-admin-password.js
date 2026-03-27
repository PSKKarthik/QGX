#!/usr/bin/env node
/**
 * QGX — Admin Password Hash Generator
 *
 * Run this script once to generate the bcrypt hash for your admin password.
 * Copy the printed hash into your .env file as ADMIN_PASSWORD_HASH.
 *
 * Usage:
 *   node scripts/hash-admin-password.js
 *   node scripts/hash-admin-password.js MyStrongPassword123!
 */

const bcrypt = require('bcryptjs');
const readline = require('readline');

const SALT_ROUNDS = 12;

async function hashPassword(password) {
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  console.log('\n✅ Bcrypt hash generated (salt rounds: ' + SALT_ROUNDS + ')');
  console.log('\nAdd this line to your .env file:\n');
  console.log('ADMIN_PASSWORD_HASH=' + hash);
  console.log('\n⚠️  Remove ADMIN_PASSWORD from .env after updating ADMIN_PASSWORD_HASH.');
  console.log('⚠️  Never commit your .env file to version control.\n');
}

const passArg = process.argv[2];

if (passArg) {
  hashPassword(passArg);
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('Enter admin password to hash: ', async (password) => {
    rl.close();
    if (!password || password.length < 8) {
      console.error('❌ Password must be at least 8 characters.');
      process.exit(1);
    }
    await hashPassword(password);
  });
}
