/* Récupère la photo de face de chaque produit (page produit citée dans la fiche : inciSourceUrl) et l'enregistre dans assets/products/<id>.jpg,
   puis renseigne imageUrl. Ne touche qu'aux fiches données ci-dessous, et seulement si elles n'ont pas encore d'image.
   Usage : node scripts/fetch-product-photos.js          (liste seulement)
           node scripts/fetch-product-photos.js --write  (télécharge et écrit) */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';
const WRITE = process.argv.includes('--write');
const MAX = 350 * 1024;   // au-delà, on prend la version 600 px (@2x) : l'appli reste légère

// fiches concernées : les 15 crèmes / sérums SPF (24/11/2026) + Estée Lauder Advanced Night Repair + Sisley Huile Précieuse à la Rose Noire
const ANR_PAGE = 'https://incidecoder.com/products/estee-lauder-advanced-night-repair-synchronized-multi-recovery-complex';
const ids = D.products.filter(p => p.curatedBy === 'spf-creams-2026-11-24' || p.curatedBy === 'scan-references-2026-11-23').map(p => p.id);

(async () => {
  let ok = 0, ko = 0;
  for (const id of ids) {
    const p = D.products.find(x => x.id === id);
    if (p.imageUrl) { console.log(id, 'déjà une image'); continue; }
    const page = p.inciSourceUrl || (id === 'm619' ? ANR_PAGE : '');
    if (!/^https:\/\/incidecoder\.com\/products\//.test(page)) { console.log(id, p.name, '→ pas de page source, pas de photo'); ko++; continue; }
    try {
      const h = await (await fetch(page, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) })).text();
      const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
      const orig = urls.find(u => /_original\./.test(u)), x2 = urls.find(u => /@2x\./.test(u)), x1 = urls.find(u => /@1x\./.test(u));
      let buf = null, used = '';
      for (const u of [orig, x2, x1].filter(Boolean)) {
        const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
        if (!r.ok) continue;
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length > MAX && u !== x1 && (x2 || x1)) { if (!buf) { buf = b; used = u; } continue; }
        buf = b; used = u; break;
      }
      if (!buf) { console.log(id, p.name, '→ aucune photo trouvée sur la page'); ko++; continue; }
      console.log(id, p.brand, '|', p.name, '→', Math.round(buf.length / 1024) + ' Ko', used.replace(/^.*_front_photo_/, ''));
      if (WRITE) {
        fs.writeFileSync(path.join(ROOT, 'assets', 'products', id + '.jpg'), buf);
        p.imageUrl = 'assets/products/' + id + '.jpg';
      }
      ok++;
    } catch (e) { console.log(id, p.name, '→ erreur', e.message); ko++; }
    await new Promise(r => setTimeout(r, 600));
  }
  console.log('\n' + ok + ' photo(s) trouvée(s), ' + ko + ' sans photo.');
  if (WRITE && ok) {
    const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
    let out = JSON.stringify(D, null, lead);
    if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
    if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(file, out);
    console.log('Écrit dans data/products-manual.json');
  }
})();
