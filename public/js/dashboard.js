/* dashboard.js – Luxury Admin Dashboard */

let revenueChart = null, occChart = null;

async function loadDashboard() {
  try {
    const data = await api('/api/dashboard');
    renderKPI(data.kpi);
    renderRevenueChart(data.revenue7);
    renderOccChart(data.screenOcc);
    renderTodayShows(data.todayShows);
  } catch (e) {
    toast('Could not load dashboard: ' + e.message, 'error');
  }
}

// ── KPI cards ────────────────────────────────────────────────────────────────
function renderKPI(kpi) {
  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-row">
        <span class="kpi-label">Today's Screenings</span>
        <span class="kpi-icon">◷</span>
      </div>
      <div class="kpi-value gold">${kpi.shows_today ?? 0}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-row">
        <span class="kpi-label">Tickets Issued</span>
        <span class="kpi-icon">✦</span>
      </div>
      <div class="kpi-value">${kpi.tickets_today ?? 0}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-row">
        <span class="kpi-label">Gross Revenue (Today)</span>
        <span class="kpi-icon">✧</span>
      </div>
      <div class="kpi-value gold">${fmtCurrency(kpi.revenue_today ?? 0)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-row">
        <span class="kpi-label">Average Occupancy</span>
        <span class="kpi-icon">◈</span>
      </div>
      <div class="kpi-value">${kpi.avg_occupancy ?? 0}%</div>
    </div>
  `;
}

// ── Revenue line chart with gold palette ──────────────────────────────────────
function renderRevenueChart(rows) {
  const labels = rows.map(r => {
    const d = new Date(r.date + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  });
  const values = rows.map(r => Number(r.revenue));

  if (revenueChart) revenueChart.destroy();
  const ctx = document.getElementById('revenueChart').getContext('2d');
  
  // Luxury gold gradient fill
  const gradient = ctx.createLinearGradient(0, 0, 0, 200);
  gradient.addColorStop(0, 'rgba(212, 175, 55, 0.22)');
  gradient.addColorStop(1, 'rgba(212, 175, 55, 0.00)');

  revenueChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Gross Revenue (₹)',
        data: values,
        borderColor: '#D4AF37',
        borderWidth: 2,
        backgroundColor: gradient,
        tension: .3,
        fill: true,
        pointBackgroundColor: '#0B0B0B',
        pointBorderColor: '#D4AF37',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#EDD87A',
        pointHoverBorderColor: '#0B0B0B',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#161616',
          titleColor: '#D4AF37',
          bodyColor: '#F0EBE0',
          borderColor: 'rgba(212,175,55,.25)',
          borderWidth: 1,
          padding: 10,
          displayColors: false,
          callbacks: {
            label: (ctx) => ' Revenue: ₹' + Number(ctx.raw).toLocaleString('en-IN')
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#6E6558', font: { family: 'Inter', size: 11 } },
          grid: { color: 'rgba(212, 175, 55, 0.06)' }
        },
        y: {
          ticks: {
            color: '#6E6558',
            font: { family: 'Inter', size: 11 },
            callback: v => '₹' + v.toLocaleString('en-IN'),
          },
          grid: { color: 'rgba(212, 175, 55, 0.06)' },
        },
      },
    },
  });
}

// ── Occupancy bar chart with gold accents ──────────────────────────────────────
function renderOccChart(rows) {
  if (occChart) occChart.destroy();
  occChart = new Chart(document.getElementById('occChart'), {
    type: 'bar',
    data: {
      labels: rows.map(r => r.screen_name),
      datasets: [{
        label: 'Occupancy %',
        data: rows.map(r => Number(r.avg_occ)),
        backgroundColor: 'rgba(212, 175, 55, 0.8)',
        hoverBackgroundColor: '#EDD87A',
        borderColor: '#D4AF37',
        borderWidth: 1,
        borderRadius: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#161616',
          titleColor: '#D4AF37',
          bodyColor: '#F0EBE0',
          borderColor: 'rgba(212,175,55,.25)',
          borderWidth: 1,
          padding: 10,
          displayColors: false,
          callbacks: {
            label: (ctx) => ' Occupancy: ' + ctx.raw + '%'
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#6E6558', font: { family: 'Inter', size: 11 } },
          grid: { color: 'rgba(212, 175, 55, 0.06)' }
        },
        y: {
          min: 0, max: 100,
          ticks: { color: '#6E6558', font: { family: 'Inter', size: 11 }, callback: v => v + '%' },
          grid: { color: 'rgba(212, 175, 55, 0.06)' },
        },
      },
    },
  });
}

// ── Today's shows table ───────────────────────────────────────────────────────
function renderTodayShows(shows) {
  const tbody = document.getElementById('todayShowsBody');
  if (!shows || !shows.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;padding:48px;color:var(--muted);">
          No screenings scheduled for today.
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
      <td>
        <div class="fw-500" style="font-family:'Playfair Display',serif;font-size:.95rem;color:var(--text);">${s.title}</div>
        <div class="sub-text">${s.language} &bull; Base ₹${s.base_price}</div>
      </td>
      <td>
        <div style="color:var(--gold);font-weight:500;">${s.screen_name}</div>
        <div class="sub-text">${s.screen_type}</div>
      </td>
      <td>${occBar(s.occupancy_pct)}</td>
      <td>${statusBadge(s.status)}</td>
      <td style="text-align:right;">
        <div class="action-btns" style="justify-content:flex-end;">
          <a href="/booking.html?show=${s.show_id}" class="btn btn-secondary btn-sm">✦ Reserve</a>
          <a href="/shows.html" class="btn btn-ghost btn-sm" title="Manage Programme">◷</a>
        </div>
      </td>
    </tr>
  `).join('');
}

// Global search redirect
const searchInput = document.getElementById('globalSearch');
if (searchInput) {
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.value.trim()) {
      location.href = `/shows.html`;
    }
  });
}

loadDashboard();
