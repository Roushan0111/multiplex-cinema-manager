/* ── Shared utilities loaded on every page ── */

// ── Luxury Toast notification ────────────────────────────────────────────────
function toast(message, type = 'info', duration = 3800) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const icons = { success: '✦', error: '✕', info: '✧' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="t-icon">${icons[type] || '✧'}</span><span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.cssText += 'opacity:0;transform:translateX(30px);transition:all .3s ease;';
    setTimeout(() => el.remove(), 320);
  }, duration);
}

// ── Fetch wrapper ────────────────────────────────────────────────────────────
async function api(url, options = {}) {
  const defaults = { headers: { 'Content-Type': 'application/json' } };
  const r = await fetch(url, { ...defaults, ...options });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.error || `HTTP ${r.status}`);
  return data;
}

// ── Active nav link ──────────────────────────────────────────────────────────
document.querySelectorAll('.nav-link').forEach(a => {
  const href = a.getAttribute('href');
  const p    = location.pathname;
  const isActive = href === '/'
    ? (p === '/' || p === '/index.html')
    : p.endsWith(href.replace(/^\//, ''));
  if (isActive) a.classList.add('active');
});

// ── Formatting helpers ───────────────────────────────────────────────────────
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function fmtCurrency(val) {
  return '₹' + Number(val).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function fmtTime(t) {
  if (!t) return '—';
  return String(t).slice(0, 5);
}

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d + (d.includes('T') ? '' : 'T00:00:00'));
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString('en-IN', {
    day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: true
  });
}

function statusBadge(status) {
  const cls = {
    Scheduled: 'badge-scheduled',
    Running:   'badge-running',
    Completed: 'badge-completed',
    Cancelled: 'badge-cancelled',
    Confirmed: 'badge-confirmed',
  };
  return `<span class="badge ${cls[status] || ''}">${status ?? '—'}</span>`;
}

function occBar(pct) {
  const p   = Math.min(100, Math.max(0, Number(pct) || 0));
  const cls = p >= 80 ? 'high' : p >= 50 ? 'mid' : '';
  return `
    <div class="occ-bar">
      <div class="bar-track">
        <div class="bar-fill ${cls}" style="width:${p}%"></div>
      </div>
      <span class="occ-pct">${p}%</span>
    </div>`;
}
