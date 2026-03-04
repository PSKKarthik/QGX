const http = require('http');

const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiI2NjBhYmMxMjNkZWY0NTYiLCJlbWFpbCI6InRlYWNoZXJAdGVzdC5jb20iLCJyb2xlIjoidGVhY2hlciIsImZ1bGxOYW1lIjoiVGVzdCBUZWFjaGVyIiwicWd4SWQiOiJURUFDSDAwMSIsImlhdCI6MTc3MjM4NDY1NCwiZXhwIjoxNzcyNDcxMDU0fQ.jaV4CJ2V2UnhPyUVgOVFtFTK49u6pZScEV25w8EIOUQ';

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: 5000,
      path,
      method,
      headers: {
        'Authorization': `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    };
    const req = http.request(opts, res => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  console.log('\n===== 1. CREATE ASSIGNMENT =====');
  const create = await request('POST', '/api/assignments', {
    title: 'Math Test', deadline: '2026-03-10T12:00:00Z',
    submissionTypes: ['text'], maxMarks: 100, xpValue: 500
  });
  console.log('Status:', create.status);
  console.log('Body:', create.body);

  console.log('\n===== 2. GET TEACHER ASSIGNMENTS =====');
  const list = await request('GET', '/api/assignments/teacher/660abc123def456');
  console.log('Status:', list.status);
  console.log('Body:', list.body.substring(0, 200));

  console.log('\n===== 3. GET LEADERBOARD =====');
  const lb = await request('GET', '/api/assignments/leaderboard/global');
  console.log('Status:', lb.status);
  console.log('Body:', lb.body.substring(0, 200));
}

run().catch(console.error);
