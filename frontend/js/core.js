/**
 * QGX Core — shared utilities for all pages
 * Supersedes main.js + config.js
 *
 * Import order on every page:
 *   1. tokens.css (design tokens)
 *   2. core.js (this file)
 *   Then page-specific CSS and JS
 */

'use strict';

// Apply saved theme immediately on script load to prevent flash of wrong theme
(function () {
  const t = localStorage.getItem('qgx_theme');
  if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
})();

/* ============================================================
   CONFIG
   ============================================================ */

// Use an environment-injected value if set, or auto-detect based on host.
// In production, set window.QGX_API_URL before loading core.js.
// Locally, falls back to localhost:5000.
const API_URL = (typeof window !== 'undefined' && window.QGX_API_URL)
  ? window.QGX_API_URL
  : (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:5000/api/v1'
    : `${window.location.protocol}//${window.location.hostname}/api/v1`;

/* ============================================================
   AUTH HELPERS
   ============================================================ */

const AUTH_KEY_TOKEN = 'qgx_token';
const AUTH_KEY_USER  = 'qgx_user';

function getToken() {
  // Token is now stored in httpOnly cookie — not accessible via JS.
  // Kept as no-op for backward compatibility with pages that check getToken().
  return null;
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY_USER) || 'null');
  } catch {
    return null;
  }
}

function saveAuth(token, user) {
  // Token is stored as an httpOnly cookie by the backend — do not put it in localStorage.
  // Only persist non-sensitive user metadata for UI use.
  localStorage.setItem(AUTH_KEY_USER, JSON.stringify(user));
}

function clearAuth() {
  localStorage.removeItem(AUTH_KEY_TOKEN);
  localStorage.removeItem(AUTH_KEY_USER);
}

function isLoggedIn() {
  // Check for persisted user metadata (token lives in httpOnly cookie).
  return !!getUser();
}

/**
 * Redirect to login if not authenticated, or if role doesn't match.
 * @param {string|string[]} [requiredRole] - e.g. 'student', or ['student','teacher']
 */
function requireAuth(requiredRole) {
  if (!isLoggedIn()) {
    window.location.replace('/frontend/pages/auth/login.html');
    return;
  }
  if (requiredRole) {
    const user = getUser();
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (!user || !allowed.includes(user.role)) {
      window.location.replace('/frontend/pages/auth/login.html');
    }
  }
}

function logout() {
  // Ask the backend to clear the httpOnly cookie, then wipe local state.
  fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).catch(() => {});
  clearAuth();
  window.location.replace('/frontend/pages/auth/login.html');
}

/* ============================================================
   API
   ============================================================ */

/**
 * Make an authenticated API call.
 * @param {string} endpoint - path after /api (e.g. '/auth/login')
 * @param {string} [method='GET']
 * @param {object|null} [body]
 * @param {object} [options]
 * @param {boolean} [options.skipAuth=false] - skip adding Authorization header
 * @returns {Promise<any>} - parsed JSON response data
 * @throws {Error} - with user-friendly message
 */
async function apiCall(endpoint, method = 'GET', body = null, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

  let res;
  try {
    res = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers,
      credentials: 'include', // send httpOnly auth cookie automatically
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw new Error('Network error — check your connection and try again.');
  }

  // Handle auth errors
  if (res.status === 401) {
    clearAuth();
    window.location.replace('/frontend/pages/auth/login.html');
    throw new Error('Session expired. Please log in again.');
  }

  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    const msg = data?.message || _httpErrorMessage(res.status);
    const err = new Error(msg);
    err.data = data;
    err.status = res.status;
    throw err;
  }

  return data;
}

/** Upload a file (FormData) — no Content-Type header (browser sets boundary). */
async function apiUpload(endpoint, formData, method = 'POST') {
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };

  let res;
  try {
    res = await fetch(`${API_URL}${endpoint}`, { method, headers, credentials: 'include', body: formData });
  } catch {
    throw new Error('Network error — check your connection and try again.');
  }

  if (res.status === 401) {
    clearAuth();
    window.location.replace('/frontend/pages/auth/login.html');
    throw new Error('Session expired. Please log in again.');
  }

  let data;
  try { data = await res.json(); } catch { data = {}; }

  if (!res.ok) {
    const err = new Error(data?.message || _httpErrorMessage(res.status));
    err.data = data;
    err.status = res.status;
    throw err;
  }

  return data;
}

