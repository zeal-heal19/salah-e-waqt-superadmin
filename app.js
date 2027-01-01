/* Salah-e-Waqt super admin panel.
 * Everything comes from, and every change goes through, the `superAdminApi`
 * Cloud Function, which checks the session on each call. This page holds no
 * secrets. Text from the database is only ever set with textContent. */
(function () {
  'use strict';

  const API = window.ADMIN_CONFIG.apiUrl;
  const TEAM_API = window.ADMIN_CONFIG.teamApiUrl;
  const KEY = 'swAdminSession';
  const app = document.getElementById('app');
  const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.salah_e_waqt.app';

  const S = {
    session: loadSession(),
    data: null,
    loading: false,
    error: null,
    regFilter: 'pending',
    rejecting: null, // key of the card whose reject box is open
    busy: null, // key of the card whose action is running
    results: {}, // registration id -> {kind, username, phone, message}
    promo: newPromo(),
    dashFilter: 'attention', // masjid dashboard filter
    instaFilter: 'any', // masjid dashboard: any | posted | not (Instagram)
    dashSort: 'updated', // 'updated' (longest without an update first) or 'followers' (most first)
    dashMap: false, // followers map open on the dashboard
    openMasjid: null, // masjid id whose details panel is open
    add: newAdd(), // "Add masjid" form on the Registrations page
    nameEdit: null, // {id, name, place, busy, error}: changing a masjid's name in the details panel
    phoneEdit: null, // {id, value, busy}: changing a masjid's number in the details panel
    season: loadSeason(), // Ramadan & Eid check: {on, from, to} (dates as yyyy-mm-dd), remembered on this computer
    seasonFilter: 'missing',
    waLang: (() => { try { return localStorage.getItem('swWaLang') || 'en'; } catch (e) { return 'en'; } })(),
  };
  function isoDay(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function loadSeason() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem('swSeasonCheck') || 'null'); } catch (e) { s = null; }
    const ok = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    return {
      on: !!(s && s.on),
      from: s && ok(s.from) ? s.from : isoDay(Date.now() - 60 * 86400000),
      to: s && ok(s.to) ? s.to : isoDay(Date.now()),
    };
  }
  function saveSeason() {
    try { localStorage.setItem('swSeasonCheck', JSON.stringify(S.season)); } catch (e) { /* private mode */ }
  }
  function newAdd() {
    return { open: false, name: '', pincode: '', city: '', state: '', area: '', areas: [], location: '', lat: null, lng: null,
      phone: '', password: '', busy: false, pinBusy: false, pinNote: '' };
  }
  function newPromo() {
    return { title: '', body: '', link: PLAY_STORE, location: '', whatsapp: '', main: '', sponsored: false, days: 7,
      image: null, pamphlet: [null, null], chosen: new Set(), sending: false, result: null };
  }
  const audio = new Audio();
  let playingKey = null;
  let map = null;
  let addMap = null;

  // ---------------------------------------------------------------- helpers

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  function icon(paths, size) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', size || 18);
    svg.setAttribute('height', size || 18);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = paths; // fixed icon markup only, never data
    return svg;
  }
  const I = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"></path>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"></path>',
    music: '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle>',
    masjid: '<path d="M3 21h18M5 21V10l7-5 7 5v11M10 21v-5h4v5"></path>',
    people: '<circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.6 2.6 3 5.2"></path>',
    play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"></path>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"></rect><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"></rect>',
    check: '<circle cx="12" cy="12" r="9"></circle><path d="M8 12l3 3 5-6"></path>',
    x: '<circle cx="12" cy="12" r="9"></circle><path d="M9 9l6 6M15 9l-6 6"></path>',
    wa: '<path d="M21 12a9 9 0 0 1-13.2 8L3 21l1.1-4.6A9 9 0 1 1 21 12z"></path>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"></path>',
    megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"></path><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"></path>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="9" cy="10" r="2"></circle><path d="M21 17l-5-5-9 8"></path>',
    send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"></path>',
    poster: '<rect x="5" y="3" width="14" height="18" rx="1.5"></rect><path d="M8.5 7h7M9 11h3v3H9zM15 11v3M9 17.5h6"></path>',
    pin: '<path d="M12 22s-8-6.4-8-12a8 8 0 0 1 16 0c0 5.6-8 12-8 12z"></path><circle cx="12" cy="10" r="3"></circle>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="1.5"></rect><rect x="13" y="3" width="8" height="5" rx="1.5"></rect><rect x="13" y="10" width="8" height="11" rx="1.5"></rect><rect x="3" y="13" width="8" height="8" rx="1.5"></rect>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"></path>',
    chev: '<path d="M9 6l6 6-6 6"></path>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"></path>',
    close: '<path d="M6 6l12 12M18 6L6 18"></path>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"></path>',
    search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>',
    tv: '<rect x="3" y="4" width="18" height="12" rx="1.5"></rect><path d="M8 20h8M12 16v4"></path>',
  };

  function when(ms) {
    if (!ms) return '';
    return new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function kb(bytes) {
    if (!bytes) return '';
    return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB';
  }
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }
  function waLink(phone, message) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) digits = '91' + digits;
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }

  function loadSession() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      return s && s.expiresAt > Date.now() ? s : null;
    } catch (e) { return null; }
  }
  function saveSession(s) {
    try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
  }

  async function api(action, body, url) {
    const res = await fetch(url || API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ action, token: S.session && S.session.token }, body || {})),
    });
    let out = {};
    try { out = await res.json(); } catch (e) { /* not JSON */ }
    if (out.signedOut) { signOut(out.error); throw new Error(out.error); }
    if (!res.ok || !out.ok) throw new Error(out.error || 'Something went wrong. Please try again.');
    return out;
  }

  // ---------------------------------------------------------------- routing

  function route() {
    const r = (location.hash || '').replace(/^#\/?/, '');
    if (r === 'subscribers') return 'dashboard'; // old bookmarks: that page is now part of the dashboard
    return ['home', 'dashboard', 'azan', 'registrations', 'promo', 'deletions', 'team', 'wabot', 'displays'].includes(r) ? r : 'home';
  }
  window.addEventListener('hashchange', () => { stopAudio(); render(); });

  // ---------------------------------------------------------------- data

  async function load(quiet) {
    if (!quiet) { S.loading = true; render(); }
    try {
      const out = await api('overview');
      S.data = { azans: out.azans, registrations: out.registrations, masjids: out.masjids, nextUsername: out.nextUsername };
      S.loadedAt = Date.now();
      S.error = null;
    } catch (e) {
      S.error = e.message;
    }
    S.loading = false;
    render();
  }

  function signOut(reason) {
    stopAudio();
    S.session = null;
    S.data = null;
    saveSession(null);
    render(reason);
  }

  // ---------------------------------------------------------------- views

  function render(loginError) {
    if (map) { map.remove(); map = null; }
    if (addMap) { addMap.remove(); addMap = null; }
    app.replaceChildren(S.session ? shell() : loginView(loginError));
    if (S.session && route() === 'dashboard' && S.data && S.dashMap && !S.season.on) drawMap();
    if (S.session && route() === 'registrations' && S.data && S.add.open) drawAddMap();
  }

  function loginView(error) {
    const err = h('p', { class: 'alert', role: 'alert', hidden: !error }, error || '');
    const user = h('input', { id: 'u', name: 'username', type: 'text', autocomplete: 'username', required: true, placeholder: 'Super admin username' });
    const pass = h('input', { id: 'p', name: 'password', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'Password' });
    const btn = h('button', { class: 'btn btn-gold', type: 'submit' }, 'Sign in');
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        btn.textContent = 'Signing in…';
        err.hidden = true;
        try {
          const out = await api('login', { username: user.value.trim(), password: pass.value.trim() });
          S.session = { token: out.token, username: out.username, expiresAt: out.expiresAt };
          saveSession(S.session);
          if (!location.hash) location.hash = '#/home';
          render();
          load();
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
          btn.disabled = false;
          btn.textContent = 'Sign in';
          pass.select();
        }
      },
    },
      h('span', { class: 'mark' }, icon(I.shield, 30)),
      h('h1', null, 'Salah-e-Waqt Admin'),
      h('p', { class: 'sub' }, 'Approve Azans and masjid registrations, and see followers.'),
      err,
      h('div', { class: 'field' }, h('label', { for: 'u' }, 'Username'), user),
      h('div', { class: 'field' }, h('label', { for: 'p' }, 'Password'), pass),
      btn,
      h('p', { class: 'note' }, 'Same super admin login as the app. Every action is checked again on the server.'),
    );
    setTimeout(() => user.focus(), 0);
    return h('div', { class: 'login' }, form);
  }

  function shell() {
    const r = route();
    const d = S.data;
    const pendingRegs = d ? d.registrations.filter((x) => x.status === 'pending').length : null;
    // A dot marks a section whose count went up since you last opened it.
    const seen = loadSeen();
    const dot = (id, count) => {
      if (count === null || count === undefined) return null;
      // First time on this computer: remember today's counts without dots.
      if (r === id || !(id in seen)) { if (seen[id] !== count) { seen[id] = count; saveSeen(seen); } return null; }
      return count > (seen[id] || 0) ? h('span', { class: 'newdot', title: 'New since your last visit' }, h('span', { class: 'sr' }, 'New since your last visit')) : null;
    };
    const nav = (id, label, ic, count) => h('a', { class: 'nav', href: '#/' + id, 'aria-current': r === id ? 'page' : null },
      icon(ic), h('span', { class: 't' }, label), dot(id, count),
      count === null || count === undefined ? null : h('span', { class: 'count' + (count > 0 ? ' hot' : '') }, count));
    const navWarn = (id, label, ic, count) => h('a', { class: 'nav', href: '#/' + id, 'aria-current': r === id ? 'page' : null },
      icon(ic), h('span', { class: 't' }, label),
      count === null || count === undefined ? null : h('span', { class: 'count' + (count > 0 ? ' warn' : '') }, count));
    const side = h('nav', { class: 'side', 'aria-label': 'Admin sections' },
      h('div', { class: 'brand' }, h('span', { class: 'i' }, icon(I.shield)), 'Salah-e-Waqt Admin'),
      nav('home', 'Home', I.home, null),
      navWarn('dashboard', 'Masjid dashboard', I.grid, d ? d.masjids.filter((m) => !m.isTest).map(health).filter((x) => x.kind !== 'green').length : null),
      nav('azan', 'Azan approvals', I.music, d ? d.azans.length : null),
      nav('registrations', 'Registrations', I.masjid, pendingRegs),
      nav('promo', 'Send promotion', I.megaphone, null),
      nav('team', 'Marketing team', I.people, S.team ? S.team.masjids.filter((x) => x.stage === 'review').length : null),
      nav('displays', 'Display updates', I.tv, null),
      nav('wabot', 'WhatsApp bot', I.wa, S.wa && S.wa.bot && !S.wa.bot.connected ? 1 : null),
      nav('deletions', 'Account deletions', I.x, S.deletions ? S.deletions.filter((x) => x.status === 'pending').length : null),
      h('div', { class: 'who' },
        h('span', null, 'Signed in as ' + S.session.username),
        h('button', { type: 'button', onclick: () => signOut() }, 'Sign out')),
    );
    let body;
    if (!d && S.loading) body = h('div', { class: 'loading' }, 'Loading…');
    else if (!d) body = h('div', { class: 'empty' }, S.error || 'Could not load.', ' ', h('button', { class: 'btn btn-line', type: 'button', onclick: () => load() }, 'Try again'));
    else if (r === 'registrations') body = registrationsView(d);
    else if (r === 'promo') body = promoView(d);
    else if (r === 'deletions') body = deletionsView();
    else if (r === 'team') body = teamView();
    else if (r === 'wabot') body = waView();
    else if (r === 'displays') body = displaysView();
    else if (r === 'azan') body = azanView(d);
    else if (r === 'home') body = homeView(d);
    else body = dashboardView(d);
    const open = r === 'dashboard' && d && S.openMasjid ? d.masjids.find((m) => m.id === S.openMasjid) : null;
    return h('div', { class: 'shell' }, side, h('main', null, body), open ? masjidPanel(open) : null);
  }

  function refreshBtn() {
    return h('button', { class: 'btn btn-line', type: 'button', onclick: () => load(true) }, icon(I.refresh), 'Refresh');
  }

  // ---- Masjid dashboard

  const DAY = 86400000;
  // How fresh a masjid's timings are. Last update = last change of Azan/Jamat
  // (recorded since Dec 2026) or, if later, the last time the Moazzam saved.
  // Saved only at approval time = never updated since registration.
  // Days since a masjid last changed or saved its timings: green up to
  // GREEN_DAYS, amber until RED_DAYS, red from RED_DAYS.
  const GREEN_DAYS = 5;
  const RED_DAYS = 12;

  function health(m) {
    const last = Math.max(m.changedAt || 0, m.savedAt || 0) || null;
    const onlyAtApproval = m.registeredAt && !m.changedAt && m.savedAt && Math.abs(m.savedAt - m.registeredAt) < 15 * 60 * 1000;
    if (!last || onlyAtApproval) return { kind: 'never', days: null, last: null };
    const days = Math.max(0, Math.floor((Date.now() - last) / DAY));
    return { kind: days >= RED_DAYS ? 'red' : days > GREEN_DAYS ? 'amber' : 'green', days, last };
  }
  const KIND_TEXT = { green: 'Up to date', amber: 'Check soon', red: 'Not updating', never: 'Never updated' };
  function agoText(hl) {
    if (hl.kind === 'never') return 'Never';
    return hl.days === 0 ? 'Today' : hl.days === 1 ? 'Yesterday' : hl.days + ' days ago';
  }
  function dateText(ms) {
    return ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }
  function phoneText(p) {
    const d = String(p || '').replace(/\D/g, '').slice(-10);
    return d.length === 10 ? '+91 ' + d.slice(0, 5) + ' ' + d.slice(5) : (p || '');
  }
  function telLink(p) {
    const d = String(p || '').replace(/\D/g, '').slice(-10);
    return d.length === 10 ? 'tel:+91' + d : null;
  }
  // ---- WhatsApp messages, in the language picked above the list (the app's 7 languages)

  const WA_LANGS = [['en', 'English'], ['ur', 'اردو  Urdu'], ['hi', 'हिन्दी  Hindi'], ['kn', 'ಕನ್ನಡ  Kannada'],
    ['ml', 'മലയാളം  Malayalam'], ['ta', 'தமிழ்  Tamil'], ['te', 'తెలుగు  Telugu']];
  const WA = {
    en: {
      never: (n) => `Assalamu alaikum. The prayer timings of ${n} in the Salah-e-Waqt app have not been updated since registration.`,
      days: (n, d) => `Assalamu alaikum. The prayer timings of ${n} in the Salah-e-Waqt app were last updated ${d} days ago.`,
      ask: 'Please check them and update if anything has changed, so every follower gets the right Azan time. JazakAllah khair.',
      hello: (n) => `Assalamu alaikum. This is Salah-e-Waqt, about ${n}.`,
      season: (n, items) => `Assalamu alaikum. Please update the ${items} of ${n} in the Salah-e-Waqt app, so every follower gets the right times. JazakAllah khair.`,
      items: { ramadan: 'Ramadan timetable', taraweeh: 'Taraweeh timing', eid: 'Eid timing' }, and: ' and ', login: 'Moazzam login', user: 'Username', pass: 'Password', guide: 'Moazzam guide (video)',
    },
    ur: {
      never: (n) => `السلام علیکم۔ Salah-e-Waqt ایپ میں ${n} کے نماز کے اوقات رجسٹریشن کے بعد سے اپڈیٹ نہیں ہوئے ہیں۔`,
      days: (n, d) => `السلام علیکم۔ Salah-e-Waqt ایپ میں ${n} کے نماز کے اوقات آخری بار ${d} دن پہلے اپڈیٹ ہوئے تھے۔`,
      ask: 'براہِ کرم اوقات چیک کریں اور اگر کچھ بدلا ہو تو اپڈیٹ کر دیں، تاکہ ہر فالوور کو اذان کا صحیح وقت ملے۔ جزاک اللہ خیر۔',
      hello: (n) => `السلام علیکم۔ یہ Salah-e-Waqt کی طرف سے ${n} کے بارے میں ہے۔`,
      season: (n, items) => `السلام علیکم۔ براہِ کرم Salah-e-Waqt ایپ میں ${n} کے لیے ${items} اپڈیٹ کر دیں، تاکہ ہر فالوور کو صحیح وقت ملے۔ جزاک اللہ خیر۔`,
      items: { ramadan: 'رمضان ٹائم ٹیبل', taraweeh: 'تراویح کا وقت', eid: 'عید کی نماز کا وقت' }, and: ' اور ', login: 'مؤذن لاگ ان', user: 'Username', pass: 'Password', guide: 'مؤذن گائیڈ (ویڈیو)',
    },
    hi: {
      never: (n) => `अस्सलामु अलैकुम। Salah-e-Waqt ऐप में ${n} की नमाज़ की टाइमिंग रजिस्ट्रेशन के बाद से अपडेट नहीं हुई है।`,
      days: (n, d) => `अस्सलामु अलैकुम। Salah-e-Waqt ऐप में ${n} की नमाज़ की टाइमिंग आख़िरी बार ${d} दिन पहले अपडेट हुई थी।`,
      ask: 'मेहरबानी करके टाइमिंग चेक करें और अगर कुछ बदला है तो अपडेट कर दें, ताकि हर फ़ॉलोअर को अज़ान का सही समय मिले। जज़ाकल्लाह ख़ैर।',
      hello: (n) => `अस्सलामु अलैकुम। यह Salah-e-Waqt की तरफ़ से ${n} के बारे में है।`,
      season: (n, items) => `अस्सलामु अलैकुम। मेहरबानी करके Salah-e-Waqt ऐप में ${n} के लिए ${items} अपडेट कर दें, ताकि हर फ़ॉलोअर को सही समय मिले। जज़ाकल्लाह ख़ैर।`,
      items: { ramadan: 'रमज़ान टाइम-टेबल', taraweeh: 'तरावीह की टाइमिंग', eid: 'ईद की नमाज़ की टाइमिंग' }, and: ' और ', login: 'मुअज्जिन लॉगिन', user: 'यूज़रनेम', pass: 'पासवर्ड', guide: 'मुअज्जिन गाइड (वीडियो)',
    },
    kn: {
      never: (n) => `ಅಸ್ಸಲಾಮು ಅಲೈಕುಮ್. Salah-e-Waqt ಆ್ಯಪ್‌ನಲ್ಲಿ ${n} – ನಮಾಝ್ ಸಮಯಗಳನ್ನು ನೋಂದಣಿಯ ನಂತರ ಇನ್ನೂ ಅಪ್‌ಡೇಟ್ ಮಾಡಿಲ್ಲ.`,
      days: (n, d) => `ಅಸ್ಸಲಾಮು ಅಲೈಕುಮ್. Salah-e-Waqt ಆ್ಯಪ್‌ನಲ್ಲಿ ${n} – ನಮಾಝ್ ಸಮಯಗಳನ್ನು ಕೊನೆಯದಾಗಿ ${d} ದಿನಗಳ ಹಿಂದೆ ಅಪ್‌ಡೇಟ್ ಮಾಡಲಾಗಿದೆ.`,
      ask: 'ದಯವಿಟ್ಟು ಸಮಯಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಏನಾದರೂ ಬದಲಾಗಿದ್ದರೆ ಅಪ್‌ಡೇಟ್ ಮಾಡಿ. ಇದರಿಂದ ಪ್ರತಿಯೊಬ್ಬ ಫಾಲೋವರ್‌ಗೆ ಸರಿಯಾದ ಅಝಾನ್ ಸಮಯ ಸಿಗುತ್ತದೆ. ಜಝಾಕಲ್ಲಾಹು ಖೈರ್.',
      hello: (n) => `ಅಸ್ಸಲಾಮು ಅಲೈಕುಮ್. ಇದು Salah-e-Waqt ಕಡೆಯಿಂದ, ${n} ಕುರಿತು.`,
      season: (n, items) => `ಅಸ್ಸಲಾಮು ಅಲೈಕುಮ್. ದಯವಿಟ್ಟು Salah-e-Waqt ಆ್ಯಪ್‌ನಲ್ಲಿ ${n} – ${items} ಅಪ್‌ಡೇಟ್ ಮಾಡಿ. ಇದರಿಂದ ಪ್ರತಿಯೊಬ್ಬ ಫಾಲೋವರ್‌ಗೆ ಸರಿಯಾದ ಸಮಯ ಸಿಗುತ್ತದೆ. ಜಝಾಕಲ್ಲಾಹು ಖೈರ್.`,
      items: { ramadan: 'ರಮಝಾನ್ ವೇಳಾಪಟ್ಟಿ', taraweeh: 'ತರಾವೀಹ್ ಸಮಯ', eid: 'ಈದ್ ನಮಾಝ್ ಸಮಯ' }, and: ' ಮತ್ತು ', login: 'ಮುಅಝ್ಝಿನ್ ಲಾಗಿನ್', user: 'ಯೂಸರ್‌ನೇಮ್', pass: 'ಪಾಸ್‌ವರ್ಡ್', guide: 'ಮುಅಝ್ಝಿನ್ ಗೈಡ್ (ವಿಡಿಯೊ)',
    },
    ml: {
      never: (n) => `അസ്സലാമു അലൈക്കും. Salah-e-Waqt ആപ്പിൽ ${n} – നമസ്കാര സമയങ്ങൾ രജിസ്ട്രേഷനു ശേഷം ഇതുവരെ അപ്ഡേറ്റ് ചെയ്തിട്ടില്ല.`,
      days: (n, d) => `അസ്സലാമു അലൈക്കും. Salah-e-Waqt ആപ്പിൽ ${n} – നമസ്കാര സമയങ്ങൾ അവസാനമായി അപ്ഡേറ്റ് ചെയ്തത് ${d} ദിവസം മുമ്പാണ്.`,
      ask: 'ദയവായി സമയങ്ങൾ പരിശോധിച്ച്, എന്തെങ്കിലും മാറ്റമുണ്ടെങ്കിൽ അപ്ഡേറ്റ് ചെയ്യുക. അപ്പോൾ എല്ലാ ഫോളോവേഴ്സിനും ശരിയായ ബാങ്ക് സമയം ലഭിക്കും. ജസാക്കല്ലാഹു ഖൈർ.',
      hello: (n) => `അസ്സലാമു അലൈക്കും. ഇത് Salah-e-Waqt-ൽ നിന്നാണ്, ${n} സംബന്ധിച്ച്.`,
      season: (n, items) => `അസ്സലാമു അലൈക്കും. ദയവായി Salah-e-Waqt ആപ്പിൽ ${n} – ${items} അപ്ഡേറ്റ് ചെയ്യുക. അപ്പോൾ എല്ലാ ഫോളോവേഴ്സിനും ശരിയായ സമയം ലഭിക്കും. ജസാക്കല്ലാഹു ഖൈർ.`,
      items: { ramadan: 'റമദാൻ സമയപ്പട്ടിക', taraweeh: 'തറാവീഹ് സമയം', eid: 'പെരുന്നാൾ നമസ്കാര സമയം' }, and: ', ', login: 'മുഅദ്ദിൻ ലോഗിൻ', user: 'യൂസർനെയിം', pass: 'പാസ്‌വേഡ്', guide: 'മുഅദ്ദിൻ ഗൈഡ് (വീഡിയോ)',
    },
    ta: {
      never: (n) => `அஸ்ஸலாமு அலைக்கும். Salah-e-Waqt செயலியில் ${n} – தொழுகை நேரங்கள் பதிவுக்குப் பிறகு இதுவரை புதுப்பிக்கப்படவில்லை.`,
      days: (n, d) => `அஸ்ஸலாமு அலைக்கும். Salah-e-Waqt செயலியில் ${n} – தொழுகை நேரங்கள் கடைசியாக ${d} நாட்களுக்கு முன் புதுப்பிக்கப்பட்டன.`,
      ask: 'தயவுசெய்து நேரங்களைச் சரிபார்த்து, ஏதேனும் மாறியிருந்தால் புதுப்பிக்கவும். அப்போதுதான் ஒவ்வொருவருக்கும் சரியான பாங்கு நேரம் கிடைக்கும். ஜஸாக்கல்லாஹு கைர்.',
      hello: (n) => `அஸ்ஸலாமு அலைக்கும். இது Salah-e-Waqt-இலிருந்து, ${n} பற்றி.`,
      season: (n, items) => `அஸ்ஸலாமு அலைக்கும். தயவுசெய்து Salah-e-Waqt செயலியில் ${n} – ${items} புதுப்பிக்கவும். அப்போதுதான் ஒவ்வொருவருக்கும் சரியான நேரம் கிடைக்கும். ஜஸாக்கல்லாஹு கைர்.`,
      items: { ramadan: 'ரமழான் நேர அட்டவணை', taraweeh: 'தராவீஹ் நேரம்', eid: 'பெருநாள் தொழுகை நேரம்' }, and: ' மற்றும் ', login: 'முஅத்தின் உள்நுழைவு', user: 'பயனர் பெயர்', pass: 'கடவுச்சொல்', guide: 'முஅத்தின் வழிகாட்டி (வீடியோ)',
    },
    te: {
      never: (n) => `అస్సలాము అలైకుమ్. Salah-e-Waqt యాప్‌లో ${n} – నమాజు సమయాలు రిజిస్ట్రేషన్ తర్వాత ఇప్పటివరకు అప్‌డేట్ కాలేదు.`,
      days: (n, d) => `అస్సలాము అలైకుమ్. Salah-e-Waqt యాప్‌లో ${n} – నమాజు సమయాలు చివరిసారిగా ${d} రోజుల క్రితం అప్‌డేట్ అయ్యాయి.`,
      ask: 'దయచేసి సమయాలను చెక్ చేసి, ఏదైనా మారితే అప్‌డేట్ చేయండి. అప్పుడు ప్రతి ఫాలోవర్‌కు సరైన అజాన్ సమయం అందుతుంది. జజాకల్లాహు ఖైర్.',
      hello: (n) => `అస్సలాము అలైకుమ్. ఇది Salah-e-Waqt నుండి, ${n} గురించి.`,
      season: (n, items) => `అస్సలాము అలైకుమ్. దయచేసి Salah-e-Waqt యాప్‌లో ${n} – ${items} అప్‌డేట్ చేయండి. అప్పుడు ప్రతి ఫాలోవర్‌కు సరైన సమయం అందుతుంది. జజాకల్లాహు ఖైర్.`,
      items: { ramadan: 'రంజాన్ టైమ్‌టేబుల్', taraweeh: 'తరావీహ్ సమయం', eid: 'ఈద్ నమాజు సమయం' }, and: ' మరియు ', login: 'ముఅజ్జిన్ లాగిన్', user: 'యూజర్‌నేమ్', pass: 'పాస్‌వర్డ్', guide: 'ముఅజ్జిన్ గైడ్ (వీడియో)',
    },
  };
  function wa() { return WA[S.waLang] || WA.en; }
  // How to log in and update the timings; sent with every reminder.
  const GUIDE_VIDEO = 'https://youtu.be/hRPH9_xgLf4';
  // Urdu keeps "Username"/"Password" in English on purpose: in a right-to-left
  // line a password like "abc1!" would show its last sign in front.
  function loginLine(t, m, password) {
    return '\n\n' + (password
      ? t.login + '\n' + t.user + ': ' + m.id + '\n' + t.pass + ': ' + password + '\n\n📹 ' + t.guide + ':\n' + GUIDE_VIDEO
      : t.login + ': ' + m.id);
  }
  // Reminders carry the Moazzam's username and password. The password is
  // fetched only now, for this one masjid; the tab opens first because
  // browsers block a tab that opens after waiting.
  async function sendReminder(e, m, text) {
    e.preventDefault();
    if (S.sending) return;
    S.sending = true;
    const tab = window.open('', '_blank');
    try {
      const r = await api('masjidLogin', { mosqueId: m.id });
      const link = waLink(m.phone, text(r.password));
      if (tab) { tab.opener = null; tab.location.href = link; } else location.href = link;
    } catch (err) {
      if (tab) tab.close();
      toast('Reminder not opened: ' + err.message);
    } finally { S.sending = false; }
  }
  function reminderText(m, hl, password) {
    const t = wa();
    return (hl.kind === 'never' ? t.never(m.name) : t.days(m.name, hl.days)) + ' ' + t.ask + loginLine(t, m, password);
  }
  // Message the WhatsApp buttons start with: the timing reminder when the
  // timings are out of date, otherwise a short greeting naming the masjid.
  function waText(m, hl, password) {
    const t = wa();
    return hl.kind === 'green' ? t.hello(m.name) + loginLine(t, m) : reminderText(m, hl, password);
  }
  // Ramadan & Eid reminder listing only the missing items (keys of SEASON_ITEMS).
  function seasonReminder(m, keys, password) {
    const t = wa();
    const names = keys.map((k) => t.items[k]);
    const items = names.length > 1 ? names.slice(0, -1).join(', ') + t.and + names[names.length - 1] : names[0];
    return t.season(m.name, items) + loginLine(t, m, password);
  }
  function waLangPicker() {
    return h('label', { class: 'walang', title: 'Language of the WhatsApp messages' },
      icon(I.wa), h('span', { class: 'sr-only' }, 'WhatsApp message language'),
      h('select', {
        'aria-label': 'WhatsApp message language',
        onchange: (e) => { S.waLang = e.target.value; try { localStorage.setItem('swWaLang', S.waLang); } catch (x) { /* private mode */ } render(); },
      }, WA_LANGS.map(([k, label]) => h('option', { value: k, selected: S.waLang === k ? true : null }, label))));
  }
  function openMasjid(id) {
    S.openMasjid = id;
    render();
    setTimeout(() => { const b = document.getElementById('panel-close'); if (b) b.focus(); }, 0);
  }
  function closeMasjid() {
    const id = S.openMasjid;
    S.openMasjid = null;
    S.phoneEdit = null;
    S.nameEdit = null;
    render();
    setTimeout(() => { const b = document.querySelector('[data-open="' + CSS.escape(id || '') + '"]'); if (b) b.focus(); }, 0);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.openMasjid) closeMasjid(); });

  function dashboardView(d) {
    const all = d.masjids.map((m) => ({ m, hl: health(m) }))
      .sort((a, b) => (S.dashSort === 'followers' ? b.m.total - a.m.total || b.m.activeWeek - a.m.activeWeek : 0) ||
        (b.hl.days === null ? 1e9 : b.hl.days) - (a.hl.days === null ? 1e9 : a.hl.days) || b.m.total - a.m.total);
    const realAll = all.filter((x) => !x.m.isTest);
    const n = (k) => realAll.filter((x) => x.hl.kind === k).length;
    const counts = { all: all.length, attention: realAll.length - n('green'), green: n('green'), never: n('never') };
    const f = S.dashFilter;
    const setF = (k) => () => { S.dashFilter = k; render(); };
    const seasonOn = S.season.on;
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, seasonOn ? 'Ramadan & Eid check' : 'Masjid dashboard'),
        h('p', { class: 'lead' }, seasonOn
          ? 'Which masjids updated their Ramadan timetable, Taraweeh and Eid timing in the dates you choose.'
          : 'Timings, followers, contact and poster of every masjid in one place. Click a masjid for all its details.')),
      h('div', { class: 'headbtns' },
        waLangPicker(),
        h('button', {
          type: 'button', class: 'btn ' + (seasonOn ? 'btn-season on' : 'btn-line'), 'aria-pressed': seasonOn ? 'true' : 'false',
          onclick: () => { S.season.on = !S.season.on; saveSeason(); render(); },
        }, icon(I.moon), seasonOn ? 'Ramadan & Eid check: On' : 'Ramadan & Eid check'),
        refreshBtn()));
    if (seasonOn) return seasonView(d, head);
    const card = (label, value, sub, color, key) => h('button', {
      type: 'button', class: 'dstat' + (f === key ? ' on' : ''), style: '--c:' + color, onclick: setF(key),
    }, h('span', { class: 'l' }, h('i'), label), h('strong', null, value), h('small', null, sub));
    const stats = h('div', { class: 'dstats' },
      card('All masjids', realAll.length, 'registered in the app' + (all.length > realAll.length ? ' (test masjids not counted)' : ''), 'var(--gold-text)', 'all'),
      card('Up to date', counts.green, 'updated in the last ' + GREEN_DAYS + ' days', 'var(--green)', 'green'),
      card('Check soon', n('amber'), 'no update for ' + (GREEN_DAYS + 1) + ' to ' + (RED_DAYS - 1) + ' days', 'var(--amber)', 'attention'),
      card('Not updating', n('red') + n('never'), RED_DAYS + ' days or more, or never', 'var(--red)', 'attention'));
    const sum = (k) => realAll.reduce((t, x) => t + (x.m[k] || 0), 0);
    const followers = h('section', { class: 'fbar', 'aria-label': 'Followers' },
      h('div', { class: 'fnums' }, [['Total followers', 'total', true], ['Active this week', 'activeWeek'], ['Active this month', 'active']].map(([label, k, gold]) =>
        h('div', null, h('span', null, label), h('strong', { class: gold ? 'gold' : null }, sum(k).toLocaleString('en-IN'))))),
      h('div', { class: 'fbtns' },
        h('button', { class: 'btn btn-line', type: 'button', 'aria-expanded': S.dashMap ? 'true' : 'false', 'aria-controls': 'map',
          onclick: () => { S.dashMap = !S.dashMap; render(); } }, icon(I.pin), S.dashMap ? 'Hide map' : 'Show map'),
        h('button', { class: 'btn btn-line', type: 'button', disabled: S.recounting, onclick: recount }, icon(I.refresh), S.recounting ? 'Counting…' : 'Recount now')),
      h('p', { class: 'meta' }, 'Followers = phones that opened the app in the last 60 days. Counted every day at 3:30 AM, without test masjids.'));
    const mapBox = S.dashMap ? h('div', { id: 'map', class: 'dmap', role: 'region', 'aria-label': 'Map of masjids. Bigger circle = more followers.' }) : null;
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Filter masjids' },
      [['attention', 'Needs attention'], ['all', 'All'], ['green', 'Up to date'], ['never', 'Never updated']].map(([k, label]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': f === k ? 'true' : 'false', onclick: setF(k) }, label + ' · ' + counts[k])));
    const search = h('input', {
      id: 'dash-search', type: 'search', placeholder: 'Search masjid, area, ID or phone', 'aria-label': 'Search masjids',
      oninput: (e) => {
        const q = e.target.value.trim().toLowerCase();
        document.querySelectorAll('#dash-rows tr').forEach((tr) => { tr.hidden = !!q && !tr.dataset.s.includes(q); });
      },
    });
    const igN = realAll.filter((x) => x.m.insta).length;
    const igCounts = { any: realAll.length, posted: igN, not: realAll.length - igN };
    const igTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Filter by Instagram' },
      [['any', 'Instagram: any'], ['posted', 'Posted'], ['not', 'Not posted']].map(([k, label]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': S.instaFilter === k ? 'true' : 'false',
          onclick: () => { S.instaFilter = k; if (k !== 'any') S.dashFilter = 'all'; render(); } }, label + ' · ' + igCounts[k])));
    const tools = h('div', { class: 'dtools' }, h('div', { class: 'dtabs' }, tabs, igTabs), h('label', { class: 'dsearch' }, icon(I.search), search));
    const igOk = (m) => S.instaFilter === 'any' || (S.instaFilter === 'posted' ? !!m.insta : !m.insta);
    const shown = all.filter(({ m, hl }) => igOk(m) && (f === 'all' || (!m.isTest && ((f === 'attention' && hl.kind !== 'green') || (f === 'green' && hl.kind === 'green') || (f === 'never' && hl.kind === 'never')))));
    const rows = shown.map(({ m, hl }) => {
      const tel = telLink(m.phone);
      return h('tr', { class: 'k-' + hl.kind, 'data-s': [m.name, m.area, m.id, m.phone, m.pincode].join(' ').toLowerCase() },
        h('td', null, h('button', { type: 'button', class: 'mname', 'data-open': m.id, onclick: () => openMasjid(m.id) }, m.name),
          m.isTest ? h('span', { class: 'testpill' }, 'TEST') : null,
          m.insta ? h('span', { class: 'igpill', title: instaText(m.insta) }, 'Instagram') : null,
          h('small', null, [m.area, m.id].filter(Boolean).join(' · '))),
        h('td', null, h('span', { class: 'chip k-' + hl.kind }, h('i'), agoText(hl)), h('small', null, KIND_TEXT[hl.kind])),
        h('td', { class: 'n' }, m.total.toLocaleString('en-IN'), h('small', null, m.activeWeek.toLocaleString('en-IN') + ' this week')),
        h('td', null, m.phone ? phoneText(m.phone) : h('span', { class: 'meta' }, 'No number saved'),
          m.phone ? h('small', null, m.phoneVerified ? 'Verified at registration' : 'From registration') : null),
        h('td', null, h('div', { class: 'reach' },
          tel ? h('a', { class: 'ibtn', href: tel, 'aria-label': 'Call ' + m.name }, icon(I.phone)) : null,
          m.phone ? h('a', { class: 'ibtn wa', href: waLink(m.phone, waText(m, hl)), target: '_blank', rel: 'noopener',
            onclick: hl.kind === 'green' ? null : (e) => sendReminder(e, m, (pw) => waText(m, hl, pw)),
            'aria-label': (hl.kind === 'green' ? 'WhatsApp ' : 'Send a timing reminder on WhatsApp to ') + m.name,
            title: hl.kind === 'green' ? 'WhatsApp' : 'WhatsApp timing reminder' }, icon(I.wa)) : null,
          h('a', { class: 'ibtn', href: posterUrl(m), target: '_blank', rel: 'noopener', title: 'Poster', 'aria-label': 'Poster of ' + m.name }, icon(I.poster)),
          h('button', { type: 'button', class: 'ibtn gold', onclick: () => openMasjid(m.id), 'aria-label': 'Details of ' + m.name }, icon(I.chev)))));
    });
    const sortTh = (key, label, cls) => h('th', { scope: 'col', class: cls || null, 'aria-sort': S.dashSort === key ? 'descending' : 'none' },
      h('button', { type: 'button', class: 'sortb' + (S.dashSort === key ? ' on' : ''), title: key === 'followers' ? 'Most followers first' : 'Longest without an update first',
        onclick: () => { S.dashSort = key; render(); } }, label, h('span', { 'aria-hidden': 'true' }, ' ▼')));
    const table = shown.length ? h('div', { class: 'tablebox', style: 'flex:none' }, h('table', { class: 'dtable' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Masjid'), sortTh('updated', 'Timings last updated'), sortTh('followers', 'Followers', 'n'),
        h('th', { scope: 'col' }, 'Contact from registration'), h('th', { scope: 'col', class: 'n' }, 'Reach out and poster'))),
      h('tbody', { id: 'dash-rows' }, rows)))
      : h('div', { class: 'empty' }, f === 'attention' ? 'Every masjid updated its timings in the last ' + GREEN_DAYS + ' days.' : 'No masjids here.');
    const legend = h('p', { class: 'meta' }, 'Green: updated in the last ' + GREEN_DAYS + ' days · Amber: ' + (GREEN_DAYS + 1) + ' to ' + (RED_DAYS - 1) + ' days · Red: ' + RED_DAYS + ' days or more, or never updated since registration.');
    return [head, stats, followers, mapBox, tools, table, legend];
  }

  // ---- Ramadan & Eid check (shown on the dashboard when switched on)

  const SEASON_ITEMS = [
    ['ramadan', 'Ramadan timetable'],
    ['taraweeh', 'Taraweeh timing'],
    ['eid', 'Eid timing'],
  ];
  function time12(t) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
    if (!m) return String(t || '');
    const hr = Number(m[1]);
    return ((hr % 12) || 12) + ':' + m[2] + (hr < 12 ? ' AM' : ' PM');
  }
  function dayText(iso, withYear) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      .toLocaleDateString('en-IN', withYear ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  }
  // What the masjid has saved now, in words.
  function seasonValue(m, key) {
    if (key === 'ramadan') return m.ramadanYear ? 'Timetable for ' + m.ramadanYear + ' AH' : '';
    if (key === 'taraweeh') {
      const t = m.taraweeh;
      if (!t) return '';
      return [time12(t.time), t.start && t.end ? dayText(t.start) + ' – ' + dayText(t.end, true) : ''].filter(Boolean).join(' · ');
    }
    const e = m.eid;
    if (!e) return '';
    const tm = /T(\d{2}:\d{2})/.exec(e.at || '');
    return [e.name, e.at ? dayText(e.at, true) + (tm ? ', ' + time12(tm[1]) : '') : ''].filter(Boolean).join(' · ');
  }
  // green = updated within the chosen dates; amber = saved, but not in those
  // dates (or before Taraweeh/Eid changes were recorded); red = never set.
  function seasonState(m, key) {
    const at = key === 'ramadan' ? m.ramadanAt : key === 'taraweeh' ? m.taraweehAt : m.eidAt;
    const value = seasonValue(m, key);
    const from = new Date(S.season.from + 'T00:00:00').getTime();
    const to = new Date(S.season.to + 'T23:59:59').getTime();
    if (at && at >= from && at <= to) return { kind: 'green', text: 'Updated ' + dateText(at), at, value };
    if (at) return { kind: 'amber', text: 'Last updated ' + dateText(at), at, value };
    if (value) return { kind: 'amber', text: 'Set earlier', at: null, value };
    return { kind: 'red', text: 'Not set', at: null, value: '' };
  }

  function seasonView(d, head) {
    const all = d.masjids.filter((m) => !m.isTest).map((m) => {
      const st = {};
      SEASON_ITEMS.forEach(([k]) => { st[k] = seasonState(m, k); });
      const missingKeys = SEASON_ITEMS.filter(([k]) => st[k].kind !== 'green').map(([k]) => k);
      const missing = SEASON_ITEMS.filter(([k]) => missingKeys.includes(k)).map(([, label]) => label);
      return { m, st, missing, missingKeys };
    }).sort((a, b) => b.missing.length - a.missing.length || b.m.total - a.m.total);
    const done = (k) => all.filter((x) => x.st[k].kind === 'green').length;
    const total = all.length;
    const allDone = all.filter((x) => !x.missing.length).length;
    const f = S.seasonFilter;
    const setF = (k) => () => { S.seasonFilter = k; render(); };

    const setRange = (from, to) => {
      if (from > to) [from, to] = [to, from];
      S.season.from = from; S.season.to = to; saveSeason(); render();
    };
    const dateIn = (id, value, onPick) => h('input', {
      id, type: 'date', value, max: isoDay(Date.now() + 400 * DAY), required: true,
      onchange: (e) => { if (e.target.value) onPick(e.target.value); },
    });
    const preset = (days, label) => {
      const from = isoDay(Date.now() - days * DAY), to = isoDay(Date.now());
      return h('button', { type: 'button', class: 'chip-btn' + (S.season.from === from && S.season.to === to ? ' on' : ''),
        onclick: () => setRange(from, to) }, label);
    };
    const period = h('div', { class: 'card period' },
      h('span', { class: 'lbl' }, 'Count updates made between'),
      h('div', { class: 'period-row' },
        h('label', { class: 'field pd' }, h('span', null, 'From'), dateIn('season-from', S.season.from, (v) => setRange(v, S.season.to))),
        h('label', { class: 'field pd' }, h('span', null, 'To'), dateIn('season-to', S.season.to, (v) => setRange(S.season.from, v))),
        h('div', { class: 'chips' }, preset(30, 'Last 30 days'), preset(60, 'Last 60 days'), preset(90, 'Last 90 days'))));

    const card = (label, value, sub, color, key) => h('button', {
      type: 'button', class: 'dstat' + (f === key ? ' on' : ''), style: '--c:' + color, onclick: setF(key),
    }, h('span', { class: 'l' }, h('i'), label), h('strong', null, value), h('small', null, sub));
    const stats = h('div', { class: 'dstats' },
      card('Ramadan timetable', done('ramadan') + ' of ' + total, 'updated in these dates · click to see who hasn\'t', 'var(--gold-text)', 'ramadan'),
      card('Taraweeh timing', done('taraweeh') + ' of ' + total, 'updated in these dates · click to see who hasn\'t', 'var(--gold-text)', 'taraweeh'),
      card('Eid timing', done('eid') + ' of ' + total, 'updated in these dates · click to see who hasn\'t', 'var(--gold-text)', 'eid'),
      card('All three done', allDone, total - allDone + ' masjids still missing something', 'var(--green)', 'done'));

    const counts = { missing: total - allDone, all: total, done: allDone, ramadan: total - done('ramadan'), taraweeh: total - done('taraweeh'), eid: total - done('eid') };
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Filter masjids' },
      [['missing', 'Missing something'], ['all', 'All'], ['done', 'All three done'],
        ['ramadan', 'No Ramadan'], ['taraweeh', 'No Taraweeh'], ['eid', 'No Eid']].map(([k, label]) =>
        h('button', { type: 'button', role: 'tab', 'aria-selected': f === k ? 'true' : 'false', onclick: setF(k) }, label + ' · ' + counts[k])));
    const search = h('input', {
      id: 'season-search', type: 'search', placeholder: 'Search masjid, area, ID or phone', 'aria-label': 'Search masjids',
      oninput: (e) => {
        const q = e.target.value.trim().toLowerCase();
        document.querySelectorAll('#season-rows tr').forEach((tr) => { tr.hidden = !!q && !tr.dataset.s.includes(q); });
      },
    });
    const tools = h('div', { class: 'dtools' }, tabs, h('label', { class: 'dsearch' }, icon(I.search), search));

    const shown = all.filter((x) => f === 'all' || (f === 'missing' && x.missing.length) || (f === 'done' && !x.missing.length)
      || (['ramadan', 'taraweeh', 'eid'].includes(f) && x.st[f].kind !== 'green'));
    const cell = (s) => h('td', null, h('span', { class: 'chip k-' + s.kind }, h('i'), s.text), s.value ? h('small', null, s.value) : null);
    const rows = shown.map(({ m, st, missing, missingKeys }) => {
      const tel = telLink(m.phone);
      return h('tr', { 'data-s': [m.name, m.area, m.id, m.phone, m.pincode].join(' ').toLowerCase() },
        h('td', null, h('button', { type: 'button', class: 'mname', 'data-open': m.id, onclick: () => openMasjid(m.id) }, m.name),
          h('small', null, [m.area, m.id].filter(Boolean).join(' · '))),
        cell(st.ramadan), cell(st.taraweeh), cell(st.eid),
        h('td', null, h('div', { class: 'reach' },
          tel ? h('a', { class: 'ibtn', href: tel, 'aria-label': 'Call ' + m.name }, icon(I.phone)) : null,
          m.phone && missing.length ? h('a', { class: 'ibtn wa', href: waLink(m.phone, seasonReminder(m, missingKeys)), target: '_blank', rel: 'noopener',
            onclick: (e) => sendReminder(e, m, (pw) => seasonReminder(m, missingKeys, pw)),
            'aria-label': 'Send ' + m.name + ' a WhatsApp reminder', title: 'WhatsApp reminder for: ' + missing.join(', ') }, icon(I.wa)) : null,
          h('button', { type: 'button', class: 'ibtn gold', onclick: () => openMasjid(m.id), 'aria-label': 'Details of ' + m.name }, icon(I.chev)))));
    });
    const table = shown.length ? h('div', { class: 'tablebox', style: 'flex:none' }, h('table', { class: 'dtable' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Masjid'), h('th', { scope: 'col' }, 'Ramadan timetable'), h('th', { scope: 'col' }, 'Taraweeh'),
        h('th', { scope: 'col' }, 'Eid'), h('th', { scope: 'col', class: 'n' }, 'Reach out'))),
      h('tbody', { id: 'season-rows' }, rows)))
      : h('div', { class: 'empty' }, f === 'done' ? 'No masjid has updated all three in these dates yet.' : 'Every masjid here is up to date for these dates.');
    const legend = h('p', { class: 'meta' },
      'Green: updated between ' + dayText(S.season.from, true) + ' and ' + dayText(S.season.to, true) + ' · Amber: saved, but not in these dates · Red: never set. ' +
      'Taraweeh and Eid changes are recorded from 7 December 2026; "Set earlier" means a timing saved before that, so check its date. ' +
      'The WhatsApp button sends a reminder that lists only what is missing.');
    return [head, period, stats, tools, table, legend];
  }

  function masjidPanel(m) {
    const hl = health(m);
    const tel = telLink(m.phone);
    const statusLong = hl.kind === 'never' ? 'Timings never updated since registration'
      : hl.kind === 'green' ? 'Timings up to date' : 'Timings not updated for ' + hl.days + ' days';
    const lastLine = hl.kind === 'never'
      ? (m.registeredAt ? 'Registered ' + dateText(m.registeredAt) + '. Followers still see the starting timings.' : 'No timing update has been recorded for this masjid.')
      : 'Last updated ' + dateText(hl.last) + '.';
    const azan = { approved: 'Custom Azan (approved)', pending: 'Custom Azan waiting for approval', rejected: 'Custom Azan rejected' }[m.customAzan] || 'Default Azan';
    const facts = [
      ['Followers (opened in 60 days)', m.total.toLocaleString('en-IN') + (m.installs > m.total ? ' (' + (m.installs - m.total) + ' gone quiet or uninstalled)' : '')],
      ['Opened app this week', m.activeWeek.toLocaleString('en-IN')],
      ['Opened app in 30 days', m.active.toLocaleString('en-IN')],
      ['Registered on', m.registeredAt ? dateText(m.registeredAt) : 'Before online registration'],
      ['Moazzam login', m.id],
      ['Azan sound', azan],
      ...SEASON_ITEMS.map(([k, label]) => {
        const v = seasonValue(m, k);
        const at = k === 'ramadan' ? m.ramadanAt : k === 'taraweeh' ? m.taraweehAt : m.eidAt;
        return [label, v ? v + (at ? ' (saved ' + dateText(at) + ')' : '') : (k === 'ramadan' && m.ramadanSet ? 'Uploaded' : 'Not set')];
      }),
    ];
    const history = m.history.length
      ? m.history.map((x) => h('li', null, h('span', null, when(x.at)),
        'Changed ' + (x.changed.length ? x.changed.map((p) => p.charAt(0) + p.slice(1).toLowerCase()).join(', ') : 'timings')))
      : [h('li', { class: 'meta' }, 'History is recorded from 2 December 2026. ' + (m.savedAt ? 'Last save before that: ' + when(m.savedAt) + '.' : ''))];
    const panel = h('aside', { class: 'mpanel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Details of ' + m.name },
      h('div', { class: 'mp-head' },
        h('div', null, h('h2', null, m.name), h('p', { class: 'meta' }, [m.area, m.pincode, m.id].filter(Boolean).join(' · '))),
        h('button', { type: 'button', id: 'panel-close', class: 'ibtn', onclick: closeMasjid, 'aria-label': 'Close details' }, icon(I.close))),
      S.nameEdit && S.nameEdit.id === m.id ? nameEditBox(m) : h('button', {
        class: 'btn btn-line', type: 'button', id: 'name-edit',
        onclick: () => { S.nameEdit = { id: m.id, name: m.shortName || m.name, place: m.place || '', busy: false, error: '' }; render();
          setTimeout(() => { const el = document.getElementById('ne-name'); if (el) el.focus(); }, 0); },
      }, 'Edit masjid name'),
      h('div', { class: 'mp-status k-' + hl.kind }, h('i'), h('div', null, h('strong', null, statusLong), h('span', null, lastLine))),
      h('section', { class: 'mp-card' },
        h('span', { class: 'lbl' }, m.phoneByAdmin ? 'Contact number' : 'Contact given at registration'),
        S.phoneEdit && S.phoneEdit.id === m.id ? phoneEditBox(m) : m.phone
          ? [h('strong', { class: 'mp-phone' }, phoneText(m.phone)),
            h('span', { class: 'meta' }, m.phoneByAdmin ? 'Added by admin (not verified by OTP)' : m.phoneVerified ? 'Number verified by OTP at registration' : 'Number from registration'),
            h('div', { class: 'mp-two' },
              tel ? h('a', { class: 'btn btn-line', href: tel }, icon(I.phone), 'Call') : null,
              h('a', { class: 'btn btn-wa', href: waLink(m.phone, waText(m, hl)), target: '_blank', rel: 'noopener',
            onclick: hl.kind === 'green' ? null : (e) => sendReminder(e, m, (pw) => waText(m, hl, pw)) }, icon(I.wa), 'WhatsApp')),
            waLangPicker(),
            hl.kind !== 'green' ? h('a', { class: 'btn btn-gold mp-remind', href: waLink(m.phone, reminderText(m, hl)), target: '_blank', rel: 'noopener',
              onclick: (e) => sendReminder(e, m, (pw) => reminderText(m, hl, pw)) },
              icon(I.bell), 'Send timing reminder on WhatsApp') : null]
          : h('p', { class: 'meta' }, m.phoneByAdmin ? 'The number was removed.' : 'No phone number was saved for this masjid.'),
        S.phoneEdit && S.phoneEdit.id === m.id ? null : h('button', {
          class: 'btn btn-ghost mp-editphone', type: 'button',
          onclick: () => { S.phoneEdit = { id: m.id, value: m.phone ? String(m.phone).replace(/\D/g, '').slice(-10) : '', busy: false }; render();
            setTimeout(() => { const el = document.getElementById('pe-in'); if (el) el.focus(); }, 0); },
        }, m.phone ? 'Change number' : '+ Add number')),
      photoCard(m),
      h('section', { class: 'mp-card' },
        h('span', { class: 'lbl' }, 'Poster for the masjid'),
        h('p', { class: 'meta', style: 'margin:0' }, 'A4 poster with this masjid\'s name and the QR code to download the app. Print it and put it up in the masjid.'),
        h('a', { class: 'btn btn-gold', href: posterUrl(m), target: '_blank', rel: 'noopener' }, icon(I.poster), 'Open poster')),
      h('section', { class: 'mp-card' },
        h('span', { class: 'lbl' }, 'Instagram post'),
        h('p', { class: 'meta', style: 'margin:0' }, '4 slides with this masjid\'s name, area and timings, and a ready caption. Post straight to @salahewaqt, or download or share them.'),
        h('p', { class: 'meta', style: 'margin:0' }, h('b', null, m.insta ? instaText(m.insta) : 'Not posted on Instagram yet.'),
          m.insta && m.insta.link ? [' ', h('a', { href: m.insta.link, target: '_blank', rel: 'noopener' }, 'See the post')] : null),
        h('div', { class: 'mp-two' },
          h('a', { class: 'btn btn-gold', href: 'insta.html?m=' + encodeURIComponent(m.id), target: '_blank', rel: 'noopener' }, 'Open Instagram post'),
          !m.insta ? h('button', { class: 'btn btn-line', type: 'button', disabled: S.igBusy === m.id, onclick: () => markInsta(m, true) }, 'Mark as posted') :
          m.insta.manual ? h('button', { class: 'btn btn-line', type: 'button', disabled: S.igBusy === m.id, onclick: () => markInsta(m, false) }, 'Mark as not posted') : null)),
      h('section', { class: 'mp-sec' },
        h('span', { class: 'lbl' }, 'Current timings in the app'),
        h('div', { class: 'tt head' }, h('span', null, 'Prayer'), h('span', null, 'Azan'), h('span', null, 'Jamat')),
        m.timings.map((t) => h('div', { class: 'tt' }, h('b', null, t.p), h('span', null, t.azan || '–'), h('span', null, t.jamat || '–')))),
      h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
      m.lat && m.lng ? h('a', { class: 'btn btn-line', href: 'https://www.google.com/maps?q=' + m.lat + ',' + m.lng, target: '_blank', rel: 'noopener' }, icon(I.pin), 'Open location on Google Maps') : null,
      h('section', { class: 'mp-sec' }, h('span', { class: 'lbl' }, 'Timing update history'), h('ul', { class: 'hist' }, history)),
      h('section', { class: 'mp-sec' }, h('span', { class: 'lbl' }, 'Test masjid'),
        h('p', { class: 'meta', style: 'margin:0' }, m.isTest
          ? 'This is a test masjid: it works normally, but is left out of follower totals and dashboard counts.'
          : 'For your own testing only. A test masjid is left out of follower totals and dashboard counts.'),
        h('button', { class: 'btn btn-line', type: 'button', onclick: () => setTest(m, !m.isTest) }, m.isTest ? 'Count it again (not a test masjid)' : 'Mark as test masjid')));
    return h('div', { class: 'mp-wrap' }, h('button', { type: 'button', class: 'mp-shade', onclick: closeMasjid, 'aria-label': 'Close details', tabindex: -1 }), panel);
  }

  // Masjid photo: shown as the masjid's picture in the app's search
  // (a square from the middle) and on its Salah screen.
  function photoCard(m) {
    const busy = S.photoBusy === m.id;
    const pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true,
      onchange: async (e) => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        try { await savePhoto(m, await readImage(f)); } catch (ex) { toast(ex.message); }
      } });
    return h('section', { class: 'mp-card' },
      h('span', { class: 'lbl' }, 'Masjid photo'),
      m.imageUrl
        ? h('div', { style: 'display:flex;gap:12px;align-items:center' },
          h('a', { href: m.imageUrl, target: '_blank', rel: 'noopener', style: 'flex:none', 'aria-label': 'Open the full photo' },
            h('img', { src: m.imageUrl, alt: 'Photo of ' + m.name, style: 'width:72px;height:72px;object-fit:cover;border-radius:12px;display:block' })),
          h('span', { class: 'meta' }, 'This is how it looks in search. Tap it to see the full photo.'))
        : h('p', { class: 'meta', style: 'margin:0' }, 'No photo yet. Search shows the gold masjid icon.'),
      h('small', { class: 'meta' }, 'Search shows a square from the middle of the photo, so keep the masjid in the centre.'),
      pick,
      h('div', { class: 'mp-two' },
        h('button', { class: 'btn btn-gold', type: 'button', disabled: busy, onclick: () => pick.click() },
          busy ? 'Uploading…' : m.imageUrl ? 'Change photo' : 'Upload photo'),
        m.imageUrl ? h('button', { class: 'btn btn-line', type: 'button', disabled: busy,
          onclick: () => { if (confirm('Remove the photo of ' + m.name + '?\n\nSearch will show the gold masjid icon again.')) savePhoto(m, null); } }, 'Remove') : null));
  }

  function instaText(x) {
    const d = x.at ? new Date(x.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return (x.manual ? 'Marked as posted on Instagram' : 'Posted on Instagram from here') + (d ? ' on ' + d : '') + '.';
  }

  // For masjids posted by hand on Instagram (not with the Post button).
  async function markInsta(m, posted) {
    if (!posted && !confirm('Mark ' + m.name + ' as NOT posted on Instagram?')) return;
    S.igBusy = m.id; render();
    try {
      await api('instaMark', { mosqueId: m.id, posted });
      m.insta = posted ? { at: Date.now(), manual: true, link: '' } : null;
      toast(posted ? 'Marked as posted on Instagram.' : 'Marked as not posted.');
    } catch (e) { toast(e.message); }
    S.igBusy = null; render();
  }

  async function savePhoto(m, img) {
    S.photoBusy = m.id; render();
    try {
      const r = await api('setMasjidPhoto', img ? { mosqueId: m.id, imageBase64: img.base64, imageType: img.type } : { mosqueId: m.id });
      m.imageUrl = r.imageUrl || '';
      toast(img ? 'Photo saved. It shows in search within a minute.' : 'Photo removed.');
    } catch (e) { toast(e.message); }
    S.photoBusy = null; render();
  }

  async function setTest(m, test) {
    if (test && !confirm('Mark ' + m.name + ' as a test masjid?\n\nIt keeps working, but is left out of follower totals and dashboard counts.')) return;
    try { await api('setTestMasjid', { id: m.id, test }); m.isTest = test; toast(test ? 'Marked as a test masjid.' : 'Counted again.'); }
    catch (e) { toast(e.message); }
    render();
  }

  // Changes the name in the app, in search and on the poster together.
  function nameEditBox(m) {
    const E = S.nameEdit;
    const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const places = () => E.place.split(',').map(tidy).filter(Boolean);
    const full = h('strong');
    const show = () => { full.textContent = [tidy(E.name), ...places()].join(', '); };
    show();
    const box = (id, key, label, hint, max) => h('div', { class: 'field' },
      h('label', { for: id }, label),
      h('input', { id, type: 'text', maxlength: max, value: E[key], autocomplete: 'off', disabled: E.busy,
        oninput: (e) => { E[key] = e.target.value; show(); } }),
      h('small', { class: 'meta' }, hint));
    const stop = (text) => { E.busy = false; E.error = text; render(); };
    const save = async (e) => {
      e.preventDefault();
      if (E.busy) return;
      if (tidy(E.name).length < 3) { stop('Please write the masjid name.'); return; }
      if (E.name.includes(',')) { stop('No comma in the name. Write the area in the second box.'); return; }
      if (!places().length) { stop('Please write the area and city.'); return; }
      E.busy = true; E.error = ''; render();
      try {
        const r = await api('setMasjidName', { mosqueId: m.id, name: E.name, place: E.place });
        if (S.nameEdit === E) S.nameEdit = null;
        toast('Name saved: ' + r.name);
        await load(true);
      } catch (err) { stop(err.message); }
    };
    return h('form', { class: 'mp-card ne', onsubmit: save },
      box('ne-name', 'name', 'Masjid name', 'Only the name. This is the big line on the poster.', 80),
      box('ne-place', 'place', 'Area, city, state', 'Separate with commas. The poster leaves the state out.', 150),
      h('p', { class: 'ne-full' }, h('span', { class: 'meta' }, 'In the app and in search'), full),
      E.error ? h('p', { class: 'ne-err', role: 'alert' }, E.error) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-ghost', type: 'button', disabled: E.busy,
          onclick: () => { S.nameEdit = null; render(); const b = document.getElementById('name-edit'); if (b) b.focus(); } }, 'Cancel'),
        h('button', { class: 'btn btn-gold', type: 'submit', disabled: E.busy }, E.busy ? 'Saving…' : 'Save name')),
      h('small', { class: 'meta' }, 'If the poster is already up in the masjid, print it again after saving.'));
  }

  function phoneEditBox(m) {
    const E = S.phoneEdit;
    const input = h('input', { id: 'pe-in', type: 'tel', inputmode: 'numeric', maxlength: 14, value: E.value, placeholder: '10-digit mobile number',
      oninput: (e) => { E.value = e.target.value; } });
    const save = async (value) => {
      const d = String(value || '').replace(/\D/g, '');
      if (d && d.slice(-10).length !== 10) { toast('The mobile number must have 10 digits.'); return; }
      E.busy = true; render();
      try {
        await api('setMasjidPhone', { mosqueId: m.id, phone: value });
        S.phoneEdit = null;
        toast(d ? 'Number saved for ' + m.name : 'Number removed');
        await load(true);
      } catch (e) {
        E.busy = false; toast(e.message); render();
      }
    };
    return h('div', { class: 'field pe' },
      h('label', { for: 'pe-in' }, 'Mobile number'), input,
      h('small', { class: 'meta' }, 'Saved as not verified. Use it to call or WhatsApp the masjid.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { S.phoneEdit = null; render(); } }, 'Cancel'),
        m.phone ? h('button', { class: 'btn btn-line', type: 'button', disabled: E.busy,
          onclick: () => { if (confirm('Remove the number of ' + m.name + '?')) save(''); } }, 'Remove') : null,
        h('button', { class: 'btn btn-gold', type: 'button', disabled: E.busy, onclick: () => save(input.value) }, E.busy ? 'Saving…' : 'Save')));
  }

  // ---- Azan approvals

  function stopAudio() {
    audio.pause();
    playingKey = null;
  }
  audio.addEventListener('ended', () => { playingKey = null; render(); });

  function azanView(d) {
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Azan approvals'), h('p', { class: 'lead' }, 'Custom Azans uploaded by Moazzams. Listen before approving.')),
      refreshBtn());
    if (!d.azans.length) return [head, h('div', { class: 'empty' }, 'No Azans waiting for approval.')];
    return [head, d.azans.map((a) => {
      const key = a.mosqueId + '/' + a.type;
      const playing = playingKey === key;
      const busy = S.busy === key;
      const card = h('section', { class: 'card' },
        h('div', { class: 'row' },
          h('button', {
            class: 'play', type: 'button', 'aria-label': playing ? 'Pause preview' : 'Play preview', disabled: !a.url,
            onclick: () => {
              if (playing) { stopAudio(); } else { audio.src = a.url; audio.play().catch(() => toast('Could not play this file.')); playingKey = key; }
              render();
            },
          }, icon(playing ? I.pause : I.play)),
          h('div', { class: 'grow' },
            h('span', { class: 'title' }, a.mosqueName),
            h('span', { class: 'meta' }, ['Uploaded ' + when(a.uploadedAt), kb(a.sizeBytes), a.fileName].filter(Boolean).join(' · '))),
          h('span', { class: 'pill' }, a.type === 'fajr' ? 'Fajr Azan' : 'Other prayers'),
          h('div', { class: 'actions' },
            h('button', { class: 'btn btn-line', type: 'button', disabled: busy, onclick: () => { S.rejecting = S.rejecting === key ? null : key; render(); } }, 'Reject'),
            h('button', {
              class: 'btn btn-green', type: 'button', disabled: busy,
              onclick: () => act(key, 'approveAzan', { mosqueId: a.mosqueId, type: a.type }, 'Approved for ' + a.mosqueName),
            }, busy ? 'Working…' : 'Approve'))));
      if (S.rejecting === key) card.append(rejectBox(key, 'Reason (the Moazzam sees this)', 'e.g. Audio is too quiet, please upload a clearer recording', 'Reject upload',
        (reason) => act(key, 'rejectAzan', { mosqueId: a.mosqueId, type: a.type, reason }, 'Rejected. The file was removed.')));
      return card;
    })];
  }

  function rejectBox(key, label, hint, cta, onConfirm) {
    const id = 'reason-' + key.replace(/[^a-z0-9]/gi, '-');
    const ta = h('textarea', { id, rows: 2, maxlength: 500, placeholder: hint });
    setTimeout(() => ta.focus(), 0);
    return h('div', { class: 'reject' },
      h('label', { for: id }, label), ta,
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { S.rejecting = null; render(); } }, 'Cancel'),
        h('button', {
          class: 'btn btn-red', type: 'button',
          onclick: () => {
            const reason = ta.value.trim();
            if (!reason) { toast('Please write a reason.'); ta.focus(); return; }
            onConfirm(reason);
          },
        }, cta)));
  }

  async function act(key, action, body, okText, onOk) {
    S.busy = key;
    render();
    try {
      const out = await api(action, body);
      S.rejecting = null;
      if (onOk) onOk(out);
      toast(okText);
      if (playingKey === key) stopAudio();
      await load(true);
    } catch (e) {
      toast(e.message);
    }
    S.busy = null;
    render();
  }

  // ---- Registrations

  function registrationsView(d) {
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Filter' },
      ['pending', 'approved', 'rejected'].map((f) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': S.regFilter === f ? 'true' : 'false',
        onclick: () => { S.regFilter = f; render(); },
      }, f[0].toUpperCase() + f.slice(1) + ' (' + d.registrations.filter((x) => x.status === f).length + ')')));
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Registrations'), h('p', { class: 'lead' }, 'New masjids waiting for approval.',
        d.nextUsername ? [' Next login: ', h('strong', { style: 'color:var(--gold-text)' }, d.nextUsername)] : null)),
      tabs, refreshBtn(),
      S.add.open ? null : h('button', { class: 'btn btn-gold', type: 'button', onclick: () => { S.add.open = true; render(); setTimeout(() => { const n = document.getElementById('an'); if (n) n.focus(); }, 0); } },
        '+ Add masjid'));
    const addCard = S.add.open ? addForm() : null;

    // Just-decided cards stay at the top until refreshed away.
    const decided = Object.entries(S.results).map(([id, r]) => resultCard(id, r));
    const list = d.registrations.filter((x) => x.status === S.regFilter && !S.results[x.id]);
    if (!list.length && !decided.length) return [head, addCard, h('div', { class: 'empty' }, 'Nothing here.')];
    const foot = S.regFilter === 'pending' && list.length > 1
      ? h('p', { class: 'meta' }, 'The number is given when you approve, so whichever you approve first gets ' + (d.nextUsername || 'the next number') + '.')
      : null;
    return [head, addCard, decided, list.map((r) => regCard(r, d.nextUsername)), foot];
  }

  function regCard(r, nextUsername) {
    const key = 'reg/' + r.id;
    const busy = S.busy === key;
    const dup = r.status === 'pending' && r.possibleDuplicate;
    const place = [r.area, r.city, [r.state, r.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const card = h('section', { class: 'card' + (dup ? ' dup' : '') },
      h('div', { class: 'row' },
        h('div', { class: 'grow' },
          h('span', { class: 'title' }, r.mosqueName || '(no name)'),
          h('span', { class: 'meta' }, [place, r.submittedAt ? 'submitted ' + when(r.submittedAt) : ''].filter(Boolean).join(' · '))),
        r.status !== 'pending' ? h('span', { class: 'pill ' + (r.status === 'approved' ? 'ok' : 'no') }, r.status) : null,
        dup ? h('span', { class: 'pill dup' }, '⚠ POSSIBLE DUPLICATE') : null,
        r.addedByAdmin ? h('span', { class: 'pill' }, 'Added by admin') : null,
        r.teamMember ? h('span', { class: 'pill', title: 'Registered with this team code: it shows in that team member\'s Pending approval' }, 'Team ' + r.teamMember) : null,
        r.lat && r.lng ? h('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + r.lat + ',' + r.lng, target: '_blank', rel: 'noopener' }, 'See on map') : null),
      dup ? h('div', { class: 'dupbox' },
        h('span', null, 'Matching name in the same PIN code / area, city and state:'),
        (r.duplicateMatches || []).map((m) => h('div', { class: 'm' },
          h('span', { class: 'grow' }, h('b', null, m.name || '(no name)'), m.place ? ' · ' + m.place : ''),
          h('span', { class: 'pill ' + (m.status === 'live' ? 'ok' : '') }, m.status === 'live' ? 'Live · ' + m.id : 'Request · ' + m.status),
          ))) : null,
      h('dl', { class: 'facts' },
        r.regNumber ? fact('Registration no.', r.regNumber) : null,
        fact(r.status === 'approved' ? 'Username' : 'Login on approval', r.approvedUsername || nextUsername),
        fact('Contact phone', r.phone ? r.phone + (r.phoneVerified ? ' (verified)' : ' (not verified)') : 'None yet (add it later from the dashboard)'),
        r.rejectionReason ? fact('Reason', r.rejectionReason) : null,
        r.decidedAt ? fact(r.status === 'approved' ? 'Approved' : 'Rejected', when(r.decidedAt)) : null));
    if (r.status === 'pending') {
      card.append(h('div', { class: 'actions', style: 'justify-content:flex-end' },
        h('button', { class: 'btn btn-line', type: 'button', disabled: busy, onclick: () => { S.rejecting = S.rejecting === key ? null : key; render(); } }, 'Reject'),
        h('button', {
          class: 'btn btn-green', type: 'button', disabled: busy,
          onclick: () => {
            if (!confirm('Approve "' + r.mosqueName + '"?\n\nThis creates the masjid and its login ' + (nextUsername || 'SW-MASJID-###') + '.' +
              (dup ? '\n\nIt looks like a masjid we may already have. Approve only if you checked it is a different masjid.' : ''))) return;
            act(key, 'approveRegistration', { id: r.id }, r.mosqueName + ' is live',
              (out) => { S.results[r.id] = { kind: 'approved', name: r.mosqueName, username: out.username, phone: out.phone, message: out.message }; });
          },
        }, busy ? 'Working…' : (dup ? 'Approve anyway' : 'Approve and create login'))));
      if (S.rejecting === key) card.append(rejectBox(key, 'Reason (sent to the masjid)', 'e.g. This masjid is already registered', 'Reject registration',
        (reason) => act(key, 'rejectRegistration', { id: r.id, reason }, 'Registration rejected',
          (out) => { S.results[r.id] = { kind: 'rejected', name: r.mosqueName, phone: out.phone, message: out.message }; })));
    } else {
      card.append(h('div', { class: 'actions', style: 'justify-content:flex-end' },
        h('button', {
          class: 'btn btn-line', type: 'button', disabled: busy,
          onclick: async () => {
            S.busy = key; render();
            try {
              const out = await api('registrationMessage', { id: r.id });
              S.results[r.id] = { kind: r.status, name: r.mosqueName, username: r.approvedUsername, phone: out.phone, message: out.message };
            } catch (e) { toast(e.message); }
            S.busy = null; render();
          },
        }, icon(I.wa), 'WhatsApp message again')));
    }
    return card;
  }

  // ---- Add a masjid directly (no app, no OTP)

  // "21.14, 79.13" or a full Google Maps link. Short links (maps.app.goo.gl) are read by the server.
  function parseLatLng(text) {
    let t = String(text || '');
    try { t = decodeURIComponent(t); } catch (e) { /* keep */ }
    const pats = [/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
      /[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/];
    for (const re of pats) {
      const m = t.match(re);
      if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) return { lat: +m[1], lng: +m[2] };
    }
    return null;
  }

  function addForm() {
    const A = S.add;
    const inp = (id, key, attrs) => h('input', Object.assign({ id, value: A[key], oninput: (e) => { A[key] = e.target.value; } }, attrs));
    const field = (id, label, input, note) => h('div', { class: 'field' }, h('label', { for: id }, label), input, note ? h('small', { class: 'meta' }, note) : null);

    const pin = inp('apin', 'pincode', { type: 'text', inputmode: 'numeric', maxlength: 6, placeholder: '6 digits',
      oninput: (e) => {
        A.pincode = e.target.value.replace(/\D/g, '').slice(0, 6);
        if (A.pincode.length === 6) lookupPin();
      } });
    const loc = inp('aloc', 'location', { type: 'text', placeholder: 'Google Maps link, or 21.1425, 79.1326',
      oninput: (e) => {
        A.location = e.target.value;
        const p = parseLatLng(A.location);
        if (p) { A.lat = p.lat; A.lng = p.lng; render(); setTimeout(() => { const el = document.getElementById('aloc'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); }
      } });
    const areaChips = A.areas.length ? h('div', { class: 'chips' }, A.areas.map((a) => h('button', {
      type: 'button', class: 'chip-btn' + (A.area === a ? ' on' : ''), onclick: () => { A.area = a; render(); },
    }, a))) : null;
    const pinned = A.lat !== null && A.lng !== null;

    return h('section', { class: 'card addm', 'aria-label': 'Add masjid' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('span', { class: 'title' }, 'Add masjid'),
          h('span', { class: 'meta' }, 'For masjids that cannot register in the app (for example OTP not working). It goes to Pending below, with the duplicate check, and you approve it as usual.')),
        h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Close add masjid', onclick: () => { S.add = newAdd(); render(); } }, icon(I.close))),
      h('div', { class: 'addgrid' },
        field('an', 'Masjid name *', inp('an', 'name', { type: 'text', maxlength: 120, placeholder: 'e.g. Masjid Aqsa' })),
        field('apin', 'PIN code', pin, A.pinBusy ? 'Looking up…' : A.pinNote),
        field('acity', 'City *', inp('acity', 'city', { type: 'text', maxlength: 60 })),
        field('astate', 'State', inp('astate', 'state', { type: 'text', maxlength: 60 })),
        h('div', { class: 'field wide' }, h('label', { for: 'aarea' }, 'Area'), inp('aarea', 'area', { type: 'text', maxlength: 80, placeholder: 'e.g. Hivri Nagar' }), areaChips),
        h('div', { class: 'field wide' }, h('label', { for: 'aloc' }, 'Location *'), loc,
          h('small', { class: 'meta' }, pinned ? 'Pinned at ' + A.lat.toFixed(5) + ', ' + A.lng.toFixed(5) + '. Tap the map to move it.'
            : 'Paste a Google Maps link (short links work too) or tap the map below.'),
          h('div', { id: 'addmap', role: 'region', 'aria-label': 'Tap to pin the masjid' })),
        field('aph', 'Mobile number (optional)', inp('aph', 'phone', { type: 'tel', inputmode: 'numeric', maxlength: 14, placeholder: '10 digits, or leave empty' }),
          'Saved as not verified. You can add or change it later from the dashboard.'),
        field('apw', 'Moazzam login password (optional)', inp('apw', 'password', { type: 'text', maxlength: 64, placeholder: 'Leave empty to make one' }),
          'Sent in the WhatsApp message after you approve.')),
      h('div', { class: 'actions', style: 'justify-content:flex-end' },
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { S.add = newAdd(); render(); } }, 'Cancel'),
        h('button', { class: 'btn btn-gold', type: 'button', disabled: A.busy, onclick: submitAdd }, A.busy ? 'Adding…' : 'Add to pending')));
  }

  async function lookupPin() {
    const A = S.add;
    const pin = A.pincode;
    A.pinBusy = true; A.pinNote = ''; render();
    try {
      const out = await api('pinInfo', { pin });
      if (S.add !== A || A.pincode !== pin) return;
      if (!A.city) A.city = out.city;
      if (!A.state) A.state = out.state;
      A.areas = out.areas || [];
      A.pinNote = 'City and state filled from the PIN code. Pick an area below or type one.';
    } catch (e) {
      A.pinNote = e.message;
    }
    A.pinBusy = false;
    render();
    setTimeout(() => { const el = document.getElementById('apin'); if (el) el.focus(); }, 0);
  }

  function drawAddMap() {
    const el = document.getElementById('addmap');
    if (!el || !window.L) return;
    const A = S.add;
    addMap = L.map(el, { scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(addMap);
    let marker = null;
    if (A.lat !== null) {
      marker = L.marker([A.lat, A.lng]).addTo(addMap);
      addMap.setView([A.lat, A.lng], 16);
    } else {
      addMap.setView([21.15, 79.09], 11); // Nagpur
    }
    addMap.on('click', (e) => {
      A.lat = +e.latlng.lat.toFixed(6);
      A.lng = +e.latlng.lng.toFixed(6);
      A.location = A.lat + ', ' + A.lng;
      if (marker) marker.setLatLng(e.latlng); else marker = L.marker(e.latlng).addTo(addMap);
      const input = document.getElementById('aloc');
      if (input) input.value = A.location;
      const note = input && input.parentNode.querySelector('small.meta');
      if (note) note.textContent = 'Pinned at ' + A.lat.toFixed(5) + ', ' + A.lng.toFixed(5) + '. Tap the map to move it.';
    });
  }

  async function submitAdd() {
    const A = S.add;
    if (!A.name.trim()) { toast('Please enter the masjid name.'); return; }
    if (!A.city.trim()) { toast('Please enter the city.'); return; }
    if (A.lat === null && !A.location.trim()) { toast('Please add the location.'); return; }
    const phone = A.phone.replace(/\D/g, '');
    if (phone && phone.slice(-10).length !== 10) { toast('The mobile number must have 10 digits.'); return; }
    A.busy = true; render();
    try {
      const body = { name: A.name, pincode: A.pincode, city: A.city, state: A.state, area: A.area, phone: A.phone, password: A.password };
      if (A.lat !== null) { body.lat = A.lat; body.lng = A.lng; } else { body.location = A.location; }
      const out = await api('addRegistration', body);
      S.add = newAdd();
      S.regFilter = 'pending';
      toast(out.possibleDuplicate ? 'Added, but it may be a duplicate: check it before approving.' : 'Added to pending. Check it and press Approve.');
      await load(true);
    } catch (e) {
      A.busy = false;
      toast(e.message);
      render();
    }
  }

  function fact(label, value) {
    return h('div', null, h('dt', null, label), h('dd', null, value || '—'));
  }

  function resultCard(id, r) {
    const ok = r.kind === 'approved';
    return h('section', { class: 'card done' + (ok ? '' : ' rej'), 'aria-live': 'polite' },
      h('div', { class: 'row' }, icon(ok ? I.check : I.x, 22),
        h('span', { class: 'title' }, ok ? r.name + ' is live' : r.name + ' was rejected')),
      ok ? h('p', { class: 'meta', style: 'margin:0' }, 'Login: ', h('strong', { style: 'color:var(--gold-text)' }, r.username),
        '. Send the username, password and the how-to video to the masjid.') : null,
      h('pre', { class: 'msg' }, r.message),
      h('div', { class: 'actions' },
        r.phone ? h('a', { class: 'btn btn-wa', href: waLink(r.phone, r.message), target: '_blank', rel: 'noopener' }, icon(I.wa), 'Send on WhatsApp') : null,
        h('button', {
          class: 'btn btn-line', type: 'button',
          onclick: () => navigator.clipboard.writeText(r.message).then(() => toast('Message copied'), () => toast('Could not copy')),
        }, 'Copy message'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { delete S.results[id]; render(); } }, 'Done')));
  }

  // ---- Followers on the dashboard: count, map and poster

  function posterUrl(m) { return 'poster.html?m=' + encodeURIComponent(m.id); }

  async function recount() {
    S.recounting = true; render();
    try { await api('recountStats'); await load(true); toast('Counts updated.'); } catch (ex) { toast(ex.message); }
    S.recounting = false; render();
  }

  function drawMap() {
    const el = document.getElementById('map');
    if (!el || !window.L) return;
    const pts = S.data.masjids.filter((m) => m.lat && m.lng);
    map = L.map(el, { scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    if (!pts.length) { map.setView([21.15, 79.09], 9); return; }
    const max = Math.max(1, ...pts.map((m) => m.total));
    pts.forEach((m) => {
      const sel = S.openMasjid === m.id;
      const c = L.circleMarker([m.lat, m.lng], {
        radius: 7 + 16 * Math.sqrt(m.total / max),
        color: sel ? '#FFFFFF' : '#D4AF37', weight: sel ? 3 : 2, fillColor: '#D4AF37', fillOpacity: 0.35,
      }).addTo(map);
      const tip = document.createElement('div');
      tip.append(h('strong', null, m.name), h('br'), m.total + ' followers · ' + m.activeWeek + ' active this week');
      c.bindTooltip(tip);
      c.on('click', () => openMasjid(m.id));
    });
    map.fitBounds(L.latLngBounds(pts.map((m) => [m.lat, m.lng])).pad(0.3));
  }

  // ---- Send promotion

  // Shrinks big photos so the upload stays small; small PNG/JPEG go as-is.
  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { reject(new Error('Choose a PNG or JPG image.')); return; }
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Could not read the image.'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not read the image.'));
        img.onload = () => {
          const small = file.size <= 1500000 && file.type !== 'image/webp' && img.width <= 2000;
          let url = fr.result;
          let type = file.type;
          if (!small) {
            const scale = Math.min(1, 1440 / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale);
            c.height = Math.round(img.height * scale);
            const g = c.getContext('2d');
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, c.width, c.height);
            g.drawImage(img, 0, 0, c.width, c.height);
            url = c.toDataURL('image/jpeg', 0.88);
            type = 'image/jpeg';
          }
          resolve({ url, type, base64: url.split(',')[1], name: file.name, w: img.width, h: img.height });
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // Sponsored offers: stamp the poster itself (blue AD tag + a strip
  // "Advertisement · Not from your masjid"), so it can never be taken for
  // a masjid message, even when only the picture is seen or forwarded.
  function stampAd(image) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not prepare the image.'));
      img.onload = () => {
        const scale = Math.min(1, 1440 / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), hh = Math.round(img.height * scale);
        const c = document.createElement('canvas');
        c.width = w; c.height = hh;
        const g = c.getContext('2d');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, hh);
        g.drawImage(img, 0, 0, w, hh);
        const u = Math.max(w, hh) / 100; // 1% of the long side
        // Bottom strip
        const sh = Math.round(Math.max(u * 5.2, 36));
        g.fillStyle = 'rgba(10,20,40,0.88)';
        g.fillRect(0, hh - sh, w, sh);
        g.fillStyle = '#ffffff';
        g.font = '600 ' + Math.round(sh * 0.42) + 'px Poppins, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('Advertisement · Not from your masjid', w / 2, hh - sh / 2, w * 0.94);
        // AD tag, top left
        const fs = Math.round(Math.max(u * 2.6, 18));
        g.font = '700 ' + fs + 'px Poppins, Arial, sans-serif';
        const tw = g.measureText('AD').width;
        const pad = fs * 0.6, th = fs * 1.6, x = u * 2, y = u * 2;
        g.fillStyle = '#4C8DFF';
        g.beginPath();
        if (g.roundRect) g.roundRect(x, y, tw + pad * 2, th, fs * 0.3); else g.rect(x, y, tw + pad * 2, th);
        g.fill();
        g.fillStyle = '#ffffff';
        g.textAlign = 'left';
        g.fillText('AD', x + pad, y + th / 2);
        const url = c.toDataURL('image/jpeg', 0.9);
        resolve({ url, type: 'image/jpeg', base64: url.split(',')[1] });
      };
      img.src = image.url;
    });
  }

  function pamphletLink(url) {
    return h('div', { class: 'plink' },
      h('div', { class: 'grow' }, h('span', { class: 'title' }, 'Pamphlet page'), h('span', { class: 'meta' }, url.replace(/^https:\/\//, ''))),
      h('a', { class: 'btn btn-line', href: url, target: '_blank', rel: 'noopener' }, 'Open'),
      h('button', { class: 'btn btn-line', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch (e) { prompt('Copy the link:', url); }
      } }, 'Copy link'));
  }

  function promoView(d) {
    const P = S.promo;
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Send promotion'),
        h('p', { class: 'lead' }, 'A notification with an image to everyone following the masjids you choose.')));

    if (P.result) {
      const r = P.result;
      return [head, h('section', { class: 'card done' + (r.failed.length ? ' rej' : ''), 'aria-live': 'polite' },
        h('div', { class: 'row' }, icon(r.failed.length ? I.x : I.check, 22),
          h('span', { class: 'title' }, 'Sent to ' + r.sent + ' masjid' + (r.sent === 1 ? '' : 's'))),
        r.failed.length ? h('p', { class: 'meta', style: 'margin:0' }, 'Could not send to: ' + r.failed.join(', ')) : null,
        h('p', { class: 'meta', style: 'margin:0' }, 'Phones that are offline get it when they come back online.'),
        r.offerId ? h('p', { class: 'meta', style: 'margin:0' }, 'It stays in the app\'s Local offers for ' + r.days + ' day' + (r.days === 1 ? '' : 's') + '. Remove it any time under Active offers.') : null,
        r.pamphletUrl ? pamphletLink(r.pamphletUrl) : null,
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-line', type: 'button', onclick: () => { S.promo = newPromo(); render(); } }, 'Send another')))];
    }

    // Form fields keep their own text; typing updates the preview only.
    const pvText = () => (P.sponsored ? 'Ad · ' : '') + (P.title || (P.sponsored ? 'Business name' : 'Title'));
    const pvTitle = h('span', { class: 'pv-title' }, pvText());
    const pvBody = h('span', { class: 'pv-body' }, P.body || 'Your message');
    const pvImg = P.image ? h('div', { class: 'pv-imgbox' }, h('img', { class: 'pv-img', src: P.image.url, alt: '' }),
      P.sponsored ? [h('span', { class: 'pv-ad' }, 'AD'), h('span', { class: 'pv-strip' }, 'Advertisement · Not from your masjid')] : null) : null;

    const title = h('input', { id: 'pt', type: 'text', maxlength: 100, value: P.title, placeholder: 'e.g. New update: Salah-e-Waqt 8.12',
      oninput: (e) => { P.title = e.target.value; pvTitle.textContent = pvText(); updateSend(); } });
    const body = h('textarea', { id: 'pb', rows: 3, maxlength: 500, placeholder: 'e.g. A new Azan screen for every prayer. Tap to update now.',
      oninput: (e) => { P.body = e.target.value; pvBody.textContent = P.body || 'Your message'; updateSend(); } });
    body.value = P.body;
    // Buttons in the app: Location, WhatsApp, Website (each optional).
    const link = h('input', { id: 'pl', type: 'url', value: P.link, placeholder: 'https://…',
      oninput: (e) => { P.link = e.target.value.trim(); renderMain(); } });
    const loc = h('input', { id: 'ploc', type: 'url', value: P.location, placeholder: 'https://maps.app.goo.gl/…',
      oninput: (e) => { P.location = e.target.value.trim(); renderMain(); } });
    const wa = h('input', { id: 'pwa', type: 'tel', inputmode: 'numeric', maxlength: 14, value: P.whatsapp, placeholder: '10-digit number',
      oninput: (e) => { P.whatsapp = e.target.value.replace(/\D/g, ''); renderMain(); } });
    const mainBox = h('div', { class: 'field' });
    function renderMain() {
      const given = [['location', 'Location', P.location], ['whatsapp', 'WhatsApp', P.whatsapp], ['website', hasPamphlet() ? 'Website (pamphlet)' : 'Website / link', P.link || hasPamphlet()]]
        .filter((x) => x[2]);
      mainBox.replaceChildren();
      if (given.length < 2) { P.main = ''; return; }
      if (!given.some((x) => x[0] === P.main)) P.main = given[0][0];
      const sel = h('select', { id: 'pmain', onchange: (e) => { P.main = e.target.value; } },
        given.map((x) => h('option', { value: x[0], selected: x[0] === P.main }, x[1])));
      mainBox.append(h('label', { for: 'pmain' }, 'Main button (for phones on older app versions)'), sel,
        h('small', { class: 'meta' }, 'The new app shows all buttons; older versions show only this one as "Click Here".'));
    }
    renderMain();

    // Sponsored business offer: "Sponsored · " in front, saved in Local offers.
    const days = h('input', { id: 'pdays', type: 'number', min: 1, max: 30, value: P.days,
      oninput: (e) => { P.days = Math.min(Math.max(parseInt(e.target.value, 10) || 7, 1), 30); } });
    const sponsoredBox = h('div', { class: 'field' },
      h('label', { class: 'pick all', for: 'psp' },
        h('input', { type: 'checkbox', id: 'psp', checked: P.sponsored,
          onchange: (e) => { P.sponsored = e.target.checked; render(); } }),
        h('span', { class: 'grow' }, h('span', { class: 'title' }, 'Sponsored business offer'),
          h('span', { class: 'meta' }, 'Adds "Sponsored · " to the title and keeps it in the app\'s Local offers. Halal, family-friendly businesses only.'))),
      P.sponsored ? h('div', { class: 'field' }, h('label', { for: 'pdays' }, 'Show in Local offers for (days)'), days) : null);

    const fileIn = h('input', { id: 'pi', type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only',
      onchange: async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try { P.image = await readImage(f); } catch (ex) { toast(ex.message); }
        render();
      } });
    const imageBox = h('div', { class: 'field' },
      h('span', { class: 'lbl' }, 'Image'),
      P.image
        ? h('div', { class: 'imgpick' }, h('img', { src: P.image.url, alt: 'Chosen image' }),
            h('div', { class: 'grow' }, h('span', { class: 'title' }, P.image.name), h('span', { class: 'meta' }, P.image.w + ' × ' + P.image.h)),
            h('label', { for: 'pi', class: 'btn btn-line' }, 'Change'),
            h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { P.image = null; render(); } }, 'Remove'))
        : h('label', { for: 'pi', class: 'drop' }, icon(I.image, 28), h('span', null, 'Upload image'), h('small', null, 'PNG or JPG. Portrait 1080 × 1350 works well.')),
      fileIn);

    // Masjid picker
    // Sponsor pamphlet: up to 2 photos (front, back). Its page on the
    // website becomes the offer's Website button (opens in the browser).
    function hasPamphlet() { return P.sponsored && P.pamphlet.some(Boolean); }
    const slot = (i, label) => {
      const pg = P.pamphlet[i];
      const id = 'pp' + i;
      const input = h('input', { id, type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only',
        onchange: async (e) => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          try { P.pamphlet[i] = await readImage(f); } catch (ex) { toast(ex.message); }
          render();
        } });
      return h('div', { class: 'pslot' },
        h('span', { class: 'lbl' }, label),
        pg ? h('img', { src: pg.url, alt: label + ': ' + pg.name })
          : h('label', { for: id, class: 'drop' }, icon(I.image, 24), h('span', null, 'Add photo')),
        input,
        pg ? h('div', { class: 'pslot-btns' },
          h('label', { for: id, class: 'btn btn-line' }, 'Change'),
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { P.pamphlet[i] = null; render(); } }, 'Remove')) : null);
    };
    const pamphletBox = P.sponsored ? h('div', { class: 'pamph' },
      h('div', { class: 'pamph-head' }, h('span', { class: 'title' }, 'Sponsor pamphlet (optional)'),
        h('span', { class: 'meta' }, 'Photos only (JPG or PNG): page 1, and page 2 if there is a back. The app\'s Website button opens them full screen in the phone\'s browser; people scroll or tap Next for page 2.')),
      h('div', { class: 'pamph-slots' }, slot(0, 'Page 1 · front'), slot(1, 'Page 2 · back')),
      hasPamphlet() ? h('p', { class: 'meta', style: 'margin:0' }, 'The pamphlet link is made when you press Send and replaces the Website link below. ' +
        'If the business has its own website, it shows as a button on the pamphlet page. The page ends with the offer.') : null) : null;

    const ms = d.masjids.slice().sort((a, b) => a.name.localeCompare(b.name));
    const allOn = ms.length > 0 && ms.every((m) => P.chosen.has(m.id));
    const reach = ms.filter((m) => P.chosen.has(m.id)).reduce((n, m) => n + m.total, 0);
    const allBox = h('input', { type: 'checkbox', id: 'pall', checked: allOn,
      onchange: (e) => { P.chosen = e.target.checked ? new Set(ms.map((m) => m.id)) : new Set(); render(); } });
    const picker = h('fieldset', { class: 'picker' },
      h('legend', null, 'Masjids'),
      h('label', { class: 'pick all', for: 'pall' }, allBox, h('span', { class: 'grow' }, h('span', { class: 'title' }, 'Select all masjids'),
        h('span', { class: 'meta' }, ms.length + ' masjids'))),
      ms.map((m) => {
        const id = 'pm-' + m.id.replace(/[^a-z0-9]/gi, '-');
        return h('label', { class: 'pick', for: id },
          h('input', { type: 'checkbox', id, checked: P.chosen.has(m.id),
            onchange: (e) => { e.target.checked ? P.chosen.add(m.id) : P.chosen.delete(m.id); render(); } }),
          h('span', { class: 'grow' }, h('span', { class: 'title' }, m.name), h('span', { class: 'meta' }, m.id)),
          h('span', { class: 'meta' }, m.total + ' followers'));
      }));

    const sendBtn = h('button', { class: 'btn btn-gold', type: 'button', onclick: sendPromo }, icon(I.send), 'Send');
    const summary = h('p', { class: 'meta', style: 'margin:0' });
    function updateSend() {
      const n = P.chosen.size;
      sendBtn.disabled = P.sending || !P.title.trim() || !P.body.trim() || !n;
      sendBtn.lastChild.textContent = P.sending ? 'Sending…' : n ? 'Send to ' + n + ' masjid' + (n === 1 ? '' : 's') : 'Send';
      summary.textContent = n ? 'About ' + reach + ' followers will get it.' : 'Choose at least one masjid.';
    }
    updateSend();

    async function sendPromo() {
      const n = P.chosen.size;
      const all = allOn;
      if (!confirm('Send "' + P.title.trim() + '" to ' + (all ? 'ALL ' : '') + n + ' masjid' + (n === 1 ? '' : 's') +
        ' (about ' + reach + ' followers)?\n\nA notification cannot be taken back.')) return;
      P.sending = true;
      updateSend();
      try {
        const img = P.image && P.sponsored ? await stampAd(P.image) : P.image;
        const out = await api('sendPromo', {
          title: P.title.trim(), body: P.body.trim(), website: hasPamphlet() && P.link === PLAY_STORE ? '' : (P.link || ''),
          location: P.location || '', whatsapp: P.whatsapp || '', primary: P.main || '',
          sponsored: P.sponsored, showDays: P.days,
          all, mosqueIds: all ? [] : [...P.chosen],
          imageBase64: img ? img.base64 : null, imageType: img ? img.type : null,
          pamphlet: P.sponsored ? P.pamphlet.filter(Boolean).map((x) => ({ base64: x.base64, type: x.type })) : [],
        });
        P.result = { sent: out.sent, failed: out.failed || [], offerId: out.offerId || null, days: P.sponsored ? P.days : 0, pamphletUrl: out.pamphletUrl || null };
        S.offers = null; // reload the Active offers list
      } catch (e) {
        toast(e.message);
      }
      P.sending = false;
      render();
    }

    const form = h('div', { class: 'card promo-form' },
      sponsoredBox,
      h('div', { class: 'field' }, h('label', { for: 'pt' }, P.sponsored ? 'Business name' : 'Title'), title),
      h('div', { class: 'field' }, h('label', { for: 'pb' }, 'Message'), body),
      imageBox,
      pamphletBox,
      h('fieldset', { class: 'picker' }, h('legend', null, 'Buttons in the app (all optional)'),
        h('div', { class: 'field' }, h('label', { for: 'ploc' }, 'Location (Google Maps link)'), loc),
        h('div', { class: 'field' }, h('label', { for: 'pwa' }, 'WhatsApp number'), wa,
          h('small', { class: 'meta' }, 'Opens WhatsApp with "Assalamu Alaikum, I saw your offer on Salah-e-Waqt." typed.')),
        h('div', { class: 'field' }, h('label', { for: 'pl' }, hasPamphlet() ? 'Business\'s own website (shown on the pamphlet page)' : 'Website / other link'), link),
        mainBox),
      picker,
      h('div', { class: 'sendbar' }, summary, sendBtn));
    const preview = h('aside', { class: 'preview', 'aria-label': 'Notification preview' },
      h('span', { class: 'lbl' }, 'PREVIEW'),
      h('div', { class: 'pv' }, h('span', { class: 'pv-app' }, 'Salah-e-Waqt · now'), pvTitle, pvBody,
        P.sponsored ? h('span', { class: 'pv-sub' }, 'Sponsored by a local business. Not from your masjid.') : null, pvImg));
    return [head, h('div', { class: 'promo' }, form, preview), offersList()];
  }

  // ---- Marketing team (team.js on the server, /team on the website)

  const TEAM_PORTAL = 'https://salah-e-waqt-mobile.web.app/team';
  const TEAM_FAR = 150;
  const TEAM_STAGE = { photo: 'Step 1 · masjid photo', poster: 'Step 2 · poster photo', sent_back: 'Sent back', review: 'To check and pay', paid: 'Paid' };
  // Member card counts "Paid" include masjids marked done.
  function teamApi(action, body) { return api(action, body, TEAM_API); }

  // WhatsApp messages to a team member.
  const TEAM_PAGE = 'https://salah-e-waqt-mobile.web.app/team';
  function teamReminderText(x, memberName) {
    const line = (label, done) => label + ': ' + (done ? '✅' : 'बाकी है');
    const body = x.stage === 'sent_back'
      ? 'फ़ोटो दोबारा अपलोड करें।'
      : line('मस्जिद की फ़ोटो', !!x.masjidPhoto) + '\n' + line('QR पोस्टर की फ़ोटो', !!x.posterPhoto) + '\n\nमेहरबानी करके फ़ोटो अपलोड करें।';
    return 'अस्सलामु अलैकुम ' + (memberName || '') + '!\n\n*' + x.name + '*\n' + body;
  }
  function teamPaidText(p) {
    return 'अस्सलामु अलैकुम ' + p.name + '!\n\n' +
      p.masjids.map((n) => '*' + n + '*\nमस्जिद की फ़ोटो: ✅\nQR पोस्टर की फ़ोटो: ✅').join('\n\n') +
      '\n\nपूरा हो गया। जज़ाकल्लाह ख़ैर!';
  }
  // ---------------------------------------------------------------- WhatsApp bot

  function loadWa() {
    if (S.waLoading) return;
    S.waLoading = true;
    api('waStatus').then((out) => { S.wa = out; S.waError = null; }).catch((e) => { S.waError = e.message; })
      .finally(() => {
        S.waLoading = false; render();
        // While the QR is showing, keep it fresh (it changes every ~20 s).
        clearTimeout(S.waTimer);
        if (route() === 'wabot' && S.wa && (!S.wa.bot.connected)) S.waTimer = setTimeout(loadWa, 6000);
      });
  }
  async function waSet(change) {
    try { await api('waConfig', change); S.wa.config = Object.assign({}, S.wa.config, change); render(); loadWa(); }
    catch (e) { toast(e.message); }
  }
  function waTime(t) {
    if (!t) return '';
    const d = new Date(t), now = new Date();
    const same = d.toDateString() === now.toDateString();
    return same ? d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function waView() {
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'WhatsApp bot'),
        h('p', { class: 'lead' }, 'Sends from the support number, linked like WhatsApp Web. Your phone keeps working.')),
      h('button', { class: 'btn btn-line', type: 'button', onclick: () => loadWa() }, icon(I.refresh), 'Refresh'));
    if (!S.wa) {
      if (!S.waLoading && !S.waError) loadWa();
      return [head, h('div', { class: 'loading' }, S.waError || 'Loading…'),
        S.waError ? h('button', { class: 'btn btn-line', type: 'button', onclick: () => { S.waError = null; loadWa(); } }, 'Try again') : null];
    }
    const w = S.wa, b = w.bot, c = w.config;
    let status;
    if (!b.reachable) {
      status = h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Bot server'), h('span', { class: 'pill no' }, 'Not reachable')),
        h('p', { class: 'meta' }, 'The bot on Railway is not answering. Messages stay queued and go out when it is back. ' + (b.error ? '(' + b.error + ')' : '')));
    } else if (!b.connected) {
      status = h('div', { class: 'card' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Link the support number'), h('span', { class: 'pill no' }, 'Not linked')),
        b.qr ? h('img', { src: b.qr, alt: 'QR code to link WhatsApp', width: 260, height: 260, style: 'align-self:center;border-radius:14px;background:#fff;padding:8px' })
          : h('div', { class: 'loading' }, 'Getting a QR code…'),
        h('ol', { class: 'meta', style: 'margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px' },
          h('li', null, 'On the phone with the support number, open WhatsApp Business.'),
          h('li', null, 'Tap ⋮ → Linked devices → Link a device.'),
          h('li', null, 'Scan this code. This page turns green by itself.')),
        h('p', { class: 'faint' }, 'The code changes every 20 seconds; this page keeps it fresh.'));
    } else {
      status = h('div', { class: 'card' },
        h('div', { class: 'row' },
          h('div', { class: 'grow' }, h('span', { class: 'meta' }, 'Sending from'), h('h2', null, b.me ? '+' + b.me : 'Support number')),
          c.paused ? h('span', { class: 'pill no' }, '● Paused') : h('span', { class: 'pill ok' }, '● Connected')),
        h('div', { class: 'stats' },
          h('div', { class: 'stat' }, h('span', null, 'Sent today'), h('strong', null, String(w.today.count))),
          h('div', { class: 'stat' }, h('span', null, 'Daily limit'), h('strong', null, String(c.limit))),
          h('div', { class: 'stat' }, h('span', null, 'Waiting to send'), h('strong', null, String(w.queued))),
          h('div', { class: 'stat' }, h('span', null, 'Failed today'), h('strong', null, String(w.today.failed)))),
        h('button', { class: 'btn ' + (c.paused ? 'btn-green' : 'btn-line'), type: 'button', onclick: () => waSet({ paused: !c.paused }) }, c.paused ? 'Turn the bot on' : 'Pause the bot'),
        h('p', { class: 'faint' }, 'Pause stops every message straight away. Nothing is lost: they wait until you turn it on again.'),
        w.lastError ? h('p', { class: 'meta', style: 'color:#FFC4C4' }, 'Last problem: ' + w.lastError) : null);
    }
    const tog = (key, title, text) => h('div', { class: 'card' },
      h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' },
        h('div', { class: 'grow' }, h('h2', null, title), h('p', { class: 'meta', style: 'margin:4px 0 0' }, text)),
        h('button', { type: 'button', role: 'switch', 'aria-checked': c[key] ? 'true' : 'false', 'aria-label': title, class: 'tog' + (c[key] ? ' on' : ''), onclick: () => waSet({ [key]: !c[key] }) }, h('span'))));
    const kinds = [h('h2', { style: 'margin:8px 0 0;font-size:16px;color:var(--gold-text)' }, 'What it sends by itself'),
      tog('welcome', 'Masjid welcome', 'Right after a masjid is approved, by you or a team member: username, "use the password you set", Moazzam guide and poster. English.'),
      tog('timing', 'Timing reminders', 'Amber masjids only (6 to 11 days without an update), every other day, at most 3 times. Masjids that never updated, and red masjids, are left out. Hindi. Checked every day at 9:45 am.')];
    const safety = h('div', { class: 'card' }, h('h2', null, 'Safety'),
      h('div', { class: 'row' }, h('span', { class: 'meta grow' }, 'Daily limit'),
        h('select', { 'aria-label': 'Daily limit', onchange: (e) => waSet({ limit: Number(e.target.value) }) },
          [5, 10, 15, 20].map((n) => h('option', { value: n, selected: Number(c.limit) === n ? 'selected' : null }, n + ' messages')))),
      h('div', { class: 'row' }, h('span', { class: 'meta grow' }, 'Gap between messages'), h('strong', null, '1 to 4 minutes')),
      h('div', { class: 'row' }, h('span', { class: 'meta grow' }, 'Sending hours'), h('strong', null, '10 am to 8 pm')),
      h('div', { class: 'row' }, h('span', { class: 'meta grow' }, 'Same number'), h('strong', null, 'at most 1 reminder a day')));
    const ST = { sent: ['Sent', '#9BE0B8'], queued: ['Waiting', 'var(--gold-text)'], failed: ['Failed', '#FFC4C4'], skipped: ['Skipped', 'var(--faint)'] };
    const ERR = { not_on_whatsapp: 'number not on WhatsApp', bad_number: 'wrong number', 'switched off': 'switched off', 'too old': 'waited too long' };
    const log = [h('h2', { style: 'margin:8px 0 0;font-size:16px;color:var(--gold-text)' }, 'Message log'),
      w.log.length ? h('div', { class: 'card', style: 'gap:8px' }, w.log.map((x) => {
        const st = ST[x.status] || [x.status, 'var(--faint)'];
        const what = (x.kind === 'welcome' ? 'Masjid welcome' : 'Timing reminder' + (x.days ? ' · ' + x.days + ' days' : '')) + (x.error ? ' · ' + (ERR[x.error] || x.error) : '');
        return h('div', { class: 'row', style: 'flex-wrap:nowrap;gap:10px' },
          h('span', { class: 'faint', style: 'width:64px;flex:none;font-size:12px' }, waTime(x.sentAt || x.createdAt)),
          h('div', { class: 'grow', style: 'min-width:0' }, h('strong', { style: 'display:block;font-size:14px' }, x.name), h('span', { class: 'meta', style: 'font-size:12.5px' }, what)),
          h('span', { style: 'font-size:12px;font-weight:600;color:' + st[1] }, st[0]));
      })) : h('div', { class: 'empty' }, 'No messages yet.')];
    const relink = b.reachable && b.connected ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: async () => {
      if (!confirm('Unlink the support number from the bot? You will need to scan a new QR code.')) return;
      try { await api('waRelink'); toast('Unlinked. Scan the new code.'); loadWa(); } catch (e) { toast(e.message); }
    } }, 'Unlink / link another number') : null;
    return [head, status, kinds, safety, log, relink];
  }

  function loadTeam() {
    if (S.teamLoading) return;
    S.teamLoading = true;
    teamApi('adminTeam').then((out) => { S.team = out; }).catch((e) => { toast(e.message); S.team = S.team || null; S.teamError = e.message; })
      .finally(() => { S.teamLoading = false; render(); });
  }
  function teamPassword() {
    const words = ['noor', 'falah', 'salam', 'barakah', 'sabr', 'iman', 'huda', 'rehmat'];
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    return words[a[0] % words.length] + '-' + (1000 + (a[1] % 9000));
  }
  function teamShareText(name, username, password) {
    return 'Assalamu alaikum ' + name + '! Welcome to the Salah-e-Waqt team.\n\nTeam portal: ' + TEAM_PORTAL +
      '\nUsername: ' + username + '\nPassword: ' + password + '\n\nPlease keep this password private.';
  }

  // A file button for a payment QR picture (shrunk if big).
  function qrPickButton(label, done) {
    const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { done(await readImage(f)); } catch (ex) { toast(ex.message); }
    } });
    return h('span', null, input, h('button', { class: 'btn btn-line', type: 'button', onclick: () => input.click() }, label));
  }

  async function setMemberQr(m, img) {
    try {
      const out = await teamApi('adminSetQr', img ? { username: m.username, qrBase64: img.base64, qrType: img.type } : { username: m.username });
      m.qrUrl = out.qrUrl; toast(img ? 'Payment QR saved.' : 'Payment QR removed.');
    } catch (e) { toast(e.message); }
    render();
  }

  function teamView() {
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Marketing team'),
        h('p', { class: 'lead' }, 'Team members approve the masjids they registered and upload the masjid photo and the QR poster on the wall. You check the photos and pay. Their page: ', h('a', { href: TEAM_PORTAL, target: '_blank', rel: 'noopener' }, 'salah-e-waqt-mobile.web.app/team'))),
      h('button', { class: 'btn btn-line', type: 'button', onclick: () => { S.team = null; loadTeam(); render(); } }, icon(I.refresh), 'Refresh'));
    if (!S.team) {
      if (!S.teamLoading && !S.teamError) loadTeam();
      return [head, h('div', { class: 'loading' }, S.teamError || 'Loading…'),
        S.teamError ? h('button', { class: 'btn btn-line', type: 'button', onclick: () => { S.teamError = null; loadTeam(); } }, 'Try again') : null];
    }
    const t = S.team;
    const T = S.teamUi || (S.teamUi = { adding: false, name: '', phone: '', username: '', password: teamPassword(), made: null, who: 'all', picked: {}, rate: '' });

    // Rate per completed masjid
    const rateIn = h('input', { id: 'trate', type: 'number', min: '0', inputmode: 'numeric', value: T.rate !== '' ? T.rate : (t.rate !== null ? t.rate : ''), placeholder: 'e.g. 200',
      style: 'width:140px', oninput: (e) => { T.rate = e.target.value; } });
    const rateCard = h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('label', { class: 'title', for: 'trate' }, 'Payment per completed masjid (₹)'),
          h('span', { class: 'meta' }, t.rate !== null ? 'Now ₹' + t.rate + '. Used to work out what you owe.' : 'Not set yet.')),
        h('div', { class: 'field' }, rateIn),
        h('button', { class: 'btn btn-line', type: 'button', onclick: async () => {
          try { const out = await teamApi('adminSetRate', { rate: rateIn.value }); t.rate = out.rate; T.rate = ''; toast('Saved.'); } catch (e) { toast(e.message); }
          render();
        } }, 'Save')));

    const codeCard = h('section', { class: 'card' },
      h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:flex-start' },
        h('div', { class: 'grow' }, h('span', { class: 'title' }, 'Team code from the app'),
          h('p', { class: 'meta', style: 'margin:4px 0 0' }, t.codeRequired
            ? 'On: each team member sees only registrations made with their team code (app 8.16.3 or newer).'
            : 'Off: every team member sees all new registrations and approves the ones they registered. Turn on once app 8.16.3 is in the Play Store and App Store.')),
        h('button', { type: 'button', role: 'switch', 'aria-checked': t.codeRequired ? 'true' : 'false', 'aria-label': 'Team code from the app', class: 'tog' + (t.codeRequired ? ' on' : ''), onclick: async () => {
          try { const out = await teamApi('adminSetCodeRequired', { on: !t.codeRequired }); t.codeRequired = out.codeRequired; toast(out.codeRequired ? 'Team code is on.' : 'Team code is off.'); } catch (e) { toast(e.message); }
          render();
        } }, h('span'))));

    // Add team member
    let addCard;
    if (T.made) {
      const msg = teamShareText(T.made.name, T.made.username, T.made.password);
      addCard = h('section', { class: 'card', style: 'border-color:rgba(76,175,122,0.5)' },
        h('span', { class: 'title', style: 'color:#9BE0B8' }, T.made.reset ? 'New password set for ' + T.made.username : 'Login created: ' + T.made.username),
        h('pre', { style: 'margin:0;white-space:pre-wrap;font:inherit;font-size:13px;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,0.22)' }, msg),
        h('div', { class: 'actions' },
          h('a', { class: 'btn btn-wa', href: waLink(T.made.phone, msg), target: '_blank', rel: 'noopener' }, icon(I.wa), 'Share on WhatsApp'),
          h('button', { class: 'btn btn-line', type: 'button', onclick: () => { T.made = null; render(); } }, 'Done')),
        h('span', { class: 'meta' }, 'The password is not shown again. If it is lost, set a new one.'));
    } else if (T.adding) {
      const inp = (id, label, key, attrs) => h('div', { class: 'field' }, h('label', { for: id }, label),
        h('input', Object.assign({ id, value: T[key], oninput: (e) => { T[key] = e.target.value; } }, attrs || {})));
      addCard = h('section', { class: 'card addm' },
        h('span', { class: 'title' }, 'Add team member'),
        inp('tname', 'Full name', 'name', { maxlength: 80, placeholder: 'e.g. Imran Shaikh' }),
        inp('tphone', 'Mobile number', 'phone', { type: 'tel', inputmode: 'numeric', maxlength: 14, placeholder: '10-digit number' }),
        inp('tuser', 'Username', 'username', { maxlength: 30, placeholder: t.nextUsername }),
        h('div', { class: 'field' }, h('label', { for: 'tpass' }, 'Password'),
          h('div', { class: 'actions', style: 'flex-wrap:nowrap' },
            h('input', { id: 'tpass', value: T.password, maxlength: 64, style: 'flex:1;min-width:0', oninput: (e) => { T.password = e.target.value; } }),
            h('button', { class: 'btn btn-line', type: 'button', onclick: () => { T.password = teamPassword(); render(); } }, 'Make one'))),
        h('div', { class: 'field' }, h('span', { class: 'lbl', style: 'font-size:13px' }, 'Payment QR (optional)'),
          h('span', { class: 'meta' }, 'Their UPI QR (from GPay, PhonePe, Paytm…). You see it when you pay them.'),
          h('div', { class: 'actions' },
            T.qr ? h('img', { src: T.qr.url, alt: 'Payment QR', style: 'width:96px;height:96px;object-fit:contain;background:#fff;border-radius:10px' }) : null,
            qrPickButton(T.qr ? 'Change QR' : 'Add payment QR', (img) => { T.qr = img; render(); }),
            T.qr ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { T.qr = null; render(); } }, 'Remove') : null)),
        h('div', { class: 'actions', style: 'justify-content:flex-end' },
          h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { T.adding = false; render(); } }, 'Cancel'),
          h('button', { class: 'btn btn-green', type: 'button', disabled: S.busy === 'teamAdd', onclick: async () => {
            S.busy = 'teamAdd'; render();
            try {
              const out = await teamApi('adminAddMember', Object.assign({ name: T.name, phone: T.phone, username: T.username || t.nextUsername, password: T.password },
                T.qr ? { qrBase64: T.qr.base64, qrType: T.qr.type } : {}));
              T.made = { name: out.name, username: out.username, phone: out.phone, password: T.password };
              Object.assign(T, { adding: false, name: '', phone: '', username: '', password: teamPassword(), qr: null });
              S.team = null; loadTeam();
            } catch (e) { toast(e.message); }
            S.busy = null; render();
          } }, S.busy === 'teamAdd' ? 'Creating…' : 'Create login')));
    } else {
      addCard = h('button', { class: 'btn btn-line', type: 'button', style: 'align-self:flex-start', onclick: () => { T.adding = true; render(); } }, '+ Add team member');
    }

    // Members
    const count = (n, label, color) => h('div', { class: 'stat', style: 'padding:10px;min-width:92px' }, h('span', null, label), h('strong', { style: 'font-size:20px' + (color ? ';color:' + color : '') }, n));
    const members = t.members.length ? t.members.map((m) => h('section', { class: 'card' + (m.active ? '' : ' dim') },
      h('div', { class: 'row' },
        m.qrUrl ? h('a', { href: m.qrUrl, target: '_blank', rel: 'noopener', 'aria-label': 'Open the payment QR of ' + m.name, style: 'flex:none' },
          h('img', { src: m.qrUrl, alt: '', style: 'width:56px;height:56px;object-fit:contain;background:#fff;border-radius:8px;display:block' })) : null,
        h('div', { class: 'grow' }, h('span', { class: 'title' }, m.name + (m.active ? '' : ' (login off)')),
          h('span', { class: 'meta' }, m.username + ' · ' + phoneText(m.phone) + (m.qrUrl ? '' : ' · no payment QR'))),
        h('div', { class: 'actions' },
          count(m.counts.progress + m.counts.sentBack, 'In progress'), count(m.counts.review, 'To pay', '#9BE0B8'), count(m.counts.paid, 'Paid / done'))),
      h('div', { class: 'actions' },
        m.counts.review ? h('button', { class: 'btn btn-gold', type: 'button', style: 'height:44px;font-size:14px', onclick: () => { T.who = m.username; render(); document.getElementById('treview')?.scrollIntoView({ behavior: 'smooth' }); } }, 'Review and pay (' + m.counts.review + ')') : null,
        h('button', { class: 'btn btn-line', type: 'button', onclick: async () => {
          const pw = teamPassword();
          if (!confirm('Set a new password for ' + m.name + '?\n\nNew password: ' + pw + '\n\nTheir old password stops working.')) return;
          try { await teamApi('adminResetPassword', { username: m.username, password: pw }); T.made = { name: m.name, username: m.username, phone: m.phone, password: pw, reset: true }; window.scrollTo(0, 0); } catch (e) { toast(e.message); }
          render();
        } }, 'Reset password'),
        qrPickButton(m.qrUrl ? 'Change payment QR' : 'Add payment QR', (img) => setMemberQr(m, img)),
        m.qrUrl ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { if (confirm('Remove the payment QR of ' + m.name + '?')) setMemberQr(m, null); } }, 'Remove QR') : null,
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: async () => {
          if (m.active && !confirm('Turn off the login of ' + m.name + '? They are signed out at once.')) return;
          try { await teamApi('adminSetActive', { username: m.username, active: !m.active }); m.active = !m.active; toast(m.active ? 'Login turned on.' : 'Login turned off.'); } catch (e) { toast(e.message); }
          render();
        } }, m.active ? 'Turn off login' : 'Turn on login')))) : h('div', { class: 'empty' }, 'No team members yet.');

    // Review and pay
    const toCheck = t.masjids.filter((x) => x.stage === 'review' && (T.who === 'all' || x.member === T.who));
    const picked = toCheck.filter((x) => T.picked[x.id] !== false);
    const filter = h('div', { class: 'chips' },
      [['all', 'Everyone']].concat(t.members.map((m) => [m.username, m.name])).map(([k, label]) =>
        h('button', { type: 'button', class: 'chip-btn' + (T.who === k ? ' on' : ''), onclick: () => { T.who = k; render(); } }, label)));
    const photo = (p, label) => h('figure', { style: 'margin:0;display:flex;flex-direction:column;gap:6px;flex:1 1 220px;min-width:0' },
      p ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, h('img', { src: p.url, alt: label, loading: 'lazy', style: 'width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;background:#2B2F42;display:block' })) : h('div', { class: 'empty' }, 'No photo'),
      h('figcaption', { class: 'meta' }, label + (p ? ' · ' + (p.distance === null ? 'no location' : p.distance + ' m from pin') : '')));
    const reviewCards = toCheck.length ? toCheck.map((x) => {
      const far = [x.masjidPhoto, x.posterPhoto].some((p) => p && (p.distance === null || p.distance > TEAM_FAR));
      return h('section', { class: 'card' + (far ? ' dup' : '') },
        h('label', { class: 'row', style: 'cursor:pointer' },
          h('input', { type: 'checkbox', checked: T.picked[x.id] !== false, style: 'width:22px;height:22px;accent-color:#D4AF37', onchange: (e) => { T.picked[x.id] = e.target.checked; render(); } }),
          h('div', { class: 'grow' }, h('span', { class: 'title' }, x.name), h('span', { class: 'meta' }, [x.place, x.id, 'by ' + x.memberName, 'completed ' + dateText(x.completedAt)].filter(Boolean).join(' · ')))),
        far ? h('div', { class: 'dupbox' }, 'Check carefully: a photo was taken far from the masjid pin or without location.') : null,
        h('div', { class: 'actions', style: 'gap:12px' }, photo(x.masjidPhoto, 'Masjid photo'), photo(x.posterPhoto, 'Poster on the wall')),
        h('div', { class: 'actions' },
          h('button', { class: 'btn btn-line', type: 'button', onclick: async () => {
            const note = prompt('What should ' + x.memberName + ' fix? (they see this)', 'The photo is not clear. Please take it again in daylight.');
            if (!note) return;
            try { await teamApi('adminSendBack', { id: x.id, note }); toast('Sent back.'); S.team = null; loadTeam(); } catch (e) { toast(e.message); }
          } }, 'Send back with a note'),
          t.members.length > 1 ? h('select', { 'aria-label': 'Move to another team member', style: 'height:44px;border-radius:12px;background:rgba(255,255,255,0.07);color:#fff;border:1px solid rgba(255,255,255,0.25);padding:0 10px',
            onchange: async (e) => {
              const to = e.target.value;
              if (!to || !confirm('Move ' + x.name + ' to ' + to + '? They get paid for it instead.')) { e.target.value = ''; return; }
              try { await teamApi('adminMove', { id: x.id, username: to }); toast('Moved.'); S.team = null; loadTeam(); } catch (err) { toast(err.message); }
            } }, h('option', { value: '' }, 'Move to…'), t.members.filter((m) => m.username !== x.member).map((m) => h('option', { value: m.username }, m.name))) : null));
    }) : h('div', { class: 'empty' }, 'Nothing to check right now.');
    const payBar = toCheck.length ? h('section', { class: 'card', style: 'border-color:rgba(212,175,55,0.5)' },
      h('div', { class: 'row' },
        h('span', { class: 'grow title' }, picked.length + ' masjid' + (picked.length === 1 ? '' : 's') + (t.rate !== null ? ' × ₹' + t.rate : '')),
        t.rate !== null ? h('strong', { style: 'color:var(--gold-text);font-size:20px' }, '₹' + picked.length * t.rate) : null),
      h('button', { class: 'btn btn-green', type: 'button', disabled: !picked.length || S.busy === 'teamPay', onclick: async () => {
        if (!confirm('Approve the photos and mark ' + picked.length + ' as paid?\n\nThe masjid photos go live in the app now. Next you see the payment QR to pay them.')) return;
        S.busy = 'teamPay'; render();
        const pay = {};
        picked.forEach((x) => { const p = pay[x.member] || (pay[x.member] = { member: x.member, name: x.memberName, n: 0, masjids: [] }); p.n++; p.masjids.push(x.name); });
        try {
          const out = await teamApi('adminApprovePay', { ids: picked.map((x) => x.id) });
          toast(out.done + ' marked paid.');
          T.paySheet = Object.values(pay).map((p) => {
            const m = t.members.find((mm) => mm.username === p.member) || {};
            return Object.assign(p, { qrUrl: m.qrUrl || null, phone: m.phone || '', amount: t.rate !== null ? p.n * t.rate : null });
          });
          T.picked = {}; S.team = null; loadTeam(); window.scrollTo(0, 0);
        } catch (e) { toast(e.message); }
        S.busy = null; render();
      } }, S.busy === 'teamPay' ? 'Working…' : 'Approve photos and mark ' + picked.length + ' as paid'),
      h('span', { class: 'meta' }, 'The masjid photo becomes the masjid\'s picture in app search and on its Salah screen only when you approve here.')) : null;

    // Everything in progress, for a quick look
    const progress = t.masjids.filter((x) => x.stage !== 'review' && x.stage !== 'paid');
    const progressList = progress.length ? h('section', { class: 'card' },
      h('span', { class: 'title' }, 'In progress (' + progress.length + ')'),
      progress.map((x) => h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'grow' }, h('span', null, x.name + ' · ' + x.id), h('span', { class: 'meta' }, x.memberName + ' · approved ' + dateText(x.approvedAt) + (x.welcomeSent ? '' : ' · welcome not sent'))),
        h('span', { class: 'pill' + (x.stage === 'sent_back' ? ' no' : '') }, TEAM_STAGE[x.stage] || x.stage),
        (() => {
          const mem = t.members.find((mm) => mm.username === x.member) || {};
          return mem.phone ? h('a', { class: 'btn btn-wa', style: 'height:36px;font-size:13px', href: waLink(mem.phone, teamReminderText(x, mem.name)), target: '_blank', rel: 'noopener',
            title: 'Send ' + (mem.name || x.memberName) + ' a reminder on WhatsApp' }, icon(I.wa), 'Remind') : null;
        })(),
        h('button', { class: 'btn btn-line', type: 'button', style: 'height:36px;font-size:13px', onclick: async () => {
          if (!confirm('Mark ' + x.name + ' as done for ' + x.memberName + '?\n\nNo photos needed; it counts as finished. The masjid\'s picture in the app is not changed.')) return;
          try { await teamApi('adminMarkDone', { id: x.id }); toast('Marked done.'); S.team = null; loadTeam(); } catch (e) { toast(e.message); }
        } }, 'Mark as done'),
        h('button', { class: 'btn btn-ghost', type: 'button', style: 'height:36px;font-size:13px', onclick: async () => {
          if (!confirm('Take ' + x.name + ' back from ' + x.memberName + '?\n\nIt leaves their list, and any photos they uploaded for it are deleted. The masjid itself stays live in the app.')) return;
          try { await teamApi('adminUnassign', { id: x.id }); toast('Taken back.'); S.team = null; loadTeam(); } catch (e) { toast(e.message); }
        } }, 'Take back')))) : null;

    // Masjids marked done (no photos), with Undo.
    const doneList = t.masjids.filter((x) => x.markedDone);
    const doneCard = doneList.length ? h('section', { class: 'card' },
      h('span', { class: 'title' }, 'Marked done (' + doneList.length + ')'),
      doneList.map((x) => h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'grow' }, h('span', null, x.name + ' · ' + x.id), h('span', { class: 'meta' }, x.memberName + ' · done ' + dateText(x.paidAt))),
        h('button', { class: 'btn btn-line', type: 'button', style: 'height:36px;font-size:13px', onclick: async () => {
          if (!confirm('Undo done for ' + x.name + '?\n\nIt goes back to ' + x.memberName + '\'s list, and they upload both photos. Then you review and pay.')) return;
          try { await teamApi('adminUndoDone', { id: x.id }); toast('Back in their list.'); S.team = null; loadTeam(); } catch (e) { toast(e.message); }
        } }, 'Undo done')))) : null;

    // Give a masjid that was live before the team portal to a team member.
    const taken = new Set(t.masjids.map((x) => x.id));
    const q = (T.findQ || '').trim().toLowerCase();
    const free = S.data && S.data.masjids ? S.data.masjids.filter((m) => !m.isTest && !taken.has(m.id)) : [];
    const found = q.length < 2 ? [] : free.filter((m) => (m.name + ' ' + m.id + ' ' + (m.area || '')).toLowerCase().includes(q)).slice(0, 8);
    const giveTo = T.giveTo || (t.members.find((m) => m.active) || {}).username || '';
    const assignCard = t.members.length ? h('section', { class: 'card' },
      h('span', { class: 'title' }, 'Give an existing masjid to a team member'),
      h('span', { class: 'meta' }, 'For masjids they registered before the team portal. It shows in their My masjids.'),
      h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'What is left to do' },
        [[false, 'Needs both photos'], [true, 'Already done']].map(([v, label]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(!!T.giveDone === v), class: 'chip-btn' + (!!T.giveDone === v ? ' on' : ''),
            onclick: () => { T.giveDone = v; render(); } }, label))),
      h('span', { class: 'meta' }, T.giveDone
        ? 'Already done: counted as finished for them. No photos and no payment step; the masjid\'s picture in the app is not changed.'
        : 'Needs both photos: they send the welcome, put up the poster and upload the masjid photo and the poster photo. Then you review and pay.'),
      h('div', { class: 'actions' },
        h('select', { 'aria-label': 'Team member', style: 'height:44px;border-radius:12px;background:rgba(255,255,255,0.07);color:#fff;border:1px solid rgba(255,255,255,0.25);padding:0 10px',
          onchange: (e) => { T.giveTo = e.target.value; render(); } },
          t.members.map((m) => h('option', { value: m.username, selected: m.username === giveTo }, m.name + ' (' + m.username + ')'))),
        h('div', { class: 'field', style: 'flex:1;min-width:200px' }, h('input', { id: 'tfind', type: 'text', value: T.findQ || '', placeholder: 'Search masjid name, code or area', 'aria-label': 'Search masjid',
          oninput: (e) => { T.findQ = e.target.value; render(); setTimeout(() => { const el = document.getElementById('tfind'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); } }))),
      !S.data ? h('span', { class: 'meta' }, 'Loading masjids…') : q.length < 2 ? null : found.length ? found.map((m) => h('div', { class: 'row', style: 'gap:8px' },
        h('span', { class: 'grow' }, h('span', null, m.name + ' · ' + m.id), h('span', { class: 'meta' }, m.area || '')),
        h('button', { class: 'btn btn-line', type: 'button', style: 'height:38px;font-size:13px', disabled: S.busy === 'assign' || !giveTo, onclick: async () => {
          const who = t.members.find((mm) => mm.username === giveTo) || {};
          if (!confirm('Give ' + m.name + ' (' + m.id + ') to ' + (who.name || giveTo) + (T.giveDone ? ' as already done?' : '? They upload both photos.'))) return;
          S.busy = 'assign'; render();
          try { await teamApi('adminAssign', { id: m.id, username: giveTo, done: !!T.giveDone }); toast((T.giveDone ? 'Marked done for ' : 'Given to ') + (who.name || giveTo) + '.'); T.findQ = ''; S.team = null; loadTeam(); } catch (e) { toast(e.message); }
          S.busy = null; render();
        } }, 'Give'))) : h('span', { class: 'meta' }, 'No live masjid matches, or it is already with a team member.')) : null;

    // After approving: who to pay now, with their payment QR to scan.
    const paySheet = T.paySheet ? h('section', { class: 'card', style: 'border-color:rgba(76,175,122,0.6)' },
      h('span', { class: 'title', style: 'color:#9BE0B8' }, 'Approved. Pay now'),
      h('span', { class: 'meta' }, 'Scan the QR with your UPI app (GPay, PhonePe, Paytm…) and pay the amount shown.'),
      T.paySheet.map((p) => h('div', { class: 'row', style: 'gap:16px;align-items:center;flex-wrap:wrap;padding:12px;border-radius:14px;background:rgba(0,0,0,0.22)' },
        p.qrUrl ? h('a', { href: p.qrUrl, target: '_blank', rel: 'noopener', style: 'flex:none' },
          h('img', { src: p.qrUrl, alt: 'Payment QR of ' + p.name, style: 'width:240px;max-width:70vw;aspect-ratio:1;object-fit:contain;background:#fff;border-radius:14px;display:block' }))
          : h('div', { class: 'empty', style: 'width:240px;max-width:70vw' }, 'No payment QR saved for ' + p.name + '. Pay by their mobile number, or add their QR in Team members.'),
        h('div', { class: 'grow', style: 'display:flex;flex-direction:column;gap:6px;min-width:180px' },
          h('span', { class: 'title' }, p.name),
          p.amount !== null ? h('strong', { style: 'color:var(--gold-text);font-size:28px' }, '₹' + p.amount) : h('span', { class: 'meta' }, 'Set the payment per masjid to see the amount.'),
          h('span', { class: 'meta' }, p.n + ' masjid' + (p.n === 1 ? '' : 's') + ': ' + p.masjids.join(', ')),
          p.phone ? h('span', { class: 'meta' }, 'Mobile ' + phoneText(p.phone)) : null,
          p.phone ? h('a', { class: 'btn btn-wa', style: 'align-self:flex-start;height:40px;font-size:13.5px', href: waLink(p.phone, teamPaidText(p)), target: '_blank', rel: 'noopener' },
            icon(I.wa), 'Tell ' + p.name + ' on WhatsApp') : null))),
      h('button', { class: 'btn btn-line', type: 'button', style: 'align-self:flex-start', onclick: () => { T.paySheet = null; render(); } }, 'Done, I have paid')) : null;

    return [head, paySheet, T.made || T.adding ? addCard : null, rateCard, codeCard, T.made || T.adding ? null : addCard,
      h('h2', { style: 'margin:8px 0 0;font-size:18px' }, 'Team members'), members,
      assignCard,
      h('h2', { id: 'treview', style: 'margin:8px 0 0;font-size:18px' }, 'Review and pay'), filter, reviewCards, payBar,
      progressList, doneCard];
  }

  // ---- Display updates (masjid TV displays, delivered by the Moazzam app)

  function displaysView() {
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Display updates'),
        h('p', { class: 'lead' }, 'Publish a new version of the masjid TV display. Moazzams who look after a display download it after their next cloud sync, and the display updates the next time they connect.')),
      h('button', { class: 'btn btn-line', type: 'button', onclick: () => { S.du = null; render(); } }, icon(I.refresh), 'Refresh'));
    if (!S.du) {
      if (!S.duLoading) {
        S.duLoading = true;
        api('displayUpdates').then((out) => { S.du = out; }).catch((e) => { S.du = { error: e.message }; })
          .finally(() => { S.duLoading = false; render(); });
      }
      return [head, h('div', { class: 'loading' }, 'Loading…')];
    }
    if (S.du.error) return [head, h('div', { class: 'empty' }, S.du.error)];
    const du = S.du;
    const byVer = {};
    du.versions.forEach((v) => { byVer[v.version] = v; });
    const live = du.live || {};
    const vnum = (v) => { const m = /-(\d+)$/.exec(String(v || '')); return m ? +m[1] : 0; };
    const allV = live.all ? (byVer[live.all] || { version: live.all }) : null;
    const testV = live.test && vnum(live.test) > vnum(live.all) ? (byVer[live.test] || { version: live.test }) : null;
    const newest = testV || allV;
    const running = du.runs.find((r) => r.status !== 'completed');
    // Keep checking while a build runs
    clearTimeout(displaysView._t);
    if (running && route() === 'displays') displaysView._t = setTimeout(() => { if (route() === 'displays') { S.du = null; render(); } }, 15000);

    const upToDate = !!(newest && newest.commit && du.head && du.head.sha && du.head.sha.startsWith(newest.commit));
    const testers = du.displays.filter((x) => x.registered && x.test);
    const note = h('textarea', { rows: 2, maxlength: 200, placeholder: 'What changed? e.g. "Friday Jumu\'ah theme" (shown to you here, not to Moazzams)' });
    async function publish(channel, btn) {
      if (!note.value.trim()) { toast('Write what changed first.'); note.focus(); return; }
      const msg = channel === 'test'
        ? 'Publish the newest display code (master) to TEST masjids only?\n\n' + (testers.length ? 'Test masjids: ' + testers.map((x) => x.username).join(', ') : 'No masjid is marked as Test yet.')
        : 'Publish the newest display code (master) straight to EVERY masjid display, without testing first?';
      if (!confirm(msg)) return;
      btn.disabled = true; btn.textContent = 'Starting…';
      try {
        await api('displayPublish', { note: note.value.trim(), channel });
        toast('Build started. It takes about 1 minute.');
        setTimeout(() => { S.du = null; render(); }, 4000);
      } catch (e) { toast(e.message); S.du = null; render(); }
    }
    const btnTest = h('button', { class: 'btn btn-gold', type: 'button', disabled: !!running }, icon(I.send), running ? 'Building…' : 'Publish to test masjids');
    btnTest.onclick = () => publish('test', btnTest);
    const btnAll = h('button', { class: 'btn btn-line', type: 'button', disabled: !!running }, 'Publish straight to everyone');
    btnAll.onclick = () => publish('all', btnAll);

    async function promote() {
      if (!confirm('Send ' + testV.version + ' to EVERY masjid display?\n\nThis is the exact file your test masjids have. Moazzams get the pop-up after their next cloud sync.')) return;
      try { await api('displayPromote', { version: testV.version }); toast('Sent to everyone.'); }
      catch (e) { toast(e.message); }
      S.du = null; render();
    }
    const verLine = (label, v) => h('span', { class: 'grow' },
      h('span', { class: 'meta' }, label),
      h('span', { class: 'title' }, v ? v.version : 'Nothing yet'),
      v && v.note !== undefined ? h('span', { class: 'meta' }, (v.note || 'No note') + ' · ' + when(v.publishedAt) + (v.by ? ' · ' + v.by : '')) : null);

    const publishCard = h('section', { class: 'card' },
      h('h2', { style: 'margin:0;font-size:18px' }, 'Publish'),
      h('div', { class: 'row' },
        verLine('Everyone has', allV),
        verLine('Test masjids have', testV || allV),
        h('span', { class: 'grow' },
          h('span', { class: 'meta' }, 'Newest display code (master)'),
          du.head ? h('span', { class: 'title' }, du.head.message) : h('span', { class: 'title' }, '—'),
          du.head ? h('span', { class: 'meta' }, du.head.commit + ' · ' + when(du.head.at)) : h('span', { class: 'meta' }, du.github))),
      testV ? h('div', { class: 'row', style: 'padding:12px;border-radius:12px;background:rgba(212,175,55,0.1);border:1px solid rgba(212,175,55,0.35)' },
        h('span', { class: 'grow' }, h('span', { class: 'title', style: 'font-size:15px' }, testV.version + ' is with test masjids only'),
          h('span', { class: 'meta' }, 'Check it on the test display. When it looks right, send the same file to everyone.')),
        h('button', { class: 'btn btn-gold', type: 'button', onclick: promote }, 'Send to everyone')) : null,
      du.github !== 'ok' ? h('p', { class: 'alert', role: 'alert' }, du.github + '. Check the GH_DISPLAY_TOKEN secret.') : null,
      upToDate ? h('p', { class: 'meta', style: 'margin:0' }, 'The newest code is already published. Merge a new display feature into master first.') : null,
      testers.length ? null : h('p', { class: 'meta', style: 'margin:0' }, 'No test masjid yet: press "Make test" on your test display below.'),
      note, h('div', { class: 'row' }, btnTest, btnAll));

    const runIcon = (r) => r.status !== 'completed' ? h('span', { class: 'pill' }, 'Building') :
      r.conclusion === 'success' ? h('span', { class: 'pill ok' }, 'Published') : h('span', { class: 'pill no' }, 'Failed');
    const runsCard = du.runs.length ? h('section', { class: 'card' },
      h('h2', { style: 'margin:0;font-size:18px' }, 'Recent builds'),
      du.runs.map((r) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, h('span', { class: 'title', style: 'font-size:14px' }, r.title), h('span', { class: 'meta' }, when(r.at))),
        runIcon(r),
        h('a', { class: 'meta', href: r.url, target: '_blank', rel: 'noopener' }, 'Details')))) : null;

    const names = {};
    (S.data ? S.data.masjids : []).forEach((m) => { names[m.id] = m.name; });
    const stateText = (x) => x.status === 'done' ? ['Updated to ' + x.version, 'ok'] :
      x.status === 'failed' ? ['Update failed, still on old version' + (x.message ? ': ' + x.message : ''), 'no'] :
      x.downloaded ? ['Downloaded ' + x.downloaded + ', waiting for the next visit', ''] : ['Seen', ''];
    const displays = du.displays.slice().sort((a, b) => (b.at || b.downloadedAt || 0) - (a.at || a.downloadedAt || 0));
    async function setDisplay(username, remove) {
      if (remove && !confirm('Remove ' + username + ' from masjids with a display?\n\nIts Moazzam will stop getting display updates.')) return;
      try {
        await api('displayRegister', { username, remove: !!remove });
        toast(remove ? 'Removed.' : 'Added. Its Moazzam can now get display updates.');
        S.du = null; render();
      } catch (e) { toast(e.message); }
    }
    async function setTest(username, test) {
      try { await api('displayRegister', { username, test }); toast(test ? username + ' now gets test versions first.' : username + ' now gets only versions sent to everyone.'); }
      catch (e) { toast(e.message); }
      S.du = null; render();
    }
    const addInput = h('input', { type: 'text', placeholder: 'Masjid login, e.g. SW-MASJID-009', style: 'flex:1 1 220px;height:44px;padding:0 12px;border-radius:12px;background:rgba(255,255,255,0.07);border:1px solid var(--line);color:inherit' });
    const addRow = h('div', { class: 'row' }, addInput,
      h('button', { class: 'btn btn-line', type: 'button', onclick: () => { const v = addInput.value.trim(); if (v) setDisplay(v, false); } }, 'Add masjid with a display'));
    const displaysCard = h('section', { class: 'card' },
      h('h2', { style: 'margin:0;font-size:18px' }, 'Masjid displays'),
      h('p', { class: 'meta', style: 'margin:0' }, 'Only these masjids can download display updates. New displays are added when their card is written. Status comes from the Moazzam apps when they are back on the internet.'),
      displays.length ? displays.map((x) => {
        const [t, cls] = x.registered ? stateText(x) : ['Not allowed to download', 'no'];
        return h('div', { class: 'row' },
          h('span', { class: 'grow' }, h('span', { class: 'title', style: 'font-size:15px' }, names[x.mosqueId] || x.username),
            h('span', { class: 'meta' }, 'Login ' + x.username + ((x.at || x.downloadedAt) ? ' · ' + when(x.at || x.downloadedAt) : ''))),
          h('span', { class: 'pill' + (cls ? ' ' + cls : '') }, t),
          x.registered && x.test ? h('span', { class: 'pill' }, 'Test') : null,
          x.registered ? h('button', { class: 'btn btn-line', type: 'button', style: 'height:36px', onclick: () => setTest(x.username, !x.test) }, x.test ? 'Not test' : 'Make test') : null,
          x.registered
            ? h('button', { class: 'btn btn-line', type: 'button', style: 'height:36px', onclick: () => setDisplay(x.username, true) }, 'Remove')
            : h('button', { class: 'btn btn-line', type: 'button', style: 'height:36px', onclick: () => setDisplay(x.username, false) }, 'Allow'));
      }) : h('p', { class: 'meta', style: 'margin:0' }, 'No masjid with a display yet.'),
      addRow);

    const versionsCard = du.versions.length ? h('section', { class: 'card' },
      h('h2', { style: 'margin:0;font-size:18px' }, 'Published versions'),
      du.versions.map((v, i) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, h('span', { class: 'title', style: 'font-size:15px' }, v.version + (v.version === live.all ? ' (everyone)' : v.version === live.test && vnum(live.test) > vnum(live.all) ? ' (test masjids)' : '') + (v.channel === 'test' ? ' · test' : '')),
          h('span', { class: 'meta' }, (v.note || 'No note') + ' · ' + when(v.publishedAt) + (v.by ? ' · ' + v.by : '') + ' · ' + kb(v.size)))))) : null;

    return [head, publishCard, runsCard, displaysCard, versionsCard];
  }

  // ---- Account deletions (requested by Moazzams from the app)

  function deletionsView() {
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Account deletions'),
        h('p', { class: 'lead' }, 'Moazzams who asked to delete their masjid account in the app. Do it within 7 days, then confirm on WhatsApp.')));
    if (!S.deletions) {
      if (!S.deletionsLoading) {
        S.deletionsLoading = true;
        api('listDeletions').then((out) => { S.deletions = out.items; }).catch((e) => { S.deletions = []; toast(e.message); })
          .finally(() => { S.deletionsLoading = false; render(); });
      }
      return [head, h('div', { class: 'loading' }, 'Loading…')];
    }
    async function complete(x, removeMasjid) {
      const what = removeMasjid
        ? 'Delete the login "' + x.username + '" AND remove the masjid "' + (x.mosqueName || x.mosqueId) + '" from the app?\n\nIts followers will stop getting its Azan and alerts.'
        : 'Delete the login "' + x.username + '"? The masjid stays in the app.';
      if (!confirm(what + '\n\nThis cannot be undone.')) return;
      try {
        await api('completeDeletion', { username: x.username, removeMasjid });
        x.status = 'done';
        toast('Deleted.');
      } catch (e) { toast(e.message); }
      render();
    }
    const list = S.deletions.length ? S.deletions.map((x) => h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('span', { class: 'grow' },
          h('span', { class: 'title' }, x.mosqueName || 'No masjid found'),
          h('span', { class: 'meta' }, 'Login ' + x.username + (x.mosqueId ? ' · ' + x.mosqueId : '') + ' · asked ' + when(x.requestedAt))),
        h('span', { class: 'meta' }, x.status === 'done' ? 'Done ' + when(x.doneAt) : 'Pending')),
      x.reason ? h('p', { class: 'meta', style: 'margin:0' }, 'Reason: ' + x.reason) : null,
      x.status === 'done' ? null : h('div', { class: 'actions' },
        x.phone ? h('a', { class: 'btn btn-line', href: 'https://wa.me/' + String(x.phone).replace(/\D/g, '').replace(/^(\d{10})$/, '91$1'), target: '_blank', rel: 'noopener' }, icon(I.wa), 'WhatsApp') : null,
        h('button', { class: 'btn btn-line', type: 'button', onclick: () => complete(x, false) }, 'Delete login only'),
        x.mosqueId ? h('button', { class: 'btn btn-gold', type: 'button', onclick: () => complete(x, true) }, 'Delete login and masjid') : null)))
      : h('div', { class: 'empty' }, 'No deletion requests.');
    return [head, list];
  }

  // Active offers in the app's Local offers, each with Remove.
  function offersList() {
    if (S.offers === undefined || S.offers === null) {
      if (!S.offersLoading) {
        S.offersLoading = true;
        api('listOffers').then((out) => { S.offers = out.offers; }).catch((e) => { S.offers = []; toast(e.message); })
          .finally(() => { S.offersLoading = false; render(); });
      }
      return h('section', { class: 'card' }, h('h2', null, 'Active offers'), h('p', { class: 'meta' }, 'Loading…'));
    }
    async function remove(o) {
      if (!confirm('Remove "' + o.business + '" from the app\'s Local offers now?' +
        (o.pamphletUrl ? '\n\nIts pamphlet page and pamphlet photos are deleted too.' : ''))) return;
      try {
        const out = await api('removeOffer', { id: o.id });
        S.offers = S.offers.filter((x) => x.id !== o.id);
        toast(out.pamphletDeleted ? 'Removed, with its pamphlet.' : 'Removed.');
      }
      catch (e) { toast(e.message); }
      render();
    }
    return h('section', { class: 'card', style: 'margin-top:20px' },
      h('h2', null, 'Active offers'),
      S.offers.length ? null : h('p', { class: 'meta', style: 'margin:0' }, 'No sponsored offers are showing right now.'),
      S.offers.map((o) => h('div', { class: 'pick' },
        o.imageUrl ? h('img', { src: o.imageUrl, alt: '', style: 'width:44px;height:56px;object-fit:cover;border-radius:6px;flex:none' }) : null,
        h('span', { class: 'grow' }, h('span', { class: 'title' }, o.business),
          h('span', { class: 'meta' }, (o.all ? 'All masjids' : o.masjids + ' masjid' + (o.masjids === 1 ? '' : 's')) + ' · until ' + when(o.showUntil)),
          o.pamphletUrl ? h('a', { class: 'meta', href: o.pamphletUrl, target: '_blank', rel: 'noopener' }, 'Pamphlet page') : null),
        h('button', { class: 'btn btn-line', type: 'button', onclick: () => remove(o) }, 'Remove'))));
  }


  // ---- Home: everything at a glance

  function loadSeen() { try { return JSON.parse(localStorage.getItem('swSeen') || '{}') || {}; } catch (e) { return {}; } }
  function saveSeen(x) { try { localStorage.setItem('swSeen', JSON.stringify(x)); } catch (e) { /* private mode */ } }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v); else el.setAttribute(k, String(v));
    }
    for (const kid of kids.flat()) if (kid) el.append(kid);
    return el;
  }
  function verCmp(a, b) {
    const pa = a.split('.').map((x) => parseInt(x, 10) || 0), pb = b.split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    return 0;
  }
  function shortDate(iso) {
    const [y, mo, da] = iso.split('-').map(Number);
    return da + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mo - 1];
  }
  function fmt(n) { return Number(n || 0).toLocaleString('en-IN'); }

  function ensureHomeData() {
    if (!S.home && !S.homeLoading) {
      S.homeLoading = true;
      api('home').then((out) => { S.home = out.history || []; }).catch((e) => { S.home = []; toast(e.message); })
        .finally(() => { S.homeLoading = false; if (route() === 'home') render(); });
    }
    if ((S.offers === undefined || S.offers === null) && !S.offersLoading) {
      S.offersLoading = true;
      api('listOffers').then((out) => { S.offers = out.offers; }).catch(() => { S.offers = []; })
        .finally(() => { S.offersLoading = false; if (route() === 'home') render(); });
    }
    if (!S.deletions && !S.deletionsLoading) {
      S.deletionsLoading = true;
      api('listDeletions').then((out) => { S.deletions = out.items; }).catch(() => { S.deletions = []; })
        .finally(() => { S.deletionsLoading = false; if (route() === 'home') render(); });
    }
  }

  function homeRefresh() {
    S.home = null; S.offers = null; S.deletions = null; S.team = null;
    load(true);
  }

  function growthChart(hist) {
    const range = S.homeRange || 30;
    const pts = hist.slice(-range);
    const tabs = h('div', { class: 'seg' }, [7, 30, 90].map((n) => h('button', {
      type: 'button', class: range === n ? 'on' : null, 'aria-pressed': range === n ? 'true' : 'false',
      onclick: () => { S.homeRange = n; render(); },
    }, n + ' days')));
    const legend = h('div', { class: 'legend' },
      h('span', null, h('i', { class: 'sw gold' }), 'Followers'),
      h('span', null, h('i', { class: 'sw blue' }), 'Active this week'));
    const head = h('div', { class: 'chead' }, h('h2', null, 'Followers over time'), tabs);
    if (pts.length < 2) {
      return h('section', { class: 'card chart' }, head,
        h('div', { class: 'empty', style: 'padding:28px 16px' },
          pts.length ? 'Today\'s numbers are saved (' + fmt(pts[0].followers) + ' followers). The chart fills in day by day from here.'
            : 'The daily history starts with tonight\'s count (3:30 AM). The chart fills in day by day from then.'));
    }
    const W = 700, H = 220, top = 14, bot = 200;
    const max = Math.max(...pts.map((p) => p.followers)), minRaw = Math.min(...pts.map((p) => p.activeWeek));
    const lo = Math.max(0, Math.floor(minRaw * 0.85)), hi = Math.ceil(max * 1.05) || 1;
    const X = (i) => (i * W / (pts.length - 1));
    const Y = (v) => bot - (v - lo) * (bot - top) / (hi - lo || 1);
    const line = (k) => pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p[k]).toFixed(1)).join(' ');
    const cross = sv('line', { x1: 0, x2: 0, y1: top, y2: bot, stroke: 'rgba(255,255,255,0.35)', 'stroke-dasharray': '3 3', 'vector-effect': 'non-scaling-stroke', visibility: 'hidden' });
    const tip = h('div', { class: 'ctip', hidden: true });
    const show = (i) => {
      const p = pts[i];
      cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.style.left = Math.min(88, Math.max(12, i / (pts.length - 1) * 100)) + '%';
      tip.replaceChildren(h('div', { class: 'd' }, shortDate(p.date)),
        h('div', null, 'Followers ', h('b', null, fmt(p.followers))),
        h('div', null, 'Active this week ', h('b', null, fmt(p.activeWeek))));
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    const step = W / (pts.length - 1);
    const grid = [0, 0.5, 1].map((f) => sv('line', { x1: 0, x2: W, y1: top + f * (bot - top), y2: top + f * (bot - top),
      stroke: f === 1 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)', 'vector-effect': 'non-scaling-stroke' }));
    const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'cplot', role: 'img',
      'aria-label': 'Followers went from ' + pts[0].followers + ' to ' + pts[pts.length - 1].followers + ' and active this week from ' + pts[0].activeWeek + ' to ' + pts[pts.length - 1].activeWeek + ' between ' + shortDate(pts[0].date) + ' and ' + shortDate(pts[pts.length - 1].date) },
      grid, cross,
      sv('polyline', { points: line('followers'), fill: 'none', stroke: '#B8922A', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }),
      sv('polyline', { points: line('activeWeek'), fill: 'none', stroke: '#5E9BFF', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }),
      pts.map((p, i) => sv('rect', { x: X(i) - step / 2, y: 0, width: step, height: H, fill: 'transparent', onmouseenter: () => show(i), ontouchstart: () => show(i) })));
    svg.addEventListener('mouseleave', hide);
    const mid = pts[Math.floor((pts.length - 1) / 2)];
    return h('section', { class: 'card chart' }, head, legend,
      h('div', { class: 'cwrap' }, svg, tip,
        h('span', { class: 'ylab', style: 'top:' + (top / H * 100) + '%' }, fmt(hi)),
        h('span', { class: 'ylab', style: 'top:' + (bot / H * 100) + '%' }, fmt(lo))),
      h('div', { class: 'xax' }, h('span', null, shortDate(pts[0].date)), h('span', null, shortDate(mid.date)), h('span', null, shortDate(pts[pts.length - 1].date))));
  }

  function homeView(d) {
    ensureHomeData();
    const hist = S.home || [];
    const real = d.masjids.filter((m) => !m.isTest);
    const followers = real.reduce((n, m) => n + m.total, 0);
    const active = real.reduce((n, m) => n + m.activeWeek, 0);
    const pending = d.registrations.filter((x) => x.status === 'pending');
    const notUpdating = real.filter((m) => ['red', 'never'].includes(health(m).kind));
    const last = hist.length ? hist[hist.length - 1] : null;
    // Change vs about a week ago (the oldest saved day if there is less history).
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const older = hist.filter((x) => x.date < today);
    const base = older.length ? (older.find((x) => (Date.parse(today) - Date.parse(x.date)) / DAY <= 7) || older[older.length - 1]) : null;
    const baseDays = base ? Math.round((Date.parse(today) - Date.parse(base.date)) / DAY) : 0;
    const change = (now, before, label) => {
      if (before === null || before === undefined) return h('span', { class: 'kd' }, 'Change shows from tomorrow');
      const diff = now - before;
      return h('span', { class: 'kd ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '') },
        (diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '') + fmt(Math.abs(diff)) + ' ' + label);
    };
    const since = baseDays <= 1 ? 'since yesterday' : baseDays === 7 ? 'this week' : 'in ' + baseDays + ' days';

    // App versions, from the latest daily count.
    const vers = {};
    let android = 0, ios = 0;
    if (last) {
      android = last.android; ios = last.ios;
      for (const [k, n] of Object.entries(last.versions || {})) { const v = k.split(' ')[1] || '?'; vers[v] = (vers[v] || 0) + n; }
    }
    const names = Object.keys(vers).filter((v) => /^\d/.test(v)).sort(verCmp);
    const latest = names.length ? names[names.length - 1] : null;
    const onLatest = latest ? vers[latest] : 0;
    const totalV = Object.values(vers).reduce((a, b) => a + b, 0);
    const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('span', { class: 'kl' }, label), h('span', { class: 'kv' }, value), sub);

    const kpis = h('div', { class: 'kpis' },
      kpi('Followers', fmt(followers), change(followers, base ? base.followers : null, since)),
      kpi('Active this week', fmt(active), h('span', { class: 'kd' }, followers ? Math.round(active * 100 / followers) + '% of followers' : '')),
      kpi('Masjids', fmt(real.length), h('span', { class: 'kd ' + (pending.length ? 'gold' : '') }, pending.length ? '+ ' + pending.length + ' waiting for approval' : 'None waiting')),
      kpi(latest ? 'On the latest app (' + latest + ')' : 'On the latest app', last ? fmt(onLatest) : '–',
        last ? h('span', { class: 'kd ' + (totalV - onLatest > 0 ? 'down' : '') }, fmt(totalV - onLatest) + ' on older versions') : h('span', { class: 'kd' }, 'Shows after the first daily count')));

    const offersSoon = (S.offers || []).filter((o) => o.showUntil && o.showUntil - Date.now() < 3 * DAY);
    const delPending = (S.deletions || []).filter((x) => x.status === 'pending');
    const item = (href, hot, title, sub) => h('a', { class: 'att' + (hot ? ' hot' : ''), href },
      h('span', { class: 'grow' }, h('span', null, title), sub ? h('small', null, sub) : null), h('span', { class: 'go' }, 'Open'));
    const items = [];
    if (pending.length) items.push(item('#/registrations', true, h('b', null, pending.length + ' registration' + (pending.length === 1 ? '' : 's')), pending.slice(0, 3).map((x) => x.name).join(', ')));
    if (d.azans.length) items.push(item('#/azan', true, h('b', null, d.azans.length + ' Azan' + (d.azans.length === 1 ? '' : 's') + ' waiting for approval')));
    if (delPending.length) items.push(item('#/deletions', true, h('b', null, delPending.length + ' account deletion request' + (delPending.length === 1 ? '' : 's')), 'Do it within 7 days'));
    if (notUpdating.length) items.push(item('#/dashboard', false, [h('b', null, notUpdating.length + ' masjid' + (notUpdating.length === 1 ? '' : 's')), ' not updating timings'], '' + RED_DAYS + ' days or more since last change, or never'));
    if (offersSoon.length) items.push(item('#/promo', false, [h('b', null, offersSoon.length + ' offer' + (offersSoon.length === 1 ? '' : 's')), ' ending in 3 days'], offersSoon.map((o) => o.business).join(', ')));
    const attention = h('section', { class: 'card att-card' }, h('h2', null, 'Needs your attention'),
      items.length ? items : h('p', { class: 'meta', style: 'margin:0' }, 'All clear. Nothing is waiting for you.'));

    // Top masjids, with change since the comparison day.
    const top = real.slice().sort((a, b) => b.total - a.total);
    const shown = top.slice(0, 5), rest = top.slice(5);
    const restF = rest.reduce((n, m) => n + m.total, 0);
    const delta = (m) => {
      if (!base || !base.perMasjid) return h('span', { class: 'n faint' }, '–');
      const was = (base.perMasjid[m.id] || {}).f || 0, diff = m.total - was;
      return h('span', { class: 'n ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : 'faint') }, diff === 0 ? '0' : (diff > 0 ? '▲ ' : '▼ ') + Math.abs(diff));
    };
    const topCard = h('section', { class: 'card' }, h('h2', null, 'Top masjids'),
      h('div', { class: 'toptab' },
        h('span', { class: 'th' }, 'Masjid'), h('span', { class: 'th n' }, 'Followers'), h('span', { class: 'th n' }, base ? 'Change' : 'Change'),
        shown.map((m) => [h('a', { href: '#/dashboard', onclick: () => { S.openMasjid = m.id; } }, m.name), h('span', { class: 'n b' }, fmt(m.total)), delta(m)]),
        rest.length ? [h('span', { class: 'faint' }, rest.length + ' more masjid' + (rest.length === 1 ? '' : 's')), h('span', { class: 'n b' }, fmt(restF)), h('span', { class: 'n faint' }, '')] : null));

    const pct = (n) => (android + ios ? Math.round(n * 100 / (android + ios)) : 0);
    const split = h('section', { class: 'card' }, h('h2', null, 'Android and iPhone'),
      last ? [
        h('div', { class: 'splitbar' }, h('span', { class: 'gold', style: 'flex-grow:' + Math.max(android, 0.0001) }), h('span', { class: 'blue', style: 'flex-grow:' + Math.max(ios, 0.0001) + ';min-width:6px' })),
        h('div', { class: 'splitrow' }, h('i', { class: 'sw gold' }), h('span', { class: 'grow' }, 'Android'), h('b', null, fmt(android)), h('span', { class: 'faint pc' }, pct(android) + '%')),
        h('div', { class: 'splitrow' }, h('i', { class: 'sw blue' }), h('span', { class: 'grow' }, 'iPhone'), h('b', null, fmt(ios)), h('span', { class: 'faint pc' }, pct(ios) + '%')),
      ] : h('p', { class: 'meta', style: 'margin:0' }, 'Shows after the first daily count.'));

    const vRows = Object.entries(vers).sort((a, b) => b[1] - a[1]);
    const vTop = vRows.slice(0, 6), vOther = vRows.slice(6).reduce((n, x) => n + x[1], 0);
    const vMax = vRows.length ? vRows[0][1] : 1;
    const vRow = (label, n, isLatest) => h('div', { class: 'vrow', title: label + ': ' + n + ' phones' },
      h('span', { class: isLatest ? 'up' : null }, label + (isLatest ? ' latest' : '')),
      h('span', { class: 'vbar' }, h('span', { style: 'width:' + Math.max(2, n * 100 / vMax) + '%' })),
      h('b', null, fmt(n)));
    const versions = h('section', { class: 'card' }, h('h2', null, 'App versions in use'),
      last ? [vTop.map(([v, n]) => vRow(v, n, v === latest)), vOther ? vRow('Other', vOther, false) : null,
        h('p', { class: 'meta', style: 'margin:0' }, 'Android and iPhone together. Versions before 8.16.0 still use the old OTP.')]
        : h('p', { class: 'meta', style: 'margin:0' }, 'Shows after the first daily count.'));

    const mins = S.loadedAt ? Math.floor((Date.now() - S.loadedAt) / 60000) : null;
    const head = h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Assalamu alaikum'),
        h('p', { class: 'lead' }, 'Everything at a glance. ' + (mins === null ? '' : 'Updated ' + (mins < 1 ? 'just now' : mins + ' minute' + (mins === 1 ? '' : 's') + ' ago') + ' · ') + 'refreshes by itself every 5 minutes.')),
      h('button', { class: 'btn btn-line', type: 'button', onclick: () => homeRefresh() }, 'Refresh now'));

    return [head, kpis,
      h('div', { class: 'hrow' }, hist ? growthChart(hist) : null, attention),
      h('div', { class: 'hrow three' }, topCard, split, versions)];
  }

  // Keep Home fresh while it is open.
  setInterval(() => {
    if (!S.session || route() !== 'home' || document.visibilityState !== 'visible') return;
    if (S.loadedAt && Date.now() - S.loadedAt >= 5 * 60 * 1000) homeRefresh(); else render();
  }, 60 * 1000);

  // ---------------------------------------------------------------- start

  render();
  if (S.session) load();
})();
