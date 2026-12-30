// Pone ?v=<versión de package.json> a los JS y CSS de las páginas, para que el navegador
// los guarde en caché y solo los vuelva a descargar cuando hay una actualización.
// Uso: node tools/version-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
for (const f of fs.readdirSync(path.join(root, 'public')).filter(x => x.endsWith('.html'))) {
  const p = path.join(root, 'public', f);
  const s = fs.readFileSync(p, 'utf8').replace(/((?:src|href)="\/(?:js|assets|vendor)\/[^"?]+\.(?:js|css))(\?v=[^"]*)?"/g, `$1?v=${v}"`);
  fs.writeFileSync(p, s);
}
for (const f of ['decks.js', 'brand-tools.js']) { // scripts que se cargan solo al exportar
  const p = path.join(root, 'public', 'js', f);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/pptx-export\.js\?v=[^']*'/g, `pptx-export.js?v=${v}'`));
}
console.log('Recursos versionados con v=' + v);
