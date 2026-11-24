/* ============================================================
   tests/scanreplace.test.js — Scan → « Remplacer dans ma routine » : le produit scanné prend la place de l'ancien (même étape, même moment),
   le choix est enregistré sur le compte (Firestore simulé, avec la VRAIE fusion de set + merge) et reste après relance / autre appareil.
   Cause réelle du bug : un choix « partiel » fusionné avec l'ancien choix de la même étape (reset / removed restés à true) → ignoré après relance.
   ============================================================ */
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
  ['lib/sameProduct.js', 'lib/actifs.js', 'js/ageGuard.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineEdit.js', 'js/routineSaver.js', 'js/firestoreProfile.js', 'js/routineRenderer.js', 'js/scanProduct.js', 'js/profil.js']
    .forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  vm.runInContext('globalThis.RE=RulesEngine;globalThis.RR=RoutineRenderer;globalThis.SP=ScanProduct;globalThis.RS=RoutineSaver;globalThis.REd=RoutineEdit;globalThis.FP=FirestoreProfile;globalThis.PF=Profil;', ctx);
  ctx.FP.init(db);
  ctx.showScreen = name => { ctx.AppState.screen = name; if (name === 'results') { ctx.RR.renderResults(); ctx.RS.save(); } };   // comme js/app.js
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
  const state = { offer: /Oui, le remplacer/.test(html), add: /Ajouter à ma routine/.test(html) };
  if (click !== false && (state.offer || state.add)) await c.SP.addToRoutine();
  return state;
}
async function relaunch(uid, keepLocal, from) {   // autre appareil (stockage vide) ou même appareil
  const c2 = makeApp(uid, keepLocal ? Object.assign({}, from.store) : {}); await c2.RE.loadRules();
  c2.AppState = { user: { uid, isGuest: false }, screen: 'home', questionnaire: { answers: {}, completed: false }, routine: null, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] } };
  c2.store['glow_profile_' + uid] = JSON.stringify(await c2.FP.load(uid)); c2.RS.restoreProfile(); c2.RR.renderResults(); return c2;
}
const pickCream = (c, avoidId) => CAT.find(p => p.category === 'moisturizer' && p.id !== avoidId && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10 && !/SPF ?\d/i.test(p.name) && p.active !== false);
const rowOf = (c, sec, type) => c.RR.resolveSection(sec).find(r => r.step.step === type);

