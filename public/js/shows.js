/* shows.js – Curated Programme & Scheduler */

let currentDate     = todayStr();
let movies          = [];
let screens         = [];
let allShows        = [];
let pendingCancelId = null;

async function init() {
  await Promise.all([loadMovies(), loadScreens()]);
  document.getElementById('datePicker').value = currentDate;
  updateDateDisplay();
  loadShows();
}

// ── Data loaders ─────────────────────────────────────────────────────────────
async function loadMovies() {
  movies = await api('/api/movies');
  const sel = document.getElementById('movieSelect');
  sel.innerHTML = movies.map(m =>
    `<option value="${m.movie_id}" data-dur="${m.duration_min}">
      ${m.title} (${m.language}, ${m.duration_min} min)
    </option>`
  ).join('');
}

async function loadScreens() {
  screens = await api('/api/screens');
  const filter = document.getElementById('screenFilter');
  filter.innerHTML = '<option value="">All Auditoriums</option>' +
    screens.map(s => `<option value="${s.screen_id}">${s.screen_name} (${s.screen_type})</option>`).join('');
  const sel = document.getElementById('screenSelect');
  sel.innerHTML = screens.map(s =>
    `<option value="${s.screen_id}">${s.screen_name} – ${s.screen_type}</option>`
  ).join('');
}

async function loadShows() {
  const tbody = document.getElementById('showsBody');
  tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:36px;color:var(--muted);">Loading programme…</td></tr>`;
  try {
    const screenId = document.getElementById('screenFilter').value;
    let url = `/api/shows?date=${currentDate}`;
    if (screenId) url += `&screen_id=${screenId}`;
    allShows = await api(url);
    document.getElementById('showCount').textContent =
      `${allShows.length} screening${allShows.length !== 1 ? 's' : ''}`;
    filterShows();
  } catch (e) {
    toast(e.message, 'error');
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:36px;color:var(--muted);">Error loading shows.</td></tr>`;
  }
}

function filterShows() {
  const q = (document.getElementById('showSearch').value || '').toLowerCase();
  const filtered = q
    ? allShows.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.screen_name.toLowerCase().includes(q) ||
        s.language.toLowerCase().includes(q))
    : allShows;
  renderShows(filtered);
}

