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
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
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
let songResume = () => {};   // تشغيلها تاني من أي مكان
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
      songPause = pause; songResume = play;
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
  songPause = pause; songResume = play;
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
  $('#story').hidden = true;
  $('#choice').classList.add('active');
  lock.classList.add('out');
  setTimeout(() => { lock.classList.remove('active'); lock.style.display = 'none'; }, 560);
  return true;
}

/* ---------- الاختيار بين الصور والشات ---------- */
function enterPhotos() {
  if (!state.storyBuilt) {
    state.storyBuilt = true;
    buildStory(state.man);
    startCounter(state.man.since);
    setupAudio(state.man);
    setupVoices(state.man);
  }
  $('#choice').classList.remove('active');
  $('#chat').hidden = true;
  $('#story').hidden = false;
  $('#musicbar').hidden = false;
  $('#switchBtn').hidden = false;
  show(0);
  if (state.songPaused) { state.songPaused = false; songResume(); }
}

function enterChat() {
  const bar = $('#musicbar');
  if (bar && bar.classList.contains('playing')) { state.songPaused = true; songPause(); }
  if (bar) bar.hidden = true;
  $('#switchBtn').hidden = true;
  $('#choice').classList.remove('active');
  $('#story').hidden = true;
  $('#chat').hidden = false;
  chatStart();
}

function backToChoice() {
  chatPause();
  $('#chat').hidden = true;
  $('#chat').innerHTML = '';
  $('#story').hidden = true;
  $('#musicbar').hidden = true;
  $('#switchBtn').hidden = true;
  $('#choice').classList.add('active');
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

/* ---------- قفل الصور ---------- */
const PHOTO_PW = '172025';
const ST_PHOTO = 'jan9.photos.ok';
const photosOk = () => { try { return sessionStorage.getItem(ST_PHOTO) === '1'; } catch (e) { return false; } };

function photosGate() {
  const old = document.querySelector('.photo-gate');
  if (old) old.remove();
  const wrap = make('div', 'photo-gate');
  wrap.innerHTML = `<div class="photo-card">
      <h2>الصور ليها كلمة سر</h2>
      <p>اكتبيها عشان تفتحي الذكريات.</p>
      <input id="photoPw" type="password" inputmode="numeric" autocomplete="off" placeholder="كلمة السر">
      <button id="photoGo" type="button">افتحي</button>
      <div id="photoErr" hidden></div>
      <button id="photoCancel" type="button" class="cancel">رجوع</button>
    </div>`;
  document.body.appendChild(wrap);
  const inp = wrap.querySelector('#photoPw');
  const err = wrap.querySelector('#photoErr');
  const close = () => wrap.remove();
  const go = () => {
    const v = toLatinDigits(inp.value).replace(/[^\d]/g, '');
    if (v === PHOTO_PW) {
      try { sessionStorage.setItem(ST_PHOTO, '1'); } catch (e) {}
      close();
      enterPhotos();
      return;
    }
    err.hidden = false;
    err.textContent = 'مش دي، جرّبي تاني';
    wrap.classList.remove('shake'); void wrap.offsetWidth; wrap.classList.add('shake');
    inp.select();
  };
  wrap.querySelector('#photoGo').onclick = go;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  wrap.querySelector('#photoCancel').onclick = close;
  wrap.onclick = (e) => { if (e.target === wrap) close(); };
  inp.focus();
}

async function boot() {
  startHearts();
  bindNav();
  $('#goPhotos').onclick = () => { if (photosOk()) enterPhotos(); else photosGate(); };
  $('#goChat').onclick = () => enterChat();
  $('#switchBtn').onclick = () => backToChoice();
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

/* ===================== الشات ===================== */
// نسخة البناء: بتتغير مع كل تعديل فالمدخل بياخد اسم جديد ومحدش يشوف نسخة قديمة من الكاش
const BUILD = 'chat-11';
// قاعدة البيانات: مشروع Supabase خاص بالموقع. كل نص وكل صورة بتتشفّر هنا في المتصفح
// بنفس مفتاح كلمة السر، فالقاعدة نفسها مش شايفة غير حروف مشفرة.
const SB_URL = 'https://wixfqinswfwktesxdanm.supabase.co';
const SB_KEY = 'sb_publishable_8nyzdx4PBKzJDOLQ1w24yg__EfDmEXX';
const ST_SESS = 'jan9.chat.sess';
const ST_NAME = 'jan9.chat.name';
const STICKERS = ['❤️','🥰','😍','😘','💋','😂','😭','🙈','😡','🤍','🌸','✨','🌙','🎶','☕','🍫','🧸','🔥'];

const chat = {
  sess: null, me: null, people: [], conv: null, peer: null,
  msgs: new Map(), timer: 0, hb: 0, pres: new Map(),
  rec: null, recStart: 0, recTimer: 0, typingAt: 0, lastTypingSent: 0,
  presTimer: 0, pending: null, pendingURL: null, pendingAudio: null,
  blobs: new Map(), tab: 'in', busy: false, replyTo: null, head: ''
};

const store = {
  get(k) { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

function toast(msg) {
  const old = document.querySelector('.chat-toast');
  if (old) old.remove();
  const el = make('div', 'chat-toast', escapeHTML(msg));
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function emailFor(name) { return (await sha256hex('jan9:' + normName(name))).slice(0, 26) + '@chat.jan9.local'; }

function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
async function encText(t) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.key, new TextEncoder().encode(String(t))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return toB64(out);
}
async function decText(s) {
  const u = b64ToBytes(s);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, state.key, u.subarray(12));
  return new TextDecoder().decode(pt);
}
async function encBytes(buf) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.key, buf));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return out;
}
function decBytes(u) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, state.key, u.subarray(12)); }

/* ---------- الدخول ---------- */
function sessFrom(j) {
  const now = Math.floor(Date.now() / 1000);
  return { access_token: j.access_token, refresh_token: j.refresh_token, user: j.user, exp: now + (j.expires_in || 3600) };
}
function saveSess() { if (chat.sess) store.set(ST_SESS, chat.sess); }

async function authCall(path, body) {
  const r = await fetch(SB_URL + '/auth/v1/' + path, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = j.msg || j.error_description || j.error || ('auth ' + r.status);
    throw new Error(m);
  }
  return j;
}
async function doSignUp(name, pw) {
  const email = await emailFor(name);
  const j = await authCall('signup', { email, password: pw, data: { name: String(name).trim() } });
  if (!j.access_token) throw new Error('اتعمل الحساب بس محتاج تأكيد. جرب تدخل.');
  return sessFrom(j);
}
async function doSignIn(name, pw) {
  const email = await emailFor(name);
  const j = await authCall('token?grant_type=password', { email, password: pw });
  return sessFrom(j);
}
async function ensureToken() {
  if (!chat.sess) throw new Error('لازم تدخل الأول');
  if (chat.sess.exp - Math.floor(Date.now() / 1000) < 90) {
    const j = await authCall('token?grant_type=refresh_token', { refresh_token: chat.sess.refresh_token });
    chat.sess = sessFrom(j); saveSess();
  }
  return chat.sess.access_token;
}

