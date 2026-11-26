/* bookings.js – Patron Ledger & Cancellations */

let pendingCancelId = null;
let searchTimer     = null;

async function loadBookings(q = '') {
  const tbody = document.getElementById('bookingsBody');
  tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:36px;color:var(--muted);">Loading bookings ledger…</td></tr>`;
  try {
    const url = q ? `/api/bookings?q=${encodeURIComponent(q)}` : '/api/bookings';
    const bookings = await api(url);
    renderBookings(bookings);
  } catch (e) {
    toast(e.message, 'error');
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:36px;color:var(--muted);">Error loading bookings.</td></tr>`;
  }
}

function renderBookings(bookings) {
  const tbody = document.getElementById('bookingsBody');
  if (!bookings.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9">
          <div class="empty-state" style="padding:48px;">
            <div class="empty-icon">✧</div>
            <strong>No Bookings Located</strong>
            <p>Try refining your search terms or create a new reservation.</p>
          </div>
        </td>
      </tr>`;
    return;
  }
  tbody.innerHTML = bookings.map(b => `
    <tr>
      <td><span class="fw-700 text-gold" style="font-family:'Playfair Display',serif;">#${b.booking_id}</span></td>
      <td>
        <div class="fw-500" style="color:var(--text);">${escHtml(b.name)}</div>
        <div class="sub-text">${escHtml(b.phone)}</div>
      </td>
      <td style="font-family:'Playfair Display',serif;font-size:.95rem;color:var(--text);">${escHtml(b.title)}</td>
      <td>
        <div style="color:var(--gold);font-weight:500;">${escHtml(b.screen_name)}</div>
        <div class="sub-text">${fmtDate(b.show_date)} at ${b.start_time}</div>
      </td>
      <td style="text-align:center;font-weight:600;color:var(--text);">${b.seats ?? 0}</td>
      <td class="fw-700 text-gold">${fmtCurrency(b.total_amount)}</td>
      <td class="sub-text">${fmtDateTime(b.booking_time)}</td>
      <td>${statusBadge(b.status)}</td>
      <td style="text-align:right;">
        <button class="btn btn-danger btn-sm"
          onclick="askCancel(${b.booking_id}, '${escAttr(b.name)}')"
          ${b.status === 'Cancelled' ? 'disabled' : ''}>
          Revoke
        </button>
      </td>
    </tr>
  `).join('');
}

// ── Search with debounce ──────────────────────────────────────────────────────
function searchBookings() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const q = document.getElementById('bookingSearch').value.trim();
    loadBookings(q);
  }, 300);
}

// ── Cancel flow ───────────────────────────────────────────────────────────────
function askCancel(id, name) {
  pendingCancelId = id;
  document.getElementById('confirmText').textContent =
    `Revoke booking #${id} for ${name}? Seats will be unlocked and returned to circulation immediately.`;
  document.getElementById('confirmBox').classList.add('open');
}

function closeConfirm() {
  document.getElementById('confirmBox').classList.remove('open');
  pendingCancelId = null;
}

async function doCancel() {
  if (!pendingCancelId) return;
  try {
    await api(`/api/bookings/${pendingCancelId}`, { method: 'DELETE' });
    toast('Reservation revoked. Seats are immediately available.', 'success');
    closeConfirm();
    loadBookings(document.getElementById('bookingSearch').value.trim());
  } catch (e) {
    toast(e.message, 'error');
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escAttr(str) {
  return String(str ?? '').replace(/'/g, "\\'");
}

loadBookings();
