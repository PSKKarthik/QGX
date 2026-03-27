// Central API configuration — change this one line for all environments
const API_URL = 'http://localhost:5000/api';

// ==================== Shared Utilities ====================
// Defined here so standalone pages (not loading main.js) get them.
// On pages that DO load main.js, main.js's function apiCall() overrides this one.

function getAuthToken() {
  return localStorage.getItem('token');
}

async function apiCall(endpoint, method = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${getAuthToken()}`,
  };
  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);
  try {
    const response = await fetch(`${API_URL}${endpoint}`, options);
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('qgx_user');
        window.location.href = '/frontend/pages/login/login.html';
        return;
      }
      throw new Error(data.message || 'API request failed');
    }
    return data;
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  const colors = { success: 'bg-green-500', warning: 'bg-yellow-500', error: 'bg-red-500' };
  const icons  = { success: 'check-circle', warning: 'exclamation-triangle', error: 'times-circle' };
  toast.className = `fixed top-4 right-4 z-50 px-6 py-4 rounded-lg shadow-lg text-white font-semibold ${colors[type] || colors.error}`;
  toast.innerHTML = `<i class="fas fa-${icons[type] || icons.error} mr-2"></i>${message}`;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.transform = 'translateX(400px)';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}