/* ---------- REST ---------- */
async function api(path, opts) {
  opts = opts || {};
  const tok = await ensureToken();
  const headers = Object.assign({ apikey: SB_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, opts.headers || {});
  const r = await fetch(SB_URL + '/rest/v1/' + path, { method: opts.method || 'GET', headers, body: opts.body });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  if (!r.ok) throw new Error((data && (data.message || data.hint || data.error)) || ('http ' + r.status));
  return data;
}
async function rpc(fn, args) {
  return api('rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) });
}

/* ---------- واجهة ---------- */
function chatStart() {
  const root = $('#chat');
  root.innerHTML = chatShell();
  { const [tk, bk] = parseLook(store.get(ST_THEME)); applyLook(tk, bk, true); }
  bindChatShell();
  chat.sess = store.get(ST_SESS);
  if (chat.sess && chat.sess.user && chat.sess.user.id) {
    loadMe().catch((e) => {
      const m = String((e && e.message) || e);
      if (/refresh|token|jwt|invalid/i.test(m)) { store.del(ST_SESS); chat.sess = null; authView(''); }
      else authView(m);
    });
  } else {
    authView('');
  }
}

function chatShell() {
  return `<div class="chat-head">
      <button class="chat-back" id="chatBack" type="button" aria-label="رجوع">↩</button>
      <div class="chat-title"><b id="chatTitle">الشات</b><span id="chatSub">…</span></div>
      <button class="chat-more" id="chatMore" type="button" aria-label="خيارات">⋮</button>
    </div>
    <div class="chat-body" id="chatBody"></div>`;
}

function bindChatShell() {
  $('#chatBack').onclick = () => {
    if (chat.conv) { closeThread(); return; }
    backToChoice();
  };
  $('#chatMore').onclick = (e) => { e.stopPropagation(); openMenu(); };
}

function setHead(title, sub, online) {
  const t = $('#chatTitle'), s = $('#chatSub');
  if (!t) return;
  t.textContent = title;
  if (s) { s.textContent = sub || ''; s.className = online ? 'on' : ''; }
}

function authView(msg) {
  const body = $('#chatBody');
  if (!body) return;
  const saved = store.get(ST_NAME) || '';
  setHead('الشات', 'دخول باسم وكلمة سر', false);
  body.innerHTML = `<div class="auth-card">
      <h2>إنت مين؟</h2>
      <p>الاسم ده اللي هيتحفظ في المتصفح وهيفضل معاك في كل زيارة. لو أول مرة، اختار «حساب جديد».</p>
      <div class="auth-tabs">
        <button type="button" data-tab="in" class="${chat.tab === 'in' ? 'on' : ''}">دخول</button>
        <button type="button" data-tab="up" class="${chat.tab === 'up' ? 'on' : ''}">حساب جديد</button>
      </div>
      <input class="chat-field" id="chatName" placeholder="اسمك" autocomplete="username" value="${escapeHTML(saved)}">
      <input class="chat-field" id="chatPw" type="password" placeholder="كلمة السر (٦ حروف على الأقل)" autocomplete="current-password">
      <button class="chat-go" id="chatGo" type="button">${chat.tab === 'in' ? 'دخول' : 'اعمل حسابي'}</button>
      <div class="chat-err" id="chatErr">${escapeHTML(msg || '')}</div>
    </div>`;
  body.querySelectorAll('[data-tab]').forEach((b) => {
    b.onclick = () => { chat.tab = b.dataset.tab; authView(''); };
  });
  const go = async () => {
    const name = $('#chatName').value.trim();
    const pw = $('#chatPw').value;
    const err = $('#chatErr');
    if (!name) { err.textContent = 'اكتب اسمك الأول'; return; }
    if (pw.length < 6) { err.textContent = 'كلمة السر ٦ حروف على الأقل'; return; }
    $('#chatGo').disabled = true;
    err.textContent = '';
    try {
      chat.sess = chat.tab === 'up' ? await doSignUp(name, pw) : await doSignIn(name, pw);
      saveSess();
      store.set(ST_NAME, name);
      await loadMe();
    } catch (e) {
      const m = String((e && e.message) || e);
      err.textContent = /already|exists/i.test(m) ? 'الاسم ده متسجل قبل كده، جرب تدخل'
        : /invalid|credentials/i.test(m) ? 'الاسم أو كلمة السر غلط'
        : /rate|too many/i.test(m) ? 'محاولات كتير، استنى شوية وجرب'
        : m;
      $('#chatGo').disabled = false;
    }
  };
  $('#chatGo').onclick = go;
  $('#chatPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}

async function loadMe() {
  const rows = await api('chat_profiles?select=id,handle,name&id=eq.' + chat.sess.user.id);
  chat.me = (rows && rows[0]) || null;
  if (!chat.me) {
    const nm = store.get(ST_NAME) || 'أنا';
    await api('chat_profiles', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: chat.sess.user.id, handle: 'u' + chat.sess.user.id.slice(0, 8), name: nm }) });
    const again = await api('chat_profiles?select=id,handle,name&id=eq.' + chat.sess.user.id);
    chat.me = (again && again[0]) || { id: chat.sess.user.id, name: nm };
  }
  store.set(ST_NAME, chat.me.name);
  await peopleView();
  startHeartbeat();
}

function startHeartbeat() {
  stopHeartbeat();
  beat();
  chat.hb = setInterval(beat, 5000);
}
function stopHeartbeat() { if (chat.hb) { clearInterval(chat.hb); chat.hb = 0; } }

async function beat() {
  if (!chat.sess) return;
  const now = Date.now();
  const body = {
    user_id: chat.sess.user.id,
    last_seen: new Date().toISOString(),
    typing_until: chat.typingAt > now ? new Date(chat.typingAt).toISOString() : null,
    recording_until: chat.rec ? new Date(now + 8000).toISOString() : null
  };
  try {
    await api('chat_presence', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body) });
  } catch (e) { /* الشبكة قطعت: نحاول في الدورة الجاية */ }
}

async function loadPresence() {
  try {
    const rows = await api('chat_presence?select=user_id,last_seen,typing_until,recording_until');
    chat.pres = new Map((rows || []).map((r) => [r.user_id, r]));
  } catch (e) {}
}

function peerState(id) {
  const p = chat.pres.get(id);
  const now = Date.now();
  if (!p) return { on: false, txt: '' };
  const seen = new Date(p.last_seen).getTime();
  const on = now - seen < 25000;
  const typing = p.typing_until && new Date(p.typing_until).getTime() > now;
  const recording = p.recording_until && new Date(p.recording_until).getTime() > now;
  if (!on) return { on: false, txt: 'آخر ظهور ' + shortTime(p.last_seen) };
  if (recording) return { on: true, txt: 'بيسجل رسالة صوتية دلوقتي…', typ: true };
  if (typing) return { on: true, txt: 'بيكتب دلوقتي…', typ: true };
  return { on: true, txt: 'متصل دلوقتي' };
}
function shortTime(iso) {
  const d = new Date(iso);
  const sameDay = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? t : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) + ' ' + t;
}

/* ---------- قائمة الناس ---------- */
async function peopleView() {
  setHead('الشات', 'أنا: ' + (chat.me ? chat.me.name : ''), false);
  const body = $('#chatBody');
  body.innerHTML = '<div class="chat-empty">بنجيب الناس…</div>';
  try {
    await loadPresence();
    const rows = await api('chat_profiles?select=id,name&order=name.asc');
    chat.people = (rows || []).filter((p) => p.id !== chat.sess.user.id);
  } catch (e) {
    body.innerHTML = '<div class="chat-empty">مش قادر أوصل للشات دلوقتي.<br>' + escapeHTML(String(e && e.message || e)) + '</div>';
    return;
  }
  if (!chat.people.length) {
    body.innerHTML = '<div class="chat-empty">مفيش حد تاني مسجل لسه.<br>ابعت اللينك وكلمة السر، وأول ما تعمل حساب هتلاقيها هنا.</div>';
    return;
  }
  const list = make('ul', 'people');
  chat.people.forEach((p) => {
    const st = peerState(p.id);
    const li = make('li');
    li.innerHTML = `<span class="av">${escapeHTML((p.name || '?').trim().slice(0, 1))}</span>
      <span class="pn">${escapeHTML(p.name)}</span>
      <span class="pst${st.on ? ' on' : ''}${st.typ ? ' typ' : ''}">${st.on ? '<span class="dot"></span>' : ''}${escapeHTML(st.txt)}</span>
      <button class="row-more" type="button" aria-label="خيارات">⋮</button>
      <button class="row-bin" type="button" aria-label="مسح الشات" title="مسح الشات">${BIN_SVG}</button>`;
    li.onclick = () => openThread(p).catch((e) => toast(e.message || 'مش قادر أفتح الشات'));
    li.querySelector('.row-more').onclick = (ev) => { ev.stopPropagation(); personMenu(p, ev.currentTarget); };
    li.querySelector('.row-bin').onclick = (ev) => { ev.stopPropagation(); clearBothAsk(p); };
    list.appendChild(li);
  });
  body.innerHTML = '';
  body.appendChild(list);
  clearInterval(chat.timer);
  rpc('chat_mark_delivered').catch(() => {});
  chat.timer = setInterval(async () => {
    if (chat.conv) return;
    rpc('chat_mark_delivered').catch(() => {});
    await loadPresence();
    try {
      const rows = await api('chat_profiles?select=id,name&order=name.asc');
      const now = (rows || []).filter((p) => p.id !== chat.sess.user.id);
      const same = now.length === chat.people.length && now.every((p, i) => chat.people[i] && chat.people[i].id === p.id);
      if (!same) { chat.people = now; peopleView().catch(() => {}); return; }
    } catch (e) { return; }
    document.querySelectorAll('.people li').forEach((li, i) => {
      const p = chat.people[i];
      if (!p) return;
      const st = peerState(p.id);
      const s = li.querySelector('.pst');
      if (s) { s.textContent = (st.on ? '' : '') + st.txt; s.className = 'pst' + (st.on ? ' on' : '') + (st.typ ? ' typ' : ''); if (st.on) s.insertAdjacentHTML('afterbegin', '<span class="dot"></span>'); }
    });
  }, 6000);
}

/* ---------- المحادثة ---------- */
async function openThread(peer) {
  const sg = document.querySelector('.stick-grid'); if (sg) sg.remove();
  chat.peer = peer;
  chat.msgs = new Map();
  chat.blobs = new Map();
  const cid = await rpc('chat_open', { p_other: peer.id });
  chat.conv = cid;
  const body = $('#chatBody');
  body.innerHTML = '<div class="thread" id="thread"></div>';
  const root = $('#chat');
  const stale = root.querySelector('.composer');
  if (stale) stale.remove();
  root.insertAdjacentHTML('beforeend', `<div class="now-pill" id="nowPill" hidden></div>
    <div class="composer" id="composer">
      <button id="btnSticker" type="button" aria-label="ستيكر">🙂</button>
      <button id="btnAttach" type="button" aria-label="صورة أو فيديو">＋</button>
      <input id="filePick" type="file" accept="image/*,video/*" hidden>
      <textarea id="msgIn" rows="1" placeholder="اكتب…"></textarea>
      <button id="btnMic" type="button" aria-label="رسالة صوتية">🎤</button>
      <button class="send" id="btnSend" type="button">إرسال</button>
    </div>`);
  bindComposer();
  $('#chatBack').onclick = () => closeThread();
  await refreshThread(true);
  startRealtime(cid);
  clearInterval(chat.timer);
  clearInterval(chat.slow);
  chat.timer = setInterval(() => { headCheck().catch(() => {}); }, 1200);
  chat.slow = setInterval(() => { if (!document.hidden) refreshThread(false).catch(() => {}); }, 6000);
  clearInterval(chat.presTimer);
  chat.presTimer = setInterval(() => { if (!document.hidden) nowTick().catch(() => {}); }, 1500);
  clearInterval(chat.themeTimer);
  chat.themeTimer = setInterval(() => { if (!document.hidden && chat.conv) loadTheme(); }, 2500);
  loadTheme();
}

