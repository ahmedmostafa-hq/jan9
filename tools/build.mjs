// تشفير محتوى الموقع. بياخد مجلد فيه الصور والأغنية و plan.json ويطلع data/ مشفّرة.
// الاستخدام: node tools/build.mjs <src-dir> <out-dir>
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { webcrypto as crypto, createHash } from 'node:crypto';

const [, , srcDir, outDir] = process.argv;
if (!srcDir || !outDir) { console.error('usage: node tools/build.mjs <src-dir> <out-dir>'); process.exit(1); }

const CANONICAL = '09012008';
const ITER = 600000;
const plan = JSON.parse(readFileSync(join(srcDir, 'plan.json'), 'utf8'));
const LQ = existsSync(join(srcDir, 'opt', 'lqip.json')) ? JSON.parse(readFileSync(join(srcDir, 'opt', 'lqip.json'), 'utf8')) : {};

const b64 = (buf) => Buffer.from(buf).toString('base64');
const hname = (buf) => 'p' + createHash('sha256').update(Buffer.from(buf)).digest('hex').slice(0, 16) + '.bin';
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));

async function keyFrom(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
}
async function enc(key, data) {
  const iv = rnd(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  return { iv: b64(iv), ct: new Uint8Array(ct) };
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

const salt = rnd(16);
const key = await keyFrom(CANONICAL, salt);
mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, 'data'), { recursive: true });
// نمسح الملفات القديمة: كل ملف اسمه من محتواه، فمفيش اسم بيتكرر بقيم مختلفة
for (const f of readdirSync(join(outDir, 'data'))) { if (f.endsWith('.bin')) unlinkSync(join(outDir, 'data', f)); }

const check = await enc(key, new TextEncoder().encode('ok'));
const manifest = {
  since: plan.since,
  kicker: plan.kicker || '',
  title: plan.title || '',
  messages: plan.messages || [],
  name: plan.name || '',
  stats: [],
  titleDate: plan.titleDate || '',
  nameLatin: plan.nameLatin || '',
  voice: null,
  voices: [],
  closing: plan.closing || [],
  closingSign: plan.closingSign || '',
  memoriesLabel: plan.memoriesLabel || 'memories',
  photos: [],
  audio: null
};

let n = 0;
for (const p of (plan.photos || [])) {
  const srcs = (p.srcs && p.srcs.length) ? p.srcs : (p.src ? [p.src] : []);
  const items = [];
  for (const rel of srcs) {
    const optRel = join('opt', rel);
    const useRel = existsSync(join(srcDir, optRel)) ? optRel : rel;
    const src = join(srcDir, useRel);
    if (!existsSync(src)) { console.warn('skip missing photo', rel); continue; }
    const buf = readFileSync(src);
    const out = await enc(key, buf);
    const name = hname(out.ct);
    writeFileSync(join(outDir, 'data', name), out.ct);
    const lm = LQ[rel] || {};
    items.push({ file: name, iv: out.iv, type: MIME[extname(src).toLowerCase()] || 'image/jpeg', lqip: lm.lqip || '', w: lm.w || 0, h: lm.h || 0 });
  }
  if (!items.length) continue;
  manifest.photos.push({
    items,
    line: p.line || '',
    caption: p.caption || '', date: p.date || '', bubble: p.bubble || '', owner: p.owner || ''
  });
}

