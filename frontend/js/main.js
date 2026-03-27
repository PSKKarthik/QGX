/* ========================================
   QGX Portal - Main JavaScript
   API calls, auth helpers, navigation
   ======================================== */


// ==================== API Helper ====================

async function apiCall(endpoint, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };

  const token = localStorage.getItem('token');
  if (token) {
    options.headers['Authorization'] = `Bearer ${token}`;
  }

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_URL}${endpoint}`, options);
  const data = await response.json();

  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('qgx_user');
      window.location.href = '/frontend/pages/login/login.html';
      return;
    }
    throw new Error(data.message || 'Something went wrong');
  }

  return data;
}

// ==================== Auth Helpers ====================

function saveAuth(token, user) {
  localStorage.setItem('token', token);
  localStorage.setItem('qgx_user', JSON.stringify(user));
}

function getUser() {
  const user = localStorage.getItem('qgx_user');
  return user ? JSON.parse(user) : null;
}

function getToken() {
  return localStorage.getItem('token');
}

function isLoggedIn() {
  return !!getToken();
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('qgx_user');
  window.location.href = '/pages/login/role-select.html';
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
  if (!user) return navigateTo('/pages/login/role-select.html');

  // Redirect to role-specific dashboard
  if (user.role === 'teacher') {
    navigateTo('/pages/dashboard/teacher.html');
  } else if (user.role === 'student') {
    navigateTo('/pages/dashboard/student.html');
  } else if (user.role === 'admin') {
    navigateTo('/pages/dashboard/admin.html');
  } else {
    navigateTo('/pages/dashboard.html');
  }
}

// ==================== Route Guard ====================

function requireAuth(allowedRoles = []) {
  if (!isLoggedIn()) {
    navigateTo('/pages/login/role-select.html');
    return false;
  }

  const user = getUser();
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    navigateTo('/pages/dashboard.html');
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

// ==================== Push Notifications ====================

async function registerPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    // Fetch VAPID public key
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (!keyRes.ok) return;
    const { publicKey } = await keyRes.json();

    // Register service worker
    const reg = await navigator.serviceWorker.register('/sw.js');

    // Check existing subscription
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      // Request permission and subscribe
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    // Send subscription to backend
    const token = localStorage.getItem('token');
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(sub.toJSON()),
    });
  } catch (err) {
    console.warn('[Push] Registration failed:', err);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}