function closeThread() {
  stopRealtime();
  clearInterval(chat.presTimer); chat.presTimer = 0;
  clearInterval(chat.themeTimer); chat.themeTimer = 0;
  clearVoiceDraft(true);
  chat.conv = null; chat.peer = null; chat.head = '';
  clearInterval(chat.timer); chat.timer = 0;
  clearInterval(chat.slow); chat.slow = 0;
  if (chat.rec) stopRecord(true);
  const c = document.querySelector('.composer');
  if (c) c.remove();
  const g = document.querySelector('.stick-grid');
  if (g) g.remove();
  peopleView().catch(() => {});
}

async function headCheck() {
  if (!chat.conv || document.hidden) return;
  try {
    const r = await api('chat_messages?select=id&conversation_id=eq.' + chat.conv + '&order=created_at.desc&limit=1');
    const top = (r && r[0] && r[0].id) || '';
    if (top !== chat.head) await refreshThread(false);
  } catch (e) {}
}

async function refreshThread(force) {
  if (!chat.conv) return;
  const rows = await api('chat_messages?select=id,conversation_id,sender,kind,body,sticker,media_path,media_mime,media_w,media_h,media_size,duration_ms,created_at,edited_at,deleted_at,reply_to,delivered_at,read_at,chat_reactions(user_id,emoji)&conversation_id=eq.' + chat.conv + '&order=created_at.desc&limit=80');
  const list = (rows || []).slice().reverse();
  let changed = force || list.length !== chat.msgs.size;
  const next = new Map();
  list.forEach((m) => {
    const prev = chat.msgs.get(m.id);
    if (!prev || prev.body !== m.body || prev.deleted_at !== m.deleted_at || prev.edited_at !== m.edited_at || prev.reply_to !== m.reply_to || prev.delivered_at !== m.delivered_at || prev.read_at !== m.read_at || JSON.stringify(prev.chat_reactions || []) !== JSON.stringify(m.chat_reactions || [])) changed = true;
    next.set(m.id, m);
  });
  chat.msgs = next;
  chat.head = list.length ? list[list.length - 1].id : '';
  await loadPresence();
  const st = peerState(chat.peer.id);
  setHead(chat.peer.name, st.txt, st.on);
  if (changed) renderThread();
  if (!document.hidden) markReadSoon();
}

// إقرار القراءة بيتبعت من الجهاز اللي شاف الرسايل فعلًا
let markAt = 0;
function markReadSoon() {
  if (!chat.conv || Date.now() - markAt < 2500) return;
  markAt = Date.now();
  rpc('chat_mark_read', { p_conv: chat.conv }).catch(() => {});
}

function renderThread() {
  const t = $('#thread');
  const sc = $('#chatBody');
  if (!t || !sc) return;
  const atBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 70;
  const ids = [...chat.msgs.keys()];
  t.innerHTML = '';
  if (!ids.length) {
    t.appendChild(make('div', 'chat-empty', 'مفيش رسايل هنا دلوقتي.<br>اكتب أول كلمة.'));
    return;
  }
  ids.forEach((id) => t.appendChild(bubble(chat.msgs.get(id))));
  if (atBottom || ids.length <= 2) sc.scrollTop = sc.scrollHeight;
}

function bubble(m) {
  const mine = m.sender === chat.sess.user.id;
  const el = make('div', 'bub ' + (mine ? 'mine' : 'peer'));
  el.dataset.id = m.id;
  if (m.deleted_at) {
    el.classList.add('dead');
    el.textContent = mine ? 'حذفت الرسالة' : 'اتحذفت الرسالة';
    return el;
  }
  if (m.reply_to) el.appendChild(quoteBlock(m.reply_to));
  const body = make('div', 'b-body');
  el.appendChild(body);

  if (m.kind === 'text') {
    body.textContent = '…';
    decText(m.body).then((txt) => { body.textContent = txt; }).catch(() => { body.textContent = 'مش قادر أقرا الرسالة'; });
  } else if (m.kind === 'sticker') {
    body.innerHTML = `<span class="stick">${escapeHTML(m.sticker || '❤️')}</span>`;
  } else if (m.kind === 'voice') {
    body.appendChild(voiceBubble(m));
  } else {
    body.innerHTML = '<span class="media-load">بيفتح…</span>';
    mediaBubble(m, body);
  }

  let tick = '';
  if (mine) {
    if (m.read_at) tick = ' <span class="tick read" title="اتشافت">✓✓</span>';
    else if (m.delivered_at) tick = ' <span class="tick" title="وصلت">✓</span>';
  }
  const meta = make('div', 't', shortTime(m.created_at) + tick + (m.edited_at ? ' · <i class="edited">اتعدلت</i>' : ''));
  el.appendChild(meta);
  const rb = reactionsBlock(m);
  if (rb) el.appendChild(rb);

  const acts = make('div', 'acts', mine
    ? '<button type="button" data-a="reply" aria-label="رد">↩</button><button type="button" data-a="edit" aria-label="تعديل">✏️</button><button type="button" class="danger" data-a="del" aria-label="حذف">🗑</button>'
    : '<button type="button" data-a="reply" aria-label="رد">↩</button>');
  el.appendChild(acts);
  el.addEventListener('click', (e) => {
    if (e.target.closest('button') && !e.target.closest('[data-a]')) return;
    const a = e.target.closest('[data-a]');
    if (a) {
      e.stopPropagation();
      const k = a.dataset.a;
      if (k === 'edit') startEdit(el, m);
      else if (k === 'del') delMsg(m);
      else if (k === 'reply') setReply(m);
      return;
    }
    if (e.target.closest('.quote')) return;
    openReactions(m.id);
  });
  return el;
}

async function mediaBubble(m, holder) {
  try {
    let url = chat.blobs.get(m.media_path);
    if (!url) {
      const tok = await ensureToken();
      const r = await fetch(SB_URL + '/storage/v1/object/authenticated/chat-media/' + m.media_path, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + tok } });
      if (!r.ok) throw new Error('media ' + r.status);
      const plain = await decBytes(new Uint8Array(await r.arrayBuffer()));
      url = URL.createObjectURL(new Blob([plain], { type: m.media_mime || 'application/octet-stream' }));
      chat.blobs.set(m.media_path, url);
    }
    holder.innerHTML = '';
    if (m.kind === 'video') {
      const v = make('video');
      v.src = url; v.controls = true; v.playsInline = true; v.preload = 'metadata';
      holder.appendChild(v);
    } else {
      const img = make('img');
      img.src = url; img.alt = '';
      holder.appendChild(img);
    }
  } catch (e) {
    holder.innerHTML = '<span class="media-load">الملف مش راضي يفتح</span>';
  }
}

function voiceBubble(m) {
  const wrap = make('div', 'voice');
  const btn = make('button', null, '▶');
  const bar = make('div', 'vbar', '<i></i>');
  const tm = make('span', 'vt', fmt((m.duration_ms || 0) / 1000));
  wrap.appendChild(btn); wrap.appendChild(bar); wrap.appendChild(tm);
  let audio = null;
  btn.onclick = async () => {
    try {
      if (!audio) {
        const tok = await ensureToken();
        const r = await fetch(SB_URL + '/storage/v1/object/authenticated/chat-media/' + m.media_path, { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + tok } });
        if (!r.ok) throw new Error('media ' + r.status);
        const plain = await decBytes(new Uint8Array(await r.arrayBuffer()));
        audio = new Audio(URL.createObjectURL(new Blob([plain], { type: m.media_mime || 'audio/webm' })));
        audio.addEventListener('timeupdate', () => {
          const p = audio.duration ? audio.currentTime / audio.duration : 0;
          bar.firstChild.style.width = (p * 100).toFixed(1) + '%';
          tm.textContent = fmt(audio.currentTime);
        });
        audio.addEventListener('ended', () => { btn.textContent = '▶'; bar.firstChild.style.width = '0'; tm.textContent = fmt((m.duration_ms || 0) / 1000); });
      }
      if (audio.paused) { songPause(); await audio.play(); btn.textContent = '❚❚'; }
      else { audio.pause(); btn.textContent = '▶'; }
    } catch (e) { toast('الصوت مش راضي يشتغل'); }
  };
  return wrap;
}

/* ---------- الكتابة والإرسال ---------- */
function bindComposer() {
  const inp = $('#msgIn');
  const send = () => sendText();
  $('#btnSend').onclick = send;
  inp.addEventListener('input', () => {
    inp.style.height = 'auto';
    inp.style.height = Math.min(120, inp.scrollHeight) + 'px';
    chat.typingAt = Date.now() + 7000;
    if (Date.now() - chat.lastTypingSent > 1200) { chat.lastTypingSent = Date.now(); beat(); }
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  $('#btnSticker').onclick = () => stickerGrid();
  $('#btnAttach').onclick = () => $('#filePick').click();
  $('#filePick').onchange = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) sendFile(f).catch((err) => toast(err.message || 'مش قادر أبعت الملف'));
  };
  $('#btnMic').onclick = () => toggleRecord();
}

