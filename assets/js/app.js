// كل حاجة شخصية هنا بتتفك من المشفّر بعد كلمة السر. الملفات المكشوفة فيها القفل والكود بس.
const $ = (s) => document.querySelector(s);
const make = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const AR = (n, pad = 1) => Number(n).toLocaleString('ar-EG', { useGrouping: false, minimumIntegerDigits: pad });
const b64ToBytes = (s) => { const bin = atob(String(s || '')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

/* ---------- كلمة السر ---------- */
const CANONICAL = '09012008';
const ACCEPT = new Set(['09012008', '912008', '2008', '9012008', '01092008', '090108']);
const toLatinDigits = (s) => String(s || '')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

function canonicalPassword(input) {
  const raw = toLatinDigits(input);
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits === CANONICAL || ACCEPT.has(digits)) return CANONICAL;
  if (/^(9|09)[-/.](1|01)[-/.](2008)$/.test(raw.trim())) return CANONICAL;
  return null;
}

/* ---------- التشفير ---------- */
let META = null;
async function loadMeta() {
  const res = await fetch('data/meta.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('meta');
  META = await res.json();
}
async function deriveKey(password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64ToBytes(META.salt), iterations: META.iter, hash: META.hash || 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
  );
}
const dec = (key, ivB64, buf) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(ivB64) }, key, buf);

const state = { key: null, man: null, photoURLs: [], audioURL: null };

async function openWith(password) {
  const key = await deriveKey(password);
  try { await dec(key, META.check.iv, b64ToBytes(META.check.ct)); } catch (e) { return null; }
  const res = await fetch('data/m.bin', { cache: 'no-store' });
  const man = JSON.parse(new TextDecoder().decode(await dec(key, META.manifestIv, await res.arrayBuffer())));
  return { key, man };
}
async function assetURL(item, reload, forceType) {
  const res = await fetch('data/' + item.file, reload ? { cache: 'reload' } : undefined);
  if (!res.ok) throw new Error('asset ' + res.status);
  const plain = await dec(state.key, item.iv, await res.arrayBuffer());
  // النوع بنحدده بنفسنا: WebKit بيرفض يشغّل blob نوعه application/octet-stream
  const type = forceType || item.type || 'application/octet-stream';
  return URL.createObjectURL(new Blob([plain], { type }));
}
// لو الملف جاي من كاش قديم مش متفك، بنعيد التحميل من الشبكة مرة واحدة
async function assetURLSafe(item, forceType) {
  try { return await assetURL(item, false, forceType); }
  catch (e) { return await assetURL(item, true, forceType); }
}

/* ---------- العداد ---------- */
let counterRAF = 0;
function startCounter(sinceISO) {
  const t0 = new Date(sinceISO).getTime();
  const D = $('#cD'), H = $('#cH'), M = $('#cM'), S = $('#cS'), MS = $('#cMs');
  const since = Number.isFinite(t0) ? t0 : Date.now();
  let last = {};
  const tick = () => {
    const d = Math.max(0, Date.now() - since);
    const days = Math.floor(d / 86400000), hrs = Math.floor(d / 3600000) % 24;
    const min = Math.floor(d / 60000) % 60, sec = Math.floor(d / 1000) % 60, ms = Math.floor(d % 1000);
    if (last.d !== days) { D.textContent = AR(days); last.d = days; }
    if (last.h !== hrs) { H.textContent = AR(hrs, 2); last.h = hrs; }
    if (last.m !== min) { M.textContent = AR(min, 2); last.m = min; }
    if (last.s !== sec) { S.textContent = AR(sec, 2); last.s = sec; }
    MS.textContent = AR(ms, 3);
    counterRAF = requestAnimationFrame(tick);
  };
  tick();
}

/* ---------- الشاشات ---------- */
let screens = [], cur = 0;
function addScreen(node) { screens.push(node); $('#screens').appendChild(node); return node; }

