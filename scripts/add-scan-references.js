/* Ajoute au catalogue deux produits « de référence » demandés par Candice (écran « Scanner un produit ») :
   • Estée Lauder Advanced Night Repair (sérum) : liste INCI complète = fiche data/reference-inci.json (relevée le 13/10/2026) ;
   • Sisley Huile Précieuse à la Rose Noire : la liste INCI COMPLÈTE n'a pas été trouvée → aucune liste inventée.
     On enregistre seulement ce que la marque annonce (actifs, parfum/allergènes) dans `knownInfo`, marqué « à confirmer ».
   Ces deux produits ne sont jamais proposés dans une routine (routineEligible: false) : ils servent à reconnaître le produit scanné.
   Idempotent (clé = marque + nom). Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-scan-references.js          (liste seulement)
           node scripts/add-scan-references.js --write  (écrit le catalogue) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const refs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'reference-inci.json'), 'utf8')).refs;
const DATE = '2026-11-23';
const amazon = q => 'https://www.amazon.fr/s?k=' + encodeURIComponent(q) + '&tag=glowupapp21-21';

const anr = refs.find(r => r.key === 'estee-lauder-advanced-night-repair');
if (!anr || !Array.isArray(anr.inci) || anr.inci.length < 20) throw new Error('Fiche ANR introuvable dans data/reference-inci.json');

function structure(list) {
  const A = sim.analyze(list);
  return {
    inciNormalized: list.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: list[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => list[i.position - 1])
  };
}

const NEW = [
  Object.assign({
    name: 'Advanced Night Repair', brand: 'Estée Lauder', category: 'serum',
    aliases: ['ANR', 'Advanced Night Repair Sérum', 'Advanced Night Repair Serum', 'Advanced Night Repair Synchronized Multi-Recovery Complex',
      'Advanced Night Repair Sérum Multi-Récupération', 'Advanced Night Repair Sérum Synchronisé Multi-Récupération', 'Advanced Night Repair Sérum Réparateur de Nuit'],
    description: "Sérum à utiliser matin et soir. Il hydrate (acide hyaluronique), apaise et aide la peau à se réparer (ferment de levure, tripeptide). Contient de la caféine, de la vitamine E, de l'extrait de baobab et des colorants.",
    concernTags: ['rides', 'deshydratation', 'eclat'],
    ingredientTags: ['hyaluronique', 'sodiumhyaluronate', 'peptides', 'cafeine', 'tocopherylacetate', 'squalane'],
    price: 250, priceVerified: true, priceSource: { name: 'Prix public indiqué par Candice (format 115 ml)', url: '' }, priceRetrievedAt: DATE,
    priceNote: '115 ml à 250 € ; autres formats : 7, 15, 30, 50, 75 ml',
    volumeMl: 115, volumeSource: { type: 'indiqué par Candice', retrievedAt: DATE }, formatsMl: [7, 15, 30, 50, 75, 115],
    inciRaw: anr.inci.join(', '), inciSourceUrl: anr.source.url, inciLastVerifiedAt: anr.retrievedAt, inciVerificationStatus: 'verified',
    amazonUrl: amazon('Estée Lauder Advanced Night Repair sérum'), dupeEligible: false
  }, structure(anr.inci)),
  {
    name: 'Huile Précieuse à la Rose Noire', brand: 'Sisley', category: 'oil',
    aliases: ['Black Rose Precious Face Oil', 'Huile Précieuse Rose Noire', "Huile Précieuse à la Rose Noire Sisley", 'Black Rose Face Oil'],
    description: "Huile pour le visage, matin ou soir (3 à 7 gouttes). Elle nourrit et apaise la peau. Contient du parfum et des huiles essentielles.",
    concernTags: ['secheresse', 'rides'], ingredientTags: [],
    price: 230, priceVerified: false, priceSource: { name: 'Prix approximatif indiqué par Candice (25 ml)', url: '' }, priceRetrievedAt: DATE, priceNote: '25 ml, environ 230 €',
    volumeMl: 25, volumeSource: { type: 'indiqué par Candice', retrievedAt: DATE },
    // Informations de la MARQUE reprises telles que Candice les a données : à confirmer par la liste officielle (non trouvée)
    knownInfo: {
      status: 'à confirmer par la liste INCI officielle',
      actives: ['Padina pavonica (algue)', "insaponifiables d'avocat", 'tocophérols (vitamine E)', 'huile de prune', 'huile de caméline', 'squalane', 'rose noire', 'huiles essentielles'],
      fragrance: true, allergens: ['limonène', 'géraniol', 'citral', 'eugénol'], moment: 'matin ou soir', dropsPerUse: '3 à 7 gouttes'
    },
    inciVerificationStatus: 'missing', needsReview: true, dupeEligible: false
  }
];

const maxNum = Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0));
const key = p => (p.brand + ' ' + p.name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const have = new Set(D.products.map(key));
let n = maxNum; const added = [];
NEW.forEach(x => {
  if (have.has(key(x))) { console.log('déjà présent :', x.name); return; }
  const p = Object.assign({ id: 'm' + String(++n).padStart(3, '0') }, x, { currency: 'EUR', active: true, routineEligible: false, curatedBy: 'scan-references-2026-11-23' });
  added.push(p);
  console.log(p.id, '|', p.brand, p.name, '|', p.inciNormalized ? p.inciNormalized.length + ' ingrédients' : 'SANS liste INCI (non trouvée)');
});
console.log(added.length + ' produit(s) à ajouter.');
if (process.argv.includes('--write') && added.length) {
  D.products.push.apply(D.products, added);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
}
