/* Ajoute au catalogue The Ordinary « Retinol 0.2% in Squalane » (30 ml) : l'équivalent le plus proche du sérum Typology (même base huileuse,
   même rétinol, concentration plus faible : 0,2 % contre 0,3 %).
   • Liste d'ingrédients : page produit INCIDecoder citée, lue le 24/11/2026 (8 ingrédients, recopiée telle que publiée).
   • Prix : 8,45 € chez Lookfantastic (boutique UE), relevé le 24/11/2026 ; à reconfirmer sur la page du revendeur.
   • Photo : photo de face de la même page INCIDecoder.
   Idempotent. Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-to-retinol-02.js [--write] */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-11-24';
const PAGE = 'https://incidecoder.com/products/the-ordinary-retinol-0-2-in-squalane';
const SHOP = 'https://eu.lookfantastic.com/p/the-ordinary-retinol-serum-0.2-in-squalane-30ml/11638501/';
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';
const LIST = ['Squalane', 'Caprylic/Capric Triglyceride', 'Simmondsia Chinensis (Jojoba) Seed Oil', 'Retinol', 'Solanum Lycopersicum (Tomato) Fruit Extract', 'Rosmarinus Officinalis (Rosemary) Leaf Extract', 'Hydroxymethoxyphenyl Decanone', 'BHT'];

(async () => {
  const brand = 'The Ordinary', name = 'The Ordinary Retinol 0.2% in Squalane';
  const dup = D.products.find(p => SameProduct.same({ brand, name }, p));
  if (dup) { console.log('déjà présent :', dup.id, dup.name); return; }
  const id = 'm' + String(Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1).padStart(3, '0');
  const A = sim.analyze(LIST);
  const p = {
    id, name, brand, category: 'serum', currency: 'EUR', price: 8.45, volumeMl: 30,
    description: 'Sérum de nuit au rétinol 0,2 % dans une base huileuse de squalane : une version douce pour commencer le rétinol. À utiliser le soir.',
    concernTags: ['rides', 'ridules'], ingredientTags: ['retinol', 'squalane'], active: true,
    shopUrl: SHOP, priceVerified: true, priceSource: { name: 'Lookfantastic (UE)', url: SHOP }, priceRetrievedAt: DATE, priceNote: '30 ml',
    volumeSource: { type: 'indiqué sur la page du revendeur', retrievedAt: DATE },
    inciRaw: LIST.join(', '), inciNormalized: LIST.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]),
    inciSourceUrl: PAGE, inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified',
    inciMatch: { source: 'incidecoder', matchedTitle: 'The Ordinary Retinol 0.2% In Squalane', confidence: 'élevée', retrievedAt: DATE },
    dupeEligible: true, needsReview: false, curatedBy: 'to-retinol-02-2026-11-24'
  };
  console.log(id, '|', name, '| 8 ingrédients | 8,45 € / 30 ml');
  if (!process.argv.includes('--write')) return;
  try {
    const h = await (await fetch(PAGE, { headers: { 'User-Agent': UA }, redirect: 'follow' })).text();
    const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
    const u = urls.find(x => /_original\./.test(x)) || urls.find(x => /@2x\./.test(x));
    const r = await fetch(u, { headers: { 'User-Agent': UA } });
    fs.writeFileSync(path.join(ROOT, 'assets', 'products', id + '.jpg'), Buffer.from(await r.arrayBuffer()));
    p.imageUrl = 'assets/products/' + id + '.jpg'; console.log('photo enregistrée :', p.imageUrl);
  } catch (e) { console.log('photo non récupérée :', e.message); }
  D.products.push(p);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