function _httpErrorMessage(status) {
  const map = {
    400: 'Invalid request. Check your input and try again.',
    403: "You don't have permission to perform this action.",
    404: 'The requested resource was not found.',
    409: 'A conflict occurred. The resource may already exist.',
    422: 'Validation failed. Check the form and try again.',
    429: 'Too many requests. Please wait a moment and try again.',
    500: 'Server error. Please try again later.',
    503: 'Service unavailable. Please try again later.',
  };
  return map[status] || `Unexpected error (HTTP ${status}).`;
}

/* ============================================================
   TOAST NOTIFICATIONS
   ============================================================ */

/** @type {HTMLElement|null} */
let _toastContainer = null;

function _getToastContainer() {
  if (!_toastContainer) {
    _toastContainer = document.getElementById('toast-container');
    if (!_toastContainer) {
      _toastContainer = document.createElement('div');
      _toastContainer.id = 'toast-container';
      document.body.appendChild(_toastContainer);
    }
  }
  return _toastContainer;
}

const _TOAST_ICONS = {
  success: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  error:   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  info:    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
};

/**
 * Show a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'warning'|'info'} type
 * @param {number} [duration=4000] ms, 0 = persistent
 */
function toast(message, type = 'info', duration = 4000) {
  const container = _getToastContainer();

  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', 'alert');
  el.setAttribute('aria-live', 'polite');

  el.innerHTML = `
    <span class="toast-icon" aria-hidden="true">${_TOAST_ICONS[type] || _TOAST_ICONS.info}</span>
    <span class="toast-content">
      <span class="toast-message">${escapeHtml(message)}</span>
    </span>
    <button class="toast-dismiss" aria-label="Dismiss notification" type="button">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
    ${duration > 0 ? `<span class="toast-progress" style="animation-duration:${duration}ms"></span>` : ''}
  `;

  const dismiss = () => {
    el.classList.add('dismissing');
    setTimeout(() => el.remove(), 200);
  };

  el.querySelector('.toast-dismiss').addEventListener('click', dismiss);
  container.appendChild(el);

  if (duration > 0) {
    setTimeout(dismiss, duration);
  }

  return { dismiss };
}

/* ============================================================
   MODAL
   ============================================================ */

/**
 * Open a modal by its element ID.
 * @param {string} id
 */
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.removeAttribute('hidden');
  modal.style.display = '';
  modal.classList.remove('closing');

  // Prevent body scroll
  document.body.style.overflow = 'hidden';

  // Focus first focusable element in the panel
  const panel = modal.querySelector('.modal-panel');
  if (panel) {
    const focusable = panel.querySelector(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable) setTimeout(() => focusable.focus(), 50);
  }
}

/**
 * Close a modal by its element ID.
 * @param {string} id
 */
function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('closing');

  setTimeout(() => {
    modal.style.display = 'none';
    modal.classList.remove('closing');
    document.body.style.overflow = '';
  }, 200);
}

/**
 * Show a programmatic confirm dialog.
 * @param {object} opts
 * @param {string}   opts.title
 * @param {string}   opts.message
 * @param {'warning'|'error'|'info'} [opts.type='warning']
 * @param {string}   [opts.confirmLabel='Confirm']
 * @param {string}   [opts.cancelLabel='Cancel']
 * @param {Function} [opts.onConfirm]
 * @param {Function} [opts.onCancel]
 */
