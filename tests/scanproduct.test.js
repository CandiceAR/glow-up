/* ============================================================
   tests/scanproduct.test.js — « Scanner un produit » : un produit IDENTIFIÉ reçoit toujours une vraie analyse.
   Cas réels : Estée Lauder Advanced Night Repair et Sisley Huile Précieuse à la Rose Noire (avant : « Actifs non vérifiés »).
   Vrai code du navigateur (js/scanProduct.js + lib/actifs.js + lib/sameProduct.js), vrai catalogue, aucun réseau.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();

const holder = { innerHTML: '' };
function makeCtx(answers, fetchImpl) {
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    location: { search: '', href: '', origin: '', hostname: 'localhost' }, AbortController, setTimeout, clearTimeout, JSON, Promise,
    AppState: { questionnaire: { answers }, routine: { ruleApplied: true, matin: [], soir: [] }, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] } },
    document: { getElementById: id => (id === 'scanProductContent' ? holder : null) },
    apiUrl: p => 'http://test' + p, fetch: fetchImpl || (async () => { throw new Error('pas de réseau'); }),
    Image: class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } }, showToast() {}, sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} }
  };
  ctx.window = ctx;      // comme dans le navigateur : window = l'espace global
  vm.createContext(ctx);
  ['lib/sameProduct.js', 'lib/actifs.js', 'js/ageGuard.js', 'js/skinConcern.js', 'js/scanProduct.js'].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  vm.runInContext('globalThis.SP = ScanProduct; globalThis.AG = (typeof AgeGuard!=="undefined")?AgeGuard:null;', ctx);
  return ctx;
}
const ANS = { skinType: 'seche', ageGroup: '40+', complexes: ['rides', 'deshydratation'], concerns: ['rides'], labels: [] };

(async () => {
  console.log('── Estée Lauder Advanced Night Repair : reconnu malgré accents, casse, nom partiel, sigle ──');
  const ctx = makeCtx(ANS);
  const SP = ctx.SP;
  const names = [
    { brand: 'Estée Lauder', name: 'Advanced Night Repair' }, { brand: 'ESTEE LAUDER', name: 'ADVANCED NIGHT REPAIR' },
    { brand: 'Estee Lauder', name: 'ANR' }, { brand: 'Estée Lauder', name: 'Advanced Night Repair Sérum 50 ml' },
    { brand: 'Estée Lauder', name: 'Advanced Night Repair Sérum Multi-Récupération' }, { brand: 'Estée Lauder', name: 'Advanced Night Repair Synchronized Multi-Recovery Complex' }
  ];
  for (const n of names) {
    const prod = Object.assign({ category: 'serum', keyActives: [] }, n);
    const c = await SP._findCompo(prod);
    check('« ' + n.brand + ' ' + n.name + ' » → composition du catalogue (vérifiée)', c.level === 'verified' && c.via === 'catalogue', c.level + '/' + c.via);
  }
  const anr = await SP._findCompo({ brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum' });
  const ids = anr.actifs.map(a => a.id);
  check('actifs clés de l\'ANR lus dans la vraie liste : Bifida, hyaluronate, tripeptide, vitamine E, caféine, baobab',
    ['bifida', 'ha', 'peptide', 'caffeine', 'baobab'].every(i => ids.includes(i)), ids.join(','));
  const f = SP.computeFacts({ brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum', keyActives: [] }, anr);
  check('verdict tranché (jamais « unknown ») pour un produit du catalogue', f.verdict !== 'unknown', f.verdict);
  check('après 35 ans : l\'écran dit combien des 6 actifs phares le produit contient (ici 2 : hyaluronique + peptides)', f.flagship && f.flagship.have.length === 2 && f.flagship.all.length === 6, JSON.stringify(f.flagship));
  check('matin ET soir', /Matin et soir/.test(f.moment), f.moment);
  ctx.AppState.questionnaire.answers = ANS;

  console.log('\n── Sisley Huile Précieuse à la Rose Noire : liste de 19 ingrédients (page source du 24/11/2026) ──');
  const sis = [{ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire' }, { brand: 'SISLEY', name: 'huile precieuse a la rose noire' }, { brand: 'Sisley', name: 'Black Rose Precious Face Oil' }];
  for (const n of sis) {
    const c = await SP._findCompo(Object.assign({ category: 'oil', keyActives: [] }, n));
    check('« ' + n.name + ' » reconnue (fiche du catalogue), composition vérifiée', c.level === 'verified' && c.via === 'catalogue', c.level + '/' + c.via);
  }
  const so = await SP._findCompo({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil', keyActives: [] });
  check('parfum et allergènes (limonène, linalol, géraniol, citral, eugénol, citronellol) lus dans la liste', so.fragrance.parfum && ['limonène', 'linalol', 'géraniol', 'citral', 'eugénol', 'citronellol'].every(x => so.fragrance.allergens.includes(x)));
  check('squalène, insaponifiables d’avocat, vitamine E et padina lus dans la liste', ['squalene', 'avocado', 'vite', 'padina'].every(i => so.actifs.some(a => a.id === i)), so.actifs.map(a => a.id).join(','));
  check('« 3 à 7 gouttes, matin ou soir » repris tel que donné', /Matin ou soir.*3 à 7 gouttes/.test(so.moment), so.moment);
  const fs1 = SP.computeFacts({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil', keyActives: [] }, so);
  check('verdict tranché malgré l\'estimation', fs1.verdict !== 'unknown', fs1.verdict);
  check('peau normale : simple information sur le parfum, sans dramatiser', /sans souci pour la plupart/.test(fs1.fragranceNote), fs1.fragranceNote);
  // peau sensible
  ctx.AppState.questionnaire.answers = Object.assign({}, ANS, { skinType: 'sensible' });
  const fs2 = SP.computeFacts({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil', keyActives: [] }, so);
  check('peau sensible : conseil de petit test', /petit test/.test(fs2.fragranceNote), fs2.fragranceNote);
  // grossesse
  ctx.AppState.questionnaire.answers = Object.assign({}, ANS, { labels: ['grossesse'] });
  const fs3 = SP.computeFacts({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil', keyActives: [] }, so);
  check('grossesse : verdict « avec précautions » + avis du médecin / sage-femme (huiles essentielles)', fs3.verdict === 'orange' && /sage-femme/.test(fs3.fragranceNote), fs3.verdict + ' | ' + fs3.fragranceNote);

  console.log('\n── Produit inconnu du catalogue ──');
  ctx.AppState.questionnaire.answers = ANS;
  const unk = { brand: 'Marque Inconnue', name: 'Sérum Éclat Vitamine C', category: 'serum', keyActives: ['vitamine C', 'acide hyaluronique'] };
  const cu = await SP._findCompo(unk);
  check('sans liste trouvée (hors ligne / pas de compte) : estimation depuis les actifs connus, signalée « estimated »', cu.level === 'estimated' && cu.actifs.some(a => a.id === 'vitc') && cu.actifs.some(a => a.id === 'ha'), cu.level);
  const cn = await SP._findCompo({ brand: 'Marque Inconnue', name: 'Produit Mystère', category: 'serum', keyActives: [] });
  const fn = SP.computeFacts({ brand: 'Marque Inconnue', name: 'Produit Mystère', category: 'serum', keyActives: [] }, cn);
  check('vraiment aucune info : seul cas sans verdict tranché', cn.level === 'none' && fn.verdict === 'unknown');

  console.log('\n── Recherche automatique de la liste (serveur simulé), puis affichage ──');
  const INCI = ['Aqua', 'Glycerin', 'Niacinamide', 'Sodium Hyaluronate', 'Panthenol', 'Caprylyl Glycol', 'Phenoxyethanol', 'Xanthan Gum', 'Parfum', 'Limonene'];
  const ctx2 = makeCtx(ANS, async (url, opts) => ({ ok: true, status: 200, json: async () => ({ found: true, confidence: 'high', inciList: INCI, retrievedAt: '2026-11-23',
    actifs: [{ id: 'niacinamide', fr: 'Niacinamide (vitamine B3)', pos: 3 }, { id: 'ha', fr: 'Acide hyaluronique', pos: 4 }, { id: 'panthenol', fr: 'Panthénol (vitamine B5)', pos: 5 }],
    fragrance: { parfum: true, allergens: ['limonène'] } }) }));
  ctx2.firebase = { auth: () => ({ currentUser: { getIdToken: async () => 'tok' } }) };
  const c2 = await ctx2.SP._findCompo({ brand: 'Autre Marque', name: 'Sérum Test', category: 'serum', keyActives: [] });
  check('liste trouvée par la recherche automatique : actifs lus, niveau « vérifié »', c2.level === 'verified' && c2.via === 'recherche' && c2.actifs.length === 3, c2.level + '/' + c2.via);

  console.log('\n── Écran de résultat : plus jamais un cul-de-sac ──');
  // confirmType() lit S.product (état privé) : on renseigne via scan() simulé (identification par fetch)
  async function scanFlow(ans, prod) {
    const idRes = Object.assign({ confidence: 'high', keyActives: [] }, prod);
    const c = makeCtx(ans, async url => ({ ok: true, status: 200, json: async () => idRes }));
    const els = { scanConfName: { value: (prod.brand ? prod.brand + ' ' : '') + prod.name }, scanConfType: { value: prod.category } };
    c.document.getElementById = id => (els[id] || (id === 'scanProductContent' ? holder : null));
    c.AIConsent = { ensure: async () => true };
    await c.SP.scan('data:image/jpeg;base64,AAAA');      // identification (la compression d'image échoue proprement → photo d'origine)
    await c.SP.confirmType();                            // composition + faits + texte (IA indisponible → texte local)
    return holder.innerHTML;
  }
  const html1 = await scanFlow(ANS, { brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum' });
  check('ANR : « Actifs clés » affichés avec explications simples', /Actifs clés/.test(html1) && /Acide hyaluronique/.test(html1) && /Pour :/.test(html1) && /Quand :/.test(html1));
  check('ANR : bouton « Trouver un dupe moins cher » présent', /Trouver un dupe moins cher/.test(html1));
  check('ANR : bloc « Après 35 ans » (2 des 6 actifs phares)', /Après 35 ans/.test(html1) && /2 des 6 actifs phares/.test(html1));
  check('ANR : plus de « Actifs non vérifiés » ni de « pas de verdict tranché »', !/Actifs non vérifiés|pas de verdict tranché/.test(html1));
  const html2 = await scanFlow(ANS, { brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil' });
  check('Sisley : actifs clés lus dans la vraie liste (plus d’« estimés »), date de la composition', /Actifs clés/.test(html2) && !/estimés/.test(html2) && /Composition relevée le 24\/11\/2026/.test(html2));
  check('Sisley : parfum / allergènes mentionnés, dupe proposé', /allergènes de parfum \(limonène/.test(html2) && /Trouver un dupe moins cher/.test(html2));
  const html3 = await scanFlow(ANS, { brand: 'Marque Inconnue', name: 'Produit Mystère', category: 'serum' });
  check('produit sans aucune info : l\'écran propose quand même le moment d\'usage, le dupe et un autre scan', /Comment l'utiliser/.test(html3) && /Trouver un dupe moins cher/.test(html3) && /Scanner un autre produit/.test(html3) && !/Actifs non vérifiés/.test(html3));

  console.log('\n── Noms plus longs : reconnus (règle générale, pas codée pour un produit) ──');
  const SPx = ctx.SameProduct;
  check('Sisley « Huile Précieuse à la Rose Noire, Nutrition Anti-Âge, 25 ml » = la fiche « Huile Précieuse à la Rose Noire »', SPx.same({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire, Nutrition Anti-Âge, 25 ml' }, { brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire' }));
  const long1 = await SP._findCompo({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire, Nutrition Anti-Âge, 25 ml', category: 'oil', keyActives: [] });
  check('le scan reconnaît ce nom complet (fiche du catalogue)', long1.via === 'catalogue' && long1.level === 'verified', long1.via);
  check('autre marque : jamais le même produit', !SPx.same({ brand: 'Clarins', name: 'Huile Précieuse à la Rose Noire Nutrition Anti-Âge' }, { brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire' }));
  check('un mot de variante en plus (Teinté, Intense…) : produit différent',
    !SPx.same({ brand: 'La Roche-Posay', name: 'Effaclar Duo Unifiant Teinté' }, { brand: 'La Roche-Posay', name: 'Effaclar Duo Unifiant' }) &&
    !SPx.same({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire Nutrition Anti-Âge Intense' }, { brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire' }));
  check('un pourcentage ou un nombre en plus : produit différent', !SPx.same({ brand: 'The Ordinary', name: 'Niacinamide 10% Zinc 1% Sérum 30' }, { brand: 'The Ordinary', name: 'Niacinamide 10% Zinc 1% Sérum' }));

  console.log('\n── « Doublon » : seulement si les listes d’ingrédients le confirment ──');
  const mk = (id, name, inci, cat) => ({ id, brand: 'Marque T', name, category: cat || 'serum', price: 20, inciNormalized: inci, inciVerificationStatus: 'verified', ingredientTags: [], active: true });
  const fill = ['glycerin', 'propanediol', 'xanthan gum', 'phenoxyethanol', 'caprylyl glycol', 'carbomer'];
  const NIA_A = mk('zt1', 'Sérum Niacinamide A', ['aqua', 'niacinamide'].concat(fill, ['panthenol']));
  const NIA_B = mk('zt2', 'Sérum Éclat B', ['aqua', 'glycerin', 'niacinamide'].concat(fill.slice(1), ['tocopherol']));
  const HA_C = mk('zt3', 'Sérum Hydra C', ['aqua', 'sodium hyaluronate'].concat(fill, ['panthenol']));
  const ctx3 = makeCtx(ANS); ctx3.AppState.products.catalog.push(NIA_A, NIA_B, HA_C);
  const slotWith = prod => { ctx3.RoutineRenderer = { resolveSection: sec => (sec === 'soir' ? [{ step: { step: 'serum', label: 'Sérum' }, key: 'soir|serum|0', product: prod }] : []) }; };
  const NIA_PROD = { brand: 'Marque T', name: 'Sérum Niacinamide A', category: 'serum', keyActives: [] };
  slotWith(NIA_B);
  const cNiaA = await ctx3.SP._findCompo(NIA_PROD);
  const fD = ctx3.SP.computeFacts(NIA_PROD, cNiaA);
  check('deux sérums avec la niacinamide en tête de liste : « doublon », avec l’actif cité', fD.slotKind === 'actifs' && /fait doublon/.test(fD.stepText) && /Niacinamide/.test(fD.stepText), fD.stepText);
  slotWith(HA_C);
  const fN = ctx3.SP.computeFacts(NIA_PROD, cNiaA);
  check('sérums sans actif commun en tête de liste : PAS de doublon, le produit s’ajoute', !fN.slotKind && !fN.replaceOffer && !/doublon/.test(fN.stepText || ''), fN.stepText);
  const anrC = await ctx3.SP._findCompo({ brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum', keyActives: [] });
  slotWith({ id: 'zt9', brand: 'Marque T', name: 'Hyaluronic Serum', category: 'serum', inciNormalized: ['aqua', 'sodium hyaluronate'].concat(fill, ['panthenol']), inciVerificationStatus: 'verified', ingredientTags: ['hyaluronique'] });
  const fA = ctx3.SP.computeFacts({ brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum', keyActives: [] }, anrC);
  check('ANR (acide hyaluronique en 12e position) face à un sérum hyaluronique : pas de doublon', !fA.slotKind && !/doublon/.test(fA.stepText || ''), fA.stepText);
  slotWith(Object.assign({}, NIA_B, { inciNormalized: undefined }));
  const fU = ctx3.SP.computeFacts(NIA_PROD, cNiaA);
  check('liste d’ingrédients inconnue d’un côté : jamais de doublon affirmé', !fU.slotKind && !/doublon/.test(fU.stepText || ''));
  ctx3.RoutineRenderer = { resolveSection: sec => (sec === 'matin' ? [{ step: { step: 'moisturizer', label: 'Crème' }, key: 'matin|moisturizer|0', product: NIA_B }] : []) };
  const CREAM = { brand: 'Marque T', name: 'Sérum Niacinamide A', category: 'moisturizer', keyActives: [] };
  const fR = ctx3.SP.computeFacts(CREAM, await ctx3.SP._findCompo(CREAM));
  check('crème / nettoyant / SPF : on parle de « même rôle » (remplacement), pas de « doublon »', fR.slotKind === 'role' && /même rôle/.test(fR.stepText) && !/doublon/.test(fR.stepText), fR.stepText);

  console.log('\n── Actif de référence absent de la liste (objectif rides) ──');
  check('ANR : « Pour Rides & ridules, l’actif de référence (rétinoïde) n’est pas dans la liste d’ingrédients »', (f.missingNotes || []).some(m => /Rides & ridules/.test(m) && /rétinoïde/.test(m) && /n’est pas dans la liste/.test(m)), JSON.stringify(f.missingNotes));
  const fPreg = makeCtx(Object.assign({}, ANS, { labels: ['grossesse'] })).SP.computeFacts({ brand: 'Estée Lauder', name: 'Advanced Night Repair', category: 'serum', keyActives: [] }, anr);
  check('enceinte : jamais de suggestion de rétinoïde', !(fPreg.missingNotes || []).some(m => /rétinoïde/.test(m)), JSON.stringify(fPreg.missingNotes));
  const cEst = await SP._findCompo({ brand: 'Marque Inconnue', name: 'Sérum Éclat Vitamine C', category: 'serum', keyActives: ['vitamine C'] });
  check('composition seulement estimée : aucune affirmation sur l’absence d’un actif', (SP.computeFacts({ brand: 'Marque Inconnue', name: 'Sérum Éclat Vitamine C', category: 'serum', keyActives: ['vitamine C'] }, cEst).missingNotes || []).length === 0);
  const RET = { id: 'zt7', brand: 'Marque T', name: 'Sérum Rétinol Z', category: 'serum', inciNormalized: ['aqua', 'glycerin', 'retinol'].concat(fill), inciVerificationStatus: 'verified', ingredientTags: ['retinol'], active: true };
  const ctx4 = makeCtx(ANS); ctx4.AppState.products.catalog.push(RET);
  const RETP = { brand: 'Marque T', name: 'Sérum Rétinol Z', category: 'serum', keyActives: [] };
  const fRet = ctx4.SP.computeFacts(RETP, await ctx4.SP._findCompo(RETP));
  check('produit AVEC rétinol : rien à signaler pour l’objectif rides', !(fRet.missingNotes || []).some(m => /Rides & ridules/.test(m)), JSON.stringify(fRet.missingNotes));

  console.log('\n── ANR et huile Sisley : jamais proposés dans une routine ──');
  const refs = CAT.filter(p => /scan-references/.test(p.curatedBy || ''));
  check('les 2 fiches existent, avec « routineEligible: false »', refs.length === 2 && refs.every(p => p.routineEligible === false), refs.map(p => p.id).join(','));
  check('ANR : liste complète de 43 ingrédients (relevée le 13/10/2026) + prix 250 € pour 115 ml', (() => { const p = refs.find(x => /Advanced Night/.test(x.name)); return p && p.inciNormalized.length === 43 && p.price === 250 && p.volumeMl === 115 && p.inciLastVerifiedAt === '2026-10-13'; })());
  check('Sisley : liste de 19 ingrédients recopiée de la page source, relevée le 24/11/2026', (() => { const p = refs.find(x => /Rose Noire/.test(x.name)); return p && p.inciNormalized.length === 19 && p.inciVerificationStatus === 'verified' && p.inciLastVerifiedAt === '2026-11-24' && /incidecoder\.com\/products\/sisley-black-rose-precious-face-oil/.test(p.inciSourceUrl); })());
  check('ANR et huile Sisley ont chacune une photo', refs.every(p => /^assets\/products\/m\d+\.jpg$/.test(p.imageUrl || '') && fs.existsSync(path.join(ROOT, p.imageUrl))));
  done('Scanner un produit');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
