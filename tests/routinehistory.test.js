/* tests/routinehistory.test.js — « Mes routines » : l'ancienne routine est rangée (datée, TOUTES gardées, chacune dans sa fiche) et TOUT change quand on génère une nouvelle routine. */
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
const readFail = { sub: false };
const deepMerge = (t, s) => { Object.keys(s).forEach(k => { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]); else t[k] = s[k]; }); return t; };
const undef = (o, p, out) => { if (o === undefined) out.push(p); else if (o && typeof o === 'object') Object.keys(o).forEach(k => undef(o[k], p + '.' + k, out)); return out; };

function makeApp(uid, ls) {
  const holder = { innerHTML: '' }, store = ls || {}, logs = [];
  // Fausse base : fiche du compte cloud[uid], fiches rangées à part cloud['uid/routines/id'] (sous-dossier listable)
  const mkRef = key => ({
    set: async (d, o) => {
      if (failWrites) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
      const u = undef(d, '', []); if (u.length) throw new Error('Unsupported field value: undefined ' + u[0]);
      cloud[key] = o && o.merge ? deepMerge(cloud[key] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d));
    },
    get: async () => ({ exists: !!cloud[key], metadata: { hasPendingWrites: false }, data: () => JSON.parse(JSON.stringify(cloud[key] || {})) }),
    collection: sub => ({ doc: sid => mkRef(key + '/' + sub + '/' + sid),
      get: async () => { if (readFail.sub) throw Object.assign(new Error('réseau'), { code: 'unavailable' }); const pre = key + '/' + sub + '/';
        return { docs: Object.keys(cloud).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(k => ({ id: k.slice(pre.length), data: () => JSON.parse(JSON.stringify(cloud[k])) })) }; } })
  });
  const db = { collection: () => ({ doc: id => mkRef(id) }) };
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
  ctx.showScreen = name => { ctx.AppState.screen = name; if (name === 'results') { ctx.RR.renderResults(); } };   // comme js/app.js (afficher n'enregistre rien)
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

