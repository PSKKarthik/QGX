/**
 * Timetable Utilities
 * Generate Jitsi URLs and attendance codes
 */

/**
 * Generate Jitsi Meet room URL
 * Auto room name: QGX-{CourseCode}-{DateDDMMMYYYY}-{TeacherId}
 * Example: QGX-M1-21Feb2026-26QGXT0001
 * @param {String} courseCode - Course code (or topic initial if no course)
 * @param {Date} date - Class date
 * @param {String} teacherId - Teacher QGX ID
 * @returns {Object} { jitsiRoom, meetUrl }
 */
function generateJitsiUrl(courseCode, date, teacherId) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  
  const day = String(date.getDate()).padStart(2, '0');
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  
  const dateStr = `${day}${month}${year}`;
  const roomName = `QGX-${courseCode}-${dateStr}-${teacherId}`;
  const meetUrl = `https://meet.jit.si/${roomName}`;
  
  return {
    jitsiRoom: roomName,
    meetUrl: meetUrl
  };
}

/**
 * Generate 6-digit alphanumeric attendance code
 * Format: XXXXXX (uppercase letters and numbers, no 0/O/1/I confusion)
 * @returns {String} 6-character code
 */
function generateAttendanceCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed confusing chars: 0,O,1,I
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Calculate duration in minutes between two time strings
 * @param {String} startTime - Format: "HH:MM"
 * @param {String} endTime - Format: "HH:MM"
 * @returns {Number} Duration in minutes
 */
function calculateDuration(startTime, endTime) {
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);
  
  const startTotalMins = startHour * 60 + startMin;
  const endTotalMins = endHour * 60 + endMin;

  const duration = endTotalMins - startTotalMins;
  return duration < 0 ? duration + 1440 : duration;
}

/**
 * Check if current time is within class attendance window
 * Window: 15 mins before start to 30 mins after end
 * @param {Date} classDate - Class date
 * @param {String} startTime - Format: "HH:MM"
 * @param {String} endTime - Format: "HH:MM"
 * @returns {Object} { canAttend: Boolean, reason: String }
 */
function checkAttendanceWindow(classDate, startTime, endTime) {
  const now = new Date();
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);
  
  const classStart = new Date(classDate);
  classStart.setHours(startHour, startMin, 0, 0);
  
  const classEnd = new Date(classDate);
  classEnd.setHours(endHour, endMin, 0, 0);
  
  const windowStart = new Date(classStart.getTime() - 15 * 60 * 1000); // 15 mins before
  const windowEnd = new Date(classEnd.getTime() + 30 * 60 * 1000); // 30 mins after
  
  if (now < windowStart) {
    return {
      canAttend: false,
      reason: 'Class has not started yet. Attendance opens 15 minutes before class.'
    };
  }
  
  if (now > windowEnd) {
    return {
      canAttend: false,
      reason: 'Attendance window has closed. You can no longer mark attendance for this class.'
    };
  }
  
  return {
    canAttend: true,
    reason: 'You can mark attendance now.',
    isLate: now > classStart,
    lateMinutes: now > classStart ? Math.floor((now - classStart) / 60000) : 0
  };
}

/**
 * Generate unique entry ID
 * Format: TE-YYYYMMDD-XXXXX (TE = Timetable Entry)
 * @returns {String}
 */
function generateEntryId() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  
  return `TE-${year}${month}${day}-${random}`;
}

/**
 * Generate unique attendance ID
 * Format: ATT-YYYYMMDD-XXXXX
 * @returns {String}
 */
function generateAttendanceId() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  
  return `ATT-${year}${month}${day}-${random}`;
}

/**
 * Parse time string to Date object for given date
 * @param {Date} date - Base date
 * @param {String} time - Format: "HH:MM"
 * @returns {Date}
 */
function parseTimeOnDate(date, time) {
  const [hour, min] = time.split(':').map(Number);
  const result = new Date(date);
  result.setHours(hour, min, 0, 0);
  return result;
}

module.exports = {
  generateJitsiUrl,
  generateAttendanceCode,
  calculateDuration,
  checkAttendanceWindow,
  generateEntryId,
  generateAttendanceId,
  parseTimeOnDate
};
