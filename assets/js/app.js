// كل حاجة هنا بتتفك من المشفّر بعد كلمة السر. مفيش أي محتوى شخصي في الملفات المكشوفة.
const $ = (s) => document.querySelector(s);
const el = (t, cls) => { const n = document.createElement(t); if (cls) n.className = cls; return n; };

/* ---------- أدوات ---------- */
const b64 = {
  toBytes(s) {
    const bin = atob(String(s || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
};
const AR = (n, pad = 1) => Number(n).toLocaleString('ar-EG', { useGrouping: false, minimumIntegerDigits: pad });

/* ---------- كلمة السر ---------- */
// كل الصيغ المعقولة لنفس التاريخ بترجع لنفس المفتاح
const CANONICAL = '09012008';
const ACCEPT = new Set(['09012008', '912008', '2008', '9012008', '01092008', '090108', '912008'.replace('0', '')]);
// أرقام عربي/فارسي -> أرقام إنجليزي (لو كتبتها من كيبورد عربي)
const toLatinDigits = (s) => String(s || '')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

function canonicalPassword(input) {
  const digits = toLatinDigits(input).replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits === CANONICAL) return CANONICAL;
  if (ACCEPT.has(digits)) return CANONICAL;
  // 9-1-2008 بأي ترتيب فاصل
  if (/^(9|09)[-/.]?(1|01)[-/.]?2008$/.test(String(input).trim())) return CANONICAL;
  return null;
}

let META = null;
async function loadMeta() {
  const res = await fetch('data/meta.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('meta');
  META = await res.json();
}

async function deriveKey(password) {
  const raw = new TextEncoder().encode(password);
  const base = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64.toBytes(META.salt), iterations: META.iter, hash: META.hash || 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
  );
}

async function decryptBuffer(key, ivB64, buf) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.toBytes(ivB64) }, key, buf);
}

async function openWith(password) {
  const key = await deriveKey(password);
  // اختبار سريع: توكن صغير مشفّر بنفس المفتاح
  try {
    const ct = b64.toBytes(META.check.ct);
    await decryptBuffer(key, META.check.iv, ct);
  } catch (e) { return null; }
  const res = await fetch('data/m.bin', { cache: 'no-store' });
  const man = JSON.parse(new TextDecoder().decode(await decryptBuffer(key, META.manifestIv, await res.arrayBuffer())));
  return { key, man };
}

/* ---------- فك الصور والأغنية ---------- */
async function assetURL(key, item) {
  const res = await fetch('data/' + item.file, { cache: 'force-cache' });
  const buf = await res.arrayBuffer();
  const plain = await decryptBuffer(key, item.iv, buf);
  return URL.createObjectURL(new Blob([plain], { type: item.type || 'application/octet-stream' }));
}

/* ---------- العداد ---------- */
let sinceMs = 0, ticking = false;
function startCounter(sinceISO) {
  const t0 = new Date(sinceISO).getTime();
  sinceMs = Number.isFinite(t0) ? t0 : Date.now();
  if (ticking) return;
  ticking = true;
  const D = $('#cD'), H = $('#cH'), M = $('#cM'), S = $('#cS'), MS = $('#cMs');
  let last = {};
  const tick = () => {
    const diff = Math.max(0, Date.now() - sinceMs);
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor(diff / 3600000) % 24;
    const mins = Math.floor(diff / 60000) % 60;
    const secs = Math.floor(diff / 1000) % 60;
    const ms = Math.floor(diff % 1000);
    if (last.d !== days) { D.textContent = AR(days); last.d = days; }
    if (last.h !== hours) { H.textContent = AR(hours, 2); last.h = hours; }
    if (last.m !== mins) { M.textContent = AR(mins, 2); last.m = mins; }
    if (last.s !== secs) { S.textContent = AR(secs, 2); last.s = secs; }
    MS.textContent = AR(ms, 3);
    requestAnimationFrame(tick);
  };
  tick();
}

/* ---------- الرسم ---------- */
function reveal(node) {
  if (!node) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .16 });
  io.observe(node);
}

