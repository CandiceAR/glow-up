/* tests/yepoda.test.js — Duo Yepoda « Double Nettoyage » : catalogue (vraies listes INCIDecoder), routine du SOIR pour peaux à boutons / points noirs, scan (remplace le nettoyant), garde-fous. */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const rules = JSON.parse(read('data/rules.json'));
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js')), RA = require(path.join(ROOT, 'lib', 'requestedActives.js'));
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const cloud = {};
let failWrites = false;
const deepMerge = (t, s) => { Object.keys(s).forEach(k => { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]); else t[k] = s[k]; }); return t; };
const undef = (o, p, out) => { if (o === undefined) out.push(p); else if (o && typeof o === 'object') Object.keys(o).forEach(k => undef(o[k], p + '.' + k, out)); return out; };

function makeApp(uid, ls) {
  const holder = { innerHTML: '' }, store = ls || {}, logs = [];
  const db = { collection: () => ({ doc: id => ({
    set: async (d, o) => {
      if (failWrites) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
      const u = undef(d, '', []); if (u.length) throw new Error('Unsupported field value: undefined ' + u[0]);
      cloud[id] = o && o.merge ? deepMerge(cloud[id] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d));
    },
    get: async () => ({ exists: !!cloud[id], data: () => JSON.parse(JSON.stringify(cloud[id] || {})) }) }) }) };
  const ctx = { console: { log() {}, warn() {}, info() {}, error: (...a) => logs.push(a.join(' ')) },
    location: { search: '', href: '', origin: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, AbortController, setTimeout, clearTimeout, JSON, Promise,
    RequestedActives: RA, RoutineVerdict: RV, AppState: null, logs, toasts: [],
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, store, sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async u => (/rules\.json/.test(String(u)) ? { ok: true, json: async () => rules } : { ok: false, status: 500, json: async () => null }), apiUrl: p => p,
    showToast: (m, t) => { ctx.toasts.push((t || 'info') + ': ' + m); }, firebase: { firestore: { FieldValue: { serverTimestamp: () => 'ts' } } },
    document: { getElementById: id => (id === 'resultsContent' || id === 'scanProductContent' || id === 'profilContent' ? holder : null), querySelectorAll: () => [], addEventListener() {} },
    Subscription: { canAccess: () => true, getPlan: () => 'glowplus', canGenerateRoutine: () => true }, holder, AIConsent: { ensure: async () => true, granted: () => true, revoke() {} },
    Image: class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } } };
  ctx.window = ctx; vm.createContext(ctx);
  ['lib/productName.js', 'lib/sameProduct.js', 'lib/actifs.js', 'js/ageGuard.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineEdit.js', 'js/routineSaver.js', 'js/firestoreProfile.js', 'js/routineRenderer.js', 'js/scanProduct.js', 'js/profil.js']
    .forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  vm.runInContext('globalThis.RE=RulesEngine;globalThis.RR=RoutineRenderer;globalThis.SP=ScanProduct;globalThis.RS=RoutineSaver;globalThis.REd=RoutineEdit;globalThis.FP=FirestoreProfile;globalThis.PF=Profil;', ctx);
  ctx.FP.init(db);
  ctx.showScreen = name => { ctx.AppState.screen = name; if (name === 'results') { ctx.RR.renderResults(); } };   // comme js/app.js
  return ctx;
}
const ANS = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] };
async function startApp(uid, budget, seed) {
  const c = makeApp(uid); await c.RE.loadRules();
  const answers = Object.assign({}, ANS, { budget: budget || 'medium' });
  const { routine } = c.RE.evaluate(answers); routine.seed = seed || 'sr1';
  c.AppState = { user: { uid, isGuest: !uid }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
async function scanAndAct(c, prod, click) {
  const spec = Object.assign({ keyActives: [], confidence: 'high' }, prod);
  c.fetch = async () => ({ ok: true, status: 200, json: async () => spec });
  c.document.getElementById = id => (id === 'scanConfName' ? { value: (spec.brand ? spec.brand + ' ' : '') + spec.name } : id === 'scanConfType' ? { value: spec.category } : c.holder);
  await c.SP.scan('data:image/jpeg;base64,AAAA'); await c.SP.confirmType();
  const html = c.holder.innerHTML;
  const state = { offer: /Remplacer « /.test(html), add: /Ajouter à ma routine/.test(html) };
  if (click !== false && (state.offer || state.add)) await c.SP.addToRoutine();
  return state;
}
async function relaunch(uid, keepLocal, from) {   // autre appareil (stockage vide) ou même appareil
  const c2 = makeApp(uid, keepLocal ? Object.assign({}, from.store) : {}); await c2.RE.loadRules();
  c2.AppState = { user: { uid, isGuest: false }, screen: 'home', questionnaire: { answers: {}, completed: false }, routine: null, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] } };
  c2.store['glow_profile_' + uid] = JSON.stringify(await c2.FP.load(uid)); c2.RS.restoreProfile(); c2.RR.renderResults(); return c2;
}

