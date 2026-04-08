'use strict';

/* ── CONSTANTS ── */
const CAR_SLOTS  = ['A1','A2','A3','A4','A5','A6','A7','A8','A9','A10'];
const BIKE_SLOTS = ['B1','B2','B3','B4','B5','B6','B7','B8','B9','B10'];
const PRICE      = { car: 40, bike: 20 };
const PLATE_RE   = /^[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{4}$/;

/* ── STATE ── */
let currentUser    = null;
let selectedSlot   = null;
let pendingBooking = null;
let db = loadDB();

/* ── DB ── */
function loadDB() {
  const s = localStorage.getItem('parkease_db');
  if (s) return JSON.parse(s);
  const fresh = {
    users: [
      { id:1, username:'admin', password:'admin123', role:'admin', email:'admin@park.io' },
      { id:2, username:'user1', password:'user123',  role:'user',  email:'user1@park.io' },
      { id:3, username:'user2', password:'user456',  role:'user',  email:'user2@park.io' },
    ],
    bookings: [],
    nextBid: 1,
    nextUid: 4
  };
  save(fresh); return fresh;
}
function save(d) { localStorage.setItem('parkease_db', JSON.stringify(d || db)); }

/* ── HELPERS ── */
function occupiedSlots() { return db.bookings.filter(b => b.status === 'active').map(b => b.slot); }
function isFree(s)       { return !occupiedSlots().includes(s); }
function vtype()         { return document.querySelector('input[name="vtype"]:checked').value; }
function el(id)          { return document.getElementById(id); }
function val(id)         { return el(id).value.trim(); }

/* ══════════════════════════════════════════
   NAVIGATION
══════════════════════════════════════════ */
function goToAuth() { showScreen('auth'); }
function goHome()   { showScreen('home'); }

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  el('screen-' + name).classList.add('active');
  window.scrollTo(0, 0);
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  el('tab-' + name).classList.add('active');
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

/* ══════════════════════════════════════════
   AUTH
══════════════════════════════════════════ */
function authLogin() {
  const u = val('login-user'), p = val('login-pass'), err = el('login-err');
  err.textContent = '';
  if (!u || !p) { err.textContent = 'All fields are required.'; return; }
  const user = db.users.find(x => x.username === u && x.password === p);
  if (!user) { err.textContent = 'Incorrect username or password.'; return; }
  currentUser = user;
  if (user.role === 'admin') {
    showScreen('admin');
    renderAdminAll();
    startClock();
  } else {
    showScreen('user');
    el('nav-user').textContent = `Hi, ${user.username}`;
    renderSlots();
  }
  toast(`Welcome back, ${user.username}!`, 'success');
}

function authRegister() {
  const u = val('reg-user'), e = val('reg-email'), p = val('reg-pass'), err = el('reg-err');
  err.textContent = '';
  if (!u || !e || !p)        { err.textContent = 'All fields are required.'; return; }
  if (p.length < 6)           { err.textContent = 'Password must be at least 6 characters.'; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { err.textContent = 'Enter a valid email address.'; return; }
  if (db.users.find(x => x.username === u))   { err.textContent = 'Username is already taken.'; return; }
  db.users.push({ id: db.nextUid++, username: u, password: p, role: 'user', email: e });
  save();
  toast('Account created! You can now login.', 'success');
  switchTab('login');
  el('login-user').value = u;
}

function logout() {
  currentUser = null; selectedSlot = null; pendingBooking = null;
  if (el('plate')) el('plate').value = '';
  showScreen('home');
  toast('You have been logged out.', 'info');
}

/* ══════════════════════════════════════════
   SLOT GRID (USER)
══════════════════════════════════════════ */
function renderSlots() {
  const grid  = el('slot-grid');
  const type  = vtype();
  const slots = type === 'car' ? CAR_SLOTS : BIKE_SLOTS;
  const occ   = occupiedSlots();
  grid.innerHTML = '';
  slots.forEach(s => {
    const free = !occ.includes(s);
    const div  = document.createElement('div');
    div.className = 'slot-card ' + (free ? 'slot-free' : 'slot-occupied');
    if (selectedSlot === s) div.classList.add('slot-selected');
    div.innerHTML = `<div>${s}</div><div class="slot-sub">${free ? 'Free' : 'Busy'}</div>`;
    if (free) div.addEventListener('click', () => selectSlot(s, div));
    grid.appendChild(div);
  });
}

function selectSlot(s, card) {
  selectedSlot = s;
  document.querySelectorAll('#slot-grid .slot-card').forEach(c => c.classList.remove('slot-selected'));
  card.classList.add('slot-selected');
}

/* ══════════════════════════════════════════
   BOOKING (USER)
══════════════════════════════════════════ */
function bookSlot() {
  const plate = val('plate').toUpperCase();
  const type  = vtype();
  const errEl = el('plate-err');
  errEl.textContent = '';
  if (!selectedSlot)          { toast('Please select a parking slot.', 'error'); return; }
  if (!plate)                  { errEl.textContent = 'Enter your vehicle number plate.'; return; }
  if (!PLATE_RE.test(plate))   { errEl.textContent = 'Format must be like MH12AB1234'; return; }
  if (!isFree(selectedSlot))   { toast('Slot just got taken. Please choose another.', 'error'); selectedSlot = null; renderSlots(); return; }

  pendingBooking = {
    id:       db.nextBid++,
    userId:   currentUser.id,
    username: currentUser.username,
    slot:     selectedSlot,
    plate:    plate,
    type:     type,
    amount:   PRICE[type],
    date:     new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    status:   'active',
    ts:       Date.now()
  };

  el('pay-summary').innerHTML = `
    <span class="big-slot">${pendingBooking.slot}</span>
    <span><b>Plate:</b> ${pendingBooking.plate}</span><br>
    <span><b>Vehicle:</b> ${pendingBooking.type === 'car' ? '🚗 Car' : '🏍️ Bike'}</span><br>
    <span><b>Amount:</b> <span class="amount">₹${pendingBooking.amount}</span></span>
  `;
  openModal('pay-modal');
}

function confirmPayment() {
  if (!pendingBooking) return;
  db.bookings.push(pendingBooking);
  save();
  const b = pendingBooking;
  pendingBooking = null; selectedSlot = null;
  if (el('plate')) el('plate').value = '';
  closeModal('pay-modal');
  el('success-info').innerHTML = `
    <span class="big-slot">${b.slot}</span>
    <span><b>Plate:</b> ${b.plate}</span><br>
    <span><b>Vehicle:</b> ${b.type === 'car' ? '🚗 Car' : '🏍️ Bike'}</span><br>
    <span><b>Amount Paid:</b> <span class="amount">₹${b.amount}</span></span><br>
    <span><b>Date:</b> ${b.date}</span>
  `;
  openModal('success-modal');
  renderSlots();
  toast('Booking confirmed!', 'success');
}

function closePayModal()     { closeModal('pay-modal'); pendingBooking = null; }
function closeSuccessModal() { closeModal('success-modal'); }

/* ══════════════════════════════════════════
   MY BOOKINGS
══════════════════════════════════════════ */
function showMyBookings() {
  el('book-section').style.display = 'none';
  el('my-section').style.display   = 'block';
  renderMyBookings();
}
function hideMyBookings() {
  el('my-section').style.display   = 'none';
  el('book-section').style.display = 'block';
}
function renderMyBookings() {
  const list = el('my-list');
  const mine = db.bookings.filter(b => b.userId === currentUser.id).sort((a,b) => b.ts - a.ts);
  if (!mine.length) { list.innerHTML = '<p class="empty-msg">You have no bookings yet.</p>'; return; }
  list.innerHTML = `<div class="booking-list">${mine.map(b => `
    <div class="bk-card">
      <div class="bk-left">
        <span class="bk-slot">${b.slot}</span>
        <span class="bk-plate">${b.plate} · ${b.type === 'car' ? '🚗 Car' : '🏍️ Bike'} · ₹${b.amount}</span>
        <span class="bk-date">${b.date}</span>
      </div>
      <span class="badge ${b.status === 'active' ? 'badge-active' : 'badge-released'}">
        ${b.status === 'active' ? 'Active' : 'Released'}
      </span>
    </div>`).join('')}</div>`;
}

/* ══════════════════════════════════════════
   ADMIN — NAVIGATION
══════════════════════════════════════════ */
const PAGE_TITLES = {
  overview: ['Overview',  'Welcome back, Admin'],
  bookings: ['Bookings',  'Manage all parking bookings'],
  slots:    ['Slot Map',  'Real-time parking slot status'],
  users:    ['Users',     'Registered user accounts'],
  revenue:  ['Revenue',   'Earnings & payment summary'],
};

function adminNav(btn, page) {
  document.querySelectorAll('.side-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.admin-page').forEach(p => p.style.display = 'none');
  el('admin-' + page).style.display = 'block';
  const [title, sub] = PAGE_TITLES[page];
  el('admin-page-title').textContent = title;
  el('admin-page-sub').textContent   = sub;
  // Render the right page
  if (page === 'overview') renderOverview();
  if (page === 'bookings') renderBookingsTable();
  if (page === 'slots')    renderSlotMap();
  if (page === 'users')    renderUsersTable();
  if (page === 'revenue')  renderRevenue();
}

function renderAdminAll() { renderOverview(); }

/* ── OVERVIEW ── */
function renderOverview() {
  const active   = db.bookings.filter(b => b.status === 'active');
  const total    = db.bookings.length;
  const free     = 20 - active.length;
  const revenue  = db.bookings.filter(b => b.status === 'active').reduce((s, b) => s + b.amount, 0);
  const allRev   = db.bookings.reduce((s, b) => s + b.amount, 0);
  const users    = db.users.filter(u => u.role !== 'admin').length;

  el('a-total').textContent   = total;
  el('a-occ').textContent     = active.length;
  el('a-free').textContent    = free;
  el('a-rev').textContent     = '₹' + allRev;
  el('a-occ-note').textContent = `${active.length} of 20 slots`;
  el('a-total-note').textContent = `${users} users registered`;
  el('a-rev-note').textContent = `active: ₹${revenue}`;

  // Occupancy bars
  const carOcc  = CAR_SLOTS.filter(s  => !isFree(s)).length;
  const bikeOcc = BIKE_SLOTS.filter(s => !isFree(s)).length;
  const carPct  = Math.round(carOcc  / CAR_SLOTS.length  * 100);
  const bikePct = Math.round(bikeOcc / BIKE_SLOTS.length * 100);
  el('occ-bar-car').style.width  = carPct  + '%';
  el('occ-bar-bike').style.width = bikePct + '%';
  el('occ-pct-car').textContent  = carPct  + '%';
  el('occ-pct-bike').textContent = bikePct + '%';

  // Recent bookings
  const recent = [...db.bookings].sort((a,b) => b.ts - a.ts).slice(0, 5);
  const rList  = el('recent-list');
  if (!recent.length) { rList.innerHTML = '<p class="empty-msg">No bookings yet.</p>'; return; }
  rList.innerHTML = recent.map(b => `
    <div class="recent-row">
      <div>
        <span class="recent-slot">${b.slot}</span>
        <span class="recent-plate">${b.plate}</span>
        <span class="recent-meta"> · ${b.type === 'car' ? '🚗' : '🏍️'} · ₹${b.amount} · ${b.username}</span>
      </div>
      <span class="badge ${b.status === 'active' ? 'badge-active' : 'badge-released'}">${b.status}</span>
    </div>`).join('');
}

/* ── BOOKINGS TABLE ── */
function renderBookingsTable() {
  const q      = (val('admin-search') || '').toLowerCase();
  const fType  = el('filter-type')   ? el('filter-type').value   : '';
  const fStat  = el('filter-status') ? el('filter-status').value : '';
  const tbody  = el('admin-tbody');
  const sorted = [...db.bookings].sort((a,b) => b.ts - a.ts);

  const rows = sorted.filter(b =>
    (!q    || b.plate.toLowerCase().includes(q) || b.username.toLowerCase().includes(q) || b.slot.toLowerCase().includes(q)) &&
    (!fType || b.type   === fType) &&
    (!fStat || b.status === fStat)
  );

  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="9" class="empty-msg">No bookings found.</td></tr>`; return; }

  tbody.innerHTML = rows.map(b => `
    <tr>
      <td style="color:#aaa;font-size:12px">${b.id}</td>
      <td><b>${b.username}</b></td>
      <td><b style="color:#2563eb">${b.slot}</b></td>
      <td><b>${b.plate}</b></td>
      <td>${b.type === 'car' ? '🚗 Car' : '🏍️ Bike'}</td>
      <td><b>₹${b.amount}</b></td>
      <td style="font-size:12px;color:#888">${b.date}</td>
      <td><span class="badge ${b.status === 'active' ? 'badge-active' : 'badge-released'}">${b.status}</span></td>
      <td>${b.status === 'active'
        ? `<button class="btn-release" onclick="adminRelease(${b.id})">Release</button>`
        : '—'}</td>
    </tr>`).join('');
}

function adminRelease(id) {
  const b = db.bookings.find(x => x.id === id);
  if (!b) return;
  b.status = 'released';
  save();
  renderBookingsTable();
  renderOverview();
  toast(`Slot ${b.slot} has been released.`, 'success');
}

/* ── SLOT MAP ── */
function renderSlotMap() {
  renderSlotMapGroup('map-car',  CAR_SLOTS,  'car-map-sub');
  renderSlotMapGroup('map-bike', BIKE_SLOTS, 'bike-map-sub');
}

function renderSlotMapGroup(gridId, slots, subId) {
  const grid = el(gridId);
  const occ  = occupiedSlots();
  const freeCount = slots.filter(s => !occ.includes(s)).length;
  el(subId).textContent = `${freeCount} free · ${slots.length - freeCount} occupied`;
  grid.innerHTML = '';
  slots.forEach(s => {
    const free = !occ.includes(s);
    const booking = db.bookings.find(b => b.slot === s && b.status === 'active');
    const div = document.createElement('div');
    div.className = 'slot-card ' + (free ? 'slot-free' : 'slot-occupied') + ' clickable';
    div.title = free ? 'Free' : `Plate: ${booking ? booking.plate : ''}`;
    div.innerHTML = `<div>${s}</div><div class="slot-sub">${free ? 'Free' : (booking ? booking.plate.slice(-4) : 'Busy')}</div>`;
    div.addEventListener('click', () => showSlotDetail(s, booking, free));
    grid.appendChild(div);
  });
}

function showSlotDetail(slot, booking, free) {
  el('slot-modal-title').textContent = `Slot ${slot}`;
  if (free) {
    el('slot-modal-body').innerHTML = `
      <div style="text-align:center;padding:20px">
        <div style="font-size:40px;margin-bottom:8px">✅</div>
        <p style="font-size:16px;font-weight:700;color:#16a34a">This slot is free</p>
        <p style="font-size:13px;color:#aaa;margin-top:6px">No active booking</p>
      </div>`;
  } else {
    el('slot-modal-body').innerHTML = `
      <div class="booking-summary">
        <span class="big-slot">${slot}</span>
        <span><b>User:</b> ${booking.username}</span><br>
        <span><b>Plate:</b> ${booking.plate}</span><br>
        <span><b>Vehicle:</b> ${booking.type === 'car' ? '🚗 Car' : '🏍️ Bike'}</span><br>
        <span><b>Amount:</b> <span class="amount">₹${booking.amount}</span></span><br>
        <span><b>Booked:</b> ${booking.date}</span>
      </div>
      <button class="btn-release" style="width:100%;padding:12px;font-size:14px;border-radius:10px" onclick="adminReleaseFromMap(${booking.id})">Release This Slot</button>`;
  }
  openModal('slot-modal');
}

function adminReleaseFromMap(id) {
  const b = db.bookings.find(x => x.id === id);
  if (!b) return;
  b.status = 'released';
  save();
  closeModal('slot-modal');
  renderSlotMap();
  renderOverview();
  toast(`Slot ${b.slot} released.`, 'success');
}

/* ── USERS TABLE ── */
function renderUsersTable() {
  const tbody = el('users-tbody');
  const users = db.users;
  tbody.innerHTML = users.map((u, i) => {
    const bookings = db.bookings.filter(b => b.userId === u.id);
    const spent    = bookings.reduce((s, b) => s + b.amount, 0);
    return `
      <tr>
        <td style="color:#aaa;font-size:12px">${u.id}</td>
        <td><b>${u.username}</b></td>
        <td style="color:#888">${u.email}</td>
        <td><span class="role-tag ${u.role === 'admin' ? 'role-admin' : 'role-user'}">${u.role}</span></td>
        <td><b>${bookings.length}</b></td>
        <td><b style="color:#16a34a">₹${spent}</b></td>
      </tr>`;
  }).join('');
}

/* ── REVENUE ── */
function renderRevenue() {
  const all    = db.bookings;
  const cars   = all.filter(b => b.type === 'car');
  const bikes  = all.filter(b => b.type === 'bike');
  const active = all.filter(b => b.status === 'active');

  el('rev-total').textContent  = '₹' + all.reduce((s,b)   => s + b.amount, 0);
  el('rev-car').textContent    = '₹' + cars.reduce((s,b)  => s + b.amount, 0);
  el('rev-bike').textContent   = '₹' + bikes.reduce((s,b) => s + b.amount, 0);
  el('rev-active').textContent = active.length;

  // Per-slot breakdown
  const tbody = el('rev-tbody');
  const allSlots = [...CAR_SLOTS, ...BIKE_SLOTS];
  const rows = allSlots.map(slot => {
    const slotBookings = all.filter(b => b.slot === slot);
    const rev = slotBookings.reduce((s,b) => s + b.amount, 0);
    const last = slotBookings.sort((a,b) => b.ts - a.ts)[0];
    return { slot, count: slotBookings.length, rev, last };
  }).filter(r => r.count > 0).sort((a,b) => b.rev - a.rev);

  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="4" class="empty-msg">No data yet.</td></tr>`; return; }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td><b style="color:#2563eb">${r.slot}</b></td>
      <td>${r.count}</td>
      <td><b style="color:#16a34a">₹${r.rev}</b></td>
      <td style="font-size:12px;color:#888">${r.last ? r.last.date : '—'}</td>
    </tr>`).join('');
}

/* ══════════════════════════════════════════
   CLOCK
══════════════════════════════════════════ */
function startClock() {
  function tick() {
    const now = new Date();
    const t   = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const d   = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const clockEl = el('admin-clock');
    if (clockEl) clockEl.textContent = `${d} · ${t}`;
  }
  tick();
  setInterval(tick, 30000);
}

/* ══════════════════════════════════════════
   MODALS
══════════════════════════════════════════ */
function openModal(id)  { el(id).classList.add('open'); }
function closeModal(id) { el(id).classList.remove('open'); }

['pay-modal','success-modal','slot-modal'].forEach(id => {
  el(id).addEventListener('click', e => { if (e.target === el(id)) closeModal(id); });
});

/* ══════════════════════════════════════════
   TOAST
══════════════════════════════════════════ */
let _tt;
function toast(msg, type = 'info') {
  const t = el('toast');
  t.textContent = msg;
  t.className = `show ${type}`;
  clearTimeout(_tt);
  _tt = setTimeout(() => { t.className = ''; }, 3200);
}

/* ── KEYBOARD ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal('pay-modal'); closeModal('success-modal'); closeModal('slot-modal'); }
  if (e.key === 'Enter') {
    if (el('screen-auth').classList.contains('active')) {
      if (el('tab-login').classList.contains('active')) authLogin();
      else authRegister();
    }
  }
});

/* ── INIT ── */
showScreen('home');
