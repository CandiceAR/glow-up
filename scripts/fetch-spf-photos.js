/* Photos des SPF de la base SPF (data/spfProducts.json) — demandées par Candice (4/12/2026).
   Source : page produit INCIDecoder (photo de face), trouvée par recherche « marque + nom ». Une photo n'est enregistrée QUE si la page trouvée est
   très proche du produit (marque identique, mêmes mots du nom, même indice SPF) ; sinon le produit est listé « à vérifier » et reste sans photo.
   Rien d'inventé : chaque photo garde la page source dans data/spf-photos-2026-12-04.json.
   Idempotent : un produit qui a déjà une photo est ignoré. Ne supprime rien.
   Usage : node scripts/fetch-spf-photos.js            (cherche et affiche, ne télécharge rien)
           node scripts/fetch-spf-photos.js --write    (télécharge dans assets/products/spf-*.jpg et renseigne imageUrl) */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'spfProducts.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';
const WRITE = process.argv.includes('--write');
const MAX = 350 * 1024;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&amp;|&#39;/g, ' ').replace(/spf\s*(\d+)\s*\+?/g, 'spf$1 ').replace(/\+/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const NOISE = new Set(['the', 'de', 'la', 'le', 'for', 'and', 'et', 'pour', 'sun', 'sunscreen', 'protection', 'creme', 'cream', 'face', 'visage']);
const toks = (s, drop) => norm(s).split(' ').filter(t => t && !NOISE.has(t) && !(drop && drop.has(t)));
const brandOf = p => norm(p.brand).replace(/\s+/g, '');

async function getText(u) { const r = await fetch(u, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) }); return r.ok ? r.text() : ''; }

function score(p, slug) {
  const brandToks = new Set(norm(p.brand).split(' '));
  const ours = toks(p.name, brandToks), theirs = slug.split('-').filter(t => t && !brandToks.has(t) && !NOISE.has(t));
  const slugAll = slug.split('-');
  const brandHit = norm(p.brand).split(' ').every(t => slugAll.includes(t)) || slug.replace(/-/g, '').includes(brandOf(p));
  const A = new Set(ours), B = new Set(theirs); let inter = 0; A.forEach(t => { if (B.has(t)) inter++; });
  const j = (A.size + B.size - inter) ? inter / (A.size + B.size - inter) : 0;
  const spfOurs = (ours.find(t => /^spf\d+$/.test(t)) || ''), spfTheirs = (theirs.find(t => /^spf\d+$/.test(t)) || '');
  const spfOk = !spfOurs || !spfTheirs || spfOurs === spfTheirs;
  return { j, brandHit, spfOk, ok: brandHit && spfOk && j >= 0.6 };
}

(async () => {
  const report = [], todo = D.products.filter(p => !(p.imageUrl || '').trim());
  console.log(todo.length, 'SPF sans photo sur', D.products.length);
  let ok = 0, review = 0;
  for (const p of todo) {
    let best = null;
    try {
      const q = (p.brand + ' ' + p.name).replace(/SPF\s*\d+\+?/gi, '').replace(/\s+/g, ' ').trim();
      for (const query of [p.brand + ' ' + p.name, q]) {
        const h = await getText('https://incidecoder.com/search?query=' + encodeURIComponent(query));
        const slugs = [...new Set((h.match(/\/products\/[a-z0-9-]+/g) || []).filter(x => !/create/.test(x)).map(x => x.replace('/products/', '')))].slice(0, 8);
        slugs.forEach(s => { const sc = score(p, s); if (!best || sc.j + (sc.brandHit ? 1 : 0) + (sc.spfOk ? 0.5 : 0) > best.sc.j + (best.sc.brandHit ? 1 : 0) + (best.sc.spfOk ? 0.5 : 0)) best = { slug: s, sc }; });
        if (best && best.sc.ok) break;
        await sleep(300);
      }
    } catch (e) { /* on passe */ }
    const line = best ? best.slug + ' (j=' + best.sc.j.toFixed(2) + (best.sc.brandHit ? '' : ', marque ?') + (best.sc.spfOk ? '' : ', SPF ≠') + ')' : 'aucun résultat';
    if (best && best.sc.ok) { ok++; console.log('OK    ', p.id, '|', p.brand, p.name.slice(0, 40), '→', line); } else { review++; console.log('à voir', p.id, '|', p.brand, p.name.slice(0, 40), '→', line); }
    report.push({ id: p.id, brand: p.brand, name: p.name, match: best ? best.slug : null, jaccard: best ? +best.sc.j.toFixed(2) : 0, accepted: !!(best && best.sc.ok) });
    if (WRITE && best && best.sc.ok) {
      try {
        const page = 'https://incidecoder.com/products/' + best.slug, h = await getText(page);
        const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
        const orig = urls.find(u => /_original\./.test(u)), x2 = urls.find(u => /@2x\./.test(u)), x1 = urls.find(u => /@1x\./.test(u));
        let buf = null;
        for (const u of [orig, x2, x1].filter(Boolean)) {
          const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (!r.ok) continue;
          const b = Buffer.from(await r.arrayBuffer());
          if (b.length > MAX && u !== x1 && (x2 || x1)) { if (!buf) buf = b; continue; }
          buf = b; break;
        }
        if (buf) { fs.writeFileSync(path.join(ROOT, 'assets', 'products', p.id.replace('_', '-') + '.jpg'), buf); p.imageUrl = 'assets/products/' + p.id.replace('_', '-') + '.jpg'; p.imageSource = page; report[report.length - 1].saved = p.imageUrl; }
        else { report[report.length - 1].accepted = false; report[report.length - 1].note = 'page trouvée sans photo'; }
      } catch (e) { report[report.length - 1].note = 'téléchargement échoué : ' + e.message; }
    }
    await sleep(350);
  }
  console.log('\nacceptés :', ok, '| à vérifier :', review);
  if (!WRITE) return;
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  fs.writeFileSync(path.join(ROOT, 'data', 'spf-photos-2026-12-04.json'), JSON.stringify({ retrievedAt: '2026-12-04', source: 'INCIDecoder (photo de face de la page produit)', results: report }, null, 1));
  console.log('Écrit : data/spfProducts.json + data/spf-photos-2026-12-04.json,', report.filter(r => r.saved).length, 'photos enregistrées');
})();