function stickerGrid() {
  const old = document.querySelector('.stick-grid');
  if (old) { old.remove(); return; }
  const g = make('div', 'stick-grid');
  STICKERS.forEach((s) => {
    const b = make('button', null, s);
    b.type = 'button';
    b.onclick = () => { g.remove(); sendSticker(s).catch((e) => toast(e.message || 'مش راضي يبعت')); };
    g.appendChild(b);
  });
  const composer = $('#composer');
  if (composer) composer.parentNode.insertBefore(g, composer);
}

async function insertMsg(row) {
  if (chat.replyTo && !row.reply_to) row.reply_to = chat.replyTo.id;
  await api('chat_messages', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  clearReply();
  await refreshThread(true);
}

async function sendText() {
  const inp = $('#msgIn');
  const txt = inp.value.trim();
  if (!txt || chat.busy) return;
  chat.busy = true;
  inp.value = ''; inp.style.height = 'auto';
  chat.typingAt = 0;
  try {
    await insertMsg({ conversation_id: chat.conv, sender: chat.sess.user.id, kind: 'text', body: await encText(txt) });
  } catch (e) {
    inp.value = txt;
    toast('الرسالة مبعتتش: ' + (e.message || ''));
  } finally { chat.busy = false; }
}

async function sendSticker(s) {
  await insertMsg({ conversation_id: chat.conv, sender: chat.sess.user.id, kind: 'sticker', sticker: s });
}

async function uploadEncrypted(bytes, path) {
  const tok = await ensureToken();
  const r = await fetch(SB_URL + '/storage/v1/object/chat-media/' + path, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' },
    body: bytes
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error('الرفع فشل (' + r.status + ') ' + t.slice(0, 120));
  }
}

async function sendFile(file) {
  if (!chat.conv) return;
  const isVideo = /^video\//.test(file.type);
  if (isVideo && file.size > 30 * 1024 * 1024) throw new Error('الفيديو كبير، خليه أقل من ٣٠ ميجا');
  let blob = file, w = 0, h = 0, mime = file.type || 'application/octet-stream';
  if (!isVideo) {
    try {
      const prep = await prepImage(file);
      if (prep) { blob = prep.blob; w = prep.w; h = prep.h; mime = 'image/jpeg'; }
    } catch (e) { /* نرفع الأصل */ }
  }
  toast('بيبعت…');
  const path = chat.conv + '/' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)) + '.bin';
  const bytes = await encBytes(await blob.arrayBuffer());
  await uploadEncrypted(bytes, path);
  await insertMsg({
    conversation_id: chat.conv, sender: chat.sess.user.id,
    kind: isVideo ? 'video' : 'image', media_path: path, media_mime: mime,
    media_w: w || null, media_h: h || null, media_size: bytes.length
  });
}

async function prepImage(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { return null; }
  const max = 1600;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.82));
  return blob ? { blob, w, h } : null;
}

/* ---------- الرسالة الصوتية ---------- */
async function toggleRecord() {
  if (chat.rec) { stopRecord(false); return; }
  if (chat.pending) { toast('عندك رسالة صوتية مستنية الإرسال — اسمعها أو امسحها الأول'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    toast('المتصفح ده مش بيسجل صوت');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const mime = mimes.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || '';
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const ms = Date.now() - chat.recStart;
      const type = rec.mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type });
      chat.rec = null;
      recUI(false);
      chat.typingAt = 0;
      beat();
      if (ms < 700 || blob.size < 800) { toast('التسجيل قصير جدًا'); return; }
      showVoiceDraft(blob, type, ms);
    };
    rec.start();
    chat.rec = rec; chat.recStart = Date.now();
    recUI(true);
    beat();
  } catch (e) {
    toast('محتاج إذن المايك: من إعدادات المتصفح اسمح للموقع بالمايكروفون');
  }
}

function stopRecord(cancel) {
  if (!chat.rec) return;
  const rec = chat.rec;
  chat.rec = null;
  try { if (cancel) { rec.onstop = null; rec.stream && rec.stream.getTracks && rec.stream.getTracks().forEach((t) => t.stop()); } } catch (e) {}
  try { rec.stop(); } catch (e) {}
  recUI(false);
}

function recUI(on) {
  const c = $('#composer');
  if (!c) return;
  if (on) {
    c.classList.add('rec');
    const inp = $('#msgIn'); if (inp) inp.hidden = true;
    const bar = make('div', 'recbar', '<span class="rdot"></span><span id="recTime">0:00</span><span style="color:var(--ink-soft);font-size:12px">بيسجل… دوس المايك تاني تسمعها قبل ما تبعتها</span>');
    c.insertBefore(bar, $('#btnMic'));
    chat.recTimer = setInterval(() => {
      const el = $('#recTime');
      if (el) el.textContent = fmt((Date.now() - chat.recStart) / 1000);
      if (Date.now() - chat.recStart > 120000) stopRecord(false);
    }, 500);
  } else {
    c.classList.remove('rec');
    const bar = c.querySelector('.recbar'); if (bar) bar.remove();
    const inp = $('#msgIn'); if (inp) inp.hidden = false;
    clearInterval(chat.recTimer);
  }
}



/* ---------- التحديث اللحظي (realtime + polling كخطة بديلة) ---------- */
const rt = { ws: null, conv: null, beat: 0, tries: 0, ping: 0 };

function rtSend(o) { try { if (rt.ws && rt.ws.readyState === 1) rt.ws.send(JSON.stringify(o)); } catch (e) {} }

function stopRealtime() {
  rt.conv = null;
  if (rt.beat) { clearInterval(rt.beat); rt.beat = 0; }
  if (rt.ws) { try { rt.ws.close(); } catch (e) {} rt.ws = null; }
}

function rtKick() {
  if (rt.ping) return;
  rt.ping = setTimeout(() => { rt.ping = 0; refreshThread(false).catch(() => {}); }, 100);
}

function startRealtime(conv) {
  stopRealtime();
  if (!conv || !chat.sess) return;
  rt.conv = conv;
  let ws;
  try {
    ws = new WebSocket(SB_URL.replace(/^https/, 'wss') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(SB_KEY) + '&vsn=1.0.0');
  } catch (e) { return; }
  rt.ws = ws;
  ws.onopen = () => {
    const tok = chat.sess && chat.sess.access_token;
    rtSend({ topic: 'realtime:public:chat_messages', event: 'phx_join', ref: 'j1', payload: { config: { postgres_changes: [{ event: '*', schema: 'public', table: 'chat_messages', filter: 'conversation_id=eq.' + conv }] }, access_token: tok } });
    rtSend({ topic: 'realtime:public:chat_reactions', event: 'phx_join', ref: 'j2', payload: { config: { postgres_changes: [{ event: '*', schema: 'public', table: 'chat_reactions' }] }, access_token: tok } });
    rt.tries = 0;
    if (rt.beat) clearInterval(rt.beat);
    rt.beat = setInterval(() => rtSend({ topic: 'phoenix', event: 'heartbeat', ref: 'h', payload: {} }), 25000);
  };
  ws.onmessage = (ev) => {
    let d = null;
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    if (!d) return;
    if (d.event === 'postgres_changes' || d.event === 'INSERT' || d.event === 'UPDATE' || d.event === 'DELETE') rtKick();
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    if (rt.beat) { clearInterval(rt.beat); rt.beat = 0; }
    if (rt.conv !== conv) return;
    rt.tries += 1;
    const wait = Math.min(20000, 700 * rt.tries);
    setTimeout(() => { if (rt.conv === conv) startRealtime(conv); }, wait);
  };
}

/* ---------- الرد على رسالة ---------- */
function quotePreview(m) {
  if (!m) return Promise.resolve('رسالة مش موجودة');
  if (m.deleted_at) return Promise.resolve('رسالة محذوفة');
  if (m.kind === 'text') return decText(m.body).then((t) => (t.length > 90 ? t.slice(0, 90) + '…' : t)).catch(() => 'رسالة');
  if (m.kind === 'image') return Promise.resolve('📷 صورة');
  if (m.kind === 'video') return Promise.resolve('🎬 فيديو');
  if (m.kind === 'voice') return Promise.resolve('🎤 رسالة صوتية');
  if (m.kind === 'sticker') return Promise.resolve((m.sticker || '❤️') + ' ستيكر');
  return Promise.resolve('رسالة');
}

