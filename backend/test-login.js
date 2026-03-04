const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();
const User = require('./models/User');

async function testLogin() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB Connected\n');

    const email = 'teacher@test.com';
    const password = 'test123';

    console.log('Testing login for:', email);
    console.log('Password:', password);
    console.log('');

    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      console.log('❌ User not found');
      return;
    }

    console.log('✅ User found:');
    console.log('  Name:', user.fullName);
    console.log('  Email:', user.email);
    console.log('  Role:', user.role);
    console.log('  Status:', user.status);
    console.log('  Approved:', user.isApproved);
    console.log('  Email Verified:', user.isEmailVerified);
    console.log('  Password hash:', user.password.substring(0, 30) + '...');
    console.log('');

    // Test password
    const isMatch = await bcrypt.compare(password, user.password);
    if (isMatch) {
      console.log('✅ Password matches!');
    } else {
      console.log('❌ Password does NOT match!');
      console.log('\nLet me hash the test password and compare:');
      const testHash = await bcrypt.hash(password, 10);
      console.log('Test hash:', testHash.substring(0, 30) + '...');
      const testMatch = await bcrypt.compare(password, testHash);
      console.log('Test hash works:', testMatch);
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
  }
}

testLogin();
