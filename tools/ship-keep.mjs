// نشر مع الحفاظ على نفس رابط المدخل: بنهشّر app.js و site.css، بنحدّث index.html
// و start-<ENTRY>.html (الرابط اللي اتبعت) على الأصول الجديدة، ومس بنلمس باقي المداخل.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const ENTRY = process.argv[2] || 'start-8f015f57f0.html';
const h = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 10);
const jsH = h('assets/js/app.js');
const cssH = h('assets/css/site.css');
writeFileSync('assets/js/app.' + jsH + '.js', readFileSync('assets/js/app.js'));
writeFileSync('assets/css/site.' + cssH + '.css', readFileSync('assets/css/site.css'));
for (const f of ['index.html', ENTRY]) {
  const html = readFileSync(f, 'utf8')
    .replace(/assets\/js\/app[^"']*\.js/g, 'assets/js/app.' + jsH + '.js')
    .replace(/assets\/css\/site[^"']*\.css/g, 'assets/css/site.' + cssH + '.css');
  writeFileSync(f, html);
}
console.log(JSON.stringify({ jsH, cssH, entry: ENTRY }));