function renderShows(shows) {
  const tbody = document.getElementById('showsBody');
  if (!shows.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8">
          <div class="empty-state" style="padding:40px;">
            <div class="empty-icon">✧</div>
            <strong>No Screenings Found</strong>
            <p>Select another date or add a new screening schedule.</p>
          </div>
        </td>
      </tr>`;
    return;
  }
  tbody.innerHTML = shows.map(s => `
    <tr>
      <td>
        <div class="fw-500" style="color:var(--text);">${fmtTime(s.start_time)}</div>
        <div class="sub-text">Until ${fmtTime(s.end_time)}</div>
      </td>
      <td class="fw-500" style="font-family:'Playfair Display',serif;font-size:.95rem;color:var(--text);">${s.title}</td>
      <td>${s.language}</td>
      <td>
        <div style="color:var(--gold);font-weight:500;">${s.screen_name}</div>
        <div class="sub-text">${s.screen_type}</div>
      </td>
      <td class="fw-500 text-gold">${fmtCurrency(s.base_price)}</td>
      <td>${occBar(s.occupancy_pct)}</td>
      <td>${statusBadge(s.status)}</td>
      <td style="text-align:right;">
        <div class="action-btns" style="justify-content:flex-end;">
          <a href="/booking.html?show=${s.show_id}" class="btn btn-secondary btn-sm" title="Reserve Seats">✦ Reserve</a>
          <button class="btn btn-ghost btn-sm" title="Edit show"
            onclick="openEditModal(${s.show_id})"
            ${s.status === 'Cancelled' ? 'disabled' : ''}>✏️</button>
          <button class="btn btn-danger btn-sm" title="Cancel show"
            onclick="askCancelShow(${s.show_id})"
            ${s.status === 'Cancelled' ? 'disabled' : ''}>✕</button>
        </div>
      </td>
    </tr>
  `).join('');
}

// ── Date navigation ───────────────────────────────────────────────────────────
function updateDateDisplay() {
  const d = new Date(currentDate + 'T00:00:00');
  document.getElementById('dateDisplay').textContent =
    d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function changeDate(delta) {
  const d = new Date(currentDate + 'T00:00:00');
  d.setDate(d.getDate() + delta);
  currentDate = d.toISOString().slice(0, 10);
  document.getElementById('datePicker').value = currentDate;
  updateDateDisplay();
  loadShows();
}

function onDatePick() {
  currentDate = document.getElementById('datePicker').value;
  updateDateDisplay();
  loadShows();
}

// ── Auto-fill end time from movie duration ────────────────────────────────────
function autoFillEnd() {
  const sel     = document.getElementById('movieSelect');
  const dur     = parseInt(sel.selectedOptions[0]?.dataset?.dur || 0, 10);
  const start   = document.getElementById('startTime').value;
  if (!dur || !start) return;
  const [h, m]  = start.split(':').map(Number);
  const totalMin = h * 60 + m + dur + 15;   // +15 min buffer between shows
  const eh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
  const em = String(totalMin % 60).padStart(2, '0');
  document.getElementById('endTime').value = `${eh}:${em}`;
}

// ── Modals ────────────────────────────────────────────────────────────────────
function openAddModal() {
  document.getElementById('modalTitle').textContent = 'Schedule New Screening';
  document.getElementById('editShowId').value       = '';
  document.getElementById('showDate').value         = currentDate;
  document.getElementById('startTime').value        = '10:00';
  document.getElementById('endTime').value          = '';
  document.getElementById('basePrice').value        = '220';
  document.getElementById('statusGroup').style.display = 'none';
  document.getElementById('showModal').classList.add('open');
}

async function openEditModal(showId) {
  try {
    const s = await api(`/api/shows/${showId}`);
    document.getElementById('modalTitle').textContent   = 'Modify Screening Schedule';
    document.getElementById('editShowId').value         = showId;
    document.getElementById('showDate').value           = (s.show_date || '').slice(0, 10);
    document.getElementById('startTime').value          = fmtTime(s.start_time);
    document.getElementById('endTime').value            = fmtTime(s.end_time);
    document.getElementById('basePrice').value          = s.base_price;
    document.getElementById('showStatus').value         = s.status;
    document.getElementById('statusGroup').style.display = 'block';

    const mv = movies.find(m => m.title === s.title);
    if (mv) document.getElementById('movieSelect').value = mv.movie_id;
    const sc = screens.find(sc => sc.screen_name === s.screen_name);
    if (sc) document.getElementById('screenSelect').value = sc.screen_id;

    document.getElementById('showModal').classList.add('open');
  } catch (e) { toast(e.message, 'error'); }
}

function closeShowModal() {
  document.getElementById('showModal').classList.remove('open');
}

async function saveShow() {
  const showId = document.getElementById('editShowId').value;
  const body = {
    movie_id  : document.getElementById('movieSelect').value,
    screen_id : document.getElementById('screenSelect').value,
    show_date : document.getElementById('showDate').value,
    start_time: document.getElementById('startTime').value,
    end_time  : document.getElementById('endTime').value,
    base_price: document.getElementById('basePrice').value,
    status    : document.getElementById('showStatus').value || 'Scheduled',
  };
  if (!body.movie_id || !body.screen_id || !body.show_date || !body.start_time || !body.end_time || !body.base_price) {
    toast('Kindly fill in all screening parameters.', 'error'); return;
  }
  try {
    if (showId) {
      await api(`/api/shows/${showId}`, { method: 'PUT', body: JSON.stringify(body) });
      toast('Screening updated successfully!', 'success');
    } else {
      await api('/api/shows', { method: 'POST', body: JSON.stringify(body) });
      toast('New screening scheduled!', 'success');
    }
    closeShowModal();
    loadShows();
  } catch (e) { toast(e.message, 'error'); }
}

// ── Cancel show ───────────────────────────────────────────────────────────────
function askCancelShow(id) {
  pendingCancelId = id;
  document.getElementById('confirmBox').classList.add('open');
}

function closeConfirm() {
  document.getElementById('confirmBox').classList.remove('open');
  pendingCancelId = null;
}

async function confirmCancelShow() {
  if (!pendingCancelId) return;
  try {
    await api(`/api/shows/${pendingCancelId}`, { method: 'DELETE' });
    toast('Screening status marked Cancelled.', 'success');
    closeConfirm();
    loadShows();
  } catch (e) { toast(e.message, 'error'); }
}

init();