(async () => {
  console.log('── Produit connu du catalogue : scan → « Remplacer » ──');
  let c = await startApp('u1');
  const old = rowOf(c, 'matin', 'moisturizer').product;
  const nw = pickCream(c, old.id);
  const st = await scanAndAct(c, { brand: nw.brand, name: nw.name, category: 'moisturizer' });
  check('le scan propose « Oui, le remplacer »', st.offer, JSON.stringify(st));
  const after = rowOf(c, 'matin', 'moisturizer');
  check('le produit scanné prend la place exacte de l’ancien (même étape, matin)', after.product && after.product.id === nw.id && after.overridden === true, after.product && after.product.name);
  check('la page de la routine affiche le nouveau produit', strip(c.holder.innerHTML).includes(nw.name.slice(0, 25)));
  check('message de confirmation clair : « Produit remplacé dans ta routine du matin »', c.toasts.some(t => /^success: Produit remplacé dans ta routine du matin/.test(t)), c.toasts.join(' | '));
  check('l’ancien produit n’est JAMAIS supprimé du catalogue', c.AppState.products.catalog.some(p => p.id === old.id) && CAT.some(p => p.id === old.id));
  const key = 'matin|moisturizer|0';
  check('le compte (Firestore) contient le choix, avec ses 4 champs explicites', JSON.stringify(cloud.u1.profile.routineEdits[key]) === JSON.stringify({ id: nw.id, custom: null, removed: false, reset: false }), JSON.stringify(cloud.u1.profile.routineEdits[key]));
  let c2 = await relaunch('u1', false);
  const r2 = rowOf(c2, 'matin', 'moisturizer');
  check('après relance sur un autre appareil (stockage vide) : le nouveau produit est là, l’ancien n’y est plus', r2.product && r2.product.id === nw.id && r2.overridden, r2.product && r2.product.name);
  c2 = await relaunch('u1', true, c);
  check('après relance sur le même appareil : idem', rowOf(c2, 'matin', 'moisturizer').product.id === nw.id);

  console.log('\n── Cause du bug : un choix précédent sur la même étape (retiré, puis suggestion rétablie) ──');
  c = await startApp('u2'); const old2 = rowOf(c, 'matin', 'moisturizer').product; const nw2 = pickCream(c, old2.id);
  c.REd.remove(key); await new Promise(r => setTimeout(r, 5)); c.REd.reset(key); await new Promise(r => setTimeout(r, 5));
  await scanAndAct(c, { brand: nw2.brand, name: nw2.name, category: 'moisturizer' });
  c2 = await relaunch('u2', false);
  check('après « retirer » puis « remettre la suggestion », le remplacement par scan reste après relance', rowOf(c2, 'matin', 'moisturizer').product.id === nw2.id, JSON.stringify(cloud.u2.profile.routineEdits[key]));
  cloud.u3 = { profile: { routineEdits: { [key]: { removed: true, reset: true, id: 'm125' } } } };   // ancien compte déjà « pollué » par l’ancienne version
  c = await startApp('u3'); cloud.u3.profile.routineEdits[key] = { removed: true, reset: true, id: 'm125' };
  const nw3 = pickCream(c, 'm125'); await scanAndAct(c, { brand: nw3.brand, name: nw3.name, category: 'moisturizer' });
  const e3 = cloud.u3.profile.routineEdits[key];
  check('compte déjà pollué par l’ancienne version : le nouveau remplacement le répare', e3.id === nw3.id && e3.custom === null && e3.removed === false && e3.reset === false, JSON.stringify(e3));

  console.log('\n── Produit inconnu du catalogue ──');
  c = await startApp('u4'); const oldU = rowOf(c, 'matin', 'moisturizer').product;
  const stU = await scanAndAct(c, { brand: 'Marque Inconnue', name: 'Crème Mystère Hydra 50 ml', category: 'moisturizer' });
  check('un produit de composition inconnue peut être mis dans la routine (bouton présent)', stU.offer || stU.add, JSON.stringify(stU));
  const rU = rowOf(c, 'matin', 'moisturizer');
  check('il remplace l’ancien produit (entrée produit créée : marque + nom)', rU.product && rU.product.custom === true && /Crème Mystère/.test(rU.product.name) && rU.product.id !== oldU.id, rU.product && rU.product.name);
  c2 = await relaunch('u4', false);
  check('et il reste après relance sur un autre appareil', (rowOf(c2, 'matin', 'moisturizer').product || {}).name === 'Crème Mystère Hydra 50 ml');

  console.log('\n── Pas d’étape à remplacer : le produit est ajouté ET affiché ──');
  c = await startApp('u5');
  const ser = CAT.find(p => p.category === 'serum' && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10);
  const nBefore = c.AppState.routine.matin.length + c.AppState.routine.soir.length;
  const stS = await scanAndAct(c, { brand: ser.brand, name: ser.name, category: 'serum' });
  const nAfter = c.AppState.routine.matin.length + c.AppState.routine.soir.length;
  check('sérum sans doublon prouvé : « Ajouter » → une étape de plus, avec CE produit', stS.add && nAfter === nBefore + 1 && strip(c.holder.innerHTML).includes(ser.name.slice(0, 25)), 'étapes ' + nBefore + '→' + nAfter);
  check('message : « Produit ajouté à ta routine du … »', c.toasts.some(t => /^success: Produit ajouté à ta routine du (matin|soir)/.test(t)), c.toasts.join(' | '));
  c2 = await relaunch('u5', false);
  check('et il est toujours là après relance', strip(c2.holder.innerHTML).includes(ser.name.slice(0, 25)));

  console.log('\n── Erreurs : jamais en silence ──');
  c = await startApp('u6'); failWrites = true;
  const nw6 = pickCream(c, rowOf(c, 'matin', 'moisturizer').product.id);
  await scanAndAct(c, { brand: nw6.brand, name: nw6.name, category: 'moisturizer' });
  failWrites = false;
  check('écriture refusée par Firestore : message d’erreur clair à l’utilisatrice', c.toasts.some(t => /^error: Ta routine est modifiée sur cet appareil, mais pas encore enregistrée sur ton compte/.test(t)), c.toasts.join(' | '));
  check('… et l’erreur est journalisée (console.error)', c.logs.some(l => /Écriture Firestore ÉCHOUÉE/.test(l)) && c.logs.some(l => /enregistrement sur le compte ÉCHOUÉ/.test(l)));
  check('… le choix reste enregistré sur l’appareil', rowOf(c, 'matin', 'moisturizer').product.id === nw6.id);
  c = await startApp(null); const nwG = pickCream(c, rowOf(c, 'matin', 'moisturizer').product.id);
  await scanAndAct(c, { brand: nwG.brand, name: nwG.name, category: 'moisturizer' });
  check('sans compte (invitée) : ça marche sur l’appareil, sans fausse alerte', rowOf(c, 'matin', 'moisturizer').product.id === nwG.id && !c.toasts.some(t => /^error/.test(t)) && c.toasts.some(t => /Produit remplacé/.test(t)));

  console.log('\n── Petit budget : seul ce qui est affiché peut être remplacé ──');
  c = await startApp('u7', 'low');
  const cl = CAT.find(p => p.category === 'cleanser' && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10);
  const stL = await scanAndAct(c, { brand: cl.brand, name: cl.name, category: 'cleanser' }, false);
  check('petit budget : le nettoyant scanné vise l’étape du MATIN (le soir n’est pas affiché)', c.SP.computeFacts({ brand: cl.brand, name: cl.name, category: 'cleanser' }).section === 'matin');

  console.log('\n── « Mon profil » : qui a choisi chaque produit ──');
  c = await startApp('u8'); const nw8 = pickCream(c, rowOf(c, 'matin', 'moisturizer').product.id);
  await scanAndAct(c, { brand: nw8.brand, name: nw8.name, category: 'moisturizer' });
  c.holder.innerHTML = ''; try { c.PF.setTab('overview'); c.PF.render(); } catch (e) { c.logs.push('profil: ' + e.message); }
  const pf = strip(c.holder.innerHTML);
  check('le produit scanné est marqué « Ajouté par moi », les autres « Proposé par Glow Up »', /Ajouté par moi/.test(pf) && /Proposé par Glow Up/.test(pf) && pf.indexOf(nw8.name.slice(0, 20)) >= 0 && pf.slice(pf.indexOf(nw8.name.slice(0, 20))).search(/Ajouté par moi/) < 80, pf.slice(0, 200) + ' | logs: ' + c.logs.join(' ; '));
  done('Remplacement après un scan');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