function buildStory(man) {
  // ١) العداد
  const s1 = make('section', 'screen');
  s1.innerHTML = `<div class="card-soft">
      <h1 class="counter-title">${titleHTML(man)}</h1>
      ${man.name ? `<p class="name-ar">${escapeHTML(man.name)}</p>` : ''}
      <div class="grid4">
        <div class="cell"><b id="cD">٠</b><i>يوم</i></div>
        <div class="cell"><b id="cH">٠٠</b><i>ساعة</i></div>
        <div class="cell"><b id="cM">٠٠</b><i>دقيقة</i></div>
        <div class="cell"><b id="cS">٠٠</b><i>ثانية</i></div>
      </div>
      <div class="msrow">و<b id="cMs">٠٠٠</b> جزء من الثانية</div>
      ${man.moment ? `<div class="moment">${escapeHTML(man.moment)}</div>` : ''}
      ${(man.stats || []).length ? `<div class="stats">${man.stats.map((s) => `<span class="stat"><span class="stat-k">${escapeHTML(s.label)}:</span> <span class="stat-v">${escapeHTML(s.value)}</span></span>`).join('')}</div>` : ''}
    </div>`;
  addScreen(s1);

  // ٢) رسايل
  (man.messages || []).forEach((m) => {
    const text = typeof m === 'string' ? m : m.text;
    const emoji = typeof m === 'string' ? '' : (m.emoji || '');
    const s = make('section', 'screen');
    s.innerHTML = `<div class="card-soft">${emoji ? `<span class="emoji">${emoji}</span>` : ''}<p class="msg">${escapeHTML(text || '')}</p></div>`;
    addScreen(s);
  });

  // ٢ب) رسالة صوتية
  (man.voices || []).forEach((v) => addScreen(voiceScreen(v)));

  // ٣) صور: كارت فيه جملة، ولما الصورة تجهز وتتقرا الجملة تبان
  (man.photos || []).forEach((p) => {
    const items = photoItems(p);
    const duo = items.length > 1;
    const s = make('section', 'screen');
    const bubble = p.bubble ? `<div class="bubble">${escapeHTML(p.bubble)}</div>` : '';
    const date = p.date ? `<div class="datepill"><span class="dot"></span>${escapeHTML(p.date)}</div>` : '';
    const cards = items.map((it) => {
      const ar = it.w && it.h ? (it.w / it.h).toFixed(4) : 0.75;
      const bg = it.lqip ? `background-image:url('${it.lqip}')` : '';
      return `<div class="photo-card"><div class="ph" style="--ar:${ar};${bg}"></div></div>`;
    }).join('');
    s.innerHTML = `<div class="photo-screen${duo ? ' duo' : ''}">
        ${bubble}
        ${date}
        ${cards}
        ${p.caption ? `<p class="caption below">${escapeHTML(p.caption)}</p>` : ''}
      </div>`;
    addScreen(s);
    setupPhotoScreen(s, p, items);
  });

  state.photosDone = Promise.allSettled(screens.filter((x) => x.__loaded).map((x) => x.__loaded));

  // ٤) الختام: كل فقرة على شاشتها، وكل واحدة بتوصل لوحدها
  const paras = (man.closing || []).filter((t) => String(t || '').trim());
  paras.forEach((t, k) => {
    const last = k === paras.length - 1;
    const s = make('section', 'screen letter');
    s.innerHTML = `<div class="card-soft letter-card">
        <p class="msg letter-p">${escapeHTML(t)}</p>
        ${last && man.closingSign ? `<div class="signature">${escapeHTML(man.closingSign)}</div>` : ''}
        ${last ? `<div style="margin-top:18px"><button class="pill" id="memoriesBtn" type="button">${escapeHTML(man.memoriesLabel || 'memories')}</button></div>` : ''}
      </div>`;
    addScreen(s);
  });

  $('#memoriesBtn').onclick = () => {
    const firstPhoto = 1 + (man.messages || []).length;
    show(Math.min(firstPhoto, screens.length - 1));
  };

}

