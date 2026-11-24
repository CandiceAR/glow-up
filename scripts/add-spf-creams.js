/* Ajoute au catalogue (data/products-manual.json) 15 crèmes / sérums de jour avec SPF 15 ou 30 demandés par Candice.
   Données : data/spf-creams-2026-11-24.json (liste INCI recopiée telle que publiée sur la page produit citée, lue le 24/11/2026).
   Aucun prix ni lien d'achat n'est inventé : sans page française qui donne un prix, l'appli le relève elle-même au moment de la recherche.
   Le SPF (15 ou 30) est lu dans le titre de la page produit ET confirmé par la présence de filtres UV dans la liste INCI.
   Les sérums / fluides solaires sont rangés en « sunscreen » (jamais proposés comme sérum de soir).
   Idempotent (clé = marque + nom). Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-spf-creams.js          (liste seulement)
           node scripts/add-spf-creams.js --write  (écrit le catalogue) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'spf-creams-2026-11-24.json'), 'utf8'));
const DATE = SRC.retrievedAt;

function structure(list) {
  const A = sim.analyze(list);
  return {
    inciNormalized: list.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: list[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => list[i.position - 1])
  };
}

let n = Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0));
const added = [];
SRC.products.forEach(x => {
  if (x.inci.length < 10 || !x.uvFilters.length) { console.log('IGNORÉ (liste incomplète ou sans filtre UV) :', x.name); return; }
  const dup = D.products.find(p => SameProduct.same({ brand: x.brand, name: x.name }, p));
  if (dup) { console.log('déjà présent :', x.name, '=', dup.id, dup.name); return; }
  const isCream = x.category === 'moisturizer';
  const p = Object.assign({
    id: 'm' + String(++n).padStart(3, '0'), name: x.name, brand: x.brand, category: x.category, currency: 'EUR',
    description: (isCream ? 'Soin de jour' : 'Soin solaire pour le visage') + ' avec SPF' + x.spf + ' : contient des filtres UV (liste d\'ingrédients vérifiée). À appliquer le matin.',
    concernTags: x.concernTags, ingredientTags: x.ingredientTags, active: true, spfValue: x.spf,
    inciRaw: x.inci.join(', '), inciSourceUrl: 'https://incidecoder.com/products/' + x.slug, inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified',
    inciMatch: { source: 'incidecoder', matchedTitle: x.matchedTitle, confidence: 'élevée', retrievedAt: DATE },
    dupeEligible: true, needsReview: false, curatedBy: 'spf-creams-2026-11-24'
  }, structure(x.inci));
  added.push(p);
  console.log(p.id, '|', p.brand, '|', p.name, '| SPF' + x.spf, '|', p.category, '|', x.inci.length + ' ingrédients,', x.uvFilters.length + ' filtres UV');
});
console.log('\n' + added.length + ' produit(s) à ajouter.');
if (process.argv.includes('--write') && added.length) {
  D.products.push.apply(D.products, added);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
}
