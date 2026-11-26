/* booking.js – Seat Booking with Curved Screen & Sticky Summary */

let selectedSeats    = new Map();   // seat_id → { seat info + price }
let currentShowId    = null;
let currentShowData  = null;
let refreshTimer     = null;

// ── Initialise ────────────────────────────────────────────────────────────────
async function init() {
  const bookDate = document.getElementById('bookDate');
  bookDate.value = todayStr();

  const params   = new URLSearchParams(location.search);
  const showParam = params.get('show');

  if (showParam) {
    try {
      const s = await api(`/api/shows/${showParam}`);
      if (s.show_date) {
        bookDate.value = (s.show_date || '').slice(0, 10);
      }
    } catch (_) {}
  }

  await loadShowOptions();

  if (showParam) {
    document.getElementById('showSelect').value = showParam;
    loadSeatMap();
  } else {
    showNoShowState();
  }
}

function showNoShowState() {
  document.getElementById('showBanner').style.display    = 'none';
  document.getElementById('bookingLayout').style.display  = 'none';
  document.getElementById('noShowMsg').style.display     = 'flex';
}

// ── Load show options for chosen date ─────────────────────────────────────────
async function loadShowOptions() {
  const date = document.getElementById('bookDate').value;
  if (!date) return;
  try {
    const shows = await api(`/api/shows?date=${date}`);
    const sel   = document.getElementById('showSelect');
    const active = shows.filter(s => s.status !== 'Cancelled' && s.status !== 'Completed');
    sel.innerHTML = active.length
      ? '<option value="">– Select screening time –</option>' +
        active.map(s =>
          `<option value="${s.show_id}">
            ${fmtTime(s.start_time)} – ${s.title} (${s.screen_name}) – ${fmtCurrency(s.base_price)}
          </option>`
        ).join('')
      : '<option value="">No available screenings on this date</option>';
  } catch (e) { toast(e.message, 'error'); }
}

// ── Load seat map for selected show ───────────────────────────────────────────
async function loadSeatMap() {
  const showId = document.getElementById('showSelect').value;

  clearInterval(refreshTimer);

  if (!showId) {
    showNoShowState();
    return;
  }

  currentShowId = showId;
  selectedSeats.clear();
  updateBookingBar();

  try {
    const [showData, seats] = await Promise.all([
      api(`/api/shows/${showId}`),
      api(`/api/shows/${showId}/seats`),
    ]);
    currentShowData = showData;

    // Banner
    document.getElementById('bannerTitle').textContent = showData.title;
    document.getElementById('bannerMeta').textContent  =
      `${showData.language} • ${showData.screen_name} (${showData.screen_type}) ` +
      `• ${fmtDate(showData.show_date)} • ${fmtTime(showData.start_time)}–${fmtTime(showData.end_time)}`;
    document.getElementById('bannerPrice').textContent = `From ₹${showData.base_price}`;
    document.getElementById('showBanner').style.display = 'flex';

    renderSeatMap(seats);

    document.getElementById('noShowMsg').style.display     = 'none';
    document.getElementById('bookingLayout').style.display = 'grid';

    // Auto-refresh seats every 10s to reflect external bookings
    refreshTimer = setInterval(refreshSeats, 10000);
  } catch (e) {
    toast(e.message, 'error');
    showNoShowState();
  }
}

async function refreshSeats() {
  if (!currentShowId) return;
  try {
    const seats = await api(`/api/shows/${currentShowId}/seats`);
    renderSeatMap(seats);
  } catch (_) {}
}

// ── Render Seat Map with Locked Icons and Gold Theme ──────────────────────────
function renderSeatMap(seats) {
  const map  = document.getElementById('seatMap');
  map.innerHTML = '';

  const rows = [...new Set(seats.map(s => s.row_label))].sort();

  rows.forEach(rowLabel => {
    const rowSeats = seats.filter(s => s.row_label === rowLabel);
    const half     = Math.floor(rowSeats.length / 2);

    const div = document.createElement('div');
    div.className = 'seat-row';

    // Row label on left
    const lbl = document.createElement('div');
    lbl.className   = 'row-label';
    lbl.textContent = rowLabel;
    div.appendChild(lbl);

    rowSeats.forEach((s, i) => {
      // Elegant center aisle gap
      if (i === half) {
        const gap = document.createElement('div');
        gap.className = 'seat-gap';
        div.appendChild(gap);
      }

      const booked  = s.seat_status === 'Booked';
      const sel     = selectedSeats.has(s.seat_id);
      const catCls  = `seat-${s.seat_category.toLowerCase()}`;

      // Race condition check: if a selected seat became booked externally
      if (booked && selectedSeats.has(s.seat_id)) {
        selectedSeats.delete(s.seat_id);
        updateBookingBar();
        toast(`Seat ${s.row_label}${s.seat_number} was just booked by another patron.`, 'error');
      }

      const btn = document.createElement('button');
      btn.className = 'seat ' + (booked ? 'seat-booked' : sel ? 'seat-selected' : catCls);
      
      // Use Lock icon for booked seats, otherwise seat number
      if (booked) {
        btn.innerHTML = `<span style="font-size:10px;opacity:.7;">🔒</span>`;
        btn.disabled  = true;
      } else {
        btn.textContent = s.seat_number;
        btn.disabled    = false;
      }

      const price = calcPrice(s.seat_category);
      btn.title = booked
        ? `Row ${s.row_label} Seat ${s.seat_number} (Reserved)`
        : `Row ${s.row_label} Seat ${s.seat_number} • ${s.seat_category} • ₹${price}`;
      btn.setAttribute('aria-label', btn.title);

      if (!booked) {
        btn.onclick = () => toggleSeat(btn, s, catCls);
      }

      div.appendChild(btn);
    });

    map.appendChild(div);
  });
}