// كارت الصورة: بلور خفيف + جملة، وبعد ما الصورة تتفك وتتقرا الجملة تبان الصورة ويظهر زر التالي
function setupPhotoScreen(s, p, items) {
  const cards = [...s.querySelectorAll('.photo-card')];
  const loadedList = [];
  const gates = cards.map((card, k) => {
    const it = items[k] || {};
    let loaded = false, shown = false, resolveGate;
    const gate = new Promise((res) => { resolveGate = res; });
    const reveal = () => {
      if (shown || !loaded) return;
      shown = true;
      card.classList.add('revealed');
      resolveGate();
    };
    const loadedP = (async () => {
      try {
        const url = await assetURLSafe(it, 'image/jpeg');
        state.photoURLs.push(url);
        const img = make('img');
        img.alt = p.caption || '';
        img.src = url;
        card.appendChild(img);
        await new Promise((res) => {
          if (img.complete && img.naturalWidth) return res();
          img.onload = res; img.onerror = res;
          setTimeout(res, 8000);
        });
        if (!img.naturalWidth) throw new Error('img');
        loaded = true;
        reveal();
      } catch (e) {
        loaded = true; shown = true;
        card.classList.add('failed');
        console.warn('photo failed', it && it.file, e && e.message);
        resolveGate();
      }
    })();
    loadedList.push(loadedP);
    return gate;
  });
  s.__gate = Promise.all(gates);
  s.__loaded = Promise.allSettled(loadedList);
}

function titleHTML(man) {
  const t = String(man.title || '');
  const d = String(man.titleDate || '');
  const safe = escapeHTML(t);
  if (!d || !t.includes(d)) return safe;
  return safe.replace(escapeHTML(d), `<span class="title-date">${escapeHTML(d)}</span>`);
}

function photoItems(p) {
  if (Array.isArray(p.items) && p.items.length) return p.items;
  if (p.file) return [{ file: p.file, iv: p.iv, type: p.type }];
  return [];
}

