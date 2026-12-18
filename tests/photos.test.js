/* tests/photos.test.js — aucun produit proposé sans vraie photo (routines, alternatives, baume à lèvres, SPF), sauf si une règle dure l'exige. */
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
    RequestedActives: RA, Flagship: require(path.join(ROOT, 'lib', 'flagship.js')), RoutineVerdict: RV, AppState: null, logs, toasts: [],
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

const F = require(path.join(ROOT, 'lib', 'flagship.js'));
const real = p => !!(p && String(p.imageUrl || '').trim() && !/^data:image\/svg/i.test(String(p.imageUrl)));
let _n = 0;
async function gen(extra, seed, filter) {
  const c = makeApp('ph' + (++_n)); await c.RE.loadRules();
  const answers = Object.assign({ skinType: 'normale', ageGroup: '30-40', concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] }, extra || {});
  const { routine } = c.RE.evaluate(answers); routine.seed = seed;
  c.AppState = { user: { uid: 'ph' + _n, isGuest: false }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)).filter(filter || (() => true)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
const profiles = [{}, { skinType: 'grasse', concerns: ['acne'], complexes: ['acne'] }, { skinType: 'seche', complexes: ['secheresse', 'rides'] }, { complexes: ['cernes'], cernesLevel: 'marquees' },
  { complexes: ['cernes', 'rides'], cernesLevel: 'legeres', flagshipActive: 'hyaluronic' }, { flagshipActive: 'vitaminec' }, { flagshipActive: 'niacinamide', lipsDry: 'oui' }, { skinType: 'sensible', complexes: ['rougeurs'] }, { ageGroup: '40+', complexes: ['fermete'] }, { budget: 'high' }];
const NOPHOTO = CAT.filter(p => !real(p));

(async () => {
  console.log('── Catalogue : l’état des photos ──');
  const elig = CAT.filter(p => p.routineEligible !== false && ['cleanser', 'serum', 'moisturizer', 'eye', 'eye_cream', 'spf', 'sunscreen', 'toner', 'exfoliant', 'oil', 'mask', 'nightmask', 'mist', 'lipbalm'].includes(p.category));
  check('produits éligibles à une routine sans photo : ' + elig.filter(p => !real(p)).length + ' sur ' + elig.length + ' (surtout baumes à lèvres et contours des yeux) — jamais proposés tant qu’un autre choix existe', elig.length > 300);

  console.log('\n── Routines : aucun produit proposé sans photo ──');
  let total = 0, bad = [], noAlt = 0, altBad = [];
  for (let i = 0; i < profiles.length; i++) for (let k = 0; k < 6; k++) {
    const c = await gen(profiles[i], 'seed' + i + '_' + k);
    ['matin', 'soir'].forEach(sec => c.RR.resolveSection(sec).forEach(r => {
      if (!r.product) return; total++;
      if (!real(r.product)) bad.push(sec + ' ' + r.step.step + ' ' + r.product.id + ' ' + r.product.name.slice(0, 28));
      if (r.step.step !== 'spf') { const alts = c.RR.getAlternatives(r.step, r.product); alts.forEach(a => { if (!real(a.product)) altBad.push(r.step.step + ' → ' + a.product.id + ' ' + a.product.name.slice(0, 26)); }); }
    }));
  }
  check('sur ' + profiles.length * 6 + ' routines (' + total + ' produits proposés), tous ont une vraie photo', total > 200 && bad.length === 0, [...new Set(bad)].slice(0, 6).join(' ; '));
  check('toutes les alternatives proposées ont aussi une photo', altBad.length === 0, [...new Set(altBad)].slice(0, 6).join(' ; '));
  check('le moteur n’a jamais choisi un des produits sans photo du catalogue', !bad.some(b => NOPHOTO.some(p => b.includes(' ' + p.id + ' '))));

  console.log('\n── Baume à lèvres ──');
  let lipBad = 0, lipSeen = 0;
  for (let k = 0; k < 20; k++) {
    const c = await gen({ lipsDry: k % 2 ? 'oui' : 'non' }, 'lip' + k); c.RR.renderResults();
    const m = c.holder.innerHTML.match(/lip-care-tip-name">([^<]+)</);
    if (m) { lipSeen++; const nm = m[1].replace(/&#39;|&amp;/g, x => (x === '&amp;' ? '&' : "'")); const p = CAT.find(x => (x.brand + ' — ' + x.name) === nm || nm.includes(x.name)); if (p && !real(p)) lipBad++; }
  }
  check('le baume à lèvres conseillé a toujours une photo (' + lipSeen + ' conseils vérifiés)', lipBad === 0);

  console.log('\n── SPF : la base SPF n’a pas de photos → on prend un SPF du catalogue qui en a une ──');
  const c1 = await gen({}, 'spf1');
  c1.SpfEngine = { getRecommendation: () => ({ primary: { id: 'spfdb1', brand: 'Marque SPF', name: 'Fluide SPF50+ sans photo', imageUrl: '', protection: '50+', price: 14 }, alternatives: [{ id: 'spfdb2', brand: 'Marque', name: 'Autre SPF', imageUrl: '' }], reason: 'test' }), setSeed() {} };
  vm.runInContext('globalThis.SpfEngine = this.SpfEngine', c1); c1.AppState.products.spfCatalog = [{ id: 'x' }];   // la base SPF est « chargée » : le moteur SPF est réellement consulté
  const step = c1.AppState.routine.matin.find(s => s.step === 'spf') || { step: 'spf', label: 'SPF' };
  const sp = c1.RR.findBestProductForStep('spf', new Set(), step);
  check('SPF de la base sans photo → remplacé par un SPF du catalogue AVEC photo', sp && real(sp) && sp.id !== 'spfdb1' && /spf|sunscreen/.test(sp.category || ''), sp && (sp.id + ' ' + sp.name + ' ' + sp.category));
  const alts = c1.RR.getAlternatives(step, sp);
  check('alternatives SPF : jamais un SPF sans photo', alts.every(a => real(a.product)) && !alts.some(a => /^spfdb/.test(a.product.id)));
  c1.SpfEngine.getRecommendation = () => ({ primary: { id: 'spfdb3', brand: 'M', name: 'SPF avec photo', imageUrl: 'assets/products/m638.jpg', protection: '50' }, alternatives: [], reason: 'ok' });
  const sp2 = c1.RR.findBestProductForStep('spf', new Set(), step);
  check('SPF de la base AVEC une vraie photo : il est conservé', sp2 && sp2.id === 'spfdb3');

  console.log('\n── Les règles dures priment (actif phare, cernes) ──');
  const onlyNoPhotoHA = await gen({ complexes: ['cernes'], cernesLevel: 'legeres' }, 'hr1', p => !(F.isEyeContour(p) && F.has(p, 'hyaluronic') && real(p)));
  onlyNoPhotoHA.RR.renderResults();
  const eyeRow = onlyNoPhotoHA.RR.resolveSection('matin').find(r => r.step.eyeHA);
  const hasNoPhotoHA = CAT.some(p => F.isEyeContour(p) && F.has(p, 'hyaluronic') && !real(p));
  check('cernes : si SEULS des contours à l’acide hyaluronique sans photo existent, la règle dure reste respectée' + (hasNoPhotoHA ? '' : ' (aucun dans le catalogue actuel : cas non réalisable)'), !hasNoPhotoHA || !!(eyeRow && eyeRow.product && F.has(eyeRow.product, 'hyaluronic')));
  let eyeOk = 0, N = 12;
  for (let i = 0; i < N; i++) { const c = await gen({ complexes: ['cernes'], cernesLevel: i % 2 ? 'marquees' : 'legeres' }, 'e' + i); const r = c.RR.resolveSection('matin').find(x => x.step.eyeHA); if (r && r.product && F.has(r.product, 'hyaluronic') && real(r.product)) eyeOk++; }
  check('contour des yeux « cernes » : acide hyaluronique ET photo (' + eyeOk + '/' + N + ')', eyeOk === N);
  let flagOk = 0, M = 0;
  for (const id of ['hyaluronic', 'retinoid', 'vitaminec', 'niacinamide', 'ceramide']) for (let i = 0; i < 4; i++) { M++; const c = await gen({ flagshipActive: id }, 'f' + i); const all = ['matin', 'soir'].reduce((a, s) => a.concat(c.RR.resolveSection(s).filter(r => r.product).map(r => r.product)), []); if (all.some(p => F.has(p, id)) && all.every(real)) flagOk++; }
  check('actif phare + photos : la routine contient l’actif ET tous ses produits ont une photo (' + flagOk + '/' + M + ')', flagOk === M);
  done('Photos des produits');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
