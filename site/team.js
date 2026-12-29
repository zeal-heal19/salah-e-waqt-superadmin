/* Salah-e-Waqt marketing team portal (/team).
 * A team member approves the masjids they registered, sends the welcome
 * message, and uploads two photos: the masjid, and its QR poster on the wall.
 * Everything goes through the `teamApi` Cloud Function, which checks the
 * session on every call. Text from the database is only set with textContent. */
(function () {
  'use strict';

  const API = 'https://us-central1-salah-e-waqt-mobile.cloudfunctions.net/teamApi';
  const KEY = 'swTeamSession';
  const FAR = 150; // metres from the masjid pin before a photo is flagged
  const app = document.getElementById('app');

  const S = {
    session: loadSession(),
    data: null, loading: false, error: null,
    tab: 'pending',
    open: null, // masjid id whose page is open
    approving: null, // registration being approved
    editing: null, // {id, shortName, place} while the name sheet is open
    checks: [false, false, false],
    welcome: null, // {id, phone, message} after approving
    drafts: {}, // 'id/kind' -> {base64, preview, lat, lng, geoNote}
    busy: null,
  };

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
    for (const [k, v] of Object.entries({ width: size || 18, height: size || 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    svg.innerHTML = paths; // fixed icon markup only, never data
    return svg;
  }
  const I = {
    back: '<path d="M15 5l-7 7 7 7"></path>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"></path>',
    gallery: '<rect x="3.5" y="5" width="17" height="14" rx="2"></rect><circle cx="9" cy="10" r="1.6"></circle><path d="M20.5 16l-5-5-8 8"></path>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle>',
    dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"></path>',
    pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"></path><circle cx="12" cy="9.5" r="2.5"></circle>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path>',
    wa: '<path d="M21 12a9 9 0 0 1-13.2 8L3 21l1.1-4.6A9 9 0 1 1 21 12z"></path>',
    rupee: '<path d="M7 5h10M7 9h10M7 5c6 0 6 8 0 8l7 7"></path>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="M13.5 6.5l4 4"></path>',
  };
  function toast(text) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3500);
  }
  function when(ms) {
    if (!ms) return '';
    const d = Math.floor((Date.now() - ms) / 86400000);
    if (d <= 0) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 7) return d + ' days ago';
    return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function dateText(ms) {
    return ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
  }
  function phoneText(p) {
    const d = String(p || '').replace(/\D/g, '').slice(-10);
    return d.length === 10 ? '+91 ' + d.slice(0, 5) + ' ' + d.slice(5) : (p || '');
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

  async function api(action, body) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ action, token: S.session && S.session.token }, body || {})),
    });
    let out = {};
    try { out = await res.json(); } catch (e) { /* not JSON */ }
    if (out.signedOut) { signOut(out.error); throw new Error(out.error); }
    if (!res.ok || !out.ok) throw new Error(out.error || 'Something went wrong. Please check your internet and try again.');
    return out;
  }

  async function load(quiet) {
    if (!quiet) { S.loading = true; render(); }
    try {
      const out = await api('home');
      S.data = { name: out.name, pending: out.pending, masjids: out.masjids, codeRequired: !!out.codeRequired };
      S.error = null;
    } catch (e) {
      S.error = e.message;
    }
    S.loading = false;
    render();
  }

  function signOut(reason) {
    S.session = null;
    S.data = null;
    saveSession(null);
    render(reason);
  }

  // ---------------------------------------------------------------- photos

  // Shrinks the photo to at most 1600 px (JPEG) so it uploads fast.
  async function shrink(file) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
      src = await new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => fail(new Error('This file is not a photo.'));
        img.src = URL.createObjectURL(file);
      });
    }
    const w = src.width;
    const ht = src.height;
    const s = Math.min(1, 1600 / Math.max(w, ht));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s);
    c.height = Math.round(ht * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.82);
    return { preview: url, base64: url.split(',')[1] };
  }

  function where() {
    return new Promise((ok) => {
      if (!navigator.geolocation) { ok(null); return; }
      navigator.geolocation.getCurrentPosition(
        (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => ok(null),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    });
  }

  // camera: take a new photo (with the phone's location now).
  // Otherwise choose one from the gallery: no location is sent, because
  // where the phone is now says nothing about where the photo was taken.
  function pickPhoto(id, kind, camera) {
    const input = camera
      ? h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'sr' })
      : h('input', { type: 'file', accept: 'image/*', class: 'sr' });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      const key = id + '/' + kind;
      S.busy = key + '/prep';
      render();
      try {
        const [img, geo] = await Promise.all([shrink(file), camera ? where() : Promise.resolve(null)]);
        S.drafts[key] = Object.assign(img, geo || { lat: null, lng: null }, {
          camera: !!camera,
          geoNote: geo ? null : camera ? 'Location is off. Turn on location for this website so we can confirm you are at the masjid.'
            : 'Photo from the gallery: its location is not checked.' });
      } catch (e) {
        toast(e.message || 'Could not read this photo.');
      }
      S.busy = null;
      render();
    });
    document.body.append(input);
    input.click();
  }

  async function uploadPhoto(id, kind) {
    const key = id + '/' + kind;
    const d = S.drafts[key];
    if (!d) return;
    S.busy = key;
    render();
    try {
      const out = await api('upload', { id, kind, image: d.base64, lat: d.lat, lng: d.lng });
      delete S.drafts[key];
      toast(out.far ? 'Uploaded. It looks far from the masjid pin, so the super admin will check it.' : 'Photo uploaded.');
      await load(true);
    } catch (e) {
      toast(e.message);
    }
    S.busy = null;
    render();
  }

  // ---------------------------------------------------------------- views

  function render(loginError) {
    app.replaceChildren(S.session ? main() : loginView(loginError));
  }

  function loginView(error) {
    const user = h('input', { id: 'u', name: 'username', autocomplete: 'username', autocapitalize: 'characters', required: true, placeholder: 'e.g. SW-TEAM-001' });
    const pass = h('input', { id: 'p', name: 'password', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'Password' });
    const btn = h('button', { class: 'btn btn-gold', type: 'submit', style: 'min-height:52px;font-size:16px' }, 'Sign in');
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        btn.textContent = 'Signing in…';
        try {
          const out = await api('login', { username: user.value.trim(), password: pass.value.trim() });
          S.session = { token: out.token, username: out.username, name: out.name, expiresAt: out.expiresAt };
          saveSession(S.session);
          render();
          load();
        } catch (err) {
          render(err.message);
        }
      },
    },
    h('span', { class: 'kicker', style: 'align-self:center' }, 'Salah-e-Waqt team'),
    h('h1', { style: 'margin:0;font-size:24px;text-align:center' }, 'Team login'),
    error ? h('p', { class: 'alert', role: 'alert' }, error) : null,
    h('div', { class: 'field' }, h('label', { for: 'u' }, 'Username'), user),
    h('div', { class: 'field' }, h('label', { for: 'p' }, 'Password'), pass),
    btn,
    h('p', { class: 'small', style: 'margin:0;text-align:center' }, 'The super admin gives you this login. Forgot it? Ask them to reset it.'));
    return h('div', { class: 'login' }, form);
  }

  function main() {
    const d = S.data;
    if (!d) {
      return h('div', { class: 'wrap' }, h('div', { class: 'loading' }, S.error ? S.error : 'Loading…'),
        S.error ? h('button', { class: 'btn btn-line', type: 'button', onclick: () => load() }, 'Try again') : null);
    }
    const open = S.open && d.masjids.find((m) => m.id === S.open);
    const page = open ? masjidPage(open) : homePage(d);
    return h('div', null, page, S.approving ? approveSheet(S.approving) : null, S.welcome ? welcomeSheet(S.welcome) : null,
      S.editing ? nameSheet(S.editing) : null);
  }

  function homePage(d) {
    const top = h('div', { class: 'top' },
      h('div', { class: 't' }, h('span', { class: 'kicker' }, 'Salah-e-Waqt team'), h('span', { class: 'title' }, 'Assalamu alaikum, ' + (d.name || ''))),
      h('button', { class: 'btn btn-line', type: 'button', style: 'width:auto;min-height:40px;font-size:13px;white-space:nowrap;flex-shrink:0', onclick: () => signOut() }, 'Sign out'));
    const doneList = d.masjids.filter((m) => m.stage === 'paid');
    const posterList = d.masjids.filter((m) => m.stage !== 'paid');
    const tabs = h('div', { class: 'tabs', role: 'tablist' },
      [['pending', 'Pending approval', d.pending.length], ['poster', 'Pending poster', posterList.length], ['done', 'Completed', doneList.length]].map(([k, label, n]) =>
        h('button', { type: 'button', role: 'tab', class: 't-' + k, 'aria-selected': S.tab === k ? 'true' : 'false', onclick: () => { S.tab = k; history.replaceState(null, '', k === 'pending' ? '#' : '#' + k); render(); } },
          h('span', { class: 'tl' }, label), h('span', { class: 'tn' }, String(n)))));
    let list;
    if (S.tab === 'pending') {
      list = [h('p', { class: 'meta', style: 'margin:2px 2px 0' }, d.codeRequired
          ? 'Masjids registered in the app with your team code. To add one here, open Register Mosque in the app, tap the small dot under Submit (or double-tap the title) and type your username.'
          : 'All new registrations from the app. Approve only the masjids you registered: once you approve, the masjid is yours and leaves everyone else\'s list.'),
        d.pending.length ? d.pending.map(pendingCard) : h('div', { class: 'empty' }, d.codeRequired ? 'No registrations with your team code are waiting.' : 'No registrations are waiting.')];
    } else if (S.tab === 'poster') {
      list = [h('p', { class: 'meta', style: 'margin:2px 2px 0' }, 'Approved masjids. Upload the masjid photo and the photo of the QR poster on the wall. They move to Completed after the super admin checks them.'),
        posterList.length ? posterList.map(masjidCard) : h('div', { class: 'empty' }, 'Nothing pending. Masjids you approve appear here.')];
    } else {
      list = doneList.length ? doneList.map(masjidCard) : h('div', { class: 'empty' }, 'Masjids checked by the super admin appear here.');
    }
    return h('div', { class: 'wrap' }, top, tabs, list,
      h('button', { class: 'btn btn-text', type: 'button', onclick: () => load(true) }, 'Refresh'));
  }

  function pendingCard(r) {
    return h('div', { class: 'card' + (r.possibleDuplicate ? ' warn' : '') },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('span', { class: 'name' }, r.name || '(no name)'), h('span', { class: 'meta' }, r.place)),
        h('span', { class: 'pill' + (r.possibleDuplicate ? ' dup' : '') }, r.possibleDuplicate ? 'Possible duplicate' : 'Waiting')),
      h('span', { class: 'meta' }, 'Registered ' + when(r.submittedAt) + (r.phone ? ' · ' + phoneText(r.phone) : '')),
      r.possibleDuplicate && r.duplicateMatches.length ? h('span', { class: 'meta', style: 'color:var(--orange-text)' },
        'Similar: ' + r.duplicateMatches.map((m) => (m.name || '') + (m.place ? ' (' + m.place + ')' : '')).join(', ')) : null,
      r.lat && r.lng ? h('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + r.lat + ',' + r.lng, target: '_blank', rel: 'noopener', class: 'meta' }, 'See on map') : null,
      h('button', { class: 'btn btn-green', type: 'button', onclick: () => { S.approving = r; S.checks = [false, false, false]; render(); } }, 'Check and approve'));
  }

  const STAGE = {
    photo: ['Step 1 of 2', '', 'Upload the masjid photo'],
    poster: ['Step 2 of 2', '', 'Upload the photo of the QR poster on the wall'],
    sent_back: ['Sent back', 'dup', 'Fix the photo the super admin asked about'],
    review: ['Waiting for admin check', 'ok', ''],
    paid: ['Paid', 'gray', ''],
  };

  function masjidCard(m) {
    const st = STAGE[m.stage] || STAGE.photo;
    const step = (label, done, cur) => h('div', { class: done ? 'done' : cur ? 'cur' : '' }, h('span', { class: 'bar' }), (done ? '✓ ' : '') + label);
    const hasMasjid = !!m.masjidPhoto;
    const hasPoster = !!m.posterPhoto;
    return h('button', { type: 'button', class: 'card', style: 'text-align:left;color:#fff;cursor:pointer;font:inherit', onclick: () => { location.hash = 'm/' + encodeURIComponent(m.id); window.scrollTo(0, 0); } },
      h('div', { class: 'row', style: 'width:100%' },
        h('div', { class: 'grow' }, h('span', { class: 'name' }, m.name), h('span', { class: 'meta' }, m.place)),
        h('span', { class: 'pill ' + st[1] }, m.stage === 'paid' && m.markedDone ? 'Done' : m.stage === 'paid' && m.paidAt ? 'Paid ' + dateText(m.paidAt) : st[0])),
      m.markedDone ? null : h('div', { class: 'steps', style: 'width:100%' },
        step('Masjid photo', hasMasjid, !hasMasjid), step('QR poster on wall', hasPoster, hasMasjid && !hasPoster)),
      st[2] ? h('span', { class: 'next' }, 'Next: ' + st[2] + ' ›') : null,
      !m.welcomeSent ? h('span', { class: 'small' }, 'Welcome message not sent yet') : null);
  }

  function masjidPage(m) {
    const back = h('button', { class: 'back', type: 'button', 'aria-label': 'Back', onclick: () => { if (history.length > 1 && /^#m\//.test(location.hash)) history.back(); else location.hash = tabOf(S.open); } }, icon(I.back, 20));
    const top = h('div', { class: 'top' }, back, h('div', { class: 't' }, h('span', { class: 'kicker' }, m.place || 'Masjid'), h('span', { class: 'title' }, m.name)));
    const approved = h('div', { class: 'card ok', style: 'flex-direction:row;align-items:center;color:var(--green-text);font-size:13px' },
      icon(I.check, 18), h('span', null, 'Approved by you ' + dateText(m.approvedAt) + ' · Moazzam login ', h('b', { style: 'color:#fff' }, m.id)));
    const welcome = h('div', { class: 'card' },
      h('span', { class: 'name' }, 'Welcome message to the masjid'),
      m.welcomeSent ? h('span', { class: 'meta', style: 'color:var(--green-text)' }, '✓ Sent') : h('span', { class: 'meta' }, 'Not sent yet.'),
      h('button', { class: 'btn ' + (m.welcomeSent ? 'btn-line' : 'btn-wa'), type: 'button', disabled: S.busy === 'welcome',
        onclick: async () => {
          S.busy = 'welcome'; render();
          try { const out = await api('welcome', { id: m.id }); S.welcome = { id: m.id, phone: out.phone, message: out.message }; } catch (e) { toast(e.message); }
          S.busy = null; render();
        } }, icon(I.wa), m.welcomeSent ? 'Send again' : 'Send welcome on WhatsApp'));
    const nameCard = h('div', { class: 'card' },
      h('span', { class: 'name' }, 'Masjid name and address'),
      h('span', { class: 'meta' }, h('b', { style: 'color:#fff' }, m.name), m.place ? ' · ' + m.place : ''),
      m.stage === 'paid' ? h('span', { class: 'small' }, 'Paid masjids can only be changed by the super admin.')
        : h('button', { class: 'btn btn-line', type: 'button', disabled: S.busy === 'name', onclick: () => openName(m) },
          icon(I.edit), S.busy === 'name' ? 'Opening…' : 'Change name or address'));
    const poster = h('div', { class: 'card' },
      h('span', { class: 'name' }, 'QR poster for this masjid'),
      h('span', { class: 'meta' }, 'Tap to save the PNG on your phone. Print it on A4 and stick it on the masjid wall.'),
      h('button', { class: 'btn btn-line', type: 'button', disabled: S.busy === 'poster', onclick: () => downloadPoster(m) },
        icon(I.dl), S.busy === 'poster' ? 'Preparing the poster…' : 'Download poster PNG'));
    const sentBack = m.sentBackNote ? h('div', { class: 'note' }, h('b', null, 'Sent back by the super admin: '), m.sentBackNote) : null;
    const paid = m.stage === 'paid' ? h('div', { class: 'card ok', style: 'color:var(--green-text);font-size:13.5px' },
      (m.markedDone ? 'Done. Marked as finished by the super admin ' + dateText(m.paidAt) : 'Paid ' + dateText(m.paidAt) + (m.amount ? ' · ₹' + m.amount : '')) + '. JazakAllah khair!') : null;
    const review = m.stage === 'review' ? h('div', { class: 'card ok', style: 'color:var(--green-text);font-size:13.5px' },
      'Both photos uploaded. The super admin will check them and pay you. Then it moves to Completed.') : null;
    const locked = m.stage === 'paid';
    if (m.markedDone) return h('div', { class: 'wrap' }, top, approved, paid, nameCard, welcome, poster);
    return h('div', { class: 'wrap' }, top, approved, sentBack, paid, review, nameCard, welcome, poster,
      photoStep(m, 'masjid', 1, 'Masjid photo', 'A clear photo of the front of the masjid, with its name board if there is one. Keep the masjid in the middle. It shows in the app after the super admin checks it.', false, locked),
      photoStep(m, 'poster', 2, 'Photo of the QR poster on the wall', 'After you stick the poster, take a photo where the poster and the masjid wall are both visible.', !m.masjidPhoto, locked),
      h('div', { class: 'card', style: 'flex-direction:row;align-items:center;border-style:dashed' },
        h('span', { class: 'stepno' }, icon(I.rupee, 16)),
        h('span', { class: 'meta' }, 'When both photos are uploaded, the super admin checks them and pays you. Then the masjid moves to Completed.')));
  }

  // The poster is drawn by the poster page, opened hidden inside this one;
  // it hands back the PNG, which is saved straight away. If that fails,
  // the poster page opens so it can be downloaded there.
  function downloadPoster(m) {
    if (S.busy) return;
    S.busy = 'poster'; render();
    const POSTER_ORIGIN = new URL(m.posterUrl).origin;
    const frame = h('iframe', { src: m.posterUrl + '&embed=1', title: 'Poster', 'aria-hidden': 'true', tabindex: '-1',
      style: 'position:fixed;left:-3000px;top:0;width:1240px;height:1754px;border:0;opacity:0;pointer-events:none' });
    let done = false;
    const finish = (blob, name) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      frame.remove();
      S.busy = null; render();
      if (!blob) { toast('Could not prepare the poster here. Opening the poster page.'); window.open(m.posterUrl, '_blank', 'noopener'); return; }
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: name || ('Salah-e-Waqt poster ' + m.id + '.png') });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      toast('Poster saved. Check your Downloads.');
    };
    const onMsg = (e) => {
      if (e.origin !== POSTER_ORIGIN || !e.data || e.data.type !== 'sw-poster') return;
      finish(e.data.ok ? e.data.blob : null, e.data.name);
    };
    const timer = setTimeout(() => finish(null), 45000);
    window.addEventListener('message', onMsg);
    document.body.append(frame);
  }

  function geoLine(dist) {
    if (dist === null || dist === undefined) return h('div', { class: 'geo far' }, icon(I.pin, 16), 'Location not shared with this photo');
    return h('div', { class: 'geo' + (dist > FAR ? ' far' : '') }, icon(I.pin, 16), dist + ' m from the masjid pin' + (dist > FAR ? ' (far)' : ''));
  }

  function twoPick(id, kind, cls) {
    return h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' },
      h('button', { class: 'btn ' + cls, type: 'button', disabled: !!S.busy, onclick: () => pickPhoto(id, kind, true) }, icon(I.cam, 20), 'Take photo'),
      h('button', { class: 'btn btn-line', type: 'button', disabled: !!S.busy, onclick: () => pickPhoto(id, kind, false) }, icon(I.gallery, 20), 'From gallery'));
  }

  function photoStep(m, kind, n, title, help, waiting, locked) {
    const key = m.id + '/' + kind;
    const have = kind === 'masjid' ? m.masjidPhoto : m.posterPhoto;
    const draft = S.drafts[key];
    const state = have ? 'done' : waiting ? '' : 'cur';
    const head = h('div', { class: 'row', style: 'align-items:center' },
      h('span', { class: 'stepno ' + state }, have ? icon(I.check, 16) : String(n)),
      h('div', { class: 'grow' }, h('span', { class: 'name' }, title),
        h('span', { class: 'small' }, have ? 'Uploaded ' + dateText(have.at) : waiting ? 'Opens after the masjid photo' : 'Do this now')));
    const kids = [head];
    if (waiting) {
      kids.push(h('span', { class: 'meta' }, help), h('button', { class: 'btn btn-line', type: 'button', disabled: true }, icon(I.lock), 'Upload'));
    } else if (draft) {
      kids.push(h('img', { class: 'photo', src: draft.preview, alt: title + ' preview' }),
        draft.geoNote ? h('div', { class: 'geo far' }, icon(I.pin, 16), draft.geoNote) : h('div', { class: 'geo' }, icon(I.pin, 16), 'Location saved with this photo'),
        h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:10px' },
          h('button', { class: 'btn btn-line', type: 'button', disabled: !!S.busy, onclick: () => pickPhoto(m.id, kind, draft.camera) },
            icon(draft.camera ? I.cam : I.gallery), draft.camera ? 'Retake' : 'Choose another'),
          h('button', { class: 'btn btn-gold', type: 'button', disabled: !!S.busy, onclick: () => uploadPhoto(m.id, kind) }, S.busy === key ? 'Uploading…' : 'Upload')));
    } else if (have) {
      kids.push(h('img', { class: 'photo', src: have.url, alt: title, loading: 'lazy' }), geoLine(have.distance),
        locked ? null : h('span', { class: 'small' }, 'Replace photo:'),
        locked ? null : twoPick(m.id, kind, 'btn-line'));
    } else {
      kids.push(h('span', { class: 'meta' }, help),
        S.busy === key + '/prep' ? h('button', { class: 'btn btn-gold', type: 'button', disabled: true }, 'Getting the photo…')
          : twoPick(m.id, kind, 'btn-gold'));
    }
    return h('div', { class: 'card' + (state === 'cur' ? ' cur' : '') }, kids);
  }

  function approveSheet(r) {
    const labels = ['I registered this masjid myself', 'I met the Imam, Moazzam or a committee member', 'Name and map location are correct'];
    const all = S.checks.every(Boolean);
    const close = () => { S.approving = null; render(); };
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === e.currentTarget && !S.busy) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Approve ' + r.name },
        h('span', { class: 'title' }, 'Approve ' + (r.name || 'this masjid') + '?'),
        h('span', { class: 'meta' }, 'When you approve, it goes live in the app and gets its Moazzam login and QR poster. The masjid becomes yours.'),
        r.possibleDuplicate ? h('div', { class: 'geo far' }, 'This may be a masjid we already have. Approve only if you checked it is a different masjid.')
          : h('div', { class: 'geo' }, icon(I.check, 16), 'No similar masjid found nearby'),
        labels.map((label, i) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: S.checks[i], onchange: (e) => { S.checks[i] = e.target.checked; render(); } }), label)),
        h('button', { class: 'btn btn-green', type: 'button', style: 'min-height:52px', disabled: !all || !!S.busy,
          onclick: async () => {
            S.busy = 'approve'; render();
            try {
              const out = await api('approve', { id: r.id });
              S.approving = null;
              S.welcome = { id: out.id, phone: out.phone, message: out.message, fresh: true };
              S.tab = 'poster';
              await load(true);
            } catch (e) {
              toast(e.message);
              if (/already approved/i.test(e.message)) { S.approving = null; load(true); }
            }
            S.busy = null; render();
          } }, S.busy === 'approve' ? 'Approving…' : 'Approve and create login'),
        h('button', { class: 'btn btn-text', type: 'button', disabled: !!S.busy, onclick: close }, 'Not now')));
  }

  async function openName(m) {
    if (S.busy) return;
    S.busy = 'name'; render();
    try {
      const out = await api('nameInfo', { id: m.id });
      S.editing = { id: m.id, shortName: out.shortName || '', place: out.place || '' };
    } catch (e) { toast(e.message); }
    S.busy = null; render();
  }

  // Fix the masjid's name or address. The app, search and the QR poster use the new name.
  function nameSheet(ed) {
    const close = () => { if (!S.busy) { S.editing = null; render(); } };
    const name = h('input', { id: 'nm', value: ed.shortName, maxlength: 80, autocomplete: 'off', placeholder: 'e.g. Masjid E Noor',
      oninput: (e) => { ed.shortName = e.target.value; } });
    const place = h('input', { id: 'pl', value: ed.place, maxlength: 150, autocomplete: 'off', placeholder: 'e.g. Mahendra Nagar, Nagpur, Maharashtra',
      oninput: (e) => { ed.place = e.target.value; } });
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Change name or address' },
        h('span', { class: 'title' }, 'Change name or address'),
        h('span', { class: 'meta' }, 'Write it the way it is on the masjid board. It changes in the app, in search and on the QR poster.'),
        h('div', { class: 'field' }, h('label', { for: 'nm' }, 'Masjid name (no comma)'), name),
        h('div', { class: 'field' }, h('label', { for: 'pl' }, 'Area, city, state'), place),
        ed.error ? h('p', { class: 'alert', role: 'alert' }, ed.error) : null,
        h('button', { class: 'btn btn-gold', type: 'button', style: 'min-height:52px', disabled: !!S.busy,
          onclick: async () => {
            S.busy = 'save-name'; ed.error = null; render();
            try {
              await api('rename', { id: ed.id, name: ed.shortName, place: ed.place });
              S.editing = null;
              toast('Saved. Download the poster again to get the new name.');
              await load(true);
            } catch (e) { ed.error = e.message; }
            S.busy = null; render();
          } }, S.busy === 'save-name' ? 'Saving…' : 'Save'),
        h('button', { class: 'btn btn-text', type: 'button', disabled: !!S.busy, onclick: close }, 'Cancel')));
  }

  function welcomeSheet(w) {
    const close = () => { S.welcome = null; render(); };
    return h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Welcome message' },
        w.fresh ? h('div', { class: 'geo' }, icon(I.check, 16), w.id + ' is live in the app') : null,
        h('span', { class: 'title' }, 'Send the welcome message'),
        h('div', { class: 'login-box' },
          h('span', { class: 'small' }, 'Moazzam username'),
          h('b', { class: 'big-user' }, w.id),
          h('span', { class: 'meta' }, 'Password: the same password they typed when they registered the masjid.')),
        h('span', { class: 'small' }, 'The WhatsApp message has the username, the password note and the app link.'),
        w.phone ? h('a', { class: 'btn btn-wa', href: waLink(w.phone, w.message), target: '_blank', rel: 'noopener',
          onclick: () => { api('welcome', { id: w.id, mark: true }).then(() => load(true)).catch(() => {}); } }, icon(I.wa), 'Send on WhatsApp')
          : h('span', { class: 'meta' }, 'This registration has no phone number. Share the username yourself.'),
        h('button', { class: 'btn btn-text', type: 'button', onclick: close }, 'Close')));
  }

  function fromHash() {
    const x = location.hash.replace(/^#/, '');
    S.open = x.startsWith('m/') ? decodeURIComponent(x.slice(2)) : null;
    if (S.open) S.tab = tabOf(S.open);
    else if (x === 'mine' || x === 'poster') S.tab = 'poster';
    else if (x === 'done') S.tab = 'done';
    else S.tab = 'pending';
  }
  function tabOf(id) {
    const m = S.data && S.data.masjids && S.data.masjids.find((x) => x.id === id);
    return m && m.stage === 'paid' ? 'done' : 'poster';
  }
  window.addEventListener('hashchange', () => { fromHash(); render(); });
  fromHash();
  render();
  if (S.session) load();
})();
