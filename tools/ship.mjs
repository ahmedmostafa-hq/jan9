// نشر سريع: بيهشّر app.js و site.css، يحدّث index.html، ويعمل مدخل جديد start-<hash>.html
// من غير ما يلمس data/ (المحتوى المشفّر بيفضل زي ما هو).
import { readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';

const h = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 10);
const jsH = h('assets/js/app.js');
const cssH = h('assets/css/site.css');
writeFileSync('assets/js/app.' + jsH + '.js', readFileSync('assets/js/app.js'));
writeFileSync('assets/css/site.' + cssH + '.css', readFileSync('assets/css/site.css'));
const html = readFileSync('index.html', 'utf8')
  .replace(/assets\/js\/app[^"']*\.js/g, 'assets/js/app.' + jsH + '.js')
  .replace(/assets\/css\/site[^"']*\.css/g, 'assets/css/site.' + cssH + '.css');
writeFileSync('index.html', html);
const entry = 'start-' + jsH + '.html';
writeFileSync(entry, html);
const starts = readdirSync('.').filter((f) => /^start-[0-9a-f]{10}\.html$/.test(f));
starts.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
for (const f of starts.slice(3)) unlinkSync(f);
console.log(JSON.stringify({ jsH, cssH, entry, kept: starts.slice(0, 3) }));
