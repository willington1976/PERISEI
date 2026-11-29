import { load } from 'cheerio';
import fs from 'fs';
for (const code of process.argv.slice(2)) {
  const f = fs.readdirSync('paginas').find(n => n.includes(code));
  const $ = load(fs.readFileSync('paginas/' + f, 'utf8'));
  console.log('=== ' + code + ' ===');
  $('table').each((i, t) => {
    if ($(t).find('table').length) return;
    const x = $(t).text().replace(/\s+/g, ' ').trim();
    if (/THR COORD|Longitud|RWY|Designaci/i.test(x) && /AD 2\.12|THR|RWY/i.test(x)) console.log(x.slice(0, 1500) + '\n---');
  });
}
