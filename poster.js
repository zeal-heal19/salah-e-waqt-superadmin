/* Printable poster for one masjid: poster.html?m=<masjid code>.
 * Name and area come from the public `posterInfo` call; everything is set
 * with textContent. Download saves a 2480 × 3508 PNG (A4 at 300 dpi). */
(function () {
  'use strict';

  // The QR opens get.html, which picks the right store (Android / iPhone).
  const GET = (window.APP_LINKS && window.APP_LINKS.get) || new URL('get.html', location.href).href.split('?')[0];
  const GENERIC = ['masjid', 'masjide', 'masjid-e', 'mosque', 'jama', 'jamia', 'jame', 'jumma', 'the', 'shree', 'shri',
    'hazrat', 'sunni', 'trust', 'e'];
  const $ = (id) => document.getElementById(id);
  const msg = $('msg');
  const btn = $('dl');
  let fileName = 'masjid-poster.png';
  const WEIGHTS = [400, 500, 600, 700, 800];
  let fontCss = null;

  const toDataUrl = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error('load'); return r.blob(); })
    .then((b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }));

  // Phones often drew the PNG before the font or logo had loaded
  // (text in a fallback font overlapped, the logo was missing). So the
  // fonts and logo are made part of the page itself before drawing.
  async function prepare() {
    if (!fontCss) {
      const urls = await Promise.all(WEIGHTS.map((w) => toDataUrl('fonts/poppins-' + w + '.woff2')));
      fontCss = WEIGHTS.map((w, i) => "@font-face{font-family:Poppins;font-style:normal;font-weight:" + w +
        ";src:url(" + urls[i] + ") format('woff2');}").join('');
    }
    await Promise.all(WEIGHTS.map((w) => document.fonts.load(w + ' 40px Poppins')));
    await document.fonts.ready;
    const imgs = [...document.querySelectorAll('#poster img')];
    if (imgs.some((i) => !i.src.startsWith('data:'))) {
      const logo = await toDataUrl('poster-logo.png');
      imgs.forEach((i) => { i.src = logo; });
    }
    await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  }

  function fit() {
    const scaler = $('scaler');
    const poster = $('poster');
    const s = scaler.clientWidth / 1240;
    poster.style.transform = 'scale(' + s + ')';
    scaler.style.height = Math.round(1754 * s) + 'px';
  }

  // Word people type to find the masjid: its first distinctive word.
  function searchWord(name) {
    const words = name.replace(/[,.()]/g, ' ').split(/\s+/).filter(Boolean);
    return words.find((w) => w.length > 2 && !GENERIC.includes(w.toLowerCase())) || words[0] || name;
  }

  // Long names get smaller so they stay within two lines. When the text
  // needs more room, the gaps tighten first and then the name shrinks, so
  // the store buttons always stay inside the gold border.
  function sizeName(el, text) {
    const len = text.length;
    let size = len <= 20 ? 80 : len <= 28 ? 68 : len <= 38 ? 56 : len <= 52 ? 46 : 38;
    const poster = $('poster');
    const set = () => { el.style.fontSize = size + 'px'; };
    const bad = () => el.offsetHeight > size * 1.12 * 2.5 || el.scrollWidth > el.clientWidth ||
      $('pFoot').offsetTop + $('pFoot').offsetHeight > 1754 - 56;
    poster.classList.remove('tight');
    set();
    if (bad()) poster.classList.add('tight');
    while (bad() && size > 30) { size -= 2; set(); }
  }

  function drawQr(id) {
    const qr = qrcode(0, 'M');
    qr.addData(GET + '?m=' + encodeURIComponent(id));
    qr.make();
    const n = qr.getModuleCount();
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + n + ' ' + n);
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR code to download Salah-e-Waqt');
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', '#141a33');
    svg.appendChild(path);
    $('pQr').appendChild(svg);
  }

  async function load() {
    const id = new URLSearchParams(location.search).get('m');
    if (!id) { msg.textContent = 'This link is missing the masjid code.'; if (EMBED) window.parent.postMessage({ type: 'sw-poster', ok: false }, '*'); return; }
    let info;
    try {
      const res = await fetch(window.ADMIN_CONFIG.apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'posterInfo', id }),
      });
      info = await res.json();
      if (!res.ok || !info.ok) throw new Error(info.error || 'Not found');
    } catch (e) {
      msg.textContent = 'Could not load this masjid. ' + (e.message || '');
      if (EMBED) window.parent.postMessage({ type: 'sw-poster', ok: false }, '*');
      return;
    }
    const name = info.name || id;
    const word = searchWord(name);
    $('barName').textContent = name;
    $('pName').textContent = name;
    $('pArea').textContent = info.area || '';
    $('pTyped').textContent = word;
    $('pWord').textContent = word;
    $('pResult').textContent = [name, info.area].filter(Boolean).join(', ');
    document.title = name + ' · Poster';
    fileName = 'Salah-e-Waqt poster - ' + name.replace(/[^\p{L}\p{N} ]/gu, '').trim() + '.png';
    drawQr(id);
    msg.hidden = true;
    $('stage').hidden = false;
    await Promise.all(WEIGHTS.map((w) => document.fonts.load(w + ' 40px Poppins'))).catch(() => {});
    sizeName($('pName'), name); // measured, so only once it is on the page in its own font
    fit();
    window.addEventListener('resize', fit);
    await document.fonts.ready;
    btn.disabled = false;
    if (EMBED) sendToParent();
  }

  async function makeBlob() {
    const poster = $('poster');
    const saved = poster.style.transform;
    try {
      await prepare();
      poster.style.transform = 'none';
      const opts = { width: 1240, height: 1754, fontEmbedCSS: fontCss };
      // A small first pass: iPhone Safari often leaves pictures out of the
      // first drawing, the second one has them.
      await htmlToImage.toCanvas(poster, { ...opts, pixelRatio: 0.25 });
      const blob = await htmlToImage.toBlob(poster, { ...opts, pixelRatio: 2 });
      if (!blob) throw new Error('empty');
      return blob;
    } finally {
      poster.style.transform = saved;
    }
  }

  // Opened inside another page (the team portal) with ?embed=1: draw the
  // PNG straight away and hand it to that page, which saves it.
  const EMBED = new URLSearchParams(location.search).get('embed') === '1' && window.parent !== window;
  async function sendToParent() {
    try {
      const blob = await makeBlob();
      window.parent.postMessage({ type: 'sw-poster', ok: true, blob, name: fileName }, '*');
    } catch (e) {
      window.parent.postMessage({ type: 'sw-poster', ok: false }, '*');
    }
  }

  btn.addEventListener('click', async () => {
    const label = btn.querySelector('span');
    btn.disabled = true;
    label.textContent = 'Preparing…';
    try {
      const blob = await makeBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      label.textContent = 'Downloaded';
    } catch (e) {
      label.textContent = 'Try again';
    }
    btn.disabled = false;
    setTimeout(() => { label.textContent = 'Download'; }, 2500);
  });

  load();
})();
