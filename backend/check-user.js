const mongoose = require('mongoose');
require('dotenv').config();
const User = require('./models/User');

async function checkUser() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB Connected');

    const userId = '69a82b2047235ed6bf924830';
    console.log('\nSearching for user ID:', userId);
    
    const user = await User.findById(userId);
    if (user) {
      console.log('✅ User found:');
      console.log('  Name:', user.fullName);
      console.log('  Email:', user.email);
      console.log('  Role:', user.role);
      console.log('  _id:', user._id);
    } else {
      console.log('❌ User not found');
      
      // List all teachers to debug
      console.log('\nAll teachers in database:');
      const teachers = await User.find({ role: 'teacher' });
      teachers.forEach(t => {
        console.log('  -', t.fullName, '(', t.email, ')', 'ID:', t._id);
      });
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
  }
}

checkUser();