function renderApp(man) {
  $('#kicker').textContent = man.kicker || '';
  $('#heroTitle').textContent = man.title || '';
  $('#galleryTitle').textContent = man.galleryTitle || 'لحظات';
  $('#footNote').textContent = man.footNote || '';
  document.title = man.pageTitle || '.';
  startCounter(man.since);

  const gallery = $('#gallery');
  (man.photos || []).forEach((p, i) => {
    const fig = el('figure', 'card' + (p.wide ? ' wide' : ''));
    fig.style.setProperty('--tilt', ((i % 2 ? 1 : -1) * (0.6 + (i % 3) * 0.35)).toFixed(2) + 'deg');
    fig.style.transitionDelay = (i % 4) * 60 + 'ms';
    const cap = p.caption ? el('figcaption') : null;
    if (cap) cap.textContent = p.caption;
    gallery.appendChild(fig);
    reveal(fig);
    assetURL(state.key, p).then((url) => {
      const img = el('img');
      img.src = url;
      img.alt = p.caption || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      if (cap) fig.insertBefore(img, cap); else fig.appendChild(img);
      requestAnimationFrame(() => fig.classList.add('in'));
    }).catch(() => { fig.remove(); });
  });

  const letter = $('#letter');
  (man.letter || []).forEach((line, i) => {
    const p = el('p');
    if (i === (man.letter.length - 1)) p.className = 'sign';
    p.textContent = line;
    letter.appendChild(p);
  });
  reveal(letter);
  reveal($('.gallery-wrap'));

  if (man.audio) setupAudio(man.audio);
}

/* ---------- الأغنية ---------- */
async function setupAudio(track) {
  const btn = $('#musicBtn');
  const audio = $('#song');
  btn.hidden = false;
  try {
    const url = await assetURL(state.key, track);
    audio.src = url;
    audio.volume = 0.75;
    const play = () => audio.play().then(() => btn.classList.add('playing')).catch(() => btn.classList.remove('playing'));
    btn.onclick = () => { if (audio.paused) play(); else { audio.pause(); btn.classList.remove('playing'); } };
    // بنحاول نشغل الأغنية على طول بعد ما الموقع يفتح
    await play();
  } catch (e) {
    btn.hidden = true;
  }
}

/* ---------- خلفية متحركة ---------- */
function startBg() {
  const cv = $('#bg');
  const ctx = cv.getContext('2d');
  let w = 0, h = 0, dpr = 1, dots = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = cv.width = Math.floor(innerWidth * dpr);
    h = cv.height = Math.floor(innerHeight * dpr);
    const n = innerWidth < 520 ? 16 : 26;
    dots = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: (0.6 + Math.random() * 2.2) * dpr,
      vy: (0.06 + Math.random() * 0.22) * dpr,
      vx: (Math.random() - .5) * 0.12 * dpr,
      a: 0.10 + Math.random() * 0.35,
      hue: Math.random() > .5 ? '255,111,145' : '233,197,138'
    }));
  };
  resize();
  addEventListener('resize', resize, { passive: true });
  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.y -= d.vy; d.x += d.vx;
      if (d.y < -10) { d.y = h + 10; d.x = Math.random() * w; }
      if (d.x < -10) d.x = w + 10; if (d.x > w + 10) d.x = -10;
      ctx.beginPath();
      ctx.fillStyle = 'rgba(' + d.hue + ',' + d.a + ')';
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!reduce) requestAnimationFrame(draw);
  };
  draw();
}

/* ---------- التشغيل ---------- */
const state = { key: null };

async function unlock(password) {
  const out = await openWith(password);
  if (!out) return false;
  state.key = out.key;
  const lock = $('#lock');
  lock.classList.add('gone');
  const app = $('#app');
  app.hidden = false;
  renderApp(out.man);
  requestAnimationFrame(() => app.classList.add('in'));
  setTimeout(() => { lock.style.display = 'none'; }, 750);
  return true;
}

async function boot() {
  startBg();
  try { await loadMeta(); } catch (e) {
    $('#lockSub') && 0;
    $('#err').hidden = false;
    $('#err').textContent = 'الملف لسه مش جاهز';
    $('#go').disabled = true;
    return;
  }
  const form = $('#lockForm');
  const pw = $('#pw');
  const err = $('#err');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const canon = canonicalPassword(pw.value);
    if (!canon) { fail(); return; }
    const btn = $('#go');
    btn.disabled = true; btn.textContent = 'بيفتح...';
    try {
      const ok = await unlock(canon);
      if (!ok) { fail(); }
    } catch (e2) { fail(); }
    btn.disabled = false; btn.textContent = 'افتح';
  });
  function fail() {
    const card = document.querySelector('.lock-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
    err.hidden = false;
    pw.select();
  }
  pw.focus();
}

boot();
