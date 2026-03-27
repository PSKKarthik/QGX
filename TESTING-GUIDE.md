# Student Test Workflow - Testing Guide

## ✅ Fixes Applied

### Backend Fixes:
1. **Added `/api/attempts/my-attempts` endpoint** - Gets all student attempts across all tests for stats calculation
2. **Fixed `/api/attempts/tests/:testId/start` route** - Correct URL structure for starting tests

### Frontend Fixes:
1. **student-tests.js Line 268** - Changed `/tests/verify-code` → `/tests/check-code`
2. **student-tests.js Line 273** - Changed `response.test.testId` → `response.test._id`
3. **student-tests.js Line 326** - Fixed start attempt API call to use correct URL format

## 🧪 How to Test Student Workflow

### Prerequisites:
- Server running on http://localhost:5000 ✅
- Student account logged in
- At least one active test created by a teacher

### Step 1: Load Student Tests Page
1. Open browser developer console (F12)
2. Navigate to: `http://localhost:5000/pages/tests/student-tests.html`
3. Check console for any JavaScript errors
4. Verify stats load (Completed Count, Total XP, Average Score)

**Expected API Calls:**
- `GET /api/tests/student/available` - Load available tests
- `GET /api/attempts/my-attempts` - Load student stats

### Step 2: Enter Test Code
1. Click "Enter Test Code" button
2. Modal should appear
3. Enter a valid test code (e.g., "TEST123")
4. Click "Verify Code"

**Expected API Call:**
- `POST /api/tests/check-code` with body: `{ "code": "TEST123" }`

**Expected Response:**
```json
{
  "test": {
    "_id": "...",
    "title": "Test Name",
    ...
  }
}
```

### Step 3: Confirm Start Test
1. After code verification, confirmation modal should appear
2. Shows test details (duration, questions, marks)
3. Click "Start Test" button

**Expected API Call:**
- `POST /api/attempts/tests/:testId/start` with empty body: `{}`

**Expected Response:**
```json
{
  "attempt": {
    "_id": "attemptId123",
    ...
  }
}
```

### Step 4: Take Test
1. Browser should redirect to: `take-test.html?attemptId=...`
2. Test interface should load
3. Questions should display
4. Timer should start

**Expected API Call:**
- `GET /api/attempts/:attemptId` - Load attempt details

### Step 5: Submit Answers & Complete Test
1. Answer questions
2. Click "Submit Test"
3. Confirmation dialog appears
4. After submission, redirects to results page

**Expected API Calls:**
- `POST /api/attempts/:attemptId/answer` - Save each answer
- `POST /api/attempts/:attemptId/submit` - Finalize test

## 🐛 Common Issues & Solutions

### Issue: "Server Error" when entering test code
- **Check**: Browser console for exact error message
- **Verify**: Test code exists in database
- **Ensure**: Student has access to the test (batch/QGX ID matching)

### Issue: Stats not loading (0s for all stats)
- **Check**: `/api/attempts/my-attempts` endpoint returns data
- **Test**: `curl http://localhost:5000/api/attempts/my-attempts -H "Authorization: Bearer YOUR_TOKEN"`
- **Verify**: Student has completed at least one test

### Issue: Can't start test
- **Check**: Test is "active" status
- **Check**: Test is within available time window (startTime - endTime)
- **Check**: Student hasn't exceeded max attempts
- **Check**: No existing in-progress attempt

### Issue: Questions not displaying
- **Check**: Test has questions assigned
- **Check**: Questions exist in database
- **Verify**: `/api/attempts/:attemptId` returns questions array

## 📋 API Endpoint Reference

### Student Routes:
```
GET    /api/tests/student/available          - List available tests
POST   /api/tests/check-code                 - Verify test code
GET    /api/tests/:id                        - Get test details
POST   /api/attempts/tests/:testId/start     - Start test attempt
GET    /api/attempts/:attemptId              - Get attempt details
POST   /api/attempts/:attemptId/answer       - Submit answer
POST   /api/attempts/:attemptId/submit       - Submit test
GET    /api/attempts/:attemptId/review       - View results
GET    /api/attempts/my-attempts             - Get all my attempts (stats)
```

## 🔍 Debugging Tips

1. **Open Browser DevTools** (F12) → Console tab
2. **Check Network tab** for failed API requests
3. **Look for red errors** in console
4. **Check Response** body of failed requests
5. **Verify JWT token** is present in localStorage

## ✉️ What to Report if Still Not Working

Please provide:
1. **Exact error message** from browser console
2. **Which step fails** (from Step 1-5 above)
3. **API request/response** from Network tab (if applicable)
4. **Screenshot** of the error
5. **Student account details** (username, role)
6. **Test details** (test code, status, access settings)
