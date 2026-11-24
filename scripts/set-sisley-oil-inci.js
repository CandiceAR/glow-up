/* Sisley Huile Précieuse à la Rose Noire (m620) : liste d'ingrédients trouvée sur la page produit citée, lue le 24/11/2026.
   Recopiée telle que publiée (19 ingrédients, rien ajouté). Remplace le statut « liste introuvable » posé le 23/11/2026.
   Usage : node scripts/set-sisley-oil-inci.js          (affiche)
           node scripts/set-sisley-oil-inci.js --write  (écrit le catalogue) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const LIST = ['Squalene', 'Prunus Domestica Seed Extract', 'Camelina Sativa Seed Oil', 'Persea Gratissima (Avocado) Oil Unsaponifiables', 'Tocopherol', 'Padina Pavonica Thallus Extract',
  'Rose Extract', 'Pelargonium Graveolens Oil', 'Michelia Alba Leaf Oil', 'Rosa Damascena Flower Oil', 'Caprylic/Capric Triglyceride', 'Simmondsia Chinensis (Jojoba) Seed Oil',
  'Hydrogenated Soybean Oil', 'Linalool', 'Citronellol', 'Geraniol', 'Citral', 'Limonene', 'Eugenol'];
const p = D.products.find(x => x.id === 'm620' && x.brand === 'Sisley');
if (!p) throw new Error('fiche m620 introuvable');
const A = sim.analyze(LIST);
Object.assign(p, {
  inciRaw: LIST.join(', '), inciNormalized: LIST.map(sim.canon),
  inciStructured: A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
  actives: A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]),
  inciSourceUrl: 'https://incidecoder.com/products/sisley-black-rose-precious-face-oil', inciLastVerifiedAt: '2026-11-24', inciVerificationStatus: 'verified',
  inciMatch: { source: 'incidecoder', matchedTitle: 'Sisley Black Rose Precious Face Oil', confidence: 'élevée', retrievedAt: '2026-11-24' },
  needsReview: false, containsEssentialOils: true,   // huiles essentielles (pélargonium, ylang, rose de Damas) : lues dans la liste
  ingredientTags: ['tocopherol', 'squalane']
});
delete p.knownInfo.status; p.knownInfo.note = 'Informations de la marque (moment d\'usage, nombre de gouttes) ; la composition vient de la liste d\'ingrédients ci-dessus.';
console.log(p.id, p.name, '→', LIST.length, 'ingrédients (source citée, 24/11/2026)');
if (process.argv.includes('--write')) {
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
}