function confirmDialog({ title, message, type = 'warning', confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm, onCancel } = {}) {
  // Clean up any existing confirm dialog
  const existing = document.getElementById('_qgx_confirm_modal');
  if (existing) existing.remove();

  const iconMap = {
    warning: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    error:   '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    info:    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  };
  const btnClass = type === 'error' ? 'btn-destructive' : type === 'warning' ? 'btn-destructive' : 'btn-primary';

  const wrapper = document.createElement('div');
  wrapper.id = '_qgx_confirm_modal';
  wrapper.className = 'modal-backdrop';
  wrapper.innerHTML = `
    <div class="modal-panel modal-sm modal-confirm" role="dialog" aria-modal="true" aria-labelledby="_qgx_confirm_title">
      <div class="modal-confirm-icon modal-confirm-icon-${type}">${iconMap[type] || iconMap.warning}</div>
      <h3 class="modal-confirm-title" id="_qgx_confirm_title">${escapeHtml(title)}</h3>
      <p class="modal-confirm-message">${escapeHtml(message)}</p>
      <div class="modal-footer" style="justify-content:center;gap:var(--sp-3)">
        <button type="button" class="btn btn-secondary" id="_qgx_confirm_cancel">${escapeHtml(cancelLabel)}</button>
        <button type="button" class="btn ${btnClass}" id="_qgx_confirm_ok">${escapeHtml(confirmLabel)}</button>
      </div>
    </div>
  `;

  document.body.appendChild(wrapper);
  document.body.style.overflow = 'hidden';

  const remove = () => {
    wrapper.classList.add('closing');
    setTimeout(() => { wrapper.remove(); document.body.style.overflow = ''; }, 200);
  };

  wrapper.querySelector('#_qgx_confirm_cancel').addEventListener('click', () => {
    remove();
    if (onCancel) onCancel();
  });

  wrapper.querySelector('#_qgx_confirm_ok').addEventListener('click', () => {
    remove();
    if (onConfirm) onConfirm();
  });

  // Backdrop click = cancel
  wrapper.addEventListener('click', (e) => {
    if (e.target === wrapper) {
      remove();
      if (onCancel) onCancel();
    }
  });

  // Escape = cancel
  const onKey = (e) => {
    if (e.key === 'Escape') {
      remove();
      if (onCancel) onCancel();
      document.removeEventListener('keydown', onKey);
    }
  };
  document.addEventListener('keydown', onKey);
}

// Wire up all [data-modal-close] buttons on page load
document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-modal-close]');
    if (btn) {
      const id = btn.closest('[id]')?.id || btn.dataset.modalClose;
      closeModal(id);
    }
    const trigger = e.target.closest('[data-modal-open]');
    if (trigger) openModal(trigger.dataset.modalOpen);
  });
});

/* ============================================================
   SKELETON HELPERS
   ============================================================ */

/**
 * Fill a container with skeleton placeholder markup.
 * @param {string|HTMLElement} container - element or its ID
 * @param {number} count
 * @param {string} template - HTML string for one skeleton unit
 */
function showSkeletons(container, count, template) {
  const el = typeof container === 'string' ? document.getElementById(container) : container;
  if (!el) return;
  const html = Array.from({ length: count }, () => template).join('');
  el.innerHTML = html;
  el.dataset.hasSkeletons = 'true';
}

/** Remove skeleton placeholders from a container. */
function hideSkeletons(container) {
  const el = typeof container === 'string' ? document.getElementById(container) : container;
  if (!el || !el.dataset.hasSkeletons) return;
  el.innerHTML = '';
  delete el.dataset.hasSkeletons;
}

/** Built-in skeleton templates */
const SKELETON_TEMPLATES = {
  card: `
    <div class="skeleton-card">
      <div class="skeleton-card-header">
        <div class="skeleton skeleton-avatar md"></div>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px">
          <div class="skeleton skeleton-text w-6"></div>
          <div class="skeleton skeleton-text w-4"></div>
        </div>
      </div>
      <div class="skeleton-card-body">
        <div class="skeleton skeleton-text"></div>
        <div class="skeleton skeleton-text w-8"></div>
        <div class="skeleton skeleton-text w-5"></div>
      </div>
    </div>`,

  tableRow: `
    <div class="skeleton-table-row">
      <div class="skeleton skeleton-avatar sm"></div>
      <div class="skeleton skeleton-cell-lg"></div>
      <div class="skeleton skeleton-cell-sm"></div>
      <div class="skeleton skeleton-cell-md"></div>
    </div>`,

  statCard: `
    <div class="skeleton-stat-card">
      <div class="skeleton skeleton-icon"></div>
      <div class="skeleton skeleton-value"></div>
      <div class="skeleton skeleton-label"></div>
    </div>`,

  navItem: `
    <div class="skeleton-nav-item">
      <div class="skeleton skeleton-nav-icon"></div>
      <div class="skeleton skeleton-nav-label"></div>
    </div>`,
};

