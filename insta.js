/* Instagram post for one masjid: insta.html?m=<masjid code>.
 * Four 1080 × 1350 slides (the approved design) filled from the public
 * `posterInfo` call with textContent. Download saves 4 JPEGs; on phones
 * Share hands them to Instagram. The caption is copied to paste there. */
(function () {
  'use strict';

  const GENERIC = ['masjid', 'masjide', 'masjid-e', 'mosque', 'jama', 'jamia', 'jame', 'jumma', 'the', 'shree', 'shri',
    'hazrat', 'sunni', 'trust', 'e'];
  const WEIGHTS = [400, 500, 600, 700, 800];
  const $ = (id) => document.getElementById(id);
  const slides = () => [...document.querySelectorAll('.slide')];
  let fontCss = null;
  let base = 'masjid';
  let caption = '';

  const toDataUrl = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error('load'); return r.blob(); })
    .then((b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }));

  function searchWord(name) {
    const words = name.replace(/[,.()]/g, ' ').split(/\s+/).filter(Boolean);
    return words.find((w) => w.length > 2 && !GENERIC.includes(w.toLowerCase())) || words[0] || name;
  }

  // "17:30" -> "5:30 PM", like the app.
  function time12(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
    if (!m) return '--:--';
    const hh = +m[1];
    return ((hh % 12) || 12) + ':' + m[2] + ' ' + (hh < 12 ? 'AM' : 'PM');
  }

  const tag = (s) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

  function makeCaption(name, area, word) {
    const parts = area.split(',').map((x) => x.trim()).filter(Boolean);
    const tags = ['SalahEWaqt', parts.length ? parts[parts.length - 1] : '', parts.length > 1 ? parts[0] : '', name,
      'Namaz', 'AzanTimes', 'JamatTime', 'Masjid']
      .map(tag).filter((t, i, a) => t.length > 1 && a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
    return '🕌 ' + [name, area].filter(Boolean).join(', ') + ' is now on Salah-e-Waqt!\n\n' +
      'Azan and Jamat times come straight from the masjid, so they are always right. Get the Azan on your phone for every namaz, and Sehri and Iftar times in Ramadan.\n\n' +
      '📲 Download Salah-e-Waqt: link in bio. Search "' + word + '" in the app and follow your masjid.\n\n' +
      '👉 Swipe to see how it works.\n\n' + tags.map((t) => '#' + t).join(' ');
  }

  // Long names get smaller so they stay within two lines.
  function sizeNames(name) {
    const n = name.length;
    document.querySelectorAll('.nm1').forEach((el) => { el.style.fontSize = (n <= 14 ? 104 : n <= 20 ? 88 : n <= 28 ? 72 : n <= 40 ? 60 : 50) + 'px'; });
    document.querySelectorAll('.nm2').forEach((el) => { el.style.fontSize = (n <= 16 ? 66 : n <= 24 ? 56 : n <= 34 ? 46 : 40) + 'px'; });
  }

  function fit() {
    document.querySelectorAll('.scaler').forEach((sc) => {
      const s = sc.clientWidth / 1080;
      sc.firstElementChild.style.transform = 'scale(' + s + ')';
    });
  }

  async function prepare() {
    if (!fontCss) {
      const urls = await Promise.all(WEIGHTS.map((w) => toDataUrl('fonts/poppins-' + w + '.woff2')));
      fontCss = WEIGHTS.map((w, i) => "@font-face{font-family:Poppins;font-style:normal;font-weight:" + w +
        ";src:url(" + urls[i] + ") format('woff2');}").join('');
    }
    await Promise.all(WEIGHTS.map((w) => document.fonts.load(w + ' 40px Poppins')));
    await document.fonts.ready;
    const imgs = [...document.querySelectorAll('.slide img')];
    if (imgs.some((i) => !i.src.startsWith('data:'))) {
      const logo = await toDataUrl('poster-logo.png');
      imgs.forEach((i) => { i.src = logo; });
    }
    await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  }

  // One JPEG per slide, drawn at full size.
  async function makeFiles() {
    await prepare();
    const out = [];
    for (const [i, el] of slides().entries()) {
      const saved = el.style.transform;
      el.style.transform = 'none';
      try {
        const opts = { width: 1080, height: 1350, fontEmbedCSS: fontCss, backgroundColor: '#141a33', quality: 0.92 };
        // iPhone Safari often leaves pictures out of the first drawing.
        await htmlToImage.toCanvas(el, { ...opts, pixelRatio: 0.2 });
        const canvas = await htmlToImage.toCanvas(el, { ...opts, pixelRatio: 1 });
        const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
        if (!blob) throw new Error('empty');
        out.push(new File([blob], base + ' - ' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
      } finally {
        el.style.transform = saved;
      }
    }
    return out;
  }

  async function copyCaption() {
    try { await navigator.clipboard.writeText(caption); return true; } catch (e) {
      const t = document.createElement('textarea');
      t.value = caption; document.body.appendChild(t); t.select();
      const ok = document.execCommand('copy'); t.remove(); return ok;
    }
  }

  function busy(btn, text, fn) {
    return async () => {
      const label = btn.querySelector('span');
      const before = label.textContent;
      document.querySelectorAll('.dl').forEach((b) => { b.disabled = true; });
      label.textContent = text;
      let done = 'Try again';
      try { done = await fn(); } catch (e) { if (e && e.name === 'AbortError') done = before; }
      document.querySelectorAll('.dl').forEach((b) => { b.disabled = false; });
      label.textContent = done;
      setTimeout(() => { label.textContent = before; }, 2500);
    };
  }

  async function load() {
    const id = new URLSearchParams(location.search).get('m');
    if (!id) { $('msg').textContent = 'This link is missing the masjid code.'; return; }
    let info;
    try {
      const res = await fetch(window.ADMIN_CONFIG.apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'posterInfo', id }),
      });
      info = await res.json();
      if (!res.ok || !info.ok) throw new Error(info.error || 'Not found');
    } catch (e) {
      $('msg').textContent = 'Could not load this masjid. ' + (e.message || '');
      return;
    }
    const name = info.name || id;
    const area = info.area || '';
    const word = searchWord(name);
    const vals = { name, area, word };
    document.querySelectorAll('[data-f]').forEach((el) => { el.textContent = vals[el.dataset.f] || ''; });
    const t = info.timings || {};
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = time12(t[el.dataset.t]); });
    sizeNames(name);
    caption = makeCaption(name, area, word);
    $('caption').textContent = caption;
    $('barName').textContent = name;
    document.title = name + ' · Instagram post';
    base = 'Salah-e-Waqt - ' + name.replace(/[^\p{L}\p{N} ]/gu, '').trim();
    $('msg').hidden = true;
    $('stage').hidden = false;
    fit();
    window.addEventListener('resize', fit);
    await document.fonts.ready;

    const share = $('share');
    const probe = new File([new Blob(['x'], { type: 'image/jpeg' })], 'x.jpg', { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [probe] }) && matchMedia('(pointer: coarse)').matches) share.hidden = false;
    share.addEventListener('click', busy(share, 'Preparing…', async () => {
      await copyCaption();
      const files = await makeFiles();
      await navigator.share({ files });
      return 'Caption copied, paste it';
    }));
    $('dl').addEventListener('click', busy($('dl'), 'Preparing…', async () => {
      const files = await makeFiles();
      for (const f of files) {
        const url = URL.createObjectURL(f);
        const a = document.createElement('a');
        a.href = url; a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        await new Promise((r) => setTimeout(r, 400));
      }
      return 'Downloaded';
    }));
    $('copy').addEventListener('click', busy($('copy'), 'Copying…', async () => ((await copyCaption()) ? 'Copied' : 'Try again')));
    document.querySelectorAll('.dl').forEach((b) => { b.disabled = false; });
  }

  load();
})();
