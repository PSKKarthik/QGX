/* ========================================
   QGX Portal - Main JavaScript
   API calls, auth helpers, navigation
   ======================================== */

const API_URL = 'http://localhost:5000/api';

// ==================== API Helper ====================

async function apiCall(endpoint, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };

  // Attach JWT token if exists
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
  window.location.href = '/frontend/index.html';
}

// ==================== UI Helpers ====================

function showAlert(elementId, message, type = 'error') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = `alert alert-${type} show`;
  el.textContent = message;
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

// Redirect to dashboard based on role
function goToDashboard() {
  const user = getUser();
  if (!user) return navigateTo('/frontend/index.html');

  switch (user.role) {
    case 'student':
      navigateTo('/frontend/pages/dashboard/student.html');
      break;
    case 'teacher':
      navigateTo('/frontend/pages/dashboard/teacher.html');
      break;
    case 'admin':
      navigateTo('/frontend/pages/dashboard/admin.html');
      break;
    default:
      navigateTo('/frontend/index.html');
  }
}

// ==================== Route Guard ====================

function requireAuth(allowedRoles = []) {
  if (!isLoggedIn()) {
    navigateTo('/frontend/index.html');
    return false;
  }

  const user = getUser();
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    navigateTo('/frontend/index.html');
    return false;
  }

  return true;
}

// If already logged in and on login/landing page, redirect to dashboard
function redirectIfLoggedIn() {
  if (isLoggedIn()) {
    goToDashboard();
    return true;
  }
  return false;
}
