/* Ajoute au catalogue la « Crème Hydratante Visage » CeraVe SANS SPF (52 ml), proposée comme CRÈME DE NUIT — demande de Candice (7/12/2026).
   • Liste d'ingrédients (24) : INCIDecoder, deux fiches qui donnent EXACTEMENT la même liste, dans le même ordre (relevé du 7/12/2026) :
     /products/cerave-facial-moisturising-lotion-9 et /products/cerave-pm-facial-moisturizing-lotion. Elle contient bien les actifs annoncés par Candice
     (acide hyaluronique, céramides NP/AP/EOP, niacinamide, glycérine, cholestérol). L'ancienne liste « UK » (Ceramide 3 / 6 II / 1) est une formule plus ancienne : non utilisée.
   • Prix : NON fourni → aucun prix inventé (à compléter avec Candice). Pas de lien Amazon fourni → aucun lien inventé. Pas de note clients → aucune note inventée.
   • Photo : photo produit d'INCIDecoder (fiche cerave-facial-moisturising-lotion-9).
   • Les actifs, leurs bénéfices et les profils à privilégier (texte de Candice) sont enregistrés DANS la fiche (keyActives, favorProfiles) : le moteur s'en sert
     (js/routineRenderer.js, _favorBonus) ; timeOfUse: 'soir' → jamais proposée le matin.
   Idempotent. Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-cerave-creme-nuit.js            (affiche)
           node scripts/add-cerave-creme-nuit.js --write    (écrit le catalogue et la photo) */
'use strict';
const fs = require('fs'), path = require('path'), https = require('https');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-12-07';
const PHOTO_URL = 'https://incidecoder-content.storage.googleapis.com/62f19752-5d2c-4d80-8d86-49f7f1844b63/products/cerave-facial-moisturising-lotion-9/cerave-facial-moisturising-lotion-9_front_photo_300x300@3x.webp';
const LIST = ['Aqua/Water', 'Glycerin', 'Caprylic/Capric Triglyceride', 'Niacinamide', 'Cetearyl Alcohol', 'Potassium Phosphate', 'Ceramide NP', 'Ceramide AP', 'Ceramide EOP',
  'Carbomer', 'Dimethicone', 'Ceteareth-20', 'Behentrimonium Methosulfate', 'Sodium Lauroyl Lactylate', 'Sodium Hyaluronate', 'Cholesterol', 'Phenoxyethanol', 'Disodium EDTA',
  'Dipotassium Phosphate', 'Caprylyl Glycol', 'Phytosphingosine', 'Xanthan Gum', 'Polyglyceryl-3 Diisostearate', 'Ethylhexylglycerin'];
if (LIST.length !== 24) throw new Error('liste inattendue : ' + LIST.length);

const getBuf = (url, n = 0) => new Promise((res, rej) => {
  https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124' } }, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && n < 5) { r.resume(); return res(getBuf(new URL(r.headers.location, url).href, n + 1)); }
    if (r.statusCode !== 200) { r.resume(); return rej(new Error('HTTP ' + r.statusCode)); }
    const b = []; r.on('data', c => b.push(c)); r.on('end', () => res(Buffer.concat(b)));
  }).on('error', rej);
});

