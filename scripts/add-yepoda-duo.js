/* Ajoute au catalogue le duo Yepoda « Double Nettoyage à l'Huile d'Olive & à l'Acide Salicylique », demandé par Candice (1/12/2026) :
   • m(n)   The Calm Balm — baume démaquillant (80 g)      : référence (scan, composition), jamais proposé seul dans une routine
   • m(n+1) The Bubble Double — mousse nettoyante (120 ml) : référence (scan, composition), jamais proposée seule dans une routine
   • m(n+2) Duo Double Nettoyage — les deux ensemble       : proposé le SOIR comme « nettoyant visage » aux peaux à boutons / points noirs
   Listes d'ingrédients : celles des pages produit INCIDecoder du 1/12/2026 (copiées telles quelles, jamais inventées).
   Prix : non fourni → AUCUN prix (rien d'inventé) ; pas de lien Amazon : à donner par Candice.
   Photo du duo : celle fournie par Candice. Photos de chaque produit : page INCIDecoder.
   Idempotent. Ne modifie ni ne supprime aucun produit existant.
   Usage : node scripts/add-yepoda-duo.js <dossier-resultats.json> <photo-duo.png>          (affiche)
           node scripts/add-yepoda-duo.js <dossier-resultats.json> <photo-duo.png> --write  (écrit le catalogue et les photos) */
'use strict';
const fs = require('fs'), path = require('path');
const sim = require('../lib/inciSim.js');
const SameProduct = require('../lib/sameProduct.js');
const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const DATE = '2026-12-01';
const UA = 'Mozilla/5.0 (compatible; GlowUpCatalogBot/1.0; +https://www.glowupskin.app/contact/)';
const FETCHED = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));      // { slug: { names:[…] } } relevé sur INCIDecoder
const DUO_PHOTO = process.argv[3];
const WRITE = process.argv.includes('--write');
const clean = s => String(s).replace(/[​ ]/g, ' ').replace(/\s+/g, ' ').trim();
const BALM = FETCHED['yepoda-the-calm-balm'].names.map(clean), FOAM = FETCHED['yepoda-the-bubble-double'].names.map(clean);
if (BALM.length !== 32 || FOAM.length !== 17) throw new Error('listes inattendues : ' + BALM.length + ' / ' + FOAM.length);

function build(o, list) {
  const A = sim.analyze(list);
  return Object.assign({
    currency: 'EUR', active: true, inciRaw: list.join(', '), inciNormalized: list.map(sim.canon),
    inciStructured: A.items.map(i => ({ inci: list[i.position - 1], normalized: i.name, position: i.position, family: i.family, function: i.func, isActive: !!i.isActive })),
    actives: A.items.filter(i => i.isActive).map(i => list[i.position - 1]),
    inciSourceKind: 'incidecoder', inciLastVerifiedAt: DATE, inciVerificationStatus: 'verified', needsReview: false, curatedBy: 'yepoda-duo-2026-12-01'
  }, o);
}