/* ============================================================
   SCROLL REVEAL
   ============================================================ */

/** Attach IntersectionObserver to all .reveal elements. */
function initReveal() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
  );

  items.forEach((el, i) => {
    el.style.setProperty('--i', i);
    observer.observe(el);
  });
}

/* ============================================================
   SIDEBAR
   ============================================================ */

/** Initialize sidebar toggle, overlay, and swipe gesture. */
function initSidebar() {
  const sidebar  = document.querySelector('.sidebar');
  const mainArea = document.querySelector('.main-area');
  const overlay  = document.querySelector('.sidebar-overlay');
  const toggles  = document.querySelectorAll('.sidebar-toggle');

  if (!sidebar) return;

  const SIDEBAR_COLLAPSED_KEY = 'qgx_sidebar_collapsed';
  const isMobile = () => window.innerWidth <= 768;

  // Restore collapsed state on desktop
  if (!isMobile() && localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1') {
    sidebar.classList.add('collapsed');
    mainArea?.classList.add('collapsed');
  }

  function toggleSidebar() {
    if (isMobile()) {
      sidebar.classList.toggle('open');
      overlay?.classList.toggle('visible');
      document.body.style.overflow = sidebar.classList.contains('open') ? 'hidden' : '';
    } else {
      const collapsed = sidebar.classList.toggle('collapsed');
      mainArea?.classList.toggle('collapsed');
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
    }
  }

  function closeMobileSidebar() {
    sidebar.classList.remove('open');
    overlay?.classList.remove('visible');
    document.body.style.overflow = '';
  }

  toggles.forEach((btn) => btn.addEventListener('click', toggleSidebar));
  overlay?.addEventListener('click', closeMobileSidebar);

  // Swipe-to-close on mobile
  let touchStartX = 0;
  sidebar.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
  sidebar.addEventListener('touchend', (e) => {
    if (isMobile() && (touchStartX - e.changedTouches[0].clientX) > 60) {
      closeMobileSidebar();
    }
  }, { passive: true });

  // Re-check on resize
  window.addEventListener('resize', () => {
    if (!isMobile()) closeMobileSidebar();
  });
}

/** Set the topbar page title text. */
function setPageTitle(title) {
  const el = document.querySelector('.topbar-title');
  if (el) el.textContent = title;
  document.title = title ? `${title} — QGX` : 'QGX';
}

/* ============================================================
   SVG ICON HELPER
   ============================================================ */

const _ICONS = {
  'home':         '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  'book-open':    '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  'clipboard':    '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
  'users':        '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'user':         '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  'bar-chart':    '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  'message-sq':   '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  'bell':         '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  'settings':     '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  'log-out':      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  'plus':         '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  'search':       '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  'filter':       '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
  'download':     '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  'upload':       '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  'edit':         '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  'trash':        '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  'check':        '<polyline points="20 6 9 17 4 12"/>',
  'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  'x':            '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  'x-circle':     '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  'info':         '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  'chevron-down': '<polyline points="6 9 12 15 18 9"/>',
  'chevron-up':   '<polyline points="18 15 12 9 6 15"/>',
  'chevron-left': '<polyline points="15 18 9 12 15 6"/>',
  'chevron-right':'<polyline points="9 18 15 12 9 6"/>',
  'arrow-left':   '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  'arrow-right':  '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  'eye':          '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':      '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
  'lock':         '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  'mail':         '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
  'calendar':     '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  'clock':        '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  'star':         '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  'award':        '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/>',
  'trending-up':  '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  'cpu':          '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/>',
  'video':        '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
  'layers':       '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  'menu':         '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  'more-vertical':'<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  'more-horizontal':'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  'refresh':      '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  'copy':         '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  'link':         '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  'grid':         '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  'file-text':    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>',
  'send':         '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  'image':        '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  'wifi-off':     '<line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.56 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  'slash':        '<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>',
  'zap':          '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
};