function quoteBlock(id) {
  const q = make('div', 'quote', '<span class="qtx">…</span>');
  quotePreview(chat.msgs.get(id)).then((txt) => { const t = q.querySelector('.qtx'); if (t) t.textContent = txt; });
  q.addEventListener('click', (e) => {
    e.stopPropagation();
    const el = document.querySelector('.bub[data-id="' + id + '"]');
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  return q;
}

function setReply(m) {
  chat.replyTo = m;
  let bar = document.querySelector('#qbar');
  if (!bar) {
    bar = make('div', 'qbar');
    bar.id = 'qbar';
    const composer = document.querySelector('#composer');
    if (composer) composer.parentNode.insertBefore(bar, composer);
  }
  bar.innerHTML = '<span class="qk">بترد على</span><span class="qtx">…</span><button type="button" class="qx" aria-label="إلغاء">✕</button>';
  quotePreview(m).then((t) => { const x = bar.querySelector('.qtx'); if (x) x.textContent = t; });
  bar.querySelector('.qx').onclick = clearReply;
  const inp = document.querySelector('#msgIn');
  if (inp) inp.focus();
}

function clearReply() {
  chat.replyTo = null;
  const bar = document.querySelector('#qbar');
  if (bar) bar.remove();
}

/* ---------- الريأكشنز ---------- */
const REACTIONS = ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❤️‍🔥','💕','💞','💓','💗','💖','💘','💝','😍','🥰','😘','😻','🤩','😊','😄','😁','😆','😂','🤣','🙂','😉','😇','😌','😔','😢','😭','🥺','😞','😤','😡','🤬','😱','😨','😰','🥵','🥶','🤔','🤨','😐','😴','🤤','🤗','🤭','🤫','🙃','😏','😬','😅','🙈','🙉','🙊','👀','👏','🙌','🤝','👍','👎','✌️','🤞','🫶','💪','🔥','✨','🌟','⭐','🌙','☀️','🌸','🌹','🎉','🎁','☕','🍫','🧸','🎶'];

function reactionsBlock(m) {
  const list = m.chat_reactions || [];
  if (!list.length) return null;
  const wrap = make('div', 'reacts');
  const counts = new Map();
  list.forEach((r) => counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1));
  const mine = (list.find((r) => r.user_id === chat.sess.user.id) || {}).emoji;
  counts.forEach((n, e) => {
    const chip = make('button', 'rc' + (e === mine ? ' mine' : ''), escapeHTML(e) + (n > 1 ? ' ' + n : ''));
    chip.type = 'button';
    chip.onclick = (ev) => { ev.stopPropagation(); if (e === mine) removeReaction(m.id); else setReaction(m.id, e); };
    wrap.appendChild(chip);
  });
  return wrap;
}

let reactPushed = false;
function reactionsOutside(e) {
  const b = document.querySelector('#reactbar');
  if (b && !b.contains(e.target)) closeReactions();
}
function reactionsEsc(e) { if (e.key === 'Escape') closeReactions(); }
function closeReactions(pop) {
  const b = document.querySelector('#reactbar');
  const had = !!b;
  if (b) b.remove();
  document.removeEventListener('click', reactionsOutside);
  document.removeEventListener('keydown', reactionsEsc);
  if (had && reactPushed && pop !== false) { reactPushed = false; try { history.back(); } catch (e) {} return; }
  reactPushed = false;
}
addEventListener('popstate', () => {
  reactPushed = false;
  if (document.querySelector('#reactbar')) closeReactions(false);
});

function openReactions(id) {
  const m = chat.msgs.get(id);
  if (!m) return;
  const open = document.querySelector('#reactbar');
  closeReactions();
  if (open && open.dataset.for === id) return;
  const bar = make('div', 'react-bar');
  bar.id = 'reactbar';
  bar.dataset.for = id;
  const mine = (m.chat_reactions || []).find((r) => r.user_id === chat.sess.user.id);
  const grid = make('div', 'react-grid');
  REACTIONS.forEach((e) => {
    const b = make('button', 'rg' + (mine && mine.emoji === e ? ' on' : ''), e);
    b.type = 'button';
    b.onclick = () => { setReaction(id, e); closeReactions(); };
    grid.appendChild(b);
  });
  bar.appendChild(grid);
  if (mine) {
    const rm = make('button', 'react-del', 'مسح الريأكشن');
    rm.type = 'button';
    rm.onclick = () => { removeReaction(id); closeReactions(); };
    bar.appendChild(rm);
  }
  const x = make('button', 'react-close', '✕');
  x.type = 'button';
  x.setAttribute('aria-label', 'إغلاق');
  x.onclick = (ev) => { ev.stopPropagation(); closeReactions(); };
  bar.appendChild(x);
  bar.addEventListener('click', (ev) => ev.stopPropagation());
  document.body.appendChild(bar);
  setTimeout(() => {
    document.addEventListener('click', reactionsOutside);
    document.addEventListener('keydown', reactionsEsc);
  }, 0);
  try { history.pushState({ reactbar: 1 }, ''); reactPushed = true; } catch (e) { reactPushed = false; }
}

async function setReaction(id, emoji) {
  try {
    await api('chat_reactions', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ message_id: id, user_id: chat.sess.user.id, emoji, updated_at: new Date().toISOString() })
    });
    await refreshThread(true);
  } catch (e) { toast('الريأكشن مش راضي يتحفظ'); }
}

async function removeReaction(id) {
  try {
    await api('chat_reactions?message_id=eq.' + id + '&user_id=eq.' + chat.sess.user.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    await refreshThread(true);
  } catch (e) { toast('مش راضي يتشال'); }
}

/* ---------- تعديل وحذف ---------- */
function startEdit(el, m) {
  el.classList.remove('sel');
  const body = el.querySelector('.b-body');
  const old = body.textContent;
  body.innerHTML = `<div class="editbox"><textarea rows="2"></textarea>
    <div style="display:flex;gap:6px"><button type="button" data-e="save">حفظ</button><button type="button" data-e="cancel">إلغاء</button></div></div>`;
  const ta = body.querySelector('textarea');
  ta.value = old;
  ta.focus();
  body.querySelector('[data-e=cancel]').onclick = () => { body.textContent = old; };
  body.querySelector('[data-e=save]').onclick = async () => {
    const txt = ta.value.trim();
    if (!txt) return;
    try {
      await api('chat_messages?id=eq.' + m.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ body: await encText(txt) }) });
      await refreshThread(true);
    } catch (e) { toast('التعديل مش راضي يحصل'); }
  };
}

async function delMsg(m) {
  try {
    await api('chat_messages?id=eq.' + m.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ deleted_at: new Date().toISOString() }) });
    await refreshThread(true);
  } catch (e) { toast('الحذف مش راضي يحصل'); }
}

async function clearMyChat() {
  if (!chat.conv) return;
  try {
    await api('chat_clears', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ conversation_id: chat.conv, user_id: chat.sess.user.id, cleared_at: new Date().toISOString() })
    });
    chat.msgs = new Map();
    renderThread();
    toast('اتحذف الشات من عندك');
  } catch (e) { toast('مش راضي يحذف'); }
}

function openMenu() {
  const old = document.querySelector('.chat-menu');
  if (old) { old.remove(); return; }
  const m = make('div', 'chat-menu');
  if (chat.conv) {
    m.innerHTML = `<button type="button" data-m="bg">الشكل والخلفية</button>
      <button type="button" data-m="clearall" class="danger">مسح الشات للطرفين</button>
      <button type="button" data-m="clear" class="danger">حذف الشات من عندي</button>
      <button type="button" data-m="close">رجوع لقائمة الناس</button>`;
  } else {
    m.innerHTML = `<button type="button" data-m="bg">الشكل والخلفية</button>
      <button type="button" data-m="out" class="danger">خروج من الشات</button>
      <button type="button" data-m="back">رجوع للاختيار</button>`;
  }
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    close();
    if (b.dataset.m === 'bg') themePicker();
    if (b.dataset.m === 'clearall') clearBothAsk(chat.peer);
    if (b.dataset.m === 'clear') { if (confirm('هيتحذف الشات من عندك إنت بس، وهي هتفضل شايفة نسختها. تمام؟')) await clearMyChat(); }
    if (b.dataset.m === 'close') closeThread();
    if (b.dataset.m === 'back') backToChoice();
    if (b.dataset.m === 'out') {
      store.del(ST_SESS);
      chat.sess = null; chat.me = null;
      stopHeartbeat(); clearInterval(chat.timer);
      authView('');
    }
  });
  setTimeout(() => document.addEventListener('click', function h(ev) {
    if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', h); }
  }), 0);
}

/* ---------- مسح الشات للطرفين ---------- */
function personMenu(peer, btn) {
  const old = document.querySelector('.chat-menu');
  if (old) old.remove();
  const root = document.querySelector('#chat');
  const m = make('div', 'chat-menu');
  m.innerHTML = `<button type="button" data-m="open">افتح الشات</button>
    <button type="button" data-m="clear" class="danger">مسح الشات للطرفين</button>`;
  const rr = root.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  m.style.top = Math.round(br.bottom - rr.top + 6) + 'px';
  m.style.left = Math.round(Math.max(8, Math.min(br.right - rr.left - 216, rr.width - 226))) + 'px';
  root.appendChild(m);
  m.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.remove();
    if (b.dataset.m === 'open') openThread(peer).catch((err) => toast(err.message || 'مش قادر أفتح الشات'));
    if (b.dataset.m === 'clear') clearBothAsk(peer);
  });
  setTimeout(() => document.addEventListener('click', function h(ev) {
    if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', h); }
  }), 0);
}

