// Runs after `next build`. Writes out/sw.js with a precache list of every file in the
// static export, so the whole app works offline after the first visit.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const out = path.join(__dirname, '..', 'out');
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(path.relative(out, p).split(path.sep).join('/'));
  }
})(out);

const SKIP = /^(sw\.js|404\.html|_not-found|_headers|_redirects)|\.txt$|\.map$|^__next/;
const urls = [];
for (const f of files.sort()) {
  if (SKIP.test(f)) continue;
  if (f === 'index.html') urls.push('/');
  else if (f.endsWith('.html')) urls.push('/' + f.replace(/\.html$/, ''));
  else urls.push('/' + f);
}
const version = crypto.createHash('sha1').update(urls.join('\n') + files.map((f) => fs.statSync(path.join(out, f)).size).join(',')).digest('hex').slice(0, 10);
const template = fs.readFileSync(path.join(__dirname, 'sw-template.js'), 'utf8');
fs.writeFileSync(path.join(out, 'sw.js'), template.replace('__VERSION__', version).replace('__URLS__', JSON.stringify(urls)));
console.log(`sw.js: ${urls.length} files precached, version ${version}`);