/**
 * Return an inline SVG string for a named icon.
 * @param {string} name - icon name (e.g. 'home', 'book-open')
 * @param {number} [size=16]
 * @param {string} [extraClass='']
 */
function icon(name, size = 16, extraClass = '') {
  const paths = _ICONS[name];
  if (!paths) {
    // Fallback: empty square
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"${extraClass ? ` class="${extraClass}"` : ''}></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"${extraClass ? ` class="${extraClass}"` : ''}>${paths}</svg>`;
}

/* ============================================================
   FORMAT HELPERS
   ============================================================ */

/**
 * Format ISO date string to readable locale date.
 * @param {string} iso
 */
function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

/**
 * Format ISO date string to relative time ("2 hours ago", "in 3 days").
 * @param {string} iso
 */
function formatRelative(iso) {
  if (!iso) return '—';
  try {
    const now  = Date.now();
    const then = new Date(iso).getTime();
    const diff = then - now;
    const abs  = Math.abs(diff);

    const units = [
      [60_000,        'minute',  60_000],
      [3_600_000,     'hour',    3_600_000],
      [86_400_000,    'day',     86_400_000],
      [604_800_000,   'week',    604_800_000],
      [2_628_000_000, 'month',   2_628_000_000],
    ];

    if (abs < 45_000) return 'just now';

    for (let i = 0; i < units.length; i++) {
      const [limit, label, divisor] = units[i];
      const nextLimit = i + 1 < units.length ? units[i + 1][0] : Infinity;
      if (abs < nextLimit) {
        const n = Math.round(abs / divisor);
        const str = `${n} ${label}${n !== 1 ? 's' : ''}`;
        return diff < 0 ? `${str} ago` : `in ${str}`;
      }
    }

    return formatDate(iso);
  } catch {
    return iso;
  }
}

/**
 * Format large numbers compactly (1200 → "1.2k").
 * @param {number} n
 */
function formatNumber(n) {
  if (typeof n !== 'number' || isNaN(n)) return '—';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

/**
 * Escape HTML special characters to prevent XSS.
 * Always use this when inserting untrusted text into innerHTML.
 * @param {string} str
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Get initials from a full name ("Sai Kumar" → "SK").
 * @param {string} name
 */
function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/* ============================================================
   AVATAR HELPER
   ============================================================ */

/**
 * Create an avatar element (img if URL, initials fallback).
 * @param {{ name:string, avatarUrl?:string, size?:number }} opts
 */
function avatarEl({ name = '', avatarUrl = '', size = 36 } = {}) {
  const el = document.createElement('div');
  el.className = 'user-avatar';
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;background:var(--accent-subtle);display:flex;align-items:center;justify-content:center;font-size:${Math.round(size * 0.36)}px;font-weight:600;color:var(--accent-text);flex-shrink:0;`;

  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = name;
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
    img.onerror = () => { img.remove(); el.textContent = initials(name); };
    el.appendChild(img);
  } else {
    el.textContent = initials(name);
  }

  return el;
}

/* ============================================================
   PAGINATION
   ============================================================ */

/**
 * Render paginator buttons into a container.
 * @param {string|HTMLElement} container
 * @param {{ page:number, totalPages:number, onPageChange:(p:number)=>void }} opts
 */
function renderPagination(container, { page, totalPages, onPageChange }) {
  const el = typeof container === 'string' ? document.getElementById(container) : container;
  if (!el) return;

  el.innerHTML = '';

  if (totalPages <= 1) return;

  const fragment = document.createDocumentFragment();

  const makeBtn = (label, p, disabled = false, active = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `page-btn${active ? ' active' : ''}`;
    btn.textContent = label;
    btn.disabled = disabled;
    if (!disabled && !active) {
      btn.addEventListener('click', () => onPageChange(p));
    }
    return btn;
  };

  // Prev
  fragment.appendChild(makeBtn('←', page - 1, page <= 1));

  // Page numbers with ellipsis
  const pages = _paginationRange(page, totalPages);
  pages.forEach((p) => {
    if (p === '…') {
      const span = document.createElement('span');
      span.className = 'page-btn';
      span.textContent = '…';
      span.style.pointerEvents = 'none';
      span.style.opacity = '0.4';
      fragment.appendChild(span);
    } else {
      fragment.appendChild(makeBtn(p, p, false, p === page));
    }
  });

  // Next
  fragment.appendChild(makeBtn('→', page + 1, page >= totalPages));

  el.appendChild(fragment);
}