(async () => {
  const brand = 'CeraVe', name = 'CeraVe Crème Hydratante Visage (sans SPF) 52ml';
  const dup = D.products.find(p => SameProduct.same({ brand, name }, p));
  if (dup) { console.log('déjà présent :', dup.id, dup.name); return; }
  const id = 'm' + String(Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1).padStart(3, '0');
  const A = sim.analyze(LIST);
  const p = {
    id, name, brand, category: 'moisturizer', currency: 'EUR', volumeMl: 52,
    aliases: ['CeraVe Facial Moisturising Lotion', 'CeraVe Facial Moisturizing Lotion', 'CeraVe PM Facial Moisturizing Lotion', 'CeraVe Crème Hydratante Visage',
      'CeraVe Crème Hydratante Visage 52ml', 'CeraVe Lotion Hydratante Visage', 'CeraVe Crème de nuit hydratante'],
    description: 'Crème hydratante visage sans SPF, texture légère, à l\'acide hyaluronique, aux 3 céramides essentiels (NP, AP, EOP), à la niacinamide et au cholestérol. Hydrate, repulpe et renforce la barrière cutanée. Sans parfum, sans alcool dénaturé. Proposée comme crème de nuit.',
    routineRole: 'night_cream', timeOfUse: 'soir', texture: 'légère', freeFrom: ['parfum', 'alcool dénaturé'], priceTier: 'accessible',
    // Les actifs retenus par Candice et leur bénéfice (chacun est présent dans la liste d'ingrédients ci-dessous)
    keyActives: [
      { name: 'Acide hyaluronique', inci: ['Sodium Hyaluronate'], benefit: 'Hydratation et effet repulpant.' },
      { name: '3 céramides (NP, AP, EOP)', inci: ['Ceramide NP', 'Ceramide AP', 'Ceramide EOP'], benefit: 'Restaure et renforce la barrière cutanée.' },
      { name: 'Niacinamide', inci: ['Niacinamide'], benefit: 'Apaise et renforce la barrière cutanée.' },
      { name: 'Glycérine', inci: ['Glycerin'], benefit: 'Maintient l\'hydratation.' },
      { name: 'Cholestérol', inci: ['Cholesterol'], benefit: 'Soutient la barrière lipidique.' }
    ],
    // Profils à privilégier (bonus de classement dans la routine, jamais une exclusion)
    favorProfiles: {
      skinTypes: ['seche', 'sensible'],
      concerns: ['secheresse', 'deshydratation', 'rougeurs', 'rides', 'fermete'],
      mature: true,
      retinoidSupport: true,
      note: 'Peaux sèches et déshydratées ; sensibles, fines et fragiles ; barrière cutanée altérée ; tiraillements ; peaux matures (hydratation + réparation) ; personnes sous rétinol ou rétinal (soutien de la barrière).'
    },
    concernTags: ['hydratation', 'secheresse', 'deshydratation', 'barriere', 'sensibilite', 'rougeurs', 'anti_age'],
    ingredientTags: ['hyaluronique', 'ceramides', 'niacinamide', 'glycerine', 'cholesterol'],
    skinTypeTags: ['seche', 'sensible', 'normale', 'mixte'],
    active: true,
    inciRaw: LIST.join(', '), inciNormalized: LIST.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]),
    inciSourceUrl: 'https://incidecoder.com/products/cerave-facial-moisturising-lotion-9', inciSourceKind: 'incidecoder',
    inciSourceNote: 'Même liste (24 ingrédients, même ordre) sur deux fiches INCIDecoder (cerave-facial-moisturising-lotion-9 et cerave-pm-facial-moisturizing-lotion) le 7/12/2026 : à comparer avec l\'emballage.',
    inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified', dupeEligible: true, needsReview: true, needsReviewReason: 'Prix et lien Amazon à fournir par Candice.',
    curatedBy: 'cerave-creme-nuit-2026-12-07', curatedAt: DATE,
    // Sans note clients, un produit n'entre presque jamais dans le haut du classement (note × 10 = 0). Même règle que le sérum RoC (1/12/2026) :
    // le score d'une note MOYENNE (4,3 / 5), pas plus. Aucune note n'est inventée ni affichée. Les profils à privilégier font le reste.
    routineBoost: 43, routineBoostNote: 'Demande de Candice du 7/12/2026 (crème de nuit à privilégier pour certains profils) : équivaut à une note moyenne (4,3) pour le classement ; aucune note affichée.'
  };
  const missing = p.keyActives.flatMap(k => k.inci).filter(x => !LIST.includes(x));
  if (missing.length) throw new Error('actif absent de la liste : ' + missing.join(', '));
  console.log(id, '|', name, '|', LIST.length, 'ingrédients | actifs détectés :', p.actives.join(', '));
  if (!process.argv.includes('--write')) return;
  try {
    const buf = await getBuf(PHOTO_URL);
    const sharp = (() => { try { return require('sharp'); } catch (e) { return null; } })();
    const out = path.join(ROOT, 'assets', 'products', id + '.jpg');
    if (sharp) await sharp(buf).flatten({ background: '#ffffff' }).resize({ height: 700, withoutEnlargement: true }).jpeg({ quality: 85 }).toFile(out);
    else { fs.writeFileSync(out.replace(/\.jpg$/, '.webp'), buf); p.imageUrl = 'assets/products/' + id + '.webp'; }
    if (!p.imageUrl) p.imageUrl = 'assets/products/' + id + '.jpg';
    console.log('photo enregistrée :', p.imageUrl);
  } catch (e) { console.log('photo non enregistrée :', e.message); }
  D.products.push(p);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
