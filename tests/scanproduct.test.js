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

  console.log('\n── Sisley Huile Précieuse à la Rose Noire : pas de liste INCI → estimation signalée, jamais inventée ──');
  const sis = [{ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire' }, { brand: 'SISLEY', name: 'huile precieuse a la rose noire' }, { brand: 'Sisley', name: 'Black Rose Precious Face Oil' }];
  for (const n of sis) {
    const c = await SP._findCompo(Object.assign({ category: 'oil', keyActives: [] }, n));
    check('« ' + n.name + ' » reconnue (fiche du catalogue), actifs estimés et NON vérifiés', c.level === 'estimated' && c.via === 'marque', c.level + '/' + c.via);
  }
  const so = await SP._findCompo({ brand: 'Sisley', name: 'Huile Précieuse à la Rose Noire', category: 'oil', keyActives: [] });
  check('parfum et allergènes (limonène, géraniol, citral, eugénol) signalés', so.fragrance.parfum && ['limonène', 'géraniol', 'citral', 'eugénol'].every(x => so.fragrance.allergens.includes(x)));
  check('squalane et vitamine E (tocophérols) reconnus', so.actifs.some(a => a.id === 'squalane') && so.actifs.some(a => a.id === 'vite'), so.actifs.map(a => a.id).join(','));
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
  check('Sisley : actifs estimés + UNE ligne discrète « vérifie la liste sur l\'emballage »', /Actifs clés \(estimés\)/.test(html2) && (html2.match(/vérifie la liste d’ingrédients sur l’emballage/g) || []).length === 1);
  check('Sisley : parfum / allergènes mentionnés, dupe proposé', /allergènes de parfum \(limonène/.test(html2) && /Trouver un dupe moins cher/.test(html2));
  const html3 = await scanFlow(ANS, { brand: 'Marque Inconnue', name: 'Produit Mystère', category: 'serum' });
  check('produit sans aucune info : l\'écran propose quand même le moment d\'usage, le dupe et un autre scan', /Comment l'utiliser/.test(html3) && /Trouver un dupe moins cher/.test(html3) && /Scanner un autre produit/.test(html3) && !/Actifs non vérifiés/.test(html3));

  console.log('\n── ANR et huile Sisley : jamais proposés dans une routine ──');
  const refs = CAT.filter(p => /scan-references/.test(p.curatedBy || ''));
  check('les 2 fiches existent, avec « routineEligible: false »', refs.length === 2 && refs.every(p => p.routineEligible === false), refs.map(p => p.id).join(','));
  check('ANR : liste complète de 43 ingrédients (relevée le 13/10/2026) + prix 250 € pour 115 ml', (() => { const p = refs.find(x => /Advanced Night/.test(x.name)); return p && p.inciNormalized.length === 43 && p.price === 250 && p.volumeMl === 115 && p.inciLastVerifiedAt === '2026-10-13'; })());
  check('Sisley : AUCUNE liste INCI inventée', (() => { const p = refs.find(x => /Rose Noire/.test(x.name)); return p && !p.inciNormalized && p.inciVerificationStatus === 'missing'; })());
  done('Scanner un produit');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