function escapeHTML(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function show(i) {
  if (i < 0 || i >= screens.length) return;
  screens.forEach((s, k) => {
    s.classList.toggle('active', k === i);
    s.classList.toggle('out', k < i);
  });
  cur = i;
  const s = screens[i];
  const nextBtn = $('#nextBtn');
  nextBtn.innerHTML = 'التالي <span class="arw">←</span>';
  if (i === screens.length - 1) { nextBtn.classList.add('hide'); return; }
  if (s.__startCards) s.__startCards();
  if (s.__gate) {
    nextBtn.classList.add('hide');
    s.__gate.then(() => { if (cur === i) nextBtn.classList.remove('hide'); });
  } else {
    nextBtn.classList.remove('hide');
  }
}

/* ---------- الأغنية ---------- */
let songPause = () => {};    // إيقاف الأغنية من أي مكان
let pauseVoice = () => {};   // إيقاف الرسالة الصوتية من أي مكان

function setCover(url) {
  const c = $('#cover');
  if (!c || !url) return;
  c.innerHTML = '';
  const img = make('img');
  img.src = url; img.alt = '';
  c.appendChild(img);
}
function fmt(t) {
  if (!Number.isFinite(t)) return '0:00';
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ':' + String(s).padStart(2, '0');
}
function loadScript(src) {
  return new Promise((res, rej) => {
    const el = document.createElement('script');
    el.src = src; el.async = true;
    el.onload = res; el.onerror = rej;
    document.head.appendChild(el);
  });
}

async function setupAudio(man) {
  const bar = $('#musicbar'), playBtn = $('#playBtn');
  const title = $('#trackTitle'), time = $('#trackTime'), prog = $('#prog'), hint = $('#trackHint');
  bar.hidden = false;

  if (!man.audio) {
    title.textContent = 'الأغنية لسه متحطتش';
    time.textContent = '—';
    playBtn.disabled = true;
    return;
  }

  title.textContent = man.audio.title || 'أغنية';
  const setPlaying = (on) => bar.classList.toggle('playing', !!on);
  const showHint = (on) => { if (hint) hint.hidden = !on; };

  if (man.audio.mode === 'embed') {
    // مشغّل رسمي مخفي، والشريط اللي تحت هو اللي بيتحكم فيه
    try {
      const holder = make('div', 'embed-holder');
      holder.innerHTML = '<div id="embedPlayer"></div>';
      document.body.appendChild(holder);
      await loadScript('https://www.youtube.com/iframe_api');
      await new Promise((res, rej) => {
        let n = 0;
        const t = setInterval(() => {
          if (window.YT && window.YT.Player) { clearInterval(t); res(); }
          else if (++n > 75) { clearInterval(t); rej(new Error('yt api')); }
        }, 200);
      });
      let ready = false, wantPlay = true;
      const player = new window.YT.Player('embedPlayer', {
        videoId: man.audio.id,
        playerVars: { autoplay: 0, controls: 0, disablekb: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
        events: {
          onReady: () => { ready = true; if (wantPlay) tryPlay(); },
          onStateChange: (e) => {
            const playing = e.data === 1;
            setPlaying(playing);
            if (playing) showHint(false);
            if (e.data === 0) { try { player.seekTo(0); player.pauseVideo(); } catch (err) {} }
          }
        }
      });
      const play = () => { try { player.playVideo(); } catch (e) {} };
      const pause = () => { try { player.pauseVideo(); } catch (e) {} setPlaying(false); };
      songPause = pause;
      const tryPlay = () => {
        if (!ready) { wantPlay = true; return; }
        wantPlay = true;
        play();
        setTimeout(() => { if (!bar.classList.contains('playing')) showHint(true); }, 1000);
      };
      playBtn.onclick = () => {
        if (bar.classList.contains('playing')) { wantPlay = false; pause(); }
        else { pauseVoice(); tryPlay(); }
      };
      setInterval(() => {
        if (!ready || typeof player.getCurrentTime !== 'function') return;
        const d = player.getDuration() || 0, c = player.getCurrentTime() || 0;
        prog.style.width = (d ? (c / d) * 100 : 0).toFixed(2) + '%';
        time.textContent = fmt(c);
      }, 500);
      return;
    } catch (e) {
      title.textContent = 'الأغنية مش راضية تشتغل';
      playBtn.disabled = true;
      return;
    }
  }

  // مقطعين من الأغنية: الأول يبدأ لوحده، والتاني بيتفك ويستنى في السكوت،
  // ولما الأول يخلص التاني يبدأ فورًا، وبعدها يرجع للأول — والشريط بيقاس على الاتنين مع بعض
  const clips = man.audio.mode === 'clips' ? (man.audio.clips || []) : [man.audio];
  const els = clips.map((c, i) => {
    if (i === 0) return document.querySelector('#song');
    const a = make('audio');
    a.preload = 'auto';
    document.body.appendChild(a);
    return a;
  });
  const single = els.length === 1;
  els[0].preload = 'auto';
  els.forEach((el) => { el.loop = single; });
  // بنسلّح العنصر بصوت ساكت صغير من الأول: أول دوسة بتشغّله جوه الدوسة نفسها
  const SILENT = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYACAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
  els[0].src = SILENT;
  els[0].load();
  const urls = [], durs = els.map(() => 0);
  let idx = 0, loading = null, pendingPlay = false;
  const DUR = 30;
  const total = () => durs.reduce((s, d) => s + (d || DUR), 0);
  const elapsed = () => durs.slice(0, idx).reduce((s, d) => s + (d || DUR), 0) + (els[idx].currentTime || 0);
  const ensure = () => {
    if (!loading) {
      loading = Promise.all(clips.map((c, i) => assetURLSafe(c, 'audio/mpeg').then((u) => {
        urls[i] = u;
        els[i].src = u;
        els[i].addEventListener('loadedmetadata', () => { durs[i] = els[i].duration || DUR; });
        return u;
      }))).catch((e) => { title.textContent = 'الأغنية مش موجودة'; playBtn.disabled = true; throw e; });
    }
    return loading;
  };
  // أي رفض للتشغيل لازم يبان على الشاشة، مش يتبلع
  const fail = (e) => {
    const nm = (e && (e.name || e.code)) || '';
    const st = ' rs:' + els[idx].readyState + ' ns:' + els[idx].networkState;
    title.textContent = 'الأغنية مش بتشتغل' + (nm ? ' (' + nm + st + ')' : '');
    showHint(true);
    if (hint) hint.textContent = 'دوسي على ▶ تاني' + (nm ? ' · ' + nm : '');
    console.warn('song play failed', nm, e && e.message);
  };
  els.forEach((el) => el.addEventListener('error', () => fail(el.error || { name: 'audio error' })));
  const startReal = () => {
    if (!urls[idx]) return false;
    if (els[idx].src !== urls[idx]) els[idx].src = urls[idx];
    const pr = els[idx].play();
    if (pr && pr.then) pr.then(() => { setPlaying(true); showHint(false); })
      .catch((e) => { setPlaying(false); fail(e); });
    return true;
  };
  const play = () => {
    if (startReal()) return true;
    try { const pr = els[0].play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) {}
    pendingPlay = true;
    ensure().then(() => { if (pendingPlay) { pendingPlay = false; startReal(); } }).catch(() => {});
    return false;
  };
  const pause = () => { els.forEach((el) => el.pause()); setPlaying(false); };
  songPause = pause;
  playBtn.onclick = () => {
    if (els[idx].paused) { pauseVoice(); play(); }
    else pause();
  };
  // آخر مقطع → نقلب على التاني فورًا، ومن غير أي فاصل تحميل
  els.forEach((el) => el.addEventListener('ended', () => {
    if (single) { el.currentTime = 0; const p = el.play(); if (p && p.catch) p.catch(() => {}); return; }
    idx = (idx + 1) % els.length;
    els[idx].currentTime = 0;
    const pr = els[idx].play();
    if (pr && pr.then) pr.then(() => { setPlaying(true); showHint(false); }).catch((e) => fail(e));
  }));
  setInterval(() => {
    if (!els[idx].paused) {
      prog.style.width = Math.min(100, (elapsed() / total()) * 100).toFixed(2) + '%';
      time.textContent = fmt(elapsed());
    }
  }, 400);
  showHint(true);
  // المتصفحات بتمنع التشغيل التلقائي: أول دوسة في أي حتة بعد الفتح بتشغّل الأغنية
  let armed = true;
  const disarm = () => { armed = false; document.removeEventListener('pointerdown', firstTap, true); };
  function firstTap(e) {
    if (!armed) return;
    const t = e.target;
    if (t && t.closest && (t.closest('.voice-card') || t.closest('#playBtn'))) { disarm(); return; }
    if (play()) disarm();
  }
  document.addEventListener('pointerdown', firstTap, true);
  ensure().then(() => { if (state.gestured) startReal(); }).catch(() => {});
}

/* ---------- الرسالة الصوتية ---------- */
const VOICE_BARS = 34;

function voiceScreen(v) {
  const bars = Array.from({ length: VOICE_BARS }, (_, i) => {
    const h = 22 + Math.round(66 * Math.abs(Math.sin((i + 1) * 1.7) * Math.cos(i * 0.55)));
    return `<i style="height:${h}%"></i>`;
  }).join('');
  const s = make('section', 'screen');
  s.innerHTML = `<div class="card-soft voice-card">
      <audio preload="auto"></audio>
      <div class="voice-top">
        <button class="voice-play" type="button" aria-label="تشغيل الرسالة الصوتية">
          <svg class="ic-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>
          <svg class="ic-pause" viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2"/></svg>
        </button>
        <div class="voice-wave">${bars}</div>
        <span class="voice-time">0:00</span>
      </div>
      <p class="voice-caption">${escapeHTML(v.caption || '')}</p>
    </div>`;
  return s;
}

const voicePlayers = [];   // كل الرسايل الصوتية: واحد بس اللي بيشتغل

async function setupVoices(man) {
  const list = man.voices || [];
  if (!list.length) return;
  const cards = [...document.querySelectorAll('.voice-card')];
  pauseVoice = () => voicePlayers.forEach((p) => p.pause());
  cards.forEach((card, i) => {
    const v = list[i];
    if (!v) return;
    const audio = card.querySelector('audio');
    const btn = card.querySelector('.voice-play');
    const wave = card.querySelector('.voice-wave');
    const time = card.querySelector('.voice-time');
    if (!audio || !btn || !wave) return;
    const bars = [...wave.children];
    const paint = (pct) => {
      const n = Math.round(bars.length * Math.max(0, Math.min(1, pct)));
      bars.forEach((b, k) => b.classList.toggle('on', k < n));
    };
    const pause = () => { audio.pause(); card.classList.remove('playing'); };
    const play = () => {
      songPause();                                   // الأغنية تقف
      voicePlayers.forEach((p) => { if (p.audio !== audio) p.pause(); });  // والتاني يقف
      audio.play().then(() => card.classList.add('playing')).catch((e) => {
        console.warn('voice play failed', e && e.name);
        btn.disabled = false;
        time.textContent = 'مش بتشتغل';
      });
    };
    const api = { audio, pause };
    voicePlayers.push(api);
    btn.onclick = () => { if (audio.paused) play(); else pause(); };
    audio.addEventListener('timeupdate', () => {
      const pct = audio.duration ? audio.currentTime / audio.duration : 0;
      paint(pct);
      time.textContent = fmt(audio.currentTime);
    });
    audio.addEventListener('ended', () => {
      card.classList.remove('playing');
      paint(0);
      audio.currentTime = 0;
      time.textContent = fmt(audio.duration || 0);
    });
    (async () => {
      try { audio.src = await assetURLSafe(v, 'audio/mpeg'); }
      catch (e) { btn.disabled = true; time.textContent = 'مش موجودة'; }
    })();
  });
}

/* ---------- قلوب طايرة ---------- */
function startHearts() {
  const cv = $('#hearts'), ctx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, dpr, items = [];
  const heart = (x, y, s, color, a) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.beginPath();
    ctx.moveTo(0, 3); ctx.bezierCurveTo(0, 0, -3, -1.2, -3.4, -3.2);
    ctx.bezierCurveTo(-3.8, -5.6, -1.2, -6.6, 0, -4.4);
    ctx.bezierCurveTo(1.2, -6.6, 3.8, -5.6, 3.4, -3.2);
    ctx.bezierCurveTo(3, -1.2, 0, 0, 0, 3);
    ctx.fillStyle = 'rgba(' + color + ',' + a + ')'; ctx.fill(); ctx.restore();
  };
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = cv.width = innerWidth * dpr; h = cv.height = innerHeight * dpr;
    const n = innerWidth < 480 ? 14 : 22;
    items = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, s: (0.7 + Math.random() * 1.5) * dpr,
      vy: (0.12 + Math.random() * 0.35) * dpr, vx: (Math.random() - .5) * .15 * dpr,
      a: .10 + Math.random() * .30, c: Math.random() > .45 ? '214,120,110' : '232,170,150'
    }));
  };
  resize(); addEventListener('resize', resize, { passive: true });
  const loop = () => {
    ctx.clearRect(0, 0, w, h);
    for (const it of items) {
      it.y -= it.vy; it.x += it.vx;
      if (it.y < -20) { it.y = h + 20; it.x = Math.random() * w; }
      if (it.x < -20) it.x = w + 20; if (it.x > w + 20) it.x = -20;
      heart(it.x, it.y, it.s, it.c, it.a);
    }
    if (!reduce) requestAnimationFrame(loop);
  };
  loop();
}