// ── Seat Category Pricing Calculations ────────────────────────────────────────
function calcPrice(category) {
  if (!currentShowData) return 0;
  const base = Number(currentShowData.base_price);
  if (category === 'Premium')  return Math.round(base * 1.30);
  if (category === 'Recliner') return Math.round(base * 1.80);
  return base;
}

function toggleSeat(btn, s, catCls) {
  if (selectedSeats.has(s.seat_id)) {
    selectedSeats.delete(s.seat_id);
    btn.classList.remove('seat-selected');
    btn.classList.add(catCls);
  } else {
    selectedSeats.set(s.seat_id, { ...s, price: calcPrice(s.seat_category) });
    btn.classList.remove(catCls);
    btn.classList.add('seat-selected');
  }
  updateBookingBar();
}

// ── Sticky Summary Card Updates ───────────────────────────────────────────────
function updateBookingBar() {
  const seats = [...selectedSeats.values()];
  const total = seats.reduce((sum, s) => sum + s.price, 0);

  const emptyView = document.getElementById('bookingSummaryEmpty');
  const contentView = document.getElementById('bookingSummaryContent');
  const chipsContainer = document.getElementById('seatChipsContainer');
  const totalEl = document.getElementById('totalAmount');
  const confirmBtn = document.getElementById('confirmBtn');

  if (seats.length === 0) {
    if (emptyView) emptyView.style.display = 'flex';
    if (contentView) contentView.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
  } else {
    if (emptyView) emptyView.style.display = 'none';
    if (contentView) contentView.style.display = 'flex';
    if (chipsContainer) {
      chipsContainer.innerHTML = seats.map(s => `
        <span class="seat-chip">${s.row_label}${s.seat_number} (${s.seat_category})</span>
      `).join('');
    }
    if (totalEl) totalEl.textContent = `₹${total.toLocaleString('en-IN')}`;
    if (confirmBtn) confirmBtn.disabled = false;
  }
}

// ── Booking Confirmation Modal ────────────────────────────────────────────────
function openBookingModal() {
  const seats = [...selectedSeats.values()];
  if (!seats.length) return;

  const total = seats.reduce((sum, s) => sum + s.price, 0);
  document.getElementById('modalSeats').textContent =
    seats.map(s => `${s.row_label}${s.seat_number} [${s.seat_category} – ₹${s.price}]`).join(',  ');
  document.getElementById('modalTotal').textContent = `₹${total.toLocaleString('en-IN')}`;
  
  // Clear inputs
  ['custName','custPhone','custEmail'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('bookingModal').classList.add('open');
}

function closeBookingModal() {
  document.getElementById('bookingModal').classList.remove('open');
}

async function confirmBooking() {
  const name  = document.getElementById('custName').value.trim();
  const phone = document.getElementById('custPhone').value.trim();
  const email = document.getElementById('custEmail').value.trim();

  if (!name) { toast('Please enter guest full name.', 'error'); return; }
  if (!phone || phone.length < 10) { toast('Please enter a valid 10-digit mobile number.', 'error'); return; }

  const btn = document.getElementById('finalConfirmBtn');
  btn.disabled = true;
  btn.textContent = '✦ Reserving…';

  try {
    // Register or retrieve patron
    const { customer } = await api('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name, phone, email }),
    });

    const { bookingId } = await api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        customerId: customer.customer_id,
        showId    : Number(currentShowId),
        seatIds   : [...selectedSeats.keys()],
      }),
    });

    toast(`✦ Reservation #${bookingId} confirmed for ${name}. Enjoy the premiere!`, 'success', 5000);
    closeBookingModal();
    selectedSeats.clear();
    updateBookingBar();
    await refreshSeats();
  } catch (e) {
    toast(e.message || 'Reservation declined: one or more selected seats may have been booked.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '✦ Confirm & Issue Tickets';
  }
}

init();
