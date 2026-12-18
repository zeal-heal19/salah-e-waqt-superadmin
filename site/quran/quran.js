(() => {
  const SURAHS = { kahf: { n: 18, en: "Surah Al-Kahf", ar: "سُوْرَةُ الْكَهْفِ" } };
  const slug = location.pathname.split("/").filter(Boolean)[1] || "kahf";
  const S = SURAHS[slug] || SURAHS.kahf;
  const BISM = "بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ";
  const $ = id => document.getElementById(id), stage = $("stage"), KEY = "quran-" + S.n;
  const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let data, flip, cur = +store.get(KEY, 0) || 0, size = "", wide = false, scale = 0, sound = store.get("quran-sound", "1") === "1";

  const el = (c, t) => { const e = document.createElement("div"); e.className = c; if (t != null) e.textContent = t; return e; };
  function leaf(inner, cls = "") { const l = el("leaf " + cls), f = el("face"); f.append(...inner); l.append(f); return l; }
  function cover() {
    const b = el(""), h = document.createElement("h1"), p = document.createElement("p"); h.textContent = S.en;
    p.textContent = data.ayahs + " ayahs · " + data.pages.length + " pages. Swipe right to turn the page, like a real Quran.";
    const c = document.createElement("p"); c.className = "credit";
    c.textContent = "Quran text, page layout and audio: Quran Foundation (Quran.com). Recitation: Mishary Rashid Alafasy. Font: AlQuran IndoPak by QuranWBW.";
    b.append(el("ar", S.ar), h, p, c); return leaf([b, el("frame")], "cover");
  }
  function page(p, i) {
    const ph = el("ph"), lines = el("lines"); ph.append(el("", S.en), el("", "Page " + (i + 1)));
    if (i === 0) { const h = el("head", S.ar), b = el("ln mid", BISM); b.style.gridRow = 2; lines.append(h, b); }
    for (const [no, ws] of p.lines) {
      const r = el("ln"); r.style.gridRow = no;
      if (ws.fit > 1) r.style.fontSize = `calc(var(--fs) / ${ws.fit.toFixed(4)})`;
      // only the surah's closing line stays centred; every other line fills the width, as in print
      if (p === data.pages[data.pages.length - 1] && no === p.lines[p.lines.length - 1][0] && ws.fit < .8) r.classList.add("mid");
      for (const [a, t] of ws) { const s = document.createElement("span"); s.className = "w"; s.dataset.a = a; s.textContent = t; r.append(s); }
      lines.append(r);
    }
    return leaf([el("frame"), ph, lines]);
  }
  // Letter size comes from a normal full line; the few longer lines are set slightly smaller, so none is ever cut.
  function measure() {
    const m = $("measure"), GAP = 16, all = data.pages.flatMap(p => p.lines.map(l => l[1])); // at 100px letters
    const rows = all.map(ws => { const r = el("mr"); for (const w of ws) { const x = document.createElement("span"); x.textContent = w[1]; r.append(x); } m.append(r); return r; });
    all.forEach((ws, i) => ws.px = [...rows[i].children].reduce((t, x) => t + x.getBoundingClientRect().width, 0) + GAP * (ws.length - 1));
    const full = all.map(w => w.px).sort((a, b) => a - b)[Math.floor(all.length * .85)];
    all.forEach(ws => ws.fit = ws.px / full); m.textContent = ""; return 100 / full * .97;
  }
  function build() {
    const W = stage.clientWidth, H = stage.clientHeight; wide = W > H * 1.15 && W >= 700;
    let h = H - 8, w = Math.min(wide ? W / 2 - 12 : W - 10, h * .72); h = Math.min(h, w * 2.05);
    w = Math.floor(w); h = Math.floor(h); size = W + "x" + H;
    if (flip) flip.destroy(); stage.textContent = "";
    const book = el(wide ? "book two" : "book"); book.style.cssText = `width:${wide ? w * 2 : w}px;height:${h}px;--fs:${Math.min((w - (wide ? 56 : 42)) * scale, (h - 50) / 15 * .62)}px`;
    const inner = el(""); book.append(inner); stage.append(book);
    flip = new St.PageFlip(inner, { width: w, height: h, size: "fixed", usePortrait: !wide, showCover: false, useMouseEvents: false, drawShadow: true, maxShadowOpacity: .45, flippingTime: 750, mobileScrollSupport: false, startPage: cur });
    const leaves = [cover(), ...data.pages.map(page)]; leaves.forEach((l, i) => l.classList.add(i % 2 ? "lt" : "rt")); // side of the fold
    flip.loadFromHTML(leaves);
    flip.on("flip", e => { cur = e.data; store.set(KEY, cur); status(); mark(); });
    status(); mark();
  }
  const total = () => data.pages.length + 1, step = () => wide ? 2 : 1;
  function status() {
    const a = cur === 0 && !wide ? "Cover" : (wide ? (cur ? `Pages ${cur}–${Math.min(cur + 1, total() - 1)}` : "Page 1") : "Page " + cur);
    $("where").textContent = a + (a === "Cover" ? "" : " of " + (total() - 1));
    $("next").disabled = cur + step() >= total(); $("prev").disabled = cur <= 0;
  }
  function turn(d) {
    if (flip.getState() !== "read" || (d > 0 ? $("next") : $("prev")).disabled) return;
    rustle(); d > 0 ? flip.flipNext("bottom") : flip.flipPrev("bottom");
  }
  // Paper sound made in the browser: soft filtered noise, nothing to download. It is made once as a small WAV clip and played
  // by an <audio> element: opening an AudioContext on the first turn froze the page long enough to skip the animation.
  const paper = (() => {
    const R = 22050, T = .55, n = R * T | 0, v = new DataView(new ArrayBuffer(44 + n * 2)), str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, R, true); v.setUint32(28, R * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, x = (Math.random() * 2 - 1) * (Math.sin(Math.PI * t) ** 2 * .5 + (Math.random() < .004 ? .9 : 0) * (1 - t) + Math.exp(-(((t - .85) / .05) ** 2)) * .6);
      const w = 2 * Math.PI * (1500 + 2300 * t) / R, al = Math.sin(w) / 1.2, y = (al * (x - x2) + 2 * Math.cos(w) * y1 - (1 - al) * y2) / (1 + al); // band-pass, 1.5 to 3.8 kHz
      x2 = x1; x1 = x; y2 = y1; y1 = y; v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, y * .35)) * 32767, true);
    }
    const a = new Audio(URL.createObjectURL(new Blob([v.buffer], { type: "audio/wav" }))); a.preload = "auto"; return a;
  })();
  function rustle() { if (!sound || !au.paused) return; try { paper.currentTime = 0; paper.play().catch(() => {}); } catch {} } // silent while the Quran is being recited
  // Recitation, ayah by ayah
  const au = new Audio(), pre = new Audio(); let ay = 0; pre.preload = "auto";
  const src = a => `https://verses.quran.com/Alafasy/mp3/${String(S.n).padStart(3, "0")}${String(a).padStart(3, "0")}.mp3`;
  const pageOf = a => 1 + data.pages.findIndex(p => p.lines.some(([, ws]) => ws.some(w => w[0] === a)));
  const visible = p => wide ? p === cur || p === cur + 1 : p === cur;
  function goTo(p) { const t = wide ? p - p % 2 : p; if (visible(p)) return; if (Math.abs(t - cur) === step()) { turn(t > cur ? 1 : -1); } else { flip.turnToPage(t); cur = t; store.set(KEY, cur); status(); mark(); } }
  function mark() { document.querySelectorAll(".w.hl").forEach(w => w.classList.remove("hl")); if (ay) document.querySelectorAll(`.w[data-a="${ay}"]`).forEach(w => w.classList.add("hl")); }
  function label(on, t) { $("play").classList.toggle("on", on); $("play").lastElementChild.textContent = t || (on ? "Ayah " + ay : ay ? "Continue" : "Listen"); }
  function recite(a) { $("from").hidden = true; if (a > data.ayahs) { ay = 0; mark(); return label(false); } ay = a; goTo(pageOf(a)); mark(); au.src = src(a); au.play().catch(() => label(false, "Try again")); if (a < data.ayahs) pre.src = src(a + 1); }
  au.onended = () => recite(ay + 1); au.onplaying = () => label(true); au.onpause = () => { if (!au.ended) label(false); }; au.onerror = () => label(false, "No internet");
  $("play").onclick = () => { $("from").hidden = true; if (!au.paused) return au.pause(); if (ay && !au.error) return void au.play().catch(() => label(false, "Try again")); const p = data.pages[Math.max(cur, 1) - 1]; recite(ay || (cur <= 1 ? 1 : p.lines[0][1][0][0])); };
  let pick = 0, hide; $("from").onclick = () => { $("from").hidden = true; recite(pick); };

  let sx = 0, sy = 0, id = null;
  stage.addEventListener("pointerdown", e => { if (!e.isPrimary) { id = null; return; } id = e.pointerId; sx = e.clientX; sy = e.clientY; });
  stage.addEventListener("pointerup", e => {
    if (e.pointerId !== id) return; id = null; const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) return turn(dx > 0 ? 1 : -1);
    if (Math.hypot(dx, dy) > 12) return;
    const r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    if (cur === 0 && !wide || x < .14) return turn(1); if (x > .86) return turn(-1);
    const w = e.target.closest(".w"); clearTimeout(hide); if (!w) { $("from").hidden = true; return; }
    pick = +w.dataset.a; $("from").textContent = "▶ Listen from ayah " + pick; $("from").hidden = false; hide = setTimeout(() => $("from").hidden = true, 5000);
  });
  stage.addEventListener("pointercancel", () => id = null);
  $("next").onclick = () => turn(1); $("prev").onclick = () => turn(-1);
  addEventListener("keydown", e => { if (e.key === "ArrowLeft") turn(1); if (e.key === "ArrowRight") turn(-1); });

  const I = { on: '<svg viewBox="0 0 24 24"><path d="M4 9.500V14.500H7.500L12 18.500V5.500L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 9.500V14.500H7.500L12 18.500V5.500L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5"/></svg>', moon: '<svg viewBox="0 0 24 24"><path d="M19.500 14.500A8 8 0 1 1 9.500 4.500a6.500 6.500 0 0 0 10 10Z"/></svg>' };
  function ui() { $("snd").innerHTML = sound ? I.on : I.off; $("snd").setAttribute("aria-pressed", sound); const d = store.get("quran-night", "0") === "1"; document.documentElement.classList.toggle("dark", d); $("night").innerHTML = I.moon; $("night").setAttribute("aria-pressed", d); }
  $("snd").onclick = () => { sound = !sound; store.set("quran-sound", sound ? "1" : "0"); ui(); if (sound) rustle(); };
  $("night").onclick = () => { store.set("quran-night", store.get("quran-night", "0") === "1" ? "0" : "1"); ui(); };
  ui(); $("title").textContent = S.en; document.title = S.en + " | Salah-e-Waqt";

  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (data && size !== stage.clientWidth + "x" + stage.clientHeight) build(); }, 250); });
  (async () => {
    try {
      const [r, f] = await Promise.all([fetch(`/quran/data/${S.n}.json`), document.fonts.load("40px IndoPak", "بسم")]);
      if (!r.ok || !f.length) throw 0; data = await r.json(); cur = Math.min(Math.max(cur, 0), data.pages.length);
      scale = measure(); build();
    } catch { stage.innerHTML = '<p id="msg">Could not open the book. Please check your internet and reload.</p>'; }
  })();
  window.__q = { get cur() { return cur; }, get wide() { return wide; }, get ay() { return ay; }, recite, state: () => flip.getState(), get flip() { return flip; } };
})();
