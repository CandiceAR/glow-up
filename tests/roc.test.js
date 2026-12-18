/* tests/roc.test.js — Sérum RoC Rétinol Correxion Triple Sérum (rétinol + PDRN + acide hyaluronique) : fiche, routine du soir (sérum rétinol), scan. */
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
  const { routine } = c.RE.evaluate(answers); routine.seed = seed || 'roc1';
  c.AppState = { user: { uid, isGuest: !uid }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
const ROC = CAT.find(p => /Triple S[ée]rum/i.test(p.name) && p.brand === 'RoC');
const hasRetinol = p => p && (p.ingredientTags || []).includes('retinol');
const retinolRows = (c, sec) => c.RR.resolveSection(sec).filter(r => r.product && hasRetinol(r.product));

(async () => {
  console.log('── Catalogue : fiche du sérum RoC ──');
  check('la fiche existe : RoC, sérum, 30 ml, 42,90 €', !!ROC && ROC.category === 'serum' && ROC.volumeMl === 30 && ROC.price === 42.9 && ROC.priceVerified === true, ROC && ROC.name);
  check('37 ingrédients, aqua en premier, rétinol et PDRN (« Sodium DNA ») présents', ROC.inciNormalized.length === 37 && ROC.inciNormalized[0] === 'aqua' && ROC.inciNormalized.includes('retinol') && ROC.inciNormalized.includes('sodium dna') && ROC.inciNormalized.includes('sodium hyaluronate') && ROC.inciNormalized.includes('panthenol'));
  check('source de la liste dite honnêtement (pharmacies en ligne, à comparer avec l’emballage)', ROC.inciSourceKind === 'retailer' && /emballage/.test(ROC.inciSourceNote));
  check('RIEN d’inventé : aucun pourcentage de rétinol, aucun lien Amazon', !/\d\s?%/.test(ROC.description + ROC.name) && !ROC.amazonUrl && !ROC.shopUrl);
  check('la photo existe', ROC.imageUrl && fs.existsSync(path.join(ROOT, ROC.imageUrl)));
  check('reconnue comme sérum au rétinol par le moteur (actifs : rétinol, PDRN, acide hyaluronique)', (() => { const A = require(path.join(ROOT, 'lib', 'actifs.js')); const ids = A.detect(ROC.inciNormalized).map(x => x.id); return ids.includes('retinoid') && ids.includes('ha') && ids.includes('pdrn'); })());

  console.log('\n── Routine du soir : proposée comme sérum rétinol ──');
  const seen = new Set(), inMatin = [], found = [];
  for (let i = 0; i < 80; i++) {
    const c = await startWith('r' + i, { concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', ageGroup: '30-40', skinType: 'normale' }, 'seed' + i);
    retinolRows(c, 'soir').forEach(r => { seen.add(r.product.id); if (r.product.id === ROC.id) found.push(i); });
    retinolRows(c, 'matin').forEach(r => { if (r.product.id === ROC.id) inMatin.push(i); });
  }
  check('sur 80 routines « rides » (30-40 ans), le sérum RoC est parfois proposé comme sérum rétinol du soir (' + found.length + ' fois, parmi ' + seen.size + ' sérums rétinol différents)', found.length > 0, [...seen].join());
  check('… jamais dans la routine du matin', inMatin.length === 0);
  let c = await startWith('rx', { concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', ageGroup: '30-40', skinType: 'normale' }, 'seed' + found[0]);
  c.RR.renderResults(); const out = strip(c.holder.innerHTML);
  check('la routine affiche le produit avec son prix (42,90 €)', /RoC Rétinol Correxion Triple Sérum/.test(out) && /42,90/.test(out), out.slice(Math.max(0, out.indexOf('RoC R') - 60), out.indexOf('RoC R') + 200));
  let pregBad = [], pregN = 0;
  for (let i = 0; i < 60; i++) {
    const pc = await startWith('rp' + i, { concerns: ['rides'], complexes: ['rides'], labels: ['grossesse'], ageGroup: '30-40' }, 'seed' + i);
    ['matin', 'soir'].forEach(sec => pc.RR.resolveSection(sec).forEach(r => { if (!r.product) return; pregN++; const A = require(path.join(ROOT, 'lib', 'actifs.js')); const hit = A.detect(r.product.inciNormalized || []).some(x => x.id === 'retinoid' || (['glycolic', 'lactic', 'mandelic', 'salicylic'].includes(x.id) && x.pos <= 12)); if (hit || hasRetinol(r.product)) pregBad.push(r.product.id + ' ' + r.product.name.slice(0, 30)); }));
  }
  check('GROSSESSE : sur 60 routines (' + pregN + ' produits), aucun rétinol ni AHA / BHA en tête de liste (avant : des sérums au rétinol pouvaient être proposés)', pregBad.length === 0, [...new Set(pregBad)].join(' ; '));

  console.log('\n── Scan du sérum RoC ──');
  c = await startWith('rs', { concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', ageGroup: '30-40' });
  const idOf = (brand, name) => { const own = c.SP._ownEntry({ brand, name, category: 'serum' }); return own && own.id; };
  check('reconnu avec le nom de la boîte (français ou anglais)', ['Retinol Correxion Lissant Rides Triple Serum', 'Retinol Correxion Line Smoothing Triple Serum', 'Triple Sérum Rétinol Correxion', 'Retinol Correxion Triple Serum'].every(n => idOf('RoC', n) === ROC.id), ['Retinol Correxion Lissant Rides Triple Serum', 'Retinol Correxion Line Smoothing Triple Serum'].map(n => idOf('RoC', n)).join());
  check('pas confondu avec la crème contour des yeux RoC', idOf('RoC', 'Retinol Correxion Crème Lissante Anti-Rides Yeux') !== ROC.id);
  await scanAndAct(c, { brand: 'RoC', name: 'Retinol Correxion Lissant Rides Triple Serum', category: 'serum' }, false);
  const v = strip(c.holder.innerHTML);
  check("le scan : composition relevée le 01/12/2026, rétinoïdes + PDRN + acide hyaluronique cités, « Dans ta routine du soir », bouton Ajouter", /Composition relevée le 01\/12\/2026/.test(v) && /Rétinoïdes/.test(v) && /PDRN/.test(v) && /Acide hyaluronique/.test(v) && /Dans ta routine du soir/.test(v) && /Ajouter à ma routine/.test(v), v.slice(0, 300));
  done('Sérum RoC');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