// تأكيد بكلمة مكتوبة: مفيش مسح بالغلط
function clearBothAsk(peer) {
  if (!peer) return;
  const old = document.querySelector('.sheet-back');
  if (old) old.remove();
  const back = make('div', 'sheet-back');
  back.innerHTML = `<div class="sheet">
      <h3>مسح الشات كله للطرفين؟</h3>
      <p>هيتحذف كل الكلام والصور والفيديوهات والرسايل الصوتية والريأكشنز عندك وعند <b>${escapeHTML(peer.name || 'الطرف التاني')}</b>.</p>
      <p class="warn">مفيش رجوع بعد كده.</p>
      <p>عشان تتأكد، اكتب كلمة <b>مسح</b> تحت.</p>
      <input id="clrWord" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="مسح">
      <div class="row"><button type="button" id="clrNo">إلغاء</button><button type="button" class="go" id="clrYes" disabled>امسح للطرفين</button></div>
    </div>`;
  document.body.appendChild(back);
  const inp = back.querySelector('#clrWord'), yes = back.querySelector('#clrYes');
  const close = () => back.remove();
  back.querySelector('#clrNo').onclick = close;
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  inp.addEventListener('input', () => { yes.disabled = inp.value.trim() !== 'مسح'; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !yes.disabled) yes.click(); });
  yes.onclick = async () => {
    if (yes.disabled) return;
    yes.disabled = true;
    yes.textContent = 'بيمسح…';
    try {
      await rpc('chat_clear_both', { p_other: peer.id });
      close();
      chat.blobs.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) {} });
      chat.blobs = new Map();
      chat.msgs = new Map();
      chat.head = '';
      if (chat.conv) renderThread(); else peopleView().catch(() => {});
      toast('اتمسح الشات للطرفين');
    } catch (e) {
      yes.disabled = false;
      yes.textContent = 'امسح للطرفين';
      toast('مش راضي يمسح: ' + (e.message || ''));
    }
  };
  setTimeout(() => inp.focus(), 60);
}

/* ---------- مؤشر الكتابة والتسجيل ---------- */
async function nowTick() {
  if (!chat.conv || !chat.peer) return;
  await loadPresence();
  const st = peerState(chat.peer.id);
  setHead(chat.peer.name, st.txt, st.on);
  const pill = $('#nowPill');
  if (!pill) return;
  if (st.on && st.typ) { pill.textContent = (chat.peer.name || '') + ' بيكتب…'; pill.hidden = false; }
  else pill.hidden = true;
}

/* ---------- الرسالة الصوتية: اسمعها أو امسحها قبل الإرسال ---------- */
function clearVoiceDraft(silent) {
  if (chat.pendingAudio) { try { chat.pendingAudio.pause(); } catch (e) {} }
  if (chat.pendingURL) { try { URL.revokeObjectURL(chat.pendingURL); } catch (e) {} }
  chat.pending = null; chat.pendingURL = null; chat.pendingAudio = null;
  const bar = document.querySelector('#vdraft');
  if (bar) bar.remove();
  if (!silent) toast('اتمسحت الرسالة الصوتية');
}

function showVoiceDraft(blob, type, ms) {
  clearVoiceDraft(true);
  chat.pending = { blob, type, ms };
  const bar = make('div', 'vdraft');
  bar.id = 'vdraft';
  bar.innerHTML = `<span class="vd-k">رسالة صوتية · لسه مبعوتتش</span>
    <div class="vd-row">
      <button type="button" class="vd-play" id="vdPlay" aria-label="اسمع">▶</button>
      <span class="vd-t" id="vdTime">0:00 / ${fmt(ms / 1000)}</span>
      <div class="vd-bar"><i id="vdProg"></i></div>
      <button type="button" class="vd-del" id="vdDel">حذف</button>
      <button type="button" class="vd-send" id="vdSend">إرسال</button>
    </div>`;
  const composer = document.querySelector('#composer');
  if (composer && composer.parentNode) composer.parentNode.insertBefore(bar, composer);
  const play = bar.querySelector('#vdPlay');
  const time = bar.querySelector('#vdTime');
  const prog = bar.querySelector('#vdProg');
  play.onclick = async () => {
    try {
      if (!chat.pendingAudio) {
        chat.pendingURL = URL.createObjectURL(blob);
        const a = new Audio(chat.pendingURL);
        a.addEventListener('timeupdate', () => {
          const p = a.duration ? a.currentTime / a.duration : 0;
          prog.style.width = (p * 100).toFixed(1) + '%';
          time.textContent = fmt(a.currentTime) + ' / ' + fmt(ms / 1000);
        });
        a.addEventListener('ended', () => { play.textContent = '▶'; prog.style.width = '0'; time.textContent = '0:00 / ' + fmt(ms / 1000); });
        chat.pendingAudio = a;
      }
      if (chat.pendingAudio.paused) { songPause(); await chat.pendingAudio.play(); play.textContent = '❚❚'; }
      else { chat.pendingAudio.pause(); play.textContent = '▶'; }
    } catch (e) { toast('الصوت مش راضي يشتغل'); }
  };
  bar.querySelector('#vdDel').onclick = () => clearVoiceDraft(false);
  bar.querySelector('#vdSend').onclick = async () => {
    const draft = chat.pending;
    if (!draft || !chat.conv) return;
    const send = bar.querySelector('#vdSend');
    send.disabled = true;
    send.textContent = 'بيبعت…';
    try {
      const path = chat.conv + '/' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) + '.bin';
      const bytes = await encBytes(await draft.blob.arrayBuffer());
      await uploadEncrypted(bytes, path);
      await insertMsg({ conversation_id: chat.conv, sender: chat.sess.user.id, kind: 'voice', media_path: path, media_mime: draft.type, media_size: bytes.length, duration_ms: draft.ms });
      clearVoiceDraft(true);
      toast('اتبعتت الرسالة الصوتية');
    } catch (e) {
      send.disabled = false;
      send.textContent = 'إرسال';
      toast('الصوت مبعتش: ' + (e.message || ''));
    }
  };
}

/* ---------- شكل الشات والخلفية: بيتحفظوا على المحادثة وبيبانوا للطرفين ---------- */
const ST_THEME = 'jan9.chat.theme';
const BIN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9.5 4h5"/><path d="M6.5 7l.9 12.1A2 2 0 0 0 9.4 21h5.2a2 2 0 0 0 2-1.9L17.5 7"/><path d="M10.5 11v6"/><path d="M13.5 11v6"/></svg>';
const THEMES = [
  { k: 'classic', n: 'كلاسيك', c: ['#fdf6ec', '#c0392b', '#3b2a24'] },
  { k: 'rose', n: 'ورد', c: ['#fff1f4', '#c2334f', '#4a2630'] },
  { k: 'lavender', n: 'لافندر', c: ['#f5f2ff', '#7c5cc4', '#332a4d'] },
  { k: 'mint', n: 'نعناع', c: ['#f1fbf5', '#2f8f6b', '#1f3a30'] },
  { k: 'ocean', n: 'بحر', c: ['#f0f6fd', '#2f6fb0', '#20334a'] },
  { k: 'sand', n: 'رمل', c: ['#fbf4e6', '#b4802c', '#43301d'] },
  { k: 'night', n: 'ليل', c: ['#15171d', '#e2685a', '#e9e5df'] }
];
/* الخلفيات: لون صريح أو تدرّج أو نقش. الأسود هو الأول، وهو أسود فعلي (مش رمادي غامق). */
const BGS = [
  { k: 'black', n: 'أسود', css: '#000', dark: true },
  { k: 'stars', n: 'نجوم', dark: true,
    css: '#000 radial-gradient(1.3px 1.3px at 22% 18%, rgba(255,255,255,.80) 50%, transparent 51%), radial-gradient(1.1px 1.1px at 68% 42%, rgba(255,255,255,.55) 50%, transparent 51%), radial-gradient(1.5px 1.5px at 42% 78%, rgba(255,255,255,.65) 50%, transparent 51%), radial-gradient(1.2px 1.2px at 86% 84%, rgba(255,255,255,.45) 50%, transparent 51%), radial-gradient(1.1px 1.1px at 12% 62%, rgba(255,255,255,.40) 50%, transparent 51%)',
    size: '170px 170px, 230px 230px, 190px 190px, 270px 270px, 210px 210px' },
  { k: 'midnight', n: 'ليلي', css: 'linear-gradient(180deg,#0b1020 0%,#070a12 100%)', dark: true },
  { k: 'white', n: 'أبيض', css: '#ffffff' },
  { k: 'rose', n: 'وردي', css: '#ffe9ee' },
  { k: 'lavender', n: 'لافندر', css: '#efeaff' },
  { k: 'mint', n: 'نعناع', css: '#e8f8f0' },
  { k: 'sky', n: 'سماوي', css: '#e6f3fb' },
  { k: 'sand', n: 'رمل', css: '#fbf1de' },
  { k: 'sunset', n: 'غروب', css: 'linear-gradient(180deg,#ffd9c2 0%,#ffe9ee 55%,#f7e6ff 100%)' },
  { k: 'sea', n: 'بحر', css: 'linear-gradient(180deg,#dff1fb 0%,#eaf6ff 60%,#f7fbff 100%)' },
  { k: 'paper', n: 'ورق', css: '#fdf6ec repeating-linear-gradient(180deg, rgba(160,120,100,.07) 0 1px, transparent 1px 28px)' },
  { k: 'grain', n: 'حبيبات', css: '#f6efe6 radial-gradient(rgba(120,90,70,.11) 1px, transparent 1.2px)', size: '6px 6px' }
];
let themeNow = '', bgNow = '';
function parseLook(v) { const parts = String(v || '').split('~'); return [parts[0] || 'classic', parts[1] || '']; }
function lookValue() { return themeNow + (bgNow ? '~' + bgNow : ''); }
function applyLook(theme, bg, force) {
  const tk = THEMES.some((t) => t.k === theme) ? theme : 'classic';
  const bk = BGS.some((b) => b.k === bg) ? bg : '';
  if (!force && tk === themeNow && bk === bgNow) return;
  themeNow = tk; bgNow = bk;
  const html = document.documentElement;
  if (tk === 'classic') html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tk);
  const def = BGS.find((b) => b.k === bk);
  const el = document.getElementById('chat');
  if (el) {
    if (def) { el.style.background = def.css; el.style.backgroundSize = def.size || ''; }
    else { el.style.removeProperty('background'); el.style.removeProperty('background-size'); }
  }
  if (def && def.dark) html.setAttribute('data-bg-dark', '1'); else html.removeAttribute('data-bg-dark');
  try { localStorage.setItem(ST_THEME, lookValue()); } catch (e) {}
}
async function loadTheme() {
  if (!chat.conv) return;
  try {
    const v = await rpc('chat_conv_theme', { p_conv: chat.conv });
    const parts = parseLook(v);
    if (parts[0] !== themeNow || parts[1] !== bgNow) applyLook(parts[0], parts[1]);
  } catch (e) {}
}
async function saveLook() {
  if (!chat.conv) return;
  try { await rpc('chat_set_theme', { p_conv: chat.conv, p_theme: lookValue() }); }
  catch (e) { toast('الشكل مش راضي يتحفظ'); }
}
function setTheme(k) { applyLook(k, bgNow); saveLook(); }
function setBG(k) { applyLook(themeNow, k); saveLook(); }
function themePicker() {
  const old = document.querySelector('.sheet-back');
  if (old) old.remove();
  const back = make('div', 'sheet-back');
  back.innerHTML = `<div class="sheet look-sheet">
      <h3>الشكل والخلفية</h3>
      <p>الاتنين بيتحفظوا في الشات نفسه، فأي واحد فيكم يغيّرهم التاني بيشوفهم على طول.</p>
      <div class="look-lab">الشكل</div>
      <div class="th-grid">${THEMES.map((t) => `<button type="button" class="th${themeNow === t.k ? ' on' : ''}" data-k="${t.k}">
        <span class="th-dots">${t.c.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        <span class="th-n">${t.n}</span></button>`).join('')}</div>
      <div class="look-lab">الخلفية</div>
      <div class="bg-grid">${BGS.map((b) => `<button type="button" class="bgsw${bgNow === b.k ? ' on' : ''}" data-b="${b.k}" aria-label="${b.n}">
        <i style="background:${b.css}${b.size ? ';background-size:' + b.size : ''}"></i><span>${b.n}</span></button>`).join('')}<button type="button" class="bgsw${bgNow === '' ? ' on' : ''}" data-b="" aria-label="زي الشكل">
        <i class="bgsw-auto"></i><span>زي الشكل</span></button></div>
      <div class="row"><button type="button" class="go" id="thOk">تم</button></div>
    </div>`;
  document.body.appendChild(back);
  back.querySelectorAll('.th').forEach((b) => {
    b.onclick = () => {
      back.querySelectorAll('.th').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      setTheme(b.dataset.k);
    };
  });
  back.querySelectorAll('.bgsw').forEach((b) => {
    b.onclick = () => {
      back.querySelectorAll('.bgsw').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      setBG(b.dataset.b);
    };
  });
  back.querySelector('#thOk').onclick = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
}

function chatPause() {
  stopHeartbeat();
  clearInterval(chat.presTimer); chat.presTimer = 0;
  clearVoiceDraft(true);
  clearInterval(chat.timer); chat.timer = 0;
  if (chat.rec) stopRecord(true);
  chat.conv = null; chat.peer = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (chat.sess) stopHeartbeat(); }
  else if (chat.sess && !$('#chat').hidden) { startHeartbeat(); if (chat.conv) { refreshThread(true).catch(() => {}); if (!rt.ws) startRealtime(chat.conv); } }
});

