/* Contours des yeux à l'acide hyaluronique (et à la caféine) pour la règle « cernes » — demandés par Candice (2/12/2026).
   • 10 fiches NOUVELLES : LRP Hydraphase Yeux, RoC Multi Correxion Hydrate + Plump, Aroma-Zone Sérum 5 % Caféine & Hélichryse, SVR Ampoule Refresh,
     Sephora Collection Crème Yeux Éclat, LRP Hyalu B5 Yeux, Avène Hyaluron Activ B3 Yeux, Filorga Time-Filler 5XP Yeux, Laneige Water Bank Blue, Mario Badescu Hyaluronic.
   • 3 fiches EXISTANTES sans liste d'ingrédients reçoivent leur liste (jamais écrasée si elle existe) : L'Oréal Revitalift Filler Sérum Yeux, Vichy Minéral 89 Yeux, Eucerin Hyaluron-Filler Yeux.
   • Champ booléen `containsCaffeine` sur TOUTES les fiches de contour des yeux qui ont une liste d'ingrédients (vrai si « Caffeine » est dans la liste).
   • Listes : data/eye-contours-inci-2026-12-02.json (INCIDecoder, relevé du 2/12/2026, copiées telles quelles).
   • NON ajoutés (liste introuvable, jamais inventée) : Aroma-Zone Crème Théine & Acide hyaluronique, Avène Hyaluron Activ Procedure Micro-lift Yeux & Lèvres.
   • Aucun prix ni lien d'achat : non fournis → rien d'inventé.
   Idempotent. Ne modifie ni ne supprime aucun produit existant (ajoute seulement des champs manquants).
   Usage : node scripts/add-eye-contours-ha.js          (affiche)
           node scripts/add-eye-contours-ha.js --write  (écrit le catalogue et les photos) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'eye-contours-inci-2026-12-02.json'), 'utf8'));
const DATE = '2026-12-02';
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';
const WRITE = process.argv.includes('--write');
const listOf = slug => SRC[slug].names.map(n => n.replace(/\s*\/\s*/g, '/').trim());
const hasHA = l => l.some(x => /hyaluron/i.test(x));
const hasCaf = l => l.some(x => /^caffeine$/i.test(x));

// Fiches nouvelles : [slug, marque, nom, alias, avertissement d'identité]
const NEW = [
  ['la-roche-posay-hydraphase-intense-eyes', 'La Roche-Posay', 'La Roche-Posay Hydraphase HA Yeux', ['Hydraphase HA Yeux', 'La Roche-Posay Hydraphase Intense Yeux', 'Hydraphase Intense Yeux', 'La Roche-Posay Hydraphase Intense Eyes'],
    'Liste relevée sous le nom « Hydraphase Intense Eyes » : à comparer avec la boîte « Hydraphase HA Yeux ».'],
  ['roc-multi-correxion-hydrate-plump-eye-cream', 'RoC', 'RoC Multi Correxion Hydrate + Plump Contour des Yeux', ['RoC Multi Correxion Hydrate + Plump Eye Cream', 'Multi Correxion Hydrate + Plump Eye Cream']],
  ['aroma-zone-serum-concentre-contour-des-yeux-5-cafeine-helichryse', 'Aroma-Zone', 'Aroma-Zone Sérum concentré Contour des yeux 5% Caféine & Hélichryse', ['Sérum concentré Contour des yeux 5% Caféine & Hélichryse']],
  ['svr-laboratoires-ampoule-refresh', 'SVR', 'SVR Ampoule Refresh Sérum Concentré Yeux', ['SVR Ampoule Refresh', 'Ampoule Refresh Sérum Concentré Yeux'],
    'Liste relevée sous le nom « Ampoule Refresh » : à comparer avec la boîte.'],
  ['sephora-collection-brightening-eye-cream', 'Sephora Collection', 'Sephora Collection Crème Yeux Éclat', ['Sephora Collection Brightening Eye Cream', 'Crème Yeux Éclat'],
    'Liste relevée sous le nom « Brightening Eye Cream » (éclat) : à comparer avec la boîte.'],
  ['la-roche-posay-hyalu-b5-eyes', 'La Roche-Posay', 'La Roche-Posay Hyalu B5 Yeux', ['Hyalu B5 Yeux', 'La Roche-Posay Hyalu B5 Eyes']],
  ['avene-avene-hyaluron-activ-b3-eye-cream', 'Avène', 'Avène Hyaluron Activ B3 Yeux', ['Hyaluron Activ B3 Yeux', 'Avène Hyaluron Activ B3 Eye Cream']],
  ['filorga-laboratories-time-filler-eyes-5-xp', 'Filorga', 'Filorga Time-Filler 5XP Yeux', ['Time-Filler 5XP Yeux', 'Filorga Time-Filler Eyes 5-XP']],
  ['laneige-water-bank-blue-hyaluronic-eye-cream', 'Laneige', 'Laneige Water Bank Blue Hyaluronic Eye Cream', ['Water Bank Blue Hyaluronic Eye Cream']],
  ['mario-badescu-hylaronic-eye-cream', 'Mario Badescu', 'Mario Badescu Hyaluronic Eye Cream', ['Hyaluronic Eye Cream'], 'Liste relevée sous le nom « Hylaronic Eye Cream » (faute de frappe du site) : même produit.']
];
// Fiches existantes qui reçoivent leur liste : [id, slug, avertissement]
const ATTACH = [
  ['m311', 'loreal-revitalift-derm-intensives-hyaluronic-acid-caffeine-eye-serum', 'Liste relevée sous le nom « Revitalift Derm Intensives Hyaluronic Acid + Caffeine Eye Serum » : à comparer avec la boîte.'],
  ['m314', 'vichy-mineral-89-eyes', ''],
  ['m550', 'eucerin-hyaluron-filler-eye-cream-spf15', 'Liste relevée sous le nom « Hyaluron-Filler Eye Cream SPF15 » : à comparer avec la boîte « + 3x Effect ».']
];

