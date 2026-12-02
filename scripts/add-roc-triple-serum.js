/* Ajoute au catalogue le sérum RoC « Rétinol Correxion Triple Sérum » (rétinol + PDRN + acide hyaluronique B5), demandé par Candice (1/12/2026).
   • Liste d'ingrédients (37) : copiée telle quelle de 3 pharmacies en ligne françaises qui donnent EXACTEMENT la même liste, dans le même ordre
     (parapharmadirect.com, pharmashopi.com, soin-et-nature.com — relevé du 1/12/2026). Ce n'est PAS la page officielle de la marque (fermée aux robots) :
     à comparer avec l'emballage. Le site INCIDecoder n'a pas ce produit. Les listes d'autres sérums RoC (Deep Wrinkle, Fill + Treat…) sont d'autres formules : non utilisées.
   • Prix 42,90 € pour 30 ml : relevé sur la page de la marque par Candice (capture du 1/12/2026). Pas de lien Amazon fourni : aucun lien inventé.
   • Photo : celle fournie par Candice.
   • Usage : sérum au rétinol proposé le soir (choix de Candice). Le pourcentage de rétinol n'est pas publié : on n'en affiche aucun.
   Idempotent. Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-roc-triple-serum.js <photo.png>          (affiche)
           node scripts/add-roc-triple-serum.js <photo.png> --write  (écrit le catalogue et la photo) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-12-01';
const PHOTO = process.argv[2];
const LIST = ['Aqua (Water/Eau)', 'Isononyl Isononanoate', 'Caprylic/Capric Triglyceride', 'Bis-Stearyl Dimethicone', 'Propanediol', 'Pentaerythrityl Tetraisostearate', 'Diglycerin',
  'Hydrogenated Poly(C6-20 Olefin)', 'Acrylates/C10-30 Alkyl Acrylate Crosspolymer', 'Panthenol', 'Hydroxyacetophenone', 'HDI/Trimethylol Hexyllactone Crosspolymer', 'Caprylyl Glycol',
  'Retinol', 'Sodium Polyglutamate', 'Sodium Hydroxide', 'Polyglycerin-3', 'Undecane', 'Glycerin', 'Dilauryl Thiodipropionate', 'Pentaerythrityl Tetra-di-t-butyl Hydroxyhydrocinnamate',
  'Cellulose Gum', 'Tridecane', 'Benzotriazolyl Dodecyl p-Cresol', 'Panax Ginseng Callus Culture Extract', 'Polyglycerin-4', 'Alcohol', 'Octyldodecanol', 'Tocopheryl Acetate',
  'Tris(Tetramethylhydroxypiperidinol) Citrate', 'Sodium DNA', 'Sorbitan Oleate', 'Sodium Hyaluronate', 'Trisodium Ethylenediamine Disuccinate', '1,2-Hexanediol', 'Citric Acid', 'Red 28 Lake (CI 45410)'];
if (LIST.length !== 37) throw new Error('liste inattendue : ' + LIST.length);

(async () => {
  const brand = 'RoC', name = 'RoC Rétinol Correxion Triple Sérum Lissant Rides';
  const dup = D.products.find(p => SameProduct.same({ brand, name }, p));
  if (dup) { console.log('déjà présent :', dup.id, dup.name); return; }
  const id = 'm' + String(Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1).padStart(3, '0');
  const A = sim.analyze(LIST);
  const p = {
    id, name, brand, category: 'serum', currency: 'EUR', price: 42.9, volumeMl: 30,
    aliases: ['RoC Retinol Correxion Triple Serum', 'Retinol Correxion Triple Serum', 'RoC Retinol Correxion Line Smoothing Triple Serum', 'Retinol Correxion Lissant Rides Triple Sérum',
      'RoC Retinol Correxion Wrinkle Smoothing Triple Serum', 'Rétinol Correxion Triple Sérum', 'RoC Triple Sérum Rétinol Correxion'],
    description: 'Triple sérum microencapsulé au rétinol, à l\'acide hyaluronique et à la vitamine B5, avec du PDRN d\'origine végétale (ginseng). Pour lisser les rides, affiner le grain de peau et hydrater. Sérum au rétinol, proposé le soir.',
    concernTags: ['rides', 'ridules', 'anti_age', 'texture', 'hydratation'], ingredientTags: ['retinol', 'hyaluronique', 'panthenol', 'pdrn'], active: true,
    priceVerified: true, priceSource: { name: 'Prix relevé par Candice sur la page de la marque (RoC)', url: '' }, priceRetrievedAt: DATE, priceNote: '30 ml à 42,90 €',
    volumeSource: { type: 'indiqué sur la fiche de la marque (30 ml)', retrievedAt: DATE },
    inciRaw: LIST.join(', '), inciNormalized: LIST.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: LIST[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => LIST[i.position - 1]),
    inciSourceUrl: 'https://www.parapharmadirect.com/retinol-correxion-lissant-rides-triple-serum-roc-30ml', inciSourceKind: 'retailer',
    inciSourceNote: 'Même liste (37 ingrédients, même ordre) sur parapharmadirect.com, pharmashopi.com et soin-et-nature.com le 1/12/2026 ; page officielle de la marque non lisible : à comparer avec l\'emballage.',
    inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified', dupeEligible: true, needsReview: false, curatedBy: 'roc-triple-serum-2026-12-01',
    // Sans note clients, un produit n'entrait jamais parmi les 10 meilleurs d'une étape (note × 10 = 0). Candice veut ce sérum proposé comme sérum rétinol du soir :
    // on lui donne le score d'une note MOYENNE (4,3 / 5), pas plus. Aucune note n'est inventée ni affichée.
    routineBoost: 43, routineBoostNote: 'Mise en avant décidée par Candice le 1/12/2026 : équivaut à une note moyenne (4,3) pour le classement dans la routine ; aucune note affichée.'
  };
  console.log(id, '|', name, '|', LIST.length, 'ingrédients | actifs :', p.actives.join(', '), '| 42,90 € / 30 ml');
  if (!process.argv.includes('--write')) return;
  try {
    const { Jimp } = require('jimp');
    const img = await Jimp.read(PHOTO); img.resize({ h: 700 });
    await img.write(path.join(ROOT, 'assets', 'products', id + '.jpg'), { quality: 85 });
    p.imageUrl = 'assets/products/' + id + '.jpg'; console.log('photo enregistrée :', p.imageUrl);
  } catch (e) { console.log('photo non enregistrée :', e.message); }
  D.products.push(p);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
