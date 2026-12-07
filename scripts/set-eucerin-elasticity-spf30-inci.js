/* Eucerin Hyaluron-Filler + Elasticity Soin de Jour SPF30 (m548) : ajoute sa liste d'ingrédients — demande de Candice (7/12/2026, règle « l'actif manquant »).
   • Liste (30 ingrédients) : INCIDecoder, fiche /products/eucerin-hyaluron-filler-elasticity-day-spf-30 (relevé du 7/12/2026). Une seule source : à comparer avec l'emballage.
     La fiche « Day Cream SPF15 » est une autre formule (m626, déjà renseignée) : non utilisée.
   • Ne change rien d'autre dans la fiche (prix, lien, photo, textes restent tels quels).
   Idempotent. Usage : node scripts/set-eucerin-elasticity-spf30-inci.js [--write] */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const file = path.join(__dirname, '..', 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-12-07';
const LIST = ['Aqua', 'Glycerin', 'Alcohol Denat', 'C12-15 Alkyl Benzoate', 'Butyl Methoxydibenzoylmethane', 'Butylene Glycol Dicaprylate/Dicaprate', 'Ethylhexyl Salicylate',
  'Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine', 'Cetearyl Alcohol', 'Dibutyl Adipate', 'Ethylhexyl Triazone', 'Phenylbenzimidazole Sulfonic Acid', 'Tapioca Starch', 'Behenyl Alcohol',
  'Silybum Marianum Seed Oil', 'Sodium Hyaluronate', 'Arctium Lappa Fruit Extract', 'Glyceryl Stearate', 'Sodium Stearoyl Glutamate', 'Xanthan Gum', 'Acrylates/C10-30 Alkyl Acrylate Crosspolymer',
  'Carbomer', 'Pentaerythrityl Tetra-Di-T-Butyl Hydroxyhydrocinnamate', 'Trisodium EDTA', 'Sodium Chloride', 'Sodium Hydroxide', 'Dimethicone', 'Ethylhexylglycerin', 'Phenoxyethanol', 'Parfum'];
if (LIST.length !== 30) throw new Error('liste inattendue : ' + LIST.length);
const p = D.products.find(x => x.id === 'm548' && /Hyaluron-Filler \+ Elasticity Soin de Jour SPF30/.test(x.name));
if (!p) throw new Error('fiche m548 introuvable');
const A = sim.analyze(LIST);
p.inciRaw = LIST.join(', ');
p.inciNormalized = LIST.map(sim.canon);
p.inciStructured = A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive }));
p.actives = A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]);
p.inciSourceUrl = 'https://incidecoder.com/products/eucerin-hyaluron-filler-elasticity-day-spf-30';
p.inciSourceKind = 'incidecoder';
p.inciSourceNote = 'Une seule source (INCIDecoder, 7/12/2026) : à comparer avec l\'emballage.';
p.inciLastVerifiedAt = DATE; p.inciVerificationStatus = 'verified';
console.log(p.id, p.name, '|', LIST.length, 'ingrédients | actifs :', p.actives.join(', '));
if (!process.argv.includes('--write')) process.exit(0);
const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
let out = JSON.stringify(D, null, lead);
if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(file, out);
console.log('Écrit dans data/products-manual.json');
