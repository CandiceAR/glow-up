/* tests/flagship.test.js — « Mon actif phare » + règle cernes : règles DURES de génération (lib/flagship.js, js/rulesEngine.js, js/routineRenderer.js). */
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
const BASE = { skinType: 'normale', ageGroup: '30-40', concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] };
let _uid = 0;
async function gen(extra, seed, catalogFilter, photo) {
  const c = makeApp('f' + (++_uid)); await c.RE.loadRules();
  const answers = Object.assign({}, BASE, extra || {});
  if (photo) answers.photoData = photo;
  const { routine } = c.RE.evaluate(answers); routine.seed = seed || 'fs1';
  const cat = CAT.map(p => Object.assign({}, p)).filter(catalogFilter || (() => true));
  c.AppState = { user: { uid: 'f' + _uid, isGuest: false }, screen: 'results', questionnaire: { answers: c.RE.__enriched ? answers : answers, completed: true }, routine, face: {}, products: { catalog: cat, recommended: [] }, routineChoice: 'skincare' };
  return c;
}
const rows = (c, sec) => c.RR.resolveSection(sec);
const prods = c => ['matin', 'soir'].reduce((a, s) => a.concat(rows(c, s).filter(r => r.product).map(r => ({ sec: s, step: r.step, p: r.product }))), []);
const eyeRows = (c, sec) => rows(c, sec).filter(r => r.step.eyeHA);
const faceSerums = (c, sec) => rows(c, sec).filter(r => r.step.step === 'serum' || r.step.step === 'treatment');
const EYE_HA = CAT.filter(p => p.active !== false && p.routineEligible !== false && F.isEyeContour(p) && F.has(p, 'hyaluronic'));
const SIX = ['hyaluronic', 'retinoid', 'vitaminec', 'niacinamide', 'ceramide', 'spf'];

