// Small progressive enhancements only; the app works without JS.
document.addEventListener('DOMContentLoaded', () => {
  // Auto-submit the POS quantity inputs on change
  document.querySelectorAll('[data-auto-submit]').forEach((el) => {
    el.addEventListener('change', () => el.form && el.form.requestSubmit());
  });
  // Confirm destructive actions
  document.querySelectorAll('[data-confirm]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (!window.confirm(el.getAttribute('data-confirm'))) { e.preventDefault(); }
    });
  });
  // SQL / T-SQL tabs on the data library pages
  document.querySelectorAll('[data-tabs]').forEach((box) => {
    const buttons = box.querySelectorAll('.tabs button');
    buttons.forEach((b) => b.addEventListener('click', () => {
      buttons.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      box.querySelectorAll('pre.sql').forEach((p) => { p.style.display = p.dataset.kind === b.dataset.kind ? 'block' : 'none'; });
    }));
  });
  // Print buttons
  document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));
});

// Screen lock: the server enforces the idle limit, this just takes the cashier
// to the lock screen at the moment it expires instead of on their next click.
(() => {
  const meta = document.querySelector('meta[name="idle-lock"]');
  const minutes = Number(meta?.getAttribute('content') || 0);
  if (!minutes || !meta) return;
  let timer;
  const lock = () => { window.location.href = `/lock?next=${encodeURIComponent(location.pathname + location.search)}`; };
  const reset = () => { clearTimeout(timer); timer = setTimeout(lock, minutes * 60000); };
  ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach((e) => window.addEventListener(e, reset, { passive: true }));
  reset();
})();