function inciFields(slug, note) {
  const L = listOf(slug), A = sim.analyze(L);
  return {
    inciRaw: L.join(', '), inciNormalized: L.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: L[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => L[i.position - 1]),
    inciSourceUrl: SRC[slug].url, inciSourceKind: 'incidecoder', inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified',
    ...(note ? { inciMatchNote: note } : {})
  };
}
async function frontPhoto(page, id) {
  const h = await (await fetch(page, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) })).text();
  const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
  const u = urls.find(x => /@2x\./.test(x)) || urls.find(x => /_original\./.test(x)) || urls.find(x => /@1x\./.test(x));
  if (!u) throw new Error('aucune photo');
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  fs.writeFileSync(path.join(ROOT, 'assets', 'products', id + '.jpg'), Buffer.from(await r.arrayBuffer()));
  return 'assets/products/' + id + '.jpg';
}

(async () => {
  let next = Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1;
  const added = [];
  for (const [slug, brand, name, aliases, note] of NEW) {
    if (D.products.some(p => SameProduct.same({ brand, name }, p))) { console.log('déjà présent :', name); continue; }
    const L = listOf(slug), id = 'm' + String(next++).padStart(3, '0');
    const p = Object.assign({ id, name, brand, category: 'eye', currency: 'EUR', aliases,
      description: 'Soin contour des yeux' + (hasHA(L) ? ' à l\'acide hyaluronique' : '') + (hasCaf(L) ? ' et à la caféine' : '') + ' (d\'après sa liste d\'ingrédients).',
      concernTags: ['cernes', 'hydratation'].concat(hasCaf(L) ? ['poches'] : []), ingredientTags: [].concat(hasHA(L) ? ['hyaluronique'] : [], hasCaf(L) ? ['cafeine'] : []), active: true,
      needsReview: !!note, dupeEligible: true, curatedBy: 'eye-contours-ha-2026-12-02', containsCaffeine: hasCaf(L) }, inciFields(slug, note));
    added.push([p, slug]);
  }
  const attached = [];
  for (const [id, slug, note] of ATTACH) {
    const p = D.products.find(x => x.id === id);
    if (!p) { console.log('fiche absente :', id); continue; }
    if (Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5) { console.log(id, 'a déjà une liste : conservée'); continue; }
    attached.push([p, inciFields(slug, note)]);
  }
  added.forEach(([p]) => console.log('NOUVEAU', p.id, '|', p.name, '|', p.inciNormalized.length, 'ing. | HA', hasHA(p.inciNormalized), '| caféine', p.containsCaffeine));
  attached.forEach(([p, f]) => console.log('LISTE AJOUTÉE à', p.id, '|', p.name.slice(0, 50), '|', f.inciNormalized.length, 'ing. | HA', hasHA(f.inciNormalized), '| caféine', hasCaf(f.inciNormalized)));
  if (!WRITE) return;
  for (const [p, slug] of added) { try { p.imageUrl = await frontPhoto(SRC[slug].url, p.id); } catch (e) { console.log('photo non récupérée', p.id, e.message); } }
  attached.forEach(([p, f]) => Object.assign(p, f));
  added.forEach(([p]) => D.products.push(p));
  // champ « contient de la caféine » sur tous les contours des yeux qui ont une liste
  let flagged = 0;
  D.products.filter(p => (p.category === 'eye' || p.category === 'eye_cream') && Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5).forEach(p => { const v = hasCaf(p.inciNormalized); if (p.containsCaffeine !== v) { p.containsCaffeine = v; flagged++; } });
  console.log('champ containsCaffeine renseigné sur', flagged, 'fiches de plus');
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