/* ---------- التشغيل ---------- */
async function unlock(password) {
  const out = await openWith(password);
  if (!out) return false;
  state.key = out.key; state.man = out.man;
  const lock = $('#lock');
  buildStory(out.man);
  $('#story').hidden = false;
  show(0);
  startCounter(out.man.since);
  setupAudio(out.man);
  setupVoices(out.man);
  lock.classList.add('out');
  setTimeout(() => { lock.classList.remove('active'); lock.style.display = 'none'; }, 560);
  return true;
}

function bindNav() {
  $('#nextBtn').onclick = () => show(cur + 1);
  let sx = 0, sy = 0, moved = false;
  document.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; moved = false; }, { passive: true });
  document.addEventListener('touchmove', () => { moved = true; }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!moved) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) show(cur + 1); else show(cur - 1);
  }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(cur + 1);
    if (e.key === 'ArrowRight') show(cur - 1);
  });
}

async function boot() {
  startHearts();
  bindNav();
  try { await loadMeta(); } catch (e) {
    const err = $('#err'); err.hidden = false; err.textContent = 'الملف لسه مش جاهز';
    $('#go').disabled = true;
    return;
  }
  const form = $('#lockForm'), pw = $('#pw'), err = $('#err'), btn = $('#go');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    // دي جيستشر حقيقية: بنسلّح عنصر الأغنية هنا، والموسيقى تبدأ لوحدها بعد الفتح
    state.gestured = true;
    const songEl = $('#song');
    if (songEl) { try { const pr = songEl.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e3) {} }
    const canon = canonicalPassword(pw.value);
    if (!canon) { fail(); return; }
    btn.disabled = true; btn.textContent = 'بيفتح...';
    try { if (!(await unlock(canon))) fail(); }
    catch (e2) { fail(); }
    btn.disabled = false; btn.innerHTML = 'Unlock <span class="arw">→</span>';
  });
  function fail() {
    const lock = $('#lock');
    lock.classList.remove('shake'); void lock.offsetWidth; lock.classList.add('shake');
    err.hidden = false; pw.select();
  }
  pw.focus();
}

boot();