async function startWith(uid, extra, seed) {
  const c = makeApp(uid); await c.RE.loadRules();
  const answers = Object.assign({}, ANS, extra || {});
  const { routine } = c.RE.evaluate(answers); routine.seed = seed || 'yp1';
  c.AppState = { user: { uid, isGuest: !uid }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
const ACNE = { skinType: 'grasse', oiliness: 'grasse', concerns: ['acne', 'points_noirs'], complexes: [], objectives: 'peau-nette', sensitivity: 'normale' };
const FOAM = CAT.find(p => /Bubble Double/.test(p.name)), BALM = CAT.find(p => /Calm Balm/.test(p.name)), DUO = CAT.find(p => /Duo Double Nettoyage/.test(p.name));
const soirRow = c => c.RR.resolveSection('soir').find(r => r.step.step === 'cleanser');
const matinRow = c => c.RR.resolveSection('matin').find(r => r.step.step === 'cleanser');

(async () => {
  console.log('── Catalogue : trois fiches, listes d’ingrédients réelles ──');
  check('les 3 produits existent : baume (80 g), mousse (120 ml), duo', !!BALM && !!FOAM && !!DUO && BALM.weightG === 80 && FOAM.volumeMl === 120);
  check('baume : 32 ingrédients, huile d’olive en premier, noix de coco, pas d’acide salicylique', BALM.inciNormalized.length === 32 && BALM.inciNormalized[0] === 'olea europaea fruit oil' && BALM.inciNormalized.includes('cocos nucifera oil') && !BALM.inciNormalized.includes('salicylic acid'));
  check('mousse : 17 ingrédients, acide salicylique en 6e position, grenade, vitamine B12', FOAM.inciNormalized.length === 17 && FOAM.inciNormalized.indexOf('salicylic acid') === 5 && FOAM.inciNormalized.includes('punica granatum fruit extract') && FOAM.inciNormalized.includes('cyanocobalamin'));
  check('duo : composition = mousse puis baume (acide salicylique toujours en 6e position), 2 composants liés', DUO.inciNormalized.indexOf('salicylic acid') === 5 && DUO.components.join() === BALM.id + ',' + FOAM.id && DUO.isCombo === true && /mousse/.test(DUO.inciComposite));
  check('listes sourcées (INCIDecoder, 1/12/2026), huiles essentielles signalées', [BALM, FOAM, DUO].every(p => /incidecoder\.com\/products\/yepoda/.test(p.inciSourceUrl) && p.inciLastVerifiedAt === '2026-12-01' && p.containsEssentialOils === true));
  check('prix du duo : 43 € (indiqué par Candice), lien Amazon AFFILIÉ (identifiant glowupapp21-21, fiche B0G2N164LF)', DUO.price === 43 && DUO.priceVerified === true && /^https:\/\/www\.amazon\.fr\/dp\/B0G2N164LF\?tag=glowupapp21-21$/.test(DUO.amazonUrl), DUO.amazonUrl);
  check('RIEN d’inventé : ni prix ni lien pour le baume et la mousse (non donnés)', [BALM, FOAM].every(p => !p.price && !p.amazonUrl && !p.shopUrl));
  check('les photos existent', [BALM, FOAM, DUO].every(p => p.imageUrl && fs.existsSync(path.join(ROOT, p.imageUrl))));
  check('seul le duo peut être proposé dans une routine ; le duo et le baume ne servent jamais de dupe', DUO.routineEligible === true && BALM.routineEligible === false && FOAM.routineEligible === false && DUO.dupeEligible === false && BALM.dupeEligible === false);

  console.log('\n── Routine : le duo remplace le nettoyant du SOIR des peaux à boutons / points noirs ──');
  let c = await startWith('y1', ACNE);
  const s = soirRow(c), m = matinRow(c);
  check('boutons + points noirs, peau grasse : le duo est le nettoyant du soir', s && s.product && s.product.id === DUO.id, s && s.product && s.product.name);
  check('… le matin garde un nettoyant normal (le duo est une routine du soir)', m && m.product && m.product.id !== DUO.id && m.product.id !== BALM.id && m.product.id !== FOAM.id, m && m.product && m.product.name);
  c.RR.renderResults();
  const out = strip(c.holder.innerHTML);
  check('la routine affiche « Double nettoyage du soir » et le duo, avec la façon de l’utiliser', /Double nettoyage du soir/.test(out) && /Yepoda Duo Double Nettoyage/.test(out) && /Étape 1 : masse le baume/.test(out), out.slice(Math.max(0, out.indexOf('Double nettoyage') - 40), out.indexOf('Double nettoyage') + 260));
  check('ni le baume seul ni la mousse seule ne sont proposés comme nettoyant de routine', !/The Calm Balm Baume|The Bubble Double Mousse/.test(out));
  const cases = [
    ['peau sèche', { skinType: 'seche', oiliness: 'seche' }], ['peau sensible', { skinType: 'sensible' }], ['sensibilité élevée', { sensitivity: 8 }],
    ['rougeurs', { concerns: ['acne', 'rougeurs'] }], ['grossesse', { labels: ['grossesse'] }], ['pas de boutons (rides seulement)', { concerns: ['rides'], complexes: ['rides'], skinType: 'normale', oiliness: 'normale' }]];
  for (const [lab, extra] of cases) {
    const cc = await startWith('y2', Object.assign({}, ACNE, extra));
    const ss = soirRow(cc);
    check('pas de duo pour : ' + lab, !(ss && ss.product && ss.product.id === DUO.id), ss && ss.product && ss.product.name);
  }
  const low = await startWith('y3', Object.assign({}, ACNE, { budget: 'low' }));
  check('petit budget : le duo (sans prix) n’est pas proposé', !(soirRow(low) && soirRow(low).product && soirRow(low).product.id === DUO.id));
  const teen = await startWith('y4', Object.assign({}, ACNE, { ageGroup: 'moins-15' }));
  check('moins de 15 ans : la sélection passe par AgeGuard (aucune erreur, un nettoyant est proposé)', !!(soirRow(teen) && soirRow(teen).product));

  console.log('\n── Scan : on reconnaît bien chacun des trois produits ──');
  c = await startWith('y5', ACNE);
  const idOf = (brand, name) => { const own = c.SP._ownEntry({ brand, name, category: 'cleanser' }); return own && own.id; };
  check('« Yepoda The Bubble Double » → la mousse', idOf('Yepoda', 'The Bubble Double mousse nettoyante') === FOAM.id, idOf('Yepoda', 'The Bubble Double mousse nettoyante'));
  check('« Yepoda The Calm Balm » → le baume', idOf('Yepoda', 'The Calm Balm') === BALM.id, idOf('Yepoda', 'The Calm Balm'));
  const duoTitle = 'Duo Double Nettoyage à l\'Huile d\'Olive & à l\'Acide Salicylique : Baume Démaquillant The Calm Balm (80 g) & Mousse Nettoyante The Bubble Double (120 ml)';
  check('le duo (nom de la boîte) → le duo', idOf('Yepoda', duoTitle) === DUO.id, idOf('Yepoda', duoTitle));
  check('le duo (nom court) → le duo', idOf('Yepoda', 'Duo Double Nettoyage') === DUO.id, idOf('Yepoda', 'Duo Double Nettoyage'));

  console.log('\n── Scan du duo : proposer de REMPLACER le nettoyant du soir ──');
  c = await startWith('y6', Object.assign({}, ACNE, { budget: 'medium' }));
  const other = CAT.find(p => p.category === 'cleanser' && p.routineEligible !== false && !p.isCombo && p.price > 0 && p.inciNormalized && p.inciNormalized.length > 8);
  await c.REd.setChoice(soirRow(c).key, { id: other.id });
  check('départ : son nettoyant du soir est un autre produit', soirRow(c).product.id === other.id);
  const st = await scanAndAct(c, { brand: 'Yepoda', name: 'Duo Double Nettoyage à l\'Huile d\'Olive et à l\'Acide Salicylique', category: 'cleanser' }, false);
  const view = strip(c.holder.innerHTML);
  check('le scan propose « Remplacer « … » » (elle a déjà un nettoyant)', st.offer, JSON.stringify(st) + ' ' + view.slice(0, 200));
  check('… dans la routine du SOIR', /routine du soir/.test(view) || /du soir/.test(view), view.slice(0, 500));
  await c.SP.addToRoutine();
  check('après « Remplacer » : le duo est le nettoyant du soir, le nettoyant du matin n’a pas bougé', soirRow(c).product.id === DUO.id && soirRow(c).overridden === true && matinRow(c).product.id !== DUO.id);
  const c2 = await relaunch('y6', false);
  check('et il reste après relance sur un autre appareil', soirRow(c2).product && soirRow(c2).product.id === DUO.id);

  console.log('\n── Scan de la mousse seule, du baume seul ──');
  c = await startWith('y7', ACNE);
  await scanAndAct(c, { brand: 'Yepoda', name: 'The Bubble Double mousse nettoyante', category: 'cleanser' }, false);
  const fv = strip(c.holder.innerHTML);
  check('la mousse seule : reconnue, acide salicylique cité, propose de remplacer un nettoyant', /salicylique/i.test(fv) && /Remplacer « /.test(fv), fv.slice(0, 300));
  c = await startWith('y8', ACNE);
  await scanAndAct(c, { brand: 'Yepoda', name: 'The Calm Balm baume démaquillant', category: 'cleanser' }, false);
  const bv = strip(c.holder.innerHTML);
  check('le baume seul : c’est un geste du soir (« du soir »)', /du soir/.test(bv), bv.slice(0, 300));
  done('Duo Yepoda');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