if (plan.audio && Array.isArray(plan.audio.clips) && plan.audio.clips.length) {
  manifest.audio = { mode: 'clips', title: plan.audio.title || '', clips: [] };
  for (const rel of plan.audio.clips) {
    if (!existsSync(join(srcDir, rel))) { console.warn('skip missing clip', rel); continue; }
    const buf = readFileSync(join(srcDir, rel));
    const out = await enc(key, buf);
    const name = hname(out.ct);
    writeFileSync(join(outDir, 'data', name), out.ct);
    manifest.audio.clips.push({ file: name, iv: out.iv, type: MIME[extname(rel).toLowerCase()] || 'audio/mpeg' });
    console.log('clip:', basename(rel), (buf.length / 1024).toFixed(0) + 'KB');
  }
} else if (plan.audio && plan.audio.src && existsSync(join(srcDir, plan.audio.src))) {
  const src = join(srcDir, plan.audio.src);
  const buf = readFileSync(src);
  const out = await enc(key, buf);
  const name = hname(out.ct);
  writeFileSync(join(outDir, 'data', name), out.ct);
  manifest.audio = { mode: 'file', file: name, iv: out.iv, type: MIME[extname(src).toLowerCase()] || 'audio/mpeg', title: plan.audio.title || '' };
  console.log('audio file:', basename(src), (buf.length / 1048576).toFixed(2) + 'MB');
} else if (plan.audio && plan.audio.embed && plan.audio.embed.id) {
  manifest.audio = { mode: 'embed', provider: plan.audio.embed.provider || 'youtube', id: plan.audio.embed.id, title: plan.audio.title || '' };
  console.log('audio embed:', manifest.audio.provider, manifest.audio.id);
}

manifest.voices = [];
for (const v of (plan.voices || [])) {
  if (!v || !v.src || !existsSync(join(srcDir, v.src))) { console.warn('skip missing voice', v && v.src); continue; }
  const src = join(srcDir, v.src);
  const buf = readFileSync(src);
  const out = await enc(key, buf);
  const name = hname(out.ct);
  writeFileSync(join(outDir, 'data', name), out.ct);
  manifest.voices.push({ file: name, iv: out.iv, type: MIME[extname(src).toLowerCase()] || 'audio/mpeg', caption: v.caption || '' });
  console.log('voice:', basename(src), (buf.length / 1024).toFixed(0) + 'KB');
}

manifest.stats = plan.stats || [];
manifest.moment = plan.moment || '';
manifest.titleDate = plan.titleDate || '';
const manOut = await enc(key, new TextEncoder().encode(JSON.stringify(manifest)));
writeFileSync(join(outDir, 'data', 'm.bin'), manOut.ct);
writeFileSync(join(outDir, 'data', 'meta.json'), JSON.stringify({
  v: 1, kdf: 'PBKDF2', hash: 'SHA-256', iter: ITER, salt: b64(salt),
  check: { iv: check.iv, ct: b64(check.ct) },
  manifestIv: manOut.iv
}, null, 1));

// أسماء الأصول مُهشّرة: كل بناء بيجيب اسم جديد، فالكاش ما بيخلطش نسخة قديمة مع جديدة
const assetHash = (p) => createHash('sha256').update(readFileSync(join(outDir, p))).digest('hex').slice(0, 10);
const jsH = assetHash('assets/js/app.js'), cssH = assetHash('assets/css/site.css');
const jsOut = `app.${jsH}.js`, cssOut = `site.${cssH}.css`;
// بنسيب نسخ الأصول القديمة: أي لينك قديم بعتناه لازم يفضل شغال
writeFileSync(join(outDir, 'assets', 'js', jsOut), readFileSync(join(outDir, 'assets', 'js', 'app.js')));
writeFileSync(join(outDir, 'assets', 'css', cssOut), readFileSync(join(outDir, 'assets', 'css', 'site.css')));
const html = readFileSync(join(outDir, 'index.html'), 'utf8')
  .replace(/assets\/js\/app[^"']*\.js/g, 'assets/js/' + jsOut)
  .replace(/assets\/css\/site[^"']*\.css/g, 'assets/css/' + cssOut);
writeFileSync(join(outDir, 'index.html'), html);
// مدخل تاني باسم جديد مع كل بناء: الرابط ده مستحيل يجي من كاش قديم
const entry = 'start-' + jsH + '.html';
writeFileSync(join(outDir, entry), html);
// بنسيب آخر ٣ مداخل بس (كل واحد بيشاور على أصوله اللي لسه موجودة)
const starts = readdirSync(outDir).filter((f) => /^start-[0-9a-f]{10}\.html$/.test(f));
starts.sort((a, b) => statSync(join(outDir, b)).mtimeMs - statSync(join(outDir, a)).mtimeMs);
for (const f of starts.slice(3)) unlinkSync(join(outDir, f));
console.log('assets:', jsOut, cssOut);

console.log('photos:', manifest.photos.length, '| audio:', manifest.audio ? 'yes' : 'no', '| out:', outDir);