/* ===================== الإشعارات + الكونسول ===================== */
const VAPID_PUB = 'BBCSr-VxWdsBR4ouNKfqchuZXHd97GmtqGdlUkaCqR0-AtHJ9FY098ps-SO08-gLgM0PYkc5cL9xbbZL5llKy1E';
const pushUI = { busy: false, sub: null };

function b64uToU8(s) {
  const p = '='.repeat((4 - (s.length % 4)) % 4);
  const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}
const pushOk = () => ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);

async function pushReg() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('sw.js'); } catch (e) { return null; }
}
async function pushStatus() {
  if (!pushOk()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'default') return 'ask';
  const reg = await pushReg();
  if (!reg) return 'unsupported';
  try { const s = await reg.pushManager.getSubscription(); return s ? 'on' : 'ask'; } catch (e) { return 'ask'; }
}
async function pushNotifState(st) {
  try {
    await api('chat_notif_state', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: chat.sess.user.id, state: st, platform: navigator.platform || '' }) });
  } catch (e) {}
}
async function pushEnable() {
  if (!pushOk()) { toast('المتصفح ده مش بيدعم الإشعارات'); return false; }
  const reg = await pushReg();
  if (!reg) { toast('مش قادر أجهّز الإشعارات'); return false; }
  const perm = await Notification.requestPermission();
  await pushNotifState(perm === 'granted' ? 'allowed' : 'denied');
  if (perm !== 'granted') { toast('من غير إذن، الإشعارات مش هتوصل'); paintPush(); return false; }
  let sub = null;
  try { sub = await reg.pushManager.getSubscription(); } catch (e) {}
  if (!sub) {
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(VAPID_PUB) }); }
    catch (e) { toast('الإشعارات مش راضية تشتغل على الجهاز ده'); return false; }
  }
  const j = sub.toJSON();
  try {
    await api('chat_push_subs?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: chat.sess.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, platform: navigator.platform || '', enabled: true }) });
  } catch (e) { toast('مش قادر أسجّل الجهاز: ' + (e.message || '')); return false; }
  pushUI.sub = sub;
  toast('الإشعارات اتفعّلت');
  paintPush();
  return true;
}
async function pushDisable() {
  try {
    const reg = await pushReg();
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) {
      await api('chat_push_subs?endpoint=eq.' + encodeURIComponent(sub.endpoint), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      await sub.unsubscribe();
    }
    toast('الإشعارات اتقفلت على الجهاز ده');
  } catch (e) { toast(e.message || 'مش قادر'); }
  paintPush();
}

function paintPush() {
  const b = document.querySelector('#chatBell');
  if (!b) return;
  pushStatus().then((st) => {
    b.dataset.st = st;
    b.textContent = st === 'denied' ? '🔕' : '🔔';
    b.title = st === 'on' ? 'الإشعارات شغالة' : (st === 'denied' ? 'الإشعارات مقفولة من المتصفح' : 'فعّل الإشعارات');
    b.classList.toggle('on', st === 'on');
  });
}

function chatHeadExtra() {
  const head = document.querySelector('.chat-head');
  if (!head || document.querySelector('#chatBell')) return;
  const bell = make('button', 'chat-bell', '🔔');
  bell.id = 'chatBell';
  bell.type = 'button';
  bell.onclick = async () => {
    const st = await pushStatus();
    if (st === 'on') pushDisable(); else pushEnable();
  };
  const cons = make('button', 'chat-console-btn', 'الكونسول');
  cons.id = 'chatConsole';
  cons.type = 'button';
  cons.onclick = openConsole;
  head.appendChild(bell);
  head.appendChild(cons);
  paintPush();
}

