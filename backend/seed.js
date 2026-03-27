const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import models
const User = require('./models/User');

// Connect to MongoDB
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB Connected');
  } catch (error) {
    console.error('MongoDB Connection Error:', error.message);
    process.exit(1);
  }
};

// Seed Data
const seedDatabase = async () => {
  try {
    await connectDB();

    console.log('\n🌱 Starting database seed...\n');

    // Clear existing users (optional - comment out if you want to keep existing data)
    // await User.deleteMany({});
    // console.log('✓ Cleared existing users');

    // Helper function to generate QGX ID
    const generateQgxId = (role) => {
      const prefix = role.charAt(0).toUpperCase();
      const random = Math.floor(100000 + Math.random() * 900000);
      return `QGX${prefix}${random}`;
    };

    // Create test users
    const testUsers = [
      {
        fullName: 'Test Teacher',
        email: 'teacher@test.com',
        password: await bcrypt.hash('test123', 10),
        phone: '1234567890',
        role: 'teacher',
        institution: 'QGX Academy',
        department: 'Computer Science',
        subject: 'Data Structures',
        qgxId: generateQgxId('teacher'),
        isPhoneVerified: true,
        isEmailVerified: true,
        isApproved: true,
        status: 'active'
      },
      {
        fullName: 'John Smith',
        email: 'student1@test.com',
        password: await bcrypt.hash('test123', 10),
        phone: '2234567890',
        role: 'student',
        institution: 'QGX Academy',
        batch: 'CSE2026',
        qgxId: generateQgxId('student'),
        isPhoneVerified: true,
        isEmailVerified: true,
        isApproved: true,
        status: 'active',
        xp: 0
      },
      {
        fullName: 'Jane Doe',
        email: 'student2@test.com',
        password: await bcrypt.hash('test123', 10),
        phone: '3234567890',
        role: 'student',
        institution: 'QGX Academy',
        batch: 'CSE2026',
        qgxId: generateQgxId('student'),
        isPhoneVerified: true,
        isEmailVerified: true,
        isApproved: true,
        status: 'active',
        xp: 0
      },
      {
        fullName: 'Alex Johnson',
        email: 'student3@test.com',
        password: await bcrypt.hash('test123', 10),
        phone: '4234567890',
        role: 'student',
        institution: 'QGX Academy',
        batch: 'ECE2026',
        qgxId: generateQgxId('student'),
        isPhoneVerified: true,
        isEmailVerified: true,
        isApproved: true,
        status: 'active',
        xp: 0
      }
    ];

    // Insert users (skip if already exists)
    for (const userData of testUsers) {
      const existingUser = await User.findOne({ email: userData.email });
      if (existingUser) {
        console.log(`⚠️  User ${userData.email} already exists, skipping...`);
      } else {
        const user = await User.create(userData);
        console.log(`✓ Created ${user.role}: ${user.fullName} (${user.email})`);
      }
    }

    console.log('\n✅ Database seeding completed!\n');
    console.log('='.repeat(60));
    console.log('TEST CREDENTIALS:');
    console.log('='.repeat(60));
    console.log('TEACHER:');
    console.log('  Email: teacher@test.com');
    console.log('  Password: test123');
    console.log('');
    console.log('STUDENT 1:');
    console.log('  Email: student1@test.com');
    console.log('  Password: test123');
    console.log('');
    console.log('STUDENT 2:');
    console.log('  Email: student2@test.com');
    console.log('  Password: test123');
    console.log('');
    console.log('STUDENT 3:');
    console.log('  Email: student3@test.com');
    console.log('  Password: test123');
    console.log('='.repeat(60));
    console.log('\n');

    process.exit(0);
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  }
};

// Run seed
seedDatabase();