(async () => {
  let next = Math.max.apply(null, D.products.map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1;
  const mkId = () => 'm' + String(next++).padStart(3, '0');
  const idBalm = mkId(), idFoam = mkId(), idDuo = mkId();
  const FOAM_P = { brand: 'Yepoda', name: 'The Bubble Double Mousse Nettoyante à l\'Acide Salicylique et à la Grenade' };
  const BALM_P = { brand: 'Yepoda', name: 'The Calm Balm Baume Démaquillant à l\'Huile d\'Olive et de Coco' };
  const DUO_P  = { brand: 'Yepoda', name: 'Yepoda Duo Double Nettoyage à l\'Huile d\'Olive et à l\'Acide Salicylique' };
  const have = [BALM_P, FOAM_P, DUO_P].filter(x => D.products.some(p => p.brand === 'Yepoda' && p.name === x.name));
  if (have.length) { console.log('déjà présent :', have.map(x => x.name).join(' | ')); return; }

  const balm = build({ id: idBalm, ...BALM_P, category: 'cleanser', routineEligible: false, dupeEligible: false,
    description: 'Baume démaquillant à l\'huile d\'olive et de coco (80 g) : 1re étape du double nettoyage du soir, il retire maquillage et sébum.',
    aliases: ['The Calm Balm', 'Yepoda The Calm Balm', 'The Calm Balm Cleansing Balm', 'The Calm Balm Olive & Coconut Oil Cleansing Balm', 'The Calm Balm Baume Démaquillant', 'Baume Démaquillant The Calm Balm'],
    concernTags: ['purification'], ingredientTags: ['huile'], containsEssentialOils: true, weightG: 80, eveningOnly: true,
    inciSourceUrl: 'https://incidecoder.com/products/yepoda-the-calm-balm' }, BALM);
  const foam = build({ id: idFoam, ...FOAM_P, category: 'cleanser', routineEligible: false, dupeEligible: true, volumeMl: 120,
    description: 'Mousse nettoyante à l\'acide salicylique et à la grenade (120 ml) : 2e étape du double nettoyage du soir, elle purifie la peau.',
    aliases: ['The Bubble Double', 'Yepoda The Bubble Double', 'The Bubble Double Cleansing Foam', 'The Bubble Double Salicylic Acid Pomegranate Cleansing Foam', 'The Bubble Double Mousse Nettoyante', 'Mousse Nettoyante The Bubble Double'],
    skinTypeTags: ['grasse', 'mixte', 'normale'], concernTags: ['imperfections', 'acne', 'pores', 'purification'], ingredientTags: ['salicylique'], containsEssentialOils: true,
    inciSourceUrl: 'https://incidecoder.com/products/yepoda-the-bubble-double' }, FOAM);
  // Le duo : composition = la mousse PUIS le baume (les actifs de la mousse gardent leur rang ; ce n'est pas une formule unique → jamais utilisé comme dupe)
  const both = FOAM.concat(BALM.filter(x => !FOAM.some(y => sim.canon(y) === sim.canon(x))));
  const duo = build({ id: idDuo, ...DUO_P, category: 'cleanser', routineEligible: true, dupeEligible: false, eveningOnly: true, isCombo: true, components: [idBalm, idFoam],
    description: 'Duo de double nettoyage du soir : 1) le baume The Calm Balm (80 g) démaquille, 2) la mousse The Bubble Double (120 ml) à l\'acide salicylique purifie. Il remplace le nettoyant du soir.',
    aliases: ['Duo Double Nettoyage', 'Yepoda Duo Double Nettoyage', 'Yepoda Duo Double Nettoyage à l\'Huile d\'Olive & à l\'Acide Salicylique', 'Duo Double Nettoyage à l\'Huile d\'Olive & à l\'Acide Salicylique',
      'Yepoda Duo Double Nettoyage à l\'Huile d\'Olive & à l\'Acide Salicylique : Baume Démaquillant The Calm Balm (80 g) & Mousse Nettoyante The Bubble Double (120 ml)',
      'Duo Double Nettoyage Baume Démaquillant The Calm Balm & Mousse Nettoyante The Bubble Double', 'The Calm Balm & The Bubble Double', 'Double Cleansing Duo'],
    skinTypeTags: ['grasse', 'mixte', 'normale'], concernTags: ['imperfections', 'acne', 'pores', 'purification'], ingredientTags: ['salicylique', 'huile'], containsEssentialOils: true,
    inciSourceUrl: 'https://incidecoder.com/products/yepoda-the-bubble-double', inciComposite: 'mousse (The Bubble Double) puis baume (The Calm Balm)' }, both);
  duo.inciRaw = 'Mousse The Bubble Double : ' + FOAM.join(', ') + ' || Baume The Calm Balm : ' + BALM.join(', ');
  [balm, foam, duo].forEach(p => console.log(p.id, '|', p.name, '|', p.inciNormalized.length, 'ingrédients | actifs :', p.actives.join(', ') || '—'));
  if (!WRITE) return;

  // photos
  const dir = path.join(ROOT, 'assets', 'products');
  async function frontPhoto(page, id) {
    const h = await (await fetch(page, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) })).text();
    const urls = [...new Set([...h.matchAll(/https:\/\/[a-z0-9.\/_-]*incidecoder-content[^"'\s)]*_front_photo_[^"'\s)]*\.jpe?g/gi)].map(m => m[0]))];
    const u = urls.find(x => /@2x\./.test(x)) || urls.find(x => /_original\./.test(x)) || urls.find(x => /@1x\./.test(x));
    if (!u) throw new Error('aucune photo');
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(path.join(dir, id + '.jpg'), b);
    return 'assets/products/' + id + '.jpg';
  }
  for (const [p, page] of [[balm, balm.inciSourceUrl], [foam, foam.inciSourceUrl]]) {
    try { p.imageUrl = await frontPhoto(page, p.id); console.log('photo', p.id, p.imageUrl); } catch (e) { console.log('photo non récupérée', p.id, e.message); }
  }
  try {   // photo du duo : celle donnée par Candice, réduite (800 px de large, JPEG)
    const { Jimp } = require('jimp');
    const img = await Jimp.read(DUO_PHOTO); img.resize({ w: 800 });
    await img.write(path.join(dir, idDuo + '.jpg'), { quality: 85 });
    duo.imageUrl = 'assets/products/' + idDuo + '.jpg'; console.log('photo', idDuo, duo.imageUrl);
  } catch (e) { console.log('photo du duo non enregistrée :', e.message); }

  D.products.push(balm, foam, duo);
  const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
  let out = JSON.stringify(D, null, lead);
  if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
  if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(file, out);
  console.log('Écrit dans data/products-manual.json');
})();
