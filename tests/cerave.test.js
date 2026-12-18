/* tests/routinescreen.test.js — refonte de l'écran « routine générée » : on vend un ACTIF, pas un produit (affichage seulement). */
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


// ── CeraVe Crème Hydratante Visage sans SPF (m652) : crème de NUIT, profils à privilégier ──
const ID = 'm652';
let _n = 0;
async function gen(extra, seed) {
  const c = makeApp('cv' + (++_n)); await c.RE.loadRules();
  const answers = Object.assign({ skinType: 'normale', ageGroup: '30-40', concerns: ['eclat'], complexes: ['eclat'], objectives: 'eclat', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] }, extra || {});
  const { routine } = c.RE.evaluate(answers); routine.seed = seed;
  c.AppState = { user: { uid: 'cv' + _n, isGuest: false }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  const ids = sec => c.RR.resolveSection(sec).map(x => x.product && x.product.id).filter(Boolean);
  return { matin: ids('matin'), soir: ids('soir'), c };
}
(async () => {
  console.log('── Fiche catalogue ──');
  const p = CAT.find(x => x.id === ID);
  check('la crème est au catalogue, en crème hydratante, avec photo', !!p && p.category === 'moisturizer' && /^assets\/products\/m652\./.test(p.imageUrl || ''));
  check('elle est enregistrée comme crème de nuit (soir uniquement)', p && p.timeOfUse === 'soir' && p.routineRole === 'night_cream');
  const inci = (p && p.inciRaw) || '';
  check('ses 5 actifs + bénéfices sont dans la fiche, et chacun est bien dans la liste d\'ingrédients', p && p.keyActives.length === 5 && p.keyActives.every(k => k.benefit && k.inci.every(i => inci.includes(i))));
  check('profils à privilégier enregistrés (sèche, sensible, déshydratée, mature, sous rétinol)', p && p.favorProfiles.skinTypes.includes('seche') && p.favorProfiles.skinTypes.includes('sensible') && p.favorProfiles.concerns.includes('deshydratation') && p.favorProfiles.mature && p.favorProfiles.retinoidSupport);
  check('prix 14 € et lien Amazon affilié donnés par Candice ; aucune note inventée', p && p.price === 14 && p.amazonUrl === 'https://www.amazon.fr/dp/B09XN22JBT?tag=glowupapp21-21' && p.rating == null);

  console.log('\n── Dans les routines ──');
  const runs = async (extra, n) => { const r = []; for (let k = 0; k < n; k++) r.push(await gen(extra, 's' + JSON.stringify(extra).length + '_' + k)); return r; };
  const dry = await runs({ skinType: 'seche', complexes: ['secheresse', 'deshydratation'], concerns: ['secheresse', 'deshydratation'] }, 40);
  const sens = await runs({ skinType: 'sensible', complexes: ['rougeurs', 'deshydratation'], concerns: ['rougeurs', 'deshydratation'] }, 40);
  const ret = await runs({ skinType: 'seche', ageGroup: '40+', complexes: ['rides', 'secheresse'], concerns: ['rides', 'secheresse'], flagshipActive: 'retinoid' }, 40);
  const oily = await runs({ skinType: 'grasse', complexes: ['acne', 'pores'], concerns: ['acne', 'pores'] }, 40);
  const all = [].concat(dry, sens, ret, oily);
  const inSoir = rs => rs.filter(r => r.soir.includes(ID)).length;
  check('jamais proposée le MATIN (' + all.length + ' routines)', all.every(r => !r.matin.includes(ID)));
  check('peau sèche et déshydratée : proposée le soir dans ' + inSoir(dry) + '/40 routines', inSoir(dry) >= 8);
  check('peau sensible à rougeurs : proposée le soir dans ' + inSoir(sens) + '/40 routines', inSoir(sens) >= 8);
  check('peau mature sous rétinol : proposée le soir dans ' + inSoir(ret) + '/40 routines', inSoir(ret) >= 8);
  check('peau grasse à imperfections : pas privilégiée (' + inSoir(oily) + '/40)', inSoir(oily) < inSoir(dry));
  done('CeraVe crème de nuit');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