const cloudOf = id => cloud[id];
const answers0 = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] };
async function user(uid) {
  const c = makeApp(uid); await c.RE.loadRules();
  vm.runInContext(read('js/routineHistory.js'), c, { filename: 'js/routineHistory.js' });
  vm.runInContext('globalThis.RH = RoutineHistory', c);
  c.AppState = { user: uid ? { uid, isGuest: false } : { isGuest: true }, screen: 'results', questionnaire: { answers: Object.assign({}, answers0), completed: true }, routine: null, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
// génère une routine comme le fait le questionnaire (mêmes appels, dans le même ordre)
function generate(c, seed, when) {
  c.RH.beginNewRoutine();
  const { routine } = c.RE.evaluate(Object.assign({}, c.AppState.questionnaire.answers));
  c.AppState.routine = Object.assign({}, routine, { seed, generatedAt: when });
  return c.RS.save();
}
const rowOf = (c, sec, type) => c.RR.resolveSection(sec).find(r => r.step.step === type);
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log('── Nouvelle routine : l’ancienne est rangée, et TOUT change ──');
  const c = await user('h1');
  await generate(c, 'seedA', '2026-11-20T10:00:00.000Z');
  const oldMoist = rowOf(c, 'matin', 'moisturizer').product;
  await c.REd.setChoice('matin|moisturizer|0', { custom: { brand: 'Ma Marque', name: 'Crème que j’ai ajoutée', category: 'moisturizer' } });
  check('départ : la routine A contient un produit que l’utilisatrice a ajouté elle-même', rowOf(c, 'matin', 'moisturizer').product.name === 'Crème que j’ai ajoutée');
  await generate(c, 'seedB', '2026-12-02T09:00:00.000Z'); await wait(10);
  const h = c.RH.list();
  check('l’ancienne routine est rangée dans « Mes routines », avec sa date', h.length === 1 && h[0].generatedAt === '2026-11-20T10:00:00.000Z' && h[0].ruleName);
  check('… avec ses produits tels qu’elle les voyait (dont celui qu’elle avait ajouté, signalé « ajouté par moi »)', h[0].steps.matin.some(s => s.name === 'Crème que j’ai ajoutée' && s.mine === true) && h[0].steps.matin.length >= 2 && h[0].steps.soir.length >= 1 && h[0].steps.matin.every(s => s.name && s.label));
  check('TOUT change : le produit ajouté à la main n’est PAS reporté sur la nouvelle routine', rowOf(c, 'matin', 'moisturizer').product.name !== 'Crème que j’ai ajoutée' && !rowOf(c, 'matin', 'moisturizer').overridden);
  check('… plus aucun choix précédent n’est actif (tous marqués « annulés »)', Object.values(c.REd.exportAll()).every(e => e.reset === true && !e.id && !e.custom && !e.removed));
  const ed = cloudOf('h1').profile.routineEdits['matin|moisturizer|0'];
  check('… copie du compte : choix remplacé par « annulé », sans trace de l’ancien produit', ed && ed.reset === true && ed.custom === null && ed.id === null, JSON.stringify(ed));
  check('la nouvelle routine porte sa date de génération', c.AppState.routine.generatedAt === '2026-12-02T09:00:00.000Z' && cloudOf('h1').profile.routine.generatedAt === '2026-12-02T09:00:00.000Z');

  console.log('\n── Toutes les routines sont gardées, chacune dans sa fiche (plus de limite de 3) ──');
  await generate(c, 'seedC', '2026-12-03T09:00:00.000Z');
  await generate(c, 'seedD', '2026-12-04T09:00:00.000Z');
  await generate(c, 'seedE', '2026-12-05T09:00:00.000Z'); await wait(10);
  const h4 = c.RH.list();
  check('5 routines générées → les 4 anciennes sont TOUTES gardées, la plus récente d’abord', h4.length === 4 && h4.map(e => e.generatedAt.slice(0, 10)).join() === '2026-12-04,2026-12-03,2026-12-02,2026-11-20', h4.map(e => e.generatedAt.slice(0, 10)).join());
  check('la plus ancienne (20 novembre) n’est PAS effacée', h4.some(e => e.generatedAt.startsWith('2026-11-20')));
  const fiches = Object.keys(cloud).filter(k => k.startsWith('h1/routines/'));
  check('sur le compte : chaque routine a SA fiche (5 fiches pour 5 routines)', fiches.length === 5, fiches.join(' '));
  check('… la fiche de la 1re routine est intacte, avec ses produits tels qu’elle les voyait', (() => { const f = cloud['h1/routines/r_20261120T100000000Z']; return f && f.routine && f.routine.ruleApplied && f.steps && f.steps.matin.some(s => s.name === 'Crème que j’ai ajoutée'); })());
  check('… l’ancien tableau limité à 3 n’est plus écrit (fiche du compte qui ne grossit pas)', cloudOf('h1').routineHistory === undefined);
  check('… la fiche du compte indique la routine actuelle', cloudOf('h1').profile.routine.generatedAt === '2026-12-05T09:00:00.000Z');

  console.log('\n── Mon profil : onglet « Mes routines » ──');
  c.PF.setTab('routines'); c.PF.render();
  const html = c.holder.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  check('l’onglet affiche la routine actuelle (datée) et TOUTES les anciennes, avec leurs dates en français', /Actuelle/.test(html) && /Routine du 5 décembre 2026/.test(html) && /Routine du 4 décembre 2026/.test(html) && /Routine du 3 décembre 2026/.test(html) && /Routine du 2 décembre 2026/.test(html) && /Routine du 20 novembre 2026/.test(html), html.slice(0, 300));
  check('… avec les produits de chaque ancienne routine, et « toutes tes routines » (plus de règle des 3)', /Mes anciennes routines/.test(html) && /Matin/.test(html) && /Soir/.test(html) && /garde toutes tes routines/.test(html) && !/3 dernières/.test(html));

  console.log('\n── Autre appareil / reconnexion ──');
  const c2 = await user('h1'); c2.AppState.routine = { ruleApplied: 'x', generatedAt: '2026-12-05T09:00:00.000Z' }; await c2.RH.syncFromCloud('h1');
  check('autre appareil (stockage vide) : toutes les anciennes routines reviennent depuis le compte', c2.RH.list().length === 4 && c2.RH.list()[0].generatedAt.startsWith('2026-12-04') && c2.RH.list()[3].generatedAt.startsWith('2026-11-20'));
  const c3 = await user('h1'); c3.localStorage.setItem('glow_routine_history_v1_h1', JSON.stringify(c.RH.all()));
  readFail.sub = true; await c3.RH.syncFromCloud('h1'); readFail.sub = false;
  check('lecture du compte en échec : l’historique local n’est pas écrasé', c3.RH.all().length === c.RH.all().length && c3.RH.all().length >= 4);

  console.log('\n── Anciens comptes : l’ancien historique (tableau de 3) est COPIÉ dans des fiches, sans rien effacer ──');
  const legacy = [1, 2, 3].map(i => ({ id: 'rh_old' + i, generatedAt: '2026-10-0' + i + 'T08:00:00.000Z', archivedAt: '2026-11-01T08:00:00.000Z', ruleName: 'Ancienne ' + i, steps: { matin: [{ label: 'Nettoyant', brand: 'B', name: 'Gel ' + i }], soir: [] } }));
  cloud['h7'] = { profile: { completed: true }, routineHistory: JSON.parse(JSON.stringify(legacy)) };
  const c7 = await user('h7'); await c7.RH.syncFromCloud('h7');
  check('les 3 anciennes routines ont maintenant chacune leur fiche', [1, 2, 3].every(i => { const f = cloud['h7/routines/r_2026100' + i + 'T080000000Z']; return f && f.steps && f.steps.matin[0].name === 'Gel ' + i; }));
  check('… et l’ancien tableau est toujours là, intact', JSON.stringify(cloud['h7'].routineHistory) === JSON.stringify(legacy));
  check('… elles s’affichent dans « Mes routines »', c7.RH.list().length === 3);
  await c7.RH.syncFromCloud('h7');
  check('… une 2e connexion ne crée pas de doublon', Object.keys(cloud).filter(k => k.startsWith('h7/routines/')).length === 3);

  console.log('\n── Invitée (sans compte) et première routine ──');
  const g = await user(null);
  await generate(g, 'g1', '2026-12-01T08:00:00.000Z'); await generate(g, 'g2', '2026-12-02T08:00:00.000Z'); await wait(10);
  check('invitée : l’historique reste sur l’appareil', g.RH.list().length === 1 && /glow_routine_history_v1"?$/.test(Object.keys(g.store).filter(k => k.startsWith('glow_routine_history')).join()));
  g.RH.beginNewRoutine(); const n1 = g.RH.list().length; g.RH.beginNewRoutine(); await wait(5);
  check('ranger deux fois la même routine ne crée pas de doublon', g.RH.list().length === n1);
  const f = await user('h9'); const before = f.RH.list().length; f.RH.beginNewRoutine();
  check('première routine (aucune ancienne) : rien n’est rangé, rien ne casse', before === 0 && f.RH.list().length === 0);
  check('dans le questionnaire, l’archivage a lieu AVANT de générer la nouvelle routine', (() => { const s = read('js/questionnaire.js'); return s.indexOf('RoutineHistory.beginNewRoutine()') > 0 && s.indexOf('RoutineHistory.beginNewRoutine()') < s.indexOf('RulesEngine.evaluate(answers)'); })());
  done('Mes routines');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