(async () => {
  console.log('── Reconnaissance des actifs : la LISTE décide, jamais le nom ──');
  check('acide hyaluronique : ses 5 synonymes sont reconnus', ['Hyaluronic Acid', 'Sodium Hyaluronate', 'Hydrolyzed Hyaluronic Acid', 'Sodium Acetylated Hyaluronate', 'Hydroxypropyltrimonium Hyaluronate'].every(s => F.has({ inciNormalized: ['aqua', 'glycerin', 'x', 'y', s.toLowerCase()] }, 'hyaluronic')));
  check('table de synonymes pour chacun des 6 actifs', F.ACTIFS.length === 6 && F.ACTIFS.every(a => a.synonyms.length >= 2 && a.pill && a.fr));
  check('un produit qui s’appelle « Vitamine C » mais n’en contient pas dans sa liste → refusé', !F.has({ name: 'Sérum Vitamine C Éclat', inciNormalized: ['aqua', 'glycerin', 'niacinamide', 'x', 'y'] }, 'vitaminec'));
  check('sans liste ni étiquette de fiche : le nom ne suffit pas', !F.has({ name: 'Crème Céramides Intense', ingredientTags: [] }, 'ceramide') && !F.has({ name: 'Sérum Rétinol' }, 'retinoid'));
  check('SPF : reconnu par les filtres UV de la liste (oxyde de zinc, avobenzone…)', F.has({ inciNormalized: ['aqua', 'x', 'y', 'z', 'zinc oxide'] }, 'spf') && F.has({ inciNormalized: ['aqua', 'x', 'y', 'z', 'butyl methoxydibenzoylmethane'] }, 'spf') && !F.has({ inciNormalized: ['aqua', 'glycerin', 'a', 'b', 'c'] }, 'spf'));
  check('contour des yeux : un patch n’est pas un contour', !F.isEyeContour({ category: 'eye', name: 'Eye Patchs 60', patchCount: 60 }) && F.isEyeContour({ category: 'eye_cream', name: 'Crème yeux' }));

  console.log('\n── Actif phare : chacun des 6, la routine le contient ──');
  for (const id of SIX) {
    let ok = 0, n = 0, badge = 0, sample = '';
    for (let i = 0; i < 10; i++) {
      const c = await gen({ flagshipActive: id }, 'seed' + i); n++;
      const all = prods(c);
      let has = all.some(x => F.has(x.p, id));
      if (id === 'spf') { const st = c.AppState.routine.matin.find(x => x.step === 'spf' && x.flagship === 'spf'); const sp = st && c.RR.findBestProductForStep('spf', new Set(), st); has = !!(sp && F.has(sp, 'spf')); }   // l'étape SPF est gérée par le moteur SPF, hors des lignes « sérum / crème »
      if (has) ok++; else sample = all.map(x => x.sec + ':' + x.p.name.slice(0, 20)).join(' | ');
      c.RR.renderResults(); if (/Ton actif phare ✨/.test(c.holder.innerHTML)) badge++;
    }
    check('actif phare « ' + F.BY_ID[id].fr + ' » : ' + ok + '/' + n + ' routines contiennent un produit qui l’a (liste d’ingrédients) ; badge « Ton actif phare ✨ » affiché ' + badge + '/' + n, ok === n && (id === 'spf' || badge >= 8), sample);   // SPF : l'étape est affichée par le moteur SPF (données absentes de ce banc d'essai) → le badge n'y est pas vérifiable
  }

  console.log('\n── Sécurité : le rétinol n’est jamais imposé ──');
  const preg = await gen({ flagshipActive: 'retinoid', labels: ['grossesse'] }, 'seed1');
  check('grossesse + actif phare rétinol : aucun rétinol, la raison est donnée', !prods(preg).some(x => F.has(x.p, 'retinoid')) && F.blockedReason('retinoid', { labels: ['grossesse'] }) === 'Pas recommandé pendant la grossesse.');
  check('moins de 20 ans : rétinol bloqué aussi', F.blockedReason('retinoid', { ageGroup: 'moins-20' }) === 'Pas recommandé avant 20 ans.' && F.blockedReason('hyaluronic', { labels: ['grossesse'] }) === null);

  console.log('\n── Pas de cernes : rien n’est imposé ──');
  let eyeImposed = 0;
  for (let i = 0; i < 12; i++) { const c = await gen({}, 'seed' + i); if (eyeRows(c, 'matin').length || eyeRows(c, 'soir').length) eyeImposed++; }
  check('sans cernes : aucun contour des yeux « cernes » imposé (12 routines)', eyeImposed === 0);
  check('niveau de cernes : « aucune » par défaut, « légères » seulement si Cernes est cochée', F.cernesLevel(BASE) === 'aucune' && F.cernesLevel({ complexes: ['cernes'] }) === 'legeres' && F.cernesLevel({ complexes: ['cernes'], cernesLevel: 'marquees' }) === 'marquees');

  console.log('\n── Cernes légères : contour à l’acide hyaluronique matin ET soir ──');
  let same = 0, haOk = 0, after = 0, N = 14;
  for (let i = 0; i < N; i++) {
    const c = await gen({ complexes: ['cernes'], concerns: ['cernes'], cernesLevel: 'legeres' }, 'seed' + i);
    const m = eyeRows(c, 'matin'), s = eyeRows(c, 'soir');
    if (m.length === 1 && s.length === 1 && m[0].product && s[0].product && F.has(m[0].product, 'hyaluronic') && F.has(s[0].product, 'hyaluronic')) haOk++;
    if (m[0] && s[0] && m[0].product && s[0].product && m[0].product.id === s[0].product.id) same++;
    const st = rows(c, 'matin').map(r => r.step.step), ie = st.indexOf('eye'), im = st.indexOf('moisturizer'), lastSerum = Math.max(st.lastIndexOf('serum'), st.lastIndexOf('treatment'));
    if (ie > lastSerum && ie < im) after++;
  }
  check('cernes légères : contour à l’acide hyaluronique (liste d’ingrédients) le matin ET le soir, ' + haOk + '/' + N, haOk === N);
  check('… c’est le MÊME contour matin et soir', same === N);
  check('… placé après le sérum visage et avant la crème', after === N);
  const light = await gen({ complexes: ['cernes'], cernesLevel: 'legeres' }, 'seed3'); light.RR.renderResults();
  check('… avec la phrase simple (hydrate et repulpe ; sans caféine pour les légères)', /hydrate et repulpe la zone/.test(light.holder.innerHTML) && !/la caféine aide en plus/.test(light.holder.innerHTML));

  console.log('\n── Cernes marquées : acide hyaluronique + caféine en priorité ──');
  let cafFirst = 0;
  for (let i = 0; i < N; i++) { const c = await gen({ complexes: ['cernes'], concerns: ['cernes'], cernesLevel: 'marquees' }, 'seed' + i); const m = eyeRows(c, 'matin')[0]; if (m && m.product && m.product.containsCaffeine === true && F.has(m.product, 'hyaluronic')) cafFirst++; }
  check('cernes marquées : le contour proposé contient acide hyaluronique + caféine, ' + cafFirst + '/' + N + ' (' + EYE_HA.filter(p => p.containsCaffeine).length + ' possibles dans le catalogue)', cafFirst === N);
  const marq = await gen({ complexes: ['cernes'], cernesLevel: 'marquees' }, 'seed2'); marq.RR.renderResults();
  check('… phrase : « la caféine aide en plus à décongestionner »', /la caféine aide en plus à décongestionner/.test(marq.holder.innerHTML));
  const noCaf = await gen({ complexes: ['cernes'], cernesLevel: 'marquees' }, 'seed2', p => !(F.isEyeContour(p) && p.containsCaffeine === true));
  check('cernes marquées SANS aucun contour à la caféine : on propose quand même un contour à l’acide hyaluronique', !!(eyeRows(noCaf, 'matin')[0] && eyeRows(noCaf, 'matin')[0].product && F.has(eyeRows(noCaf, 'matin')[0].product, 'hyaluronic')));

  console.log('\n── Alternatives : AUCUN autre contour à l’acide hyaluronique n’est écarté ──');
  for (const lv of ['legeres', 'marquees']) {
    const c = await gen({ complexes: ['cernes'], cernesLevel: lv }, 'seed4');
    const st = eyeRows(c, 'matin')[0], alts = c.RR.getAlternatives(st.step, st.product);
    const ids = new Set(alts.map(a => a.product.id)), expected = EYE_HA.filter(p => p.id !== st.product.id).map(p => p.id);
    check('cernes ' + lv + ' : les ' + expected.length + ' autres contours à l’acide hyaluronique sont tous là (sans limite à 3)', expected.length > 3 && expected.every(id => ids.has(id)) && alts.every(a => F.has(a.product, 'hyaluronic')) && alts.length === expected.length, alts.length + ' / ' + expected.length);
  }
  const mc = await gen({ complexes: ['cernes'], cernesLevel: 'marquees' }, 'seed4'); const ms = eyeRows(mc, 'matin')[0], ma = mc.RR.getAlternatives(ms.step, ms.product);
  check('cernes marquées : dans les alternatives, ceux à la caféine passent d’abord', ma.length > 1 && (() => { const k = ma.findIndex(a => !a.product.containsCaffeine); return k === -1 || ma.slice(k).every(a => !a.product.containsCaffeine); })());
  mc.RR.renderResults();
  check('le menu replié « Voir les N autres contours à l’acide hyaluronique » s’affiche', /Voir les \d+ autres contours à l’acide hyaluronique/.test(mc.holder.innerHTML));

  console.log('\n── Cernes vues par la PHOTO, sans case cochée ──');
  const ph = await gen({ complexes: ['rides'] }, 'seed1', null, { cernes: { detected: true }, zones: {} });
  check('l’analyse photo détecte des cernes : la règle s’applique (contour à l’acide hyaluronique matin et soir, niveau « légères »)', !!(eyeRows(ph, 'matin')[0] && eyeRows(ph, 'soir')[0] && F.has(eyeRows(ph, 'matin')[0].product, 'hyaluronic') && eyeRows(ph, 'matin')[0].step.eyeLevel === 'legeres'));

  console.log('\n── Le contour des yeux n’est jamais « le sérum visage » ──');
  let oneSerum = 0, eyeSep = 0;
  for (let i = 0; i < N; i++) {
    const c = await gen({ complexes: ['cernes', 'rides'], cernesLevel: 'legeres', flagshipActive: 'niacinamide' }, 'seed' + i);
    if (faceSerums(c, 'matin').length <= 1 && faceSerums(c, 'soir').length <= 1) oneSerum++;
    if (['matin', 'soir'].every(sec => eyeRows(c, sec).length === 1 && !faceSerums(c, sec).some(r => r.step.eyeHA || r.step.step === 'eye'))) eyeSep++;
  }
  check('1 seul sérum visage le matin et 1 seul le soir (' + oneSerum + '/' + N + ')', oneSerum === N);
  check('le contour des yeux est une étape à part, en plus du sérum (' + eyeSep + '/' + N + ')', eyeSep === N);

  console.log('\n── Actif phare + cernes en même temps ──');
  let both = 0;
  for (let i = 0; i < N; i++) {
    const c = await gen({ complexes: ['cernes'], cernesLevel: 'marquees', flagshipActive: 'vitaminec' }, 'seed' + i);
    const all = prods(c);
    if (all.some(x => F.has(x.p, 'vitaminec')) && eyeRows(c, 'matin')[0] && eyeRows(c, 'soir')[0] && F.has(eyeRows(c, 'matin')[0].product, 'hyaluronic')) both++;
  }
  check('actif phare vitamine C + cernes marquées : les deux règles tiennent (' + both + '/' + N + ')', both === N);

  console.log('\n── Au moins 1 des 6 actifs phares le matin ET le soir ──');
  let daily = 0, M = 20;
  for (let i = 0; i < M; i++) {
    const c = await gen(i % 2 ? { flagshipActive: SIX[i % 6] } : {}, 'seed' + i);
    const ok = sec => rows(c, sec).some(r => r.product && SIX.some(id => F.has(r.product, id)));
    if (ok('matin') && ok('soir')) daily++;
  }
  check('actifs phares présents matin ET soir (' + daily + '/' + M + ' routines)', daily === M);

  console.log('\n── Aucun produit compatible : jamais un produit sans l’actif ──');
  const noVitC = await gen({ flagshipActive: 'vitaminec' }, 'seed1', p => !F.has(p, 'vitaminec'));
  const calls = []; noVitC.ExternalSources = { requestForActive: (id) => calls.push(id) }; vm.runInContext('globalThis.ExternalSources = this.ExternalSources', noVitC);
  const all0 = prods(noVitC); noVitC.RR.renderResults();
  check('catalogue SANS vitamine C : aucun produit n’est proposé à la place de l’actif phare (pas de produit « sans »)', !all0.some(x => x.step.flagship === 'vitaminec'));
  check('… le système le signale (flagshipMissing) et passe aux sources externes', !!(noVitC.AppState.flagshipMissing && noVitC.AppState.flagshipMissing.vitaminec) && calls.includes('vitaminec'), JSON.stringify(noVitC.AppState.flagshipMissing) + ' ' + calls.join());
  const noEye = await gen({ complexes: ['cernes'], cernesLevel: 'legeres' }, 'seed1', p => !(F.isEyeContour(p) && F.has(p, 'hyaluronic')));
  const calls2 = []; vm.runInContext('globalThis.ExternalSources = { requestForActive: id => (globalThis.__calls = (globalThis.__calls || []).concat(id)) }', noEye); noEye.RR.renderResults();
  check('catalogue SANS contour à l’acide hyaluronique : pas de contour sans acide hyaluronique, et les sources externes sont sollicitées', !eyeRows(noEye, 'matin').some(r => r.product) && noEye.AppState.flagshipMissing && noEye.AppState.flagshipMissing['hyaluronic-eye'] === true && (vm.runInContext('globalThis.__calls || []', noEye)).includes('hyaluronic-eye'));
  console.log('\n── « Mon profil » : modifier sans refaire le questionnaire ──');
  const pc = await gen({}, 'seed2'); const uidP = pc.AppState.user.uid;
  pc.PF.setTab('peau'); pc.PF.render();
  check('« Mon profil » affiche les 6 actifs (pastilles), « Pas de préférence » et les cernes (aucune / légères / marquées)', ['Acide hyaluronique', 'Rétinol', 'Vitamine C', 'Niacinamide', 'Céramides', 'SPF', 'Pas de préférence', 'Pas de cernes', 'Légères', 'Marquées'].every(t => pc.holder.innerHTML.includes('>' + t + '<')) && /facultatif/.test(pc.holder.innerHTML));
  pc.PF.setFlagship('niacinamide'); await new Promise(r => setTimeout(r, 20));
  check('actif phare modifié dans le profil : enregistré sur l’appareil ET sur le compte', pc.AppState.questionnaire.answers.flagshipActive === 'niacinamide' && cloud[uidP] && cloud[uidP].profile.answers.flagshipActive === 'niacinamide');
  check('… et la routine est mise à jour (une étape exige la niacinamide, produit qui en contient)', pc.AppState.routine.matin.concat(pc.AppState.routine.soir).some(s => s.flagship === 'niacinamide') && prods(pc).some(x => F.has(x.p, 'niacinamide')));
  pc.PF.setCernes('marquees'); await new Promise(r => setTimeout(r, 20));
  check('cernes « marquées » dans le profil : enregistrées, « Cernes » ajouté aux préoccupations, contour à l’acide hyaluronique matin et soir', pc.AppState.questionnaire.answers.cernesLevel === 'marquees' && pc.AppState.questionnaire.answers.complexes.includes('cernes') && cloud[uidP].profile.answers.cernesLevel === 'marquees' && eyeRows(pc, 'matin').length === 1 && eyeRows(pc, 'soir').length === 1);
  pc.PF.setCernes('aucune'); await new Promise(r => setTimeout(r, 20));
  check('« Pas de cernes » : plus aucun contour imposé, la case « Cernes » est retirée', !pc.AppState.questionnaire.answers.complexes.includes('cernes') && eyeRows(pc, 'matin').length === 0 && eyeRows(pc, 'soir').length === 0);
  const pg = await gen({ labels: ['grossesse'] }, 'seed2'); pg.PF.setTab('peau'); pg.PF.render(); pg.PF.setFlagship('retinoid');
  check('grossesse : la pastille Rétinol est grisée avec sa raison, et un clic ne change rien', /Pas recommandé pendant la grossesse/.test(pg.holder.innerHTML) && pg.AppState.questionnaire.answers.flagshipActive !== 'retinoid');
  done('Actif phare + cernes');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
