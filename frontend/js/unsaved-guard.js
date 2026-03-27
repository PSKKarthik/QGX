/**
 * QGX — Unsaved Changes Guard
 *
 * Usage (on any page with a form):
 *
 *   // 1. Mark the form as "dirty" when user edits anything:
 *   unsavedGuard.mark();
 *
 *   // 2. Clear the flag once the form is successfully saved/submitted:
 *   unsavedGuard.clear();
 *
 *   // 3. On page load, call init() once to activate the beforeunload listener:
 *   unsavedGuard.init();
 *
 * Alternatively, pass a selector to auto-attach to all inputs in a form:
 *   unsavedGuard.watchForm('#my-form');
 */

const unsavedGuard = (() => {
  let _dirty = false;
  let _initialized = false;

  function _handler(e) {
    if (!_dirty) return;
    e.preventDefault();
    // Modern browsers show their own message; setting returnValue triggers the dialog
    e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
    return e.returnValue;
  }

  function init() {
    if (_initialized) return;
    window.addEventListener('beforeunload', _handler);
    _initialized = true;
  }

  function mark() {
    _dirty = true;
  }

  function clear() {
    _dirty = false;
  }

  function isDirty() {
    return _dirty;
  }

  /**
   * Attach change listeners to all inputs/selects/textareas inside a form element.
   * @param {string|HTMLElement} formSelectorOrEl  CSS selector or element
   */
  function watchForm(formSelectorOrEl) {
    init();
    const form = typeof formSelectorOrEl === 'string'
      ? document.querySelector(formSelectorOrEl)
      : formSelectorOrEl;
    if (!form) return;
    form.addEventListener('input', mark);
    form.addEventListener('change', mark);
  }

  return { init, mark, clear, isDirty, watchForm };
})();