/* ---------- إعادة القفل ---------- */
function relock() {
  if (!state.key) return;
  state.key = null;
  state.man = null;
  state.storyBuilt = false;
  try { chatPause(); } catch (e) {}
  try { songPause(); } catch (e) {}
  const choice = $('#choice'); if (choice) choice.classList.remove('active');
  const chatEl = $('#chat'); if (chatEl) { chatEl.hidden = true; chatEl.innerHTML = ''; }
  const story = $('#story'); if (story) story.hidden = true;
  const bar = $('#musicbar'); if (bar) bar.hidden = true;
  const sw = $('#switchBtn'); if (sw) sw.hidden = true;
  const lock = $('#lock');
  if (lock) {
    lock.style.display = '';
    lock.classList.remove('out');
    lock.classList.add('active');
  }
  const pw = $('#pw'); if (pw) { pw.value = ''; try { pw.focus(); } catch (e) {} }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') relock(); });
addEventListener('pagehide', () => relock());

/* ---------- الكونسول ---------- */
const CONSOLE_CSS = [
  '.console-wrap{position:fixed;inset:0;background:rgba(20,10,14,.55);z-index:9000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:18px}',
  '.console-card{background:#fffaf4;color:#3a2a2a;border-radius:18px;max-width:520px;width:100%;padding:16px;box-shadow:0 18px 50px rgba(0,0,0,.25);font-size:14px}',
  '.console-card h3{margin:0 0 10px;font-size:16px}',
  '.console-card label{display:block;margin:10px 0 4px;font-size:12px;color:#8a6b6b}',
  '.console-card input[type=text],.console-card input[type=password],.console-card select{width:100%;padding:10px;border:1px solid #ecd9cf;border-radius:10px;background:#fff;font:inherit}',
  '.console-card .row{display:flex;gap:8px;align-items:center;margin-top:10px}',
  '.console-card .row > *{flex:1}',
  '.console-card button{border:0;border-radius:10px;padding:10px 12px;font:inherit;cursor:pointer;background:#e9d6cc;color:#4a2f2f}',
  '.console-card button.primary{background:#c0392b;color:#fff}',
  '.console-prev{margin-top:14px;border-radius:14px;background:#f3e9df;padding:10px;display:flex;gap:10px;align-items:flex-start}',
  '.console-prev .ic{width:34px;height:34px;border-radius:8px;background:#c0392b;color:#fff;display:flex;align-items:center;justify-content:center;flex:0 0 34px;overflow:hidden}',
  '.console-prev .ic img{width:100%;height:100%;object-fit:cover}',
  '.console-prev .tt{font-weight:700}',
  '.console-prev .im{margin-top:8px;border-radius:10px;overflow:hidden;max-height:140px}',
  '.console-prev .im img{width:100%;display:block}',
  '.console-people{margin-top:12px;border-top:1px dashed #e3cfc3;padding-top:10px}',
  '.console-people .p{display:flex;align-items:center;gap:8px;padding:6px 0;font-size:13px}',
  '.console-people .p b{flex:1}',
  '.tag{font-size:11px;padding:2px 8px;border-radius:999px;background:#eee;color:#666}',
  '.tag.on{background:#dff5e1;color:#1e7a34}',
  '.tag.denied{background:#fde2e2;color:#a52121}',
  '.chat-bell,.chat-console-btn{background:none;border:0;font:inherit;cursor:pointer;color:inherit;opacity:.75;padding:4px 6px}',
  '.chat-bell.on{opacity:1}',
  '.chat-console-btn{font-size:12px;opacity:.6}'
].join('\n');

function consoleStyle() {
  if (document.querySelector('#consoleStyle')) return;
  const s = document.createElement('style');
  s.id = 'consoleStyle';
  s.textContent = CONSOLE_CSS;
  document.head.appendChild(s);
}
function closeConsole() {
  const w = document.querySelector('.console-wrap');
  if (w) w.remove();
}
async function openConsole() {
  consoleStyle();
  closeConsole();
  const wrap = make('div', 'console-wrap');
  const card = make('div', 'console-card');
  wrap.appendChild(card);
  wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
  card.innerHTML = '<h3>الكونسول</h3><div id="consBody"></div>';
  document.body.appendChild(wrap);
  const body = card.querySelector('#consBody');
  body.innerHTML = '<label>PIN (من 1 لـ 4 أرقام)</label><input id="consPin" type="password" inputmode="numeric" maxlength="4" placeholder="••••"><div class="row"><button class="primary" id="consGo">دخول</button><button id="consCancel">إلغاء</button></div><div id="consErr" style="color:#a52121;margin-top:8px;font-size:12px"></div>';
  body.querySelector('#consCancel').onclick = closeConsole;
  const go = async () => {
    const pin = body.querySelector('#consPin').value.trim();
    const err = body.querySelector('#consErr');
    err.textContent = '';
    if (!/^\d{1,4}$/.test(pin)) { err.textContent = 'PIN من 1 لـ 4 أرقام'; return; }
    try {
      let r = await rpc('chat_admin_overview', { p_pin: pin });
      if (!r || !r.ok) {
        const s = await rpc('chat_admin_set', { p_pin: pin, p_patch: {} });
        if (s && s.ok) r = await rpc('chat_admin_overview', { p_pin: pin });
      }
      if (!r || !r.ok) { err.textContent = 'PIN غلط'; return; }
      consolePanel(body, pin, r);
    } catch (e) { err.textContent = String(e.message || e); }
  };
  body.querySelector('#consGo').onclick = go;
  body.querySelector('#consPin').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}
async function consolePanel(body, pin, data) {
  const st = data.settings || {};
  const people = data.people || [];
  const tagCls = (s) => (s === 'allowed' ? 'on' : (s === 'denied' ? 'denied' : ''));
  const tagTxt = (s) => (s === 'allowed' ? 'مفعّلة' : (s === 'denied' ? 'رافضة' : 'مش معروف'));
  body.innerHTML = [
    '<label>عنوان الإشعار</label>',
    '<input id="cTitle" type="text" value="' + escapeHTML(st.notif_title || '') + '">',
    '<label>نص الإشعار (اختياري)</label>',
    '<input id="cBody" type="text" value="' + escapeHTML(st.notif_body || '') + '">',
    '<label>أيقونة (رابط صورة)</label>',
    '<input id="cIcon" type="text" value="' + escapeHTML(st.notif_icon || '') + '" placeholder="https://...">',
    '<label>صورة الإشعار (رابط صورة)</label>',
    '<input id="cImage" type="text" value="' + escapeHTML(st.notif_image || '') + '" placeholder="https://...">',
    '<div class="row"><label style="margin:0;flex:0 0 auto">الإشعارات شغالة</label><input id="cEnabled" type="checkbox" ' + (st.notif_enabled === false ? '' : 'checked') + ' style="flex:0 0 auto"></div>',
    '<div class="console-prev"><div class="ic" id="pIcon">' + (st.notif_icon ? '<img src="' + escapeHTML(st.notif_icon) + '">' : '♥') + '</div>',
    '<div style="flex:1"><div class="tt" id="pTitle">' + escapeHTML(st.notif_title || '') + '</div>',
    '<div id="pBody">' + escapeHTML(st.notif_body || '') + '</div>',
    '<div class="im" id="pImg"' + (st.notif_image ? '' : ' hidden') + '>' + (st.notif_image ? '<img src="' + escapeHTML(st.notif_image) + '">' : '') + '</div>',
    '<div style="font-size:11px;color:#9b8484;margin-top:6px">كده هتظهر على الشاشة</div></div></div>',
    '<div class="row"><button class="primary" id="cSave">حفظ</button><button id="cClose">قفل</button></div>',
    '<div class="console-people"><div style="font-size:12px;color:#8a6b6b;margin-bottom:6px">الحسابات والإشعارات</div>',
    people.map((p) => '<div class="p"><b>' + escapeHTML(p.name || '') + '</b><span class="tag ' + tagCls(p.notif_state) + '">' + tagTxt(p.notif_state) + '</span><span style="font-size:11px;color:#9b8484">' + (p.devices || 0) + ' جهاز</span><button data-msg="' + p.id + '">ابعتله</button></div>').join(''),
    '</div>',
    '<div class="console-people"><div style="font-size:12px;color:#8a6b6b;margin-bottom:6px">تغيير باسورد حساب</div>',
    '<select id="cUser">' + people.map((p) => '<option value="' + p.id + '">' + escapeHTML(p.name || '') + '</option>').join('') + '</select>',
    '<div class="row"><input id="cNewPw" type="password" placeholder="الباسورد الجديد"><button id="cPwBtn">غيّر</button></div></div>'
  ].join('');

  const t = body.querySelector('#cTitle'), b2 = body.querySelector('#cBody');
  const ic = body.querySelector('#cIcon'), im = body.querySelector('#cImage');
  const paint = () => {
    body.querySelector('#pTitle').textContent = t.value || 'مبروك لقد ربحت مليون جنيه';
    body.querySelector('#pBody').textContent = b2.value || '';
    body.querySelector('#pIcon').innerHTML = ic.value ? '<img src="' + escapeHTML(ic.value) + '">' : '♥';
    const pimg = body.querySelector('#pImg');
    if (im.value) { pimg.hidden = false; pimg.innerHTML = '<img src="' + escapeHTML(im.value) + '">'; }
    else { pimg.hidden = true; pimg.innerHTML = ''; }
  };
  [t, b2, ic, im].forEach((el) => el.addEventListener('input', paint));

  body.querySelector('#cClose').onclick = closeConsole;
  body.querySelector('#cSave').onclick = async () => {
    const patch = { notif_title: t.value, notif_body: b2.value, notif_icon: ic.value, notif_image: im.value, notif_enabled: body.querySelector('#cEnabled').checked };
    try {
      const r = await rpc('chat_admin_set', { p_pin: pin, p_patch: patch });
      toast(r && r.ok ? 'اتحفظ' : 'مش اتحفظ');
    } catch (e) { toast(String(e.message || e)); }
  };
  body.querySelectorAll('[data-msg]').forEach((btn) => {
    btn.onclick = async () => {
      const uid = btn.dataset.msg;
      const p = people.find((x) => x.id === uid);
      const ua = (navigator.userAgent || '').toLowerCase();
      const ios = /iphone|ipad|ipod/.test(ua);
      const txt = ios
        ? 'فعّل الإشعارات: الإعدادات > الإشعارات > الموقع ده > اسمح، وبعدها افتح الموقع من الأيقونة على الشاشة.'
        : 'فعّل الإشعارات من قفل المتصفح > إعدادات الموقع > الإشعارات > اسمح.';
      try {
        const cid = chat.conv || await rpc('chat_open', { p_other: uid });
        await insertMsg({ conversation_id: cid, sender: chat.sess.user.id, kind: 'text', body: await encText(txt) });
        toast('اتبعتت لـ ' + (p ? p.name : ''));
      } catch (e) { toast(String(e.message || e)); }
    };
  });
  body.querySelector('#cPwBtn').onclick = async () => {
    const uid = body.querySelector('#cUser').value;
    const np = body.querySelector('#cNewPw').value;
    if (np.length < 6) { toast('الباسورد 6 حروف على الأقل'); return; }
    try {
      const r = await rpc('chat_admin_pw', { p_pin: pin, p_user: uid, p_new: np });
      toast(r && r.ok ? 'الباسورد اتغيّر' : 'مش اتغيّر');
      if (r && r.ok) body.querySelector('#cNewPw').value = '';
    } catch (e) { toast(String(e.message || e)); }
  };
}

const __chatStart = chatStart;
chatStart = function () {
  __chatStart();
  const tick = setInterval(() => {
    if (document.querySelector('.chat-head')) { chatHeadExtra(); clearInterval(tick); }
  }, 200);
  setTimeout(() => clearInterval(tick), 8000);
};