function _paginationRange(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '…', total];
  if (current >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '…', current - 1, current, current + 1, '…', total];
}

/* ============================================================
   FORM HELPERS
   ============================================================ */

/**
 * Serialize a form into a plain object.
 * @param {HTMLFormElement} form
 */
function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

/**
 * Set field error state + shake animation.
 * @param {HTMLElement} fieldEl - the .form-group or .form-field element
 * @param {string} message
 */
function setFieldError(fieldEl, message) {
  const group = fieldEl.closest('.form-group') || fieldEl;
  group.classList.add('shake');
  const errEl = group.querySelector('.form-error');
  if (errEl) errEl.textContent = message;
  setTimeout(() => group.classList.remove('shake'), 500);
}

/**
 * Clear error state on a field.
 * @param {HTMLElement} fieldEl
 */
function clearFieldError(fieldEl) {
  const group = fieldEl.closest('.form-group') || fieldEl;
  group.classList.remove('shake');
  const errEl = group.querySelector('.form-error');
  if (errEl) errEl.textContent = '';
}

/* ============================================================
   PUSH NOTIFICATIONS
   ============================================================ */

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

async function registerPushNotifications() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    // Fetch VAPID public key from backend
    const keyRes = await fetch(`${API_URL}/push/vapid-public-key`);
    if (!keyRes.ok) return;
    const { publicKey } = await keyRes.json();

    // SW is already registered at DOMContentLoaded; use .ready to get the registration
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    await apiCall('/push/subscribe', 'POST', sub.toJSON());
  } catch {
    // Push registration is best-effort
  }
}

/* ============================================================
   THEME
   ============================================================ */

function _currentThemeIsDark() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark')  return true;
  if (attr === 'light') return false;
  return !window.matchMedia('(prefers-color-scheme: light)').matches;
}

function toggleTheme() {
  const next = _currentThemeIsDark() ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('qgx_theme', next);
  _updateThemeToggleIcon();
}

function _updateThemeToggleIcon() {
  const btn = document.getElementById('qgx-theme-toggle');
  if (!btn) return;
  const isDark = _currentThemeIsDark();
  btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  btn.setAttribute('title',      isDark ? 'Light mode'           : 'Dark mode');
  btn.innerHTML = isDark
    ? '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>'
    : '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
}

function _injectThemeToggle() {
  const actions = document.querySelector('.topbar-actions');
  if (!actions || document.getElementById('qgx-theme-toggle')) return;
  const btn = document.createElement('button');
  btn.id        = 'qgx-theme-toggle';
  btn.className = 'icon-btn';
  btn.addEventListener('click', toggleTheme);
  // Insert before the first child (leftmost in the topbar actions row)
  actions.insertBefore(btn, actions.firstChild);
  _updateThemeToggleIcon();
}

/* ============================================================
   AUTO-INIT
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  initSidebar();
  initReveal();
  _injectThemeToggle();

  // Inject PWA manifest link into <head> if not already present
  if (!document.querySelector('link[rel="manifest"]')) {
    const ml = document.createElement('link');
    ml.rel  = 'manifest';
    ml.href = '/manifest.json';
    document.head.appendChild(ml);
  }

  // Register service worker unconditionally for offline caching
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // Highlight active nav item based on current path
  const path = window.location.pathname;
  document.querySelectorAll('.nav-item[data-href]').forEach((item) => {
    if (path.includes(item.dataset.href)) item.classList.add('active');
  });

  // Register for browser push notifications (authenticated users only)
  if (isLoggedIn()) registerPushNotifications();
});
