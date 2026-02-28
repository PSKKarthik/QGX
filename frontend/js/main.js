/* ========================================
   QGX Portal - Main JavaScript
   API calls, auth helpers, navigation
   ======================================== */

const API_URL = '/api';

// ==================== API Helper ====================

async function apiCall(endpoint, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };

  const token = localStorage.getItem('qgx_token');
  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_URL}${endpoint}`, options);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Something went wrong');
  }

  return data;
}

// ==================== Auth Helpers ====================

function saveAuth(token, user) {
  localStorage.setItem('qgx_token', token);
  localStorage.setItem('qgx_user', JSON.stringify(user));
}

function getUser() {
  const user = localStorage.getItem('qgx_user');
  return user ? JSON.parse(user) : null;
}

function getToken() {
  return localStorage.getItem('qgx_token');
}

function isLoggedIn() {
  return !!getToken();
}

function logout() {
  localStorage.removeItem('qgx_token');
  localStorage.removeItem('qgx_user');
  window.location.href = '/';
}

// ==================== UI Helpers ====================

function showAlert(elementId, message, type = 'error') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = `alert alert-${type} show`;
  el.textContent = message;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideAlert(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = 'alert';
}

function setLoading(buttonEl, loading) {
  if (loading) {
    buttonEl.disabled = true;
    buttonEl.dataset.originalText = buttonEl.textContent;
    buttonEl.innerHTML = '<span class="spinner"></span>';
  } else {
    buttonEl.disabled = false;
    buttonEl.textContent = buttonEl.dataset.originalText || 'Submit';
  }
}

// ==================== Navigation ====================

function navigateTo(path) {
  window.location.href = path;
}

function goToDashboard() {
  const user = getUser();
  if (!user) return navigateTo('/');

  switch (user.role) {
    case 'student':
      navigateTo('/pages/dashboard/student.html');
      break;
    case 'teacher':
      navigateTo('/pages/dashboard/teacher.html');
      break;
    case 'admin':
      navigateTo('/pages/dashboard/admin.html');
      break;
    default:
      navigateTo('/');
  }
}

// ==================== Route Guard ====================

function requireAuth(allowedRoles = []) {
  if (!isLoggedIn()) {
    navigateTo('/');
    return false;
  }

  const user = getUser();
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    navigateTo('/');
    return false;
  }

  return true;
}

function redirectIfLoggedIn() {
  if (isLoggedIn()) {
    goToDashboard();
    return true;
  }
  return false;
}

// ==================== Phone Formatter ====================

// Accepts: "9398654789" or "+91 9398654789" or "+919398654789"
// Returns: "+919398654789"
function formatPhone(input) {
  let phone = input.replace(/[\s\-]/g, '');
  if (/^\d{10}$/.test(phone)) {
    phone = '+91' + phone;
  }
  return phone;
}
