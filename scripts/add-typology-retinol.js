/* Ajoute au catalogue le Typology « Sérum Rides et Ridules — Rétinol 0,3 % + Huile de ricin » (A61), demandé par Candice (24/11/2026).
   • Liste d'ingrédients (5) : celle de la fiche produit officielle de la marque, copiée par Candice le 24/11/2026.
     (La page INCIDecoder n'en montre que 4 : version plus ancienne, sans l'extrait de salicorne → on garde la liste officielle actuelle.)
   • Prix 40 € pour 30 ml et « 99 % d'ingrédients d'origine naturelle » : indiqués par Candice (fiche de la marque).
   • Photo : photo de face de la page produit INCIDecoder du même produit.
   Idempotent. Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-typology-retinol.js          (affiche)
           node scripts/add-typology-retinol.js --write  (écrit le catalogue et la photo) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-11-24';
const LIST = ['Ricinus Communis (Castor) Seed Oil', 'Caprylic/Capric Triglyceride', 'Glycine Soja (Soybean) Oil', 'Retinol', 'Salicornia Herbacea Extract'];
const PAGE = 'https://incidecoder.com/products/typology-fine-lines-wrinkles-serum-0-3-retinol';
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';

(async () => {
  const brand = 'Typology', name = 'Typology Sérum Rides et Ridules Rétinol 0,3 % + Huile de ricin';
  const dup = D.products.find(p => SameProduct.same({ brand, name }, p));
  if (dup) { console.log('déjà présent :', dup.id, dup.name); return; }
  const id = 'm' + String(Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1).padStart(3, '0');
  const A = sim.analyze(LIST);
  const p = {
    id, name, brand, category: 'serum', currency: 'EUR', price: 40, volumeMl: 30,
    description: 'Sérum de nuit au rétinol 0,3 % dans une huile de ricin : pour les rides et les ridules. 5 ingrédients, 99 % d\'origine naturelle. À utiliser le soir.',
    concernTags: ['rides', 'ridules'], ingredientTags: ['retinol'], active: true,
    priceVerified: true, priceSource: { name: 'Prix indiqué par Candice (fiche Typology)', url: '' }, priceRetrievedAt: DATE, priceNote: '30 ml à 40 €',
    volumeSource: { type: 'indiqué par Candice (fiche Typology)', retrievedAt: DATE },
    inciRaw: LIST.join(', '), inciNormalized: LIST.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]),
    inciSourceUrl: '', inciSourceKind: 'official', inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified',
    naturalOriginPct: 99, dupeEligible: true, needsReview: false, curatedBy: 'typology-retinol-2026-11-24'
  };
  console.log(id, '|', name, '| 5 ingrédients | 40 € / 30 ml');
  if (!process.argv.includes('--write')) return;
  // photo de face
  try {
    const h = await (await fetch(PAGE, { headers: { 'User-Agent': UA }, redirect: 'follow' })).text();
    const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
    const u = urls.find(x => /_original\./.test(x)) || urls.find(x => /@2x\./.test(x));
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    fs.writeFileSync(path.join(ROOT, 'assets', 'products', id + '.jpg'), Buffer.from(await r.arrayBuffer()));
    p.imageUrl = 'assets/products/' + id + '.jpg';
    console.log('photo enregistrée :', p.imageUrl);
  } catch (e) { console.log('photo non récupérée :', e.message); }
  D.products.push(p);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
