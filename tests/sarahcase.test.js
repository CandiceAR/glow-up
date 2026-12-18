/* ============================================================
   tests/sarahcase.test.js — Routines perdues, PARTIE 1 (17/12/2026) : le cas exact d'une utilisatrice réelle.
   Compte SANS routine, routine restée dans le navigateur, analyse photo trop lourde (> 1 Mo avec la routine),
   6 produits d'une analyse de routine déjà sur le compte.
   • AVANT (code de main) : la routine n'arrive jamais sur le compte.
   • APRÈS (cette branche) : la routine est sur le compte, les 6 produits sont toujours là, tout réapparaît sur un autre téléphone,
     l'analyse photo est rangée à part (allégée, privée), un échec d'enregistrement prévient et réessaie,
     une lecture ratée n'efface jamais la copie du téléphone et ne lance pas le questionnaire.
   Vrai code de l'appli (auth.js, routineSaver.js, firestoreProfile.js, routineHistory.js) + fausse base Firestore en mémoire
   qui applique la limite réelle de 1 Mo par document et « chacune ne lit que ses données ». Aucun réseau, aucune vraie donnée, aucun e-mail réel.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm'), cp = require('child_process');
const { ROOT, check, done, path } = require('./helpers.js');
const readNow = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// « AVANT » = la version en ligne avant toute correction (16/12/2026, a8393b4), pour prouver que chaque test attrape bien le défaut
const BEFORE = 'a8393b4';
const readMain = f => { try { return cp.execSync('git show ' + BEFORE + ':' + f, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); } catch (e) { return null; } };

const LIMIT = 1048576;                                     // limite Firestore : 1 Mio par document
const clone = o => JSON.parse(JSON.stringify(o));
const DEL = { __del: true }, TS = { __ts: true };
function merge(t, s) {
  for (const k of Object.keys(s)) {
    const v = s[k];
    if (v === DEL) delete t[k];
    else if (v === TS) t[k] = new Date().toISOString();
    else if (v && typeof v === 'object' && !Array.isArray(v)) { t[k] = (t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) ? t[k] : {}; merge(t[k], v); }
    else t[k] = clone(v);
  }
  return t;
}

// ─── Le « serveur » partagé entre téléphones ───
function makeCloud() { return { docs: {}, failReads: false, failWrites: false, writes: 0, refused: [] }; }

function makePhone(cloud, name) {
  const store = {};
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, clear: () => { for (const k in store) delete store[k]; } };
  const sessionStorage = { _s: {}, getItem(k) { return this._s[k] || null; }, setItem(k, v) { this._s[k] = v; }, removeItem(k) { delete this._s[k]; } };
  const toasts = [], screens = [], timers = [], modals = [], confirms = [];
  let authCb = null, me = null;
  const docApi = p => ({
    collection: c => ({ doc: id => docApi(p + '/' + c + '/' + id),
      get: async () => { if (cloud.failReads) throw Object.assign(new Error('réseau coupé'), { code: 'unavailable' }); const pre = p + '/' + c + '/';
        return { docs: Object.keys(cloud.docs).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(k => ({ id: k.slice(pre.length), data: () => clone(cloud.docs[k]) })) }; } }),
    async set(data, opt) {
      cloud.writes++;
      if (cloud.failWrites) throw Object.assign(new Error('réseau coupé'), { code: 'unavailable' });
      const owner = p.split('/')[1];
      if (!me || me !== owner) { cloud.refused.push(p); throw Object.assign(new Error('refusé'), { code: 'permission-denied' }); }
      const next = merge(opt && opt.merge ? clone(cloud.docs[p] || {}) : {}, data);
      if (JSON.stringify(next).length > LIMIT) { cloud.refused.push(p); throw Object.assign(new Error('Document exceeds maximum size'), { code: 'invalid-argument' }); }
      cloud.docs[p] = next;
    },
    async get(opts) {
      if (cloud.gate) await cloud.gate;                      // lecture lente (réseau) : le test choisit quand elle répond
      if (cloud.failReads) throw Object.assign(new Error('réseau coupé'), { code: 'unavailable' });
      const owner = p.split('/')[1];
      if (!me || me !== owner) throw Object.assign(new Error('refusé'), { code: 'permission-denied' });
      const d = cloud.docs[p];
      // Piège réel de Firebase (vu le 18/12/2026 sur un vrai navigateur) : lecture pendant l'écriture de l'e-mail à la connexion
      // → version locale seulement (e-mail et nom), sans la routine, MÊME en lecture « serveur ». Il disparaît une fois l'écriture finie.
      if (cloud.trap && d && p.split('/').length === 2) return { exists: true, metadata: { hasPendingWrites: true }, data: () => ({ email: d.email || '', displayName: d.displayName || '' }) };
      return { exists: !!d, metadata: { hasPendingWrites: false }, data: () => clone(d || {}) };
    },
    async delete() { delete cloud.docs[p]; }
  });
  const db = { waitForPendingWrites: async () => { cloud.trap = false; },     // l'écriture de l'e-mail est finie
    collection: c => ({ doc: id => docApi(c + '/' + id), where: () => ({ limit: () => ({ get: async () => ({ empty: true, docs: [] }) }) }), add: async () => {} }) };
  const firestoreFn = () => db; firestoreFn.FieldValue = { serverTimestamp: () => TS, delete: () => DEL };
  const fakeAuth = { currentUser: null, setPersistence: () => ({ catch() {} }), onAuthStateChanged: cb => { authCb = cb; },
    signOut: async () => { me = null; fakeAuth.currentUser = null; authCb(null); },
    // connexion par e-mail : la promesse répond d'abord, Firebase prévient l'appli juste après (comme en vrai, ordre non garanti)
    signInWithEmailAndPassword: async email => { const uid = email.split('@')[0]; me = uid; fakeAuth.currentUser = { uid, email, displayName: 'Test' }; setImmediate(() => authCb(fakeAuth.currentUser)); return {}; } };
  const firebase = { apps: [1], initializeApp() {}, firestore: firestoreFn, auth: Object.assign(() => fakeAuth, { Auth: { Persistence: { LOCAL: 'local' } } }) };
  const ctx = {
    console: { log() {}, warn() {}, error() {} }, localStorage, sessionStorage, firebase, JSON, Date, Math, Promise, Object, Array, String,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {},
    showToast: (m, t) => toasts.push({ m, t }), closeModal() {}, openModal: h => modals.push(h), updateAuthUI() {}, apiUrl: x => x,
    confirm: m => { confirms.push(m); return !!ctx.__confirmAnswer; },
    showScreen: n => { screens.push(n); ctx.AppState.screen = n; }
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.AppState = { screen: 'home', user: { uid: null, isGuest: true }, questionnaire: { answers: {}, completed: false }, routine: {}, face: {} };
  vm.createContext(ctx);
  return {
    name, ctx, store, toasts, screens, timers, modals, confirms,
    boot(read) {
      for (const [f, g] of [['js/firestoreProfile.js', 'FirestoreProfile'], ['js/routineSaver.js', 'RoutineSaver'], ['js/routineHistory.js', 'RoutineHistory'], ['js/auth.js', 'Auth']])
        vm.runInContext(read(f) + `\n;globalThis.${g} = ${g};`, ctx, { filename: f });
      ctx.Auth.init();
    },
    async login(uid) { me = uid; fakeAuth.currentUser = { uid, email: uid + '@test.invalid', displayName: 'Test' }; authCb(fakeAuth.currentUser); await settle(); },
    // « Ma routine » sur un appareil où on n'est pas connectée : connexion demandée, puis la suite (comme _proceedToSkincare dans app.js)
    async loginFromMyRoutine(uid) {
      const C = this.ctx;
      C.Auth.openRequiredAuthModal(() => { if (C.RoutineSaver.hasSavedRoutine('skincare')) this.screens.push('reprendre-ou-nouvelle'); else C.showScreen('questionnaire'); });
      await C.Auth.signInWithEmail(uid + '@test.invalid', 'motdepasse');
    },
    async runTimers(maxMs) { const due = timers.splice(0).filter(t => t.ms <= maxMs); for (const t of due) t.fn(); await settle(); },
    readAsOther(uid, p) { const was = me; me = uid; return docApi(p).get().finally(() => { me = was; }); }
  };
}
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

// ─── Données du cas (fausses, mêmes tailles que le vrai cas) ───
const UID = 'sarah_test';
function heavySkinAnalysis() {
  const px = n => Array.from({ length: n }, (_, i) => ({ r: 180 + (i % 40), g: 140 + (i % 30), b: 120 + (i % 20) }));
  const zone = () => ({ teint: 61, eclat: 58, pores: 47, redness: 33, texture: 55, taches: 70, score: 57, pixels: px(9000) });
  return { zones: { forehead: zone(), nose: zone(), leftCheek: zone(), rightCheek: zone(), chin: zone() }, undertone: { type: 'cool', label: 'Froid' }, skinType: { type: 'mixte' }, globalScore: 57, analyzedAt: '2026-11-16T13:58:00.000Z' };
}
const SIX = ['Yves Rocher — Pur Bleuet Démaquillant Express Yeux', 'Bioderma — Sébium H2O', 'Clarins — Lotus Treatment Oil', 'Clarins — Total Eye Contour Gel', 'Clarins — One-Step Gentle Exfoliating Cleanser', 'Clarins — Lotion Tonique Purifiante']
  .map(s => { const [brand, name] = s.split(' — '); return { brand, name, category: 'other', fromCatalog: true }; });
function seed(cloud, phone) {
  cloud.docs['users/' + UID] = { email: 'sarah@test.invalid', displayName: 'Test', updatedAt: '2026-11-16T13:55:15.464Z',
    skinJourney: { entries: [{ date: '2026-11-16', score: 57 }] }, routineAnalysis: { updatedAt: '2026-12-16T23:44:44.517Z', score: 42, moment: 'soir', products: SIX, result: { score: 42 } } };
  const sa = heavySkinAnalysis();
  const answers = { skinType: 'mixte', ageGroup: '30-40', complexes: ['rides'], currentRoutine: SIX.map((p, i) => Object.assign({ _key: 'cr' + i }, p)) };
  const routine = { ruleApplied: 'R7', ruleName: 'Peau mixte anti-âge', generatedAt: '2026-11-16T14:05:00.000Z', seed: 'sarahseed', morning: [{ step: 'cleanser' }], evening: [{ step: 'serum' }] };
  phone.store['glow_routine_' + UID] = JSON.stringify({ answers, skinAnalysis: sa, routineChoice: 'skincare', completed: true, savedAt: '2026-11-16T14:05:10.000Z', routine, skincare: { routine, answers }, routineEdits: { 'matin|cleanser|0': { id: 'm1' } } });
  phone.store['glow_profile_' + UID] = JSON.stringify({ answers, completed: true, skinAnalysis: sa, savedAt: '2026-11-16T14:05:09.000Z' });
  return { routine, sa };
}
const cloudRoutine = c => { const p = (c.docs['users/' + UID] || {}).profile; return p && ((p.skincare && p.skincare.routine) || p.routine) || null; };
const docKo = c => Math.round(JSON.stringify(c.docs['users/' + UID] || {}).length / 1024);

(async () => {
  console.log('── Le cas exact : routine dans le navigateur, compte sans routine, analyse photo trop lourde ──');
  const raw = JSON.parse(JSON.stringify(heavySkinAnalysis()));
  check('le cas de test est réaliste : analyse photo de ' + Math.round(JSON.stringify(raw).length / 1024) + ' Ko (la vraie pesait jusqu’à 830 Ko), fiche + routine > 1 Mo', JSON.stringify(raw).length > 900000);

  const mainCode = { firestoreProfile: readMain('js/firestoreProfile.js') };
  if (mainCode.firestoreProfile) {
    const cloud0 = makeCloud(), ph0 = makePhone(cloud0, 'avant');
    seed(cloud0, ph0); ph0.boot(readMain); await ph0.login(UID); await ph0.runTimers(1e9);
    ph0.ctx.RoutineSaver.save && ph0.ctx.AppState.routine && ph0.ctx.AppState.routine.ruleApplied && await ph0.ctx.RoutineSaver.save();
    check('AVANT (version en ligne) : la routine n’arrive JAMAIS sur le compte (fiche refusée car > 1 Mo) — c’est le bug', !cloudRoutine(cloud0) && cloud0.refused.length > 0);
    check('AVANT : aucun message à l’écran quand l’enregistrement est refusé', !ph0.toasts.some(t => /compte/i.test(t.m) && /réessa|pas encore/i.test(t.m)));
  } else console.log('(branche main introuvable : comparaison « avant » sautée)');

  const cloud = makeCloud(), phoneA = makePhone(cloud, 'téléphone de Sarah');
  const { routine } = seed(cloud, phoneA);
  phoneA.boot(readNow);
  await phoneA.login(UID);

  console.log('\n── Après la mise à jour : elle ouvre l’appli sur SON téléphone, connectée ──');
  const cr = cloudRoutine(cloud);
  check('la routine est maintenant sur son compte (même routine, même date)', !!cr && cr.ruleApplied === routine.ruleApplied && cr.generatedAt === routine.generatedAt);
  check('ses produits choisis et ses réponses sont aussi sur le compte', !!cloud.docs['users/' + UID].profile.routineEdits && (cloud.docs['users/' + UID].profile.answers.currentRoutine || []).length === 6);
  check('ses 6 produits scannés (analyse de routine) sont toujours là, intacts', JSON.stringify(cloud.docs['users/' + UID].routineAnalysis.products) === JSON.stringify(SIX));
  check('son suivi de peau est intact', !!cloud.docs['users/' + UID].skinJourney);
  check('la fiche du compte reste légère : ' + docKo(cloud) + ' Ko (limite 1024 Ko)', docKo(cloud) < 200);
  check('la fiche ne contient plus l’analyse photo (rangée à part)', !('skinAnalysis' in cloud.docs['users/' + UID].profile));
  const priv = cloud.docs['users/' + UID + '/private/skinAnalysis'];
  check('l’analyse photo est rangée à part (users/…/private/skinAnalysis)', !!(priv && priv.data && priv.data.zones));
  check('… allégée : plus aucun pixel de peau, scores gardés (' + Math.round(JSON.stringify(priv.data).length / 1024) + ' Ko)', !JSON.stringify(priv.data).includes('"pixels"') && priv.data.zones.forehead.score === 57 && priv.data.undertone.type === 'cool');
  check('la copie du téléphone n’a pas été effacée', !!phoneA.store['glow_routine_' + UID] && JSON.parse(phoneA.store['glow_routine_' + UID]).routine.ruleApplied === 'R7');
  check('elle voit sa routine (pas de questionnaire relancé)', phoneA.ctx.AppState.routine.ruleApplied === 'R7' && !phoneA.screens.includes('questionnaire'));
  check('un message confirme seulement quand le compte a bien reçu la routine', phoneA.toasts.some(t => /enregistrée sur ton compte/.test(t.m)));

  console.log('\n── Puis elle se connecte sur un AUTRE téléphone ──');
  const phoneB = makePhone(cloud, 'autre téléphone'); phoneB.boot(readNow); await phoneB.login(UID);
  check('sa routine réapparaît (même routine)', phoneB.ctx.AppState.routine.ruleApplied === 'R7' && phoneB.ctx.AppState.routine.generatedAt === routine.generatedAt);
  check('son analyse photo revient aussi (allégée)', !!(phoneB.ctx.AppState.face.skinAnalysis && phoneB.ctx.AppState.face.skinAnalysis.globalScore === 57));
  check('ses réponses reviennent (6 produits de sa routine actuelle)', (phoneB.ctx.AppState.questionnaire.answers.currentRoutine || []).length === 6);
  check('pas de questionnaire relancé', !phoneB.screens.includes('questionnaire'));

  console.log('\n── Confidentialité ──');
  let other = null; try { await phoneB.readAsOther('quelquun_dautre', 'users/' + UID + '/private/skinAnalysis'); other = 'lu'; } catch (e) { other = e.code; }
  check('une autre personne connectée ne peut pas lire son analyse photo (fausse base : même principe que les règles)', other === 'permission-denied');
  const rules = readNow('firestore.rules');
  check('règles Firestore : l’analyse photo privée n’est lisible et modifiable que par sa propriétaire', /match \/private\/\{docId\}\s*\{\s*allow read, write: if signedIn\(\) && request\.auth\.uid == userId;/.test(rules));
  check('règles Firestore : produits scannés et ajoutés à la main enregistrables, chacune seulement à son nom et ne voyant que les siens ; seul l’admin les marque « ajouté / écarté »',
    ['userProducts', 'scannedProducts'].every(c => new RegExp('match /' + c + '/\\{docId\\} \\{\\s*allow create: if signedIn\\(\\) && request\\.resource\\.data\\.uid == request\\.auth\\.uid;\\s*allow read:\\s*if signedIn\\(\\) && \\(resource\\.data\\.uid == request\\.auth\\.uid \\|\\| isAdmin\\(\\)\\);\\s*allow update, delete: if isAdmin\\(\\);').test(rules)));
  check('le panneau admin (seul à modifier ces produits) écrit bien avec le compte admin', /db\.collection\(d\.coll\)\.doc\(d\.id\)\.set\(\{ status \}, \{ merge: true \}\)/.test(readNow('js/adminPanel.js')) && /isAdmin\(\) \{ return signedIn\(\) && request\.auth\.token\.email == '[^']+'; \}/.test(rules));
  check('règles Firestore : les règles déjà en ligne sont reprises sans changement (fiche du compte, produits, parrainage…)', /allow read: if request\.auth != null\s*&& request\.auth\.uid == userId;/.test(rules) && /match \/rewards\/\{rewardId\}/.test(rules) && /match \/referrals\/\{refId\}/.test(rules));
  check('nouvelle analyse photo : les pixels ne sont plus gardés dès le calcul', /Object\.values\(zoneResults\)\.forEach\(z => \{ delete z\.pixels; \}\);\s*\n\s*return \{ zones: zoneResults/.test(readNow('js/skinAnalysis.js')));

  console.log('\n── Enregistrement qui échoue : message clair et nouvel essai ──');
  const c2 = makeCloud(), ph = makePhone(c2, 'réseau coupé'); seed(c2, ph); ph.boot(readNow);
  c2.failWrites = true; await ph.login(UID);
  check('l’envoi échoue → message clair à l’écran', ph.toasts.some(t => /pas encore sur ton compte/.test(t.m) && /réessaie/.test(t.m)));
  check('… la copie du téléphone est gardée', JSON.parse(ph.store['glow_routine_' + UID]).routine.ruleApplied === 'R7');
  check('… un nouvel essai est programmé', ph.timers.some(t => t.ms >= 5000));
  c2.failWrites = false; await ph.runTimers(1e9);
  check('le réseau revient → nouvel essai automatique réussi, la routine est sur le compte', !!cloudRoutine(c2) && cloudRoutine(c2).ruleApplied === 'R7');
  check('… et « Ta routine est enregistrée sur ton compte ✓ » s’affiche', ph.toasts.some(t => /enregistrée sur ton compte/.test(t.m)));
  check('… plus rien en attente', !ph.store['glow_cloud_pending_' + UID]);

  const c6 = makeCloud(), ph6 = makePhone(c6, 'panne longue'); seed(c6, ph6); ph6.boot(readNow);
  c6.failWrites = true; await ph6.login(UID);
  for (let i = 0; i < 12; i++) await ph6.runTimers(1e9);
  const tries = c6.writes;
  for (let i = 0; i < 12; i++) await ph6.runTimers(1e9);
  check('panne qui dure : les nouveaux essais s’arrêtent après quelques échecs (' + tries + ' écritures en tout, 5 essais), jamais en boucle', tries <= 20 && c6.writes === tries && ph6.timers.length === 0);
  check('… message clair : la routine reste sur le téléphone, nouvel essai à la prochaine ouverture', ph6.toasts.some(t => /prochaine ouverture/.test(t.m)));
  check('… elle reste marquée « à envoyer » pour la prochaine ouverture', !!ph6.store['glow_cloud_pending_' + UID] && JSON.parse(ph6.store['glow_routine_' + UID]).routine.ruleApplied === 'R7');
  check('… l’analyse photo n’est retirée de la fiche que si son nouvel enregistrement est confirmé', !c6.docs['users/' + UID + '/private/skinAnalysis']);
  const c7 = makeCloud(), ph7 = makePhone(c7, 'analyse refusée'); seed(c7, ph7);
  c7.docs['users/' + UID].profile = { completed: true, savedAt: '2026-11-01T00:00:00.000Z', skinAnalysis: { globalScore: 40, zones: {} } };
  ph7.boot(readNow);
  const origCollection = ph7.ctx.firebase.firestore().collection;
  ph7.ctx.firebase.firestore().collection = c => { const col = origCollection(c); const od = col.doc; col.doc = id => { const d = od(id); const oc = d.collection; d.collection = sub => { const s = oc(sub); return { doc: x => { const dd = s.doc(x); dd.set = async () => { throw Object.assign(new Error('refusé'), { code: 'permission-denied' }); }; return dd; } }; }; return d; }; return col; };
  await ph7.login(UID);
  check('analyse photo refusée (ex. règles pas encore publiées) : l’ancienne analyse reste dans la fiche, la routine part quand même', !!(c7.docs['users/' + UID].profile.skinAnalysis) && !!cloudRoutine(c7));

  console.log('\n── Compte mal chargé : la copie du téléphone n’est JAMAIS effacée ──');
  const c3 = makeCloud(), ph3 = makePhone(c3, 'lecture ratée'); seed(c3, ph3); ph3.boot(readNow);
  const before = ph3.store['glow_routine_' + UID];
  c3.failReads = true; await ph3.login(UID);
  check('lecture du compte ratée → la routine du téléphone reste affichée', ph3.ctx.AppState.routine.ruleApplied === 'R7');
  check('… le questionnaire NE se lance PAS tout seul', !ph3.screens.includes('questionnaire'));
  check('… message clair « on réessaie »', ph3.toasts.some(t => /charger ton compte/.test(t.m) && /réessaie/.test(t.m)));
  check('… la copie du téléphone est intacte', ph3.store['glow_routine_' + UID] === before);
  c3.failReads = false; await ph3.runTimers(1e9);
  check('… au nouvel essai, le compte est chargé et la routine y est envoyée', !!cloudRoutine(c3) && ph3.toasts.some(t => /Ton compte est chargé/.test(t.m)));

  const c4 = makeCloud(), ph4 = makePhone(c4, 'compte vide'); seed(c4, ph4); ph4.boot(readNow);
  c4.docs['users/' + UID].profile = { completed: true, answers: { skinType: 'mixte' }, savedAt: '2026-11-20T10:00:00.000Z' };   // profil sans routine
  await ph4.login(UID);
  check('compte avec un profil SANS routine → la routine du téléphone n’est pas écrasée et part sur le compte', JSON.parse(ph4.store['glow_routine_' + UID]).routine.ruleApplied === 'R7' && cloudRoutine(c4) && cloudRoutine(c4).ruleApplied === 'R7');

  const c5 = makeCloud(), ph5 = makePhone(c5, 'compte neuf'); ph5.boot(readNow);
  await ph5.login('nouvelle_test'); await ph5.runTimers(1e9); await ph5.runTimers(1e9);
  check('compte VRAIMENT neuf (rien nulle part) → le questionnaire se lance, comme avant', ph5.screens.includes('questionnaire'));

  // ─── Ajouts du 18/12/2026 : défauts trouvés pendant l'essai réel (téléphone + ordinateur) ───
  const T1 = '2026-12-18T08:08:38.000Z', T2 = '2026-12-18T08:14:10.000Z', T3 = '2026-12-18T09:00:00.000Z';
  const mkProfile = (rule, gen, savedAt) => { const routine = { ruleApplied: rule, ruleName: 'Routine ' + rule, generatedAt: gen, morning: [{ step: 'cleanser' }], evening: [{ step: 'serum' }] };
    const answers = { skinType: 'mixte' }; return { answers, completed: true, routineChoice: 'skincare', savedAt, routine, skincare: { routine, answers }, routineEdits: {} }; };
  const withCloud = (c, p) => { c.docs['users/' + UID] = { email: 'sarah@test.invalid', profile: clone(p) }; };

  console.log('\n── Appareil neuf : connexion depuis « Ma routine » pendant que le compte se charge ──');
  if (readMain('js/auth.js')) {
    const c0 = makeCloud(), d0 = makePhone(c0, 'ordinateur (avant)'); withCloud(c0, mkProfile('R5', T1, T1)); d0.boot(readMain);
    let open0; c0.gate = new Promise(r => { open0 = r; });
    await d0.loginFromMyRoutine(UID); await settle();
    check('AVANT (version en ligne) : le questionnaire se lance alors que la routine est sur le compte — c’est le défaut vu à l’essai', d0.screens.includes('questionnaire'));
    open0(); await settle();
  }
  console.log('\n── Piège Firebase à la connexion : la fiche lue pendant l’écriture de l’e-mail paraît vide ──');
  if (readMain('js/firestoreProfile.js')) {
    const ct0 = makeCloud(), dt0 = makePhone(ct0, 'ordinateur (avant)'); withCloud(ct0, mkProfile('R5', T1, T1)); ct0.trap = true; dt0.boot(readMain);
    await dt0.login(UID); await dt0.runTimers(1e9); await dt0.runTimers(1e9);
    check('AVANT (version en ligne) : le compte paraît vide → questionnaire lancé tout seul — c’est le défaut reproduit sur un vrai navigateur', dt0.screens.includes('questionnaire') && !(dt0.ctx.AppState.routine && dt0.ctx.AppState.routine.ruleApplied));
  }
  const ct = makeCloud(), dt = makePhone(ct, 'ordinateur'); withCloud(ct, mkProfile('R5', T1, T1)); ct.trap = true; dt.boot(readNow);
  await dt.login(UID); await dt.runTimers(1e9); await dt.runTimers(1e9);
  check('APRÈS : la fiche est lue sur le serveur → la routine du compte s’affiche, pas de questionnaire', dt.ctx.AppState.routine.ruleApplied === 'R5' && !dt.screens.includes('questionnaire'));
  check('… et la routine du compte n’a pas bougé', cloudRoutine(ct).ruleApplied === 'R5' && cloudRoutine(ct).generatedAt === T1);

  const c8 = makeCloud(), pc = makePhone(c8, 'ordinateur'); withCloud(c8, mkProfile('R5', T1, T1)); pc.boot(readNow);
  let open8; c8.gate = new Promise(r => { open8 = r; });
  await pc.loginFromMyRoutine(UID); await settle();
  check('pendant le chargement du compte : PAS de questionnaire', !pc.screens.includes('questionnaire'));
  open8(); c8.gate = null; await settle(); await pc.runTimers(1e9);
  check('compte chargé : l’appli trouve la routine du compte (« reprendre ou nouvelle »), toujours pas de questionnaire', pc.screens.includes('reprendre-ou-nouvelle') && !pc.screens.includes('questionnaire'));
  check('… la routine du compte est affichée sur l’ordinateur', pc.ctx.AppState.routine.ruleApplied === 'R5' && pc.ctx.AppState.routine.generatedAt === T1);
  check('… et rangée sur l’ordinateur (« Ma routine » la retrouve)', JSON.parse(pc.store['glow_routine_' + UID]).routine.ruleApplied === 'R5');
  check('… la routine du compte n’a pas bougé', cloudRoutine(c8).ruleApplied === 'R5' && cloudRoutine(c8).generatedAt === T1);

  const c9 = makeCloud(), pc9 = makePhone(c9, 'ordinateur hors ligne'); withCloud(c9, mkProfile('R5', T1, T1)); pc9.boot(readNow);
  c9.failReads = true; await pc9.loginFromMyRoutine(UID); await settle(); await pc9.runTimers(10000);
  check('connexion depuis « Ma routine » mais compte illisible (réseau) : pas de questionnaire, message « on réessaie »', !pc9.screens.includes('questionnaire') && pc9.toasts.some(t => /charger ton compte/.test(t.m)));

  const c10 = makeCloud(), nw = makePhone(c10, 'nouvelle inscrite'); nw.boot(readNow);
  await nw.loginFromMyRoutine('nouvelle_test'); await settle();
  check('compte vraiment neuf connecté depuis « Ma routine » : le questionnaire se lance, comme avant', nw.screens.includes('questionnaire'));

  console.log('\n── Une copie plus ANCIENNE n’écrase jamais une routine plus récente du compte ──');
  const c11 = makeCloud(); withCloud(c11, mkProfile('R9', T2, T2));
  const old = makePhone(c11, 'ancien téléphone');
  old.store['glow_routine_' + UID] = JSON.stringify(mkProfile('R5', T1, T1)); old.store['glow_profile_' + UID] = JSON.stringify(mkProfile('R5', T1, T1));
  old.store['glow_cloud_pending_' + UID] = T1;                                        // un ancien envoi resté « en attente »
  old.boot(readNow); await old.login(UID); await old.runTimers(1e9);
  check('ancien téléphone (envoi en attente) à la connexion : la routine plus récente du compte n’est PAS écrasée', cloudRoutine(c11).ruleApplied === 'R9' && cloudRoutine(c11).generatedAt === T2);
  check('… l’ancien téléphone affiche la routine la plus récente', old.ctx.AppState.routine.ruleApplied === 'R9');
  check('… son ancienne copie est mise de côté, pas effacée', JSON.parse(old.store['glow_routine_prev_' + UID]).routine.ruleApplied === 'R5');
  check('… plus rien en attente', !old.store['glow_cloud_pending_' + UID]);

  const c12 = makeCloud(); withCloud(c12, mkProfile('R5', T1, T1));
  const tab = makePhone(c12, 'onglet resté ouvert'); tab.boot(readNow); await tab.login(UID);
  withCloud(c12, mkProfile('R9', T2, T2));                                            // pendant ce temps, une autre routine est faite ailleurs
  await tab.ctx.RoutineSaver.save(); await settle();                                  // l'onglet resté ouvert ré-enregistre ce qu'il affiche
  check('onglet resté ouvert qui ré-enregistre une routine plus ancienne : le compte garde la plus récente', cloudRoutine(c12).ruleApplied === 'R9');
  check('… l’onglet reprend la routine la plus récente du compte et le dit', tab.ctx.AppState.routine.ruleApplied === 'R9' && tab.toasts.some(t => /plus récente/.test(t.m)));

  const c14 = makeCloud(); withCloud(c14, mkProfile('R5', T1, T1));
  const tab2 = makePhone(c14, 'onglet resté ouvert (profil)'); tab2.boot(readNow); await tab2.login(UID);
  const newer = mkProfile('R9', T2, T2); newer.answers = { skinType: 'seche' }; withCloud(c14, newer);
  tab2.ctx.AppState.questionnaire.completed = true; tab2.ctx.AppState.questionnaire.answers = { skinType: 'mixte' };
  await tab2.ctx.RoutineSaver.saveProfile(); await settle();
  check('onglet resté ouvert qui ré-enregistre son profil (anciennes réponses) : les réponses récentes du compte sont gardées', c14.docs['users/' + UID].profile.answers.skinType === 'seche' && cloudRoutine(c14).ruleApplied === 'R9');

  tab.ctx.AppState.routine = { ruleApplied: 'R11', ruleName: 'Routine R11', generatedAt: T3, morning: [], evening: [] };
  await tab.ctx.RoutineSaver.save(); await settle();
  check('une NOUVELLE routine faite exprès (plus récente) est bien enregistrée sur le compte', cloudRoutine(c12).ruleApplied === 'R11' && cloudRoutine(c12).generatedAt === T3);

  const c13 = makeCloud(); withCloud(c13, mkProfile('R9', T2, T2));
  const off = makePhone(c13, 'routine faite hors ligne');
  off.store['glow_routine_' + UID] = JSON.stringify(mkProfile('R11', T3, T3)); off.store['glow_cloud_pending_' + UID] = T3;
  off.boot(readNow); await off.login(UID); await off.runTimers(1e9);
  check('routine plus récente faite sur cet appareil sans réseau : elle part sur le compte à la connexion', cloudRoutine(c13).ruleApplied === 'R11' && off.ctx.AppState.routine.ruleApplied === 'R11');


  // ════════════ PARTIE 2 (18/12/2026) : un test par point ════════════
  const fiche = (c, gen) => c.docs['users/' + UID + '/routines/r_' + gen.replace(/[^0-9A-Za-z]/g, '')];

  console.log('\n── Partie 2 · Chaque routine a sa propre fiche ──');
  const r1 = makeCloud(), p1 = makePhone(r1, 'téléphone'); p1.boot(readNow); await p1.login(UID);
  p1.ctx.AppState.routine = { ruleApplied: 'R5', ruleName: 'Routine R5', generatedAt: T1, matin: [{ step: 'cleanser', label: 'Nettoyant' }], soir: [] };
  p1.ctx.AppState.questionnaire = { answers: { skinType: 'mixte' }, completed: true };
  await p1.ctx.RoutineSaver.save(); await settle();
  check('une routine enregistrée a sa propre fiche sur le compte', !!fiche(r1, T1) && fiche(r1, T1).routine.ruleApplied === 'R5' && fiche(r1, T1).answers.skinType === 'mixte');
  p1.ctx.AppState.routine = { ruleApplied: 'R9', ruleName: 'Routine R9', generatedAt: T2, matin: [], soir: [] };
  await p1.ctx.RoutineSaver.save(); await settle();
  check('une nouvelle routine a SA fiche, la première reste intacte (rien n’est écrasé)', !!fiche(r1, T2) && fiche(r1, T1).routine.ruleApplied === 'R5' && fiche(r1, T2).routine.ruleApplied === 'R9');
  check('… la fiche du compte indique la routine actuelle', cloudRoutine(r1).generatedAt === T2);

  const r2 = makeCloud(); withCloud(r2, mkProfile('R5', T1, T1));
  const p2 = makePhone(r2, 'compte d’avant le 18/12'); p2.boot(readNow); await p2.login(UID);
  check('routine existante (enregistrée avant) : COPIÉE dans sa fiche à la connexion, sans toucher la fiche du compte', !!fiche(r2, T1) && fiche(r2, T1).routine.ruleApplied === 'R5' && cloudRoutine(r2).ruleApplied === 'R5' && cloudRoutine(r2).generatedAt === T1);

  const r3 = makeCloud(); withCloud(r3, mkProfile('R9', T2, T2));
  const p3 = makePhone(r3, 'vieux téléphone'); p3.store['glow_routine_' + UID] = JSON.stringify(mkProfile('R5', T1, T1)); p3.store['glow_cloud_pending_' + UID] = T1;
  p3.boot(readNow); await p3.login(UID); await p3.runTimers(1e9);
  check('routine plus ancienne jamais arrivée sur le compte : elle ne devient pas l’actuelle, mais elle est GARDÉE dans sa fiche', cloudRoutine(r3).ruleApplied === 'R9' && !!fiche(r3, T1) && fiche(r3, T1).routine.ruleApplied === 'R5');

  console.log('\n── Partie 2 · Afficher la routine n’enregistre rien ──');
  const appJs = readNow('js/app.js');
  const resBlock = appJs.slice(appJs.indexOf("if (name === 'results') {"), appJs.indexOf("if (name === 'products')"));
  check('l’écran Routine affiche sans enregistrer (plus de RoutineSaver.save() à l’affichage)', /renderResults\(\)/.test(resBlock) && !/RoutineSaver\.save\(\)/.test(resBlock));
  if (readMain('js/app.js')) { const old = readMain('js/app.js'); const ob = old.slice(old.indexOf("if (name === 'results') {"), old.indexOf("if (name === 'products')")); check('AVANT : l’affichage enregistrait (c’était le défaut)', /RoutineSaver\.save\(\)/.test(ob)); }

  console.log('\n── Partie 2 · Déconnexion : la mémoire est vidée, rien ne passe d’un compte à l’autre ──');
  const r4 = makeCloud(); withCloud(r4, mkProfile('R5', T1, T1));
  const shared = makePhone(r4, 'appareil partagé'); shared.boot(readNow); await shared.login(UID); await shared.runTimers(1e9);
  check('départ : Sarah voit sa routine sur cet appareil', shared.ctx.AppState.routine.ruleApplied === 'R5');
  await shared.ctx.Auth.signOut(); await settle();
  check('déconnexion : sa routine, ses réponses et son analyse ne sont plus en mémoire', !shared.ctx.AppState.routine.ruleApplied && !shared.ctx.AppState.questionnaire.completed && Object.keys(shared.ctx.AppState.questionnaire.answers).length === 0 && !shared.ctx.AppState.face.skinAnalysis);
  check('… sa copie rangée sur l’appareil, à son nom, est gardée (rien n’est effacé)', JSON.parse(shared.store['glow_routine_' + UID]).routine.ruleApplied === 'R5');
  await shared.login('autre_compte'); await shared.runTimers(1e9);
  check('une autre personne se connecte ensuite : elle ne voit PAS la routine de Sarah', !(shared.ctx.AppState.routine && shared.ctx.AppState.routine.ruleApplied));
  shared.ctx.AppState.routine = { ruleApplied: 'R11', ruleName: 'Routine R11', generatedAt: T3, matin: [], soir: [] };
  shared.ctx.RoutineHistory.beginNewRoutine(); await shared.ctx.RoutineSaver.save(); await settle();
  const otherAcc = r4.docs['users/autre_compte'] || {};
  check('… et rien de Sarah ne passe sur son compte (ni routine, ni historique)', !JSON.stringify(otherAcc).includes('R5') && !Object.keys(r4.docs).some(k => k.startsWith('users/autre_compte/routines/') && JSON.stringify(r4.docs[k]).includes('R5')));
  if (readMain('js/auth.js')) {
    const r4b = makeCloud(); withCloud(r4b, mkProfile('R5', T1, T1));
    const sh0 = makePhone(r4b, 'appareil partagé (avant)'); sh0.boot(readMain); await sh0.login(UID); await sh0.runTimers(1e9);
    await sh0.ctx.Auth.signOut(); await settle();
    check('AVANT : après déconnexion, la routine de Sarah restait en mémoire (c’était le défaut)', sh0.ctx.AppState.routine && sh0.ctx.AppState.routine.ruleApplied === 'R5');
  }

  const r5 = makeCloud(), p5 = makePhone(r5, 'déconnexion sans réseau'); seed(r5, p5); p5.boot(readNow);
  r5.failWrites = true; await p5.login(UID);
  p5.ctx.__confirmAnswer = false; await p5.ctx.Auth.signOut(); await settle();
  check('déconnexion alors que la routine n’est pas encore sur le compte : on prévient et on demande', p5.confirms.length === 1 && /pas encore arrivée sur ton compte/.test(p5.confirms[0]));
  check('… si elle répond « non », elle reste connectée', p5.ctx.AppState.user.uid === UID);
  r5.failWrites = false; await p5.ctx.Auth.signOut(); await settle();
  check('… réseau revenu : la routine part sur le compte AVANT la déconnexion, sans question', !!cloudRoutine(r5) && p5.confirms.length === 1 && !p5.ctx.AppState.user.uid);

  console.log('\n── Partie 2 · Lecture ratée / chargement / compte neuf : trois cas distincts, bouton « Réessayer » ──');
  const r6 = makeCloud(); withCloud(r6, mkProfile('R5', T1, T1));
  const p6 = makePhone(r6, 'réseau en panne'); p6.boot(readNow); r6.failReads = true; await p6.login(UID);
  for (let i = 0; i < 6; i++) await p6.runTimers(1e9);
  check('lecture ratée à chaque essai : une fenêtre « On n’arrive pas à charger ton compte » avec un bouton Réessayer', p6.modals.some(h => /charger ton compte/.test(h) && /Réessayer/.test(h) && /retryAccountLoad/.test(h)));
  check('… jamais de questionnaire à la place', !p6.screens.includes('questionnaire'));
  r6.failReads = false; p6.ctx.Auth.retryAccountLoad(); await settle();
  check('« Réessayer » une fois le réseau revenu : la routine du compte revient', p6.ctx.AppState.routine.ruleApplied === 'R5' && p6.toasts.some(t => /Ton compte est chargé/.test(t.m)));

  console.log('\n── Partie 2 · Règles Firestore ──');
  const rules2 = readNow('firestore.rules');
  check('les fiches de routine ne sont lisibles et modifiables que par leur propriétaire, et jamais supprimables depuis l’appli', /match \/routines\/\{routineId\}\s*\{\s*allow read, create, update: if signedIn\(\) && request\.auth\.uid == userId;\s*\}/.test(rules2) && !/match \/routines\/\{routineId\}[^}]*delete/.test(rules2));
  check('la suppression du compte efface aussi toutes ses fiches de routine', /for \(const sub of \['private', 'routines'\]\)/.test(readNow('lib/accountDelete.js')));

  done('Routines perdues : cas réel (partie 1) + partie 2');
})();
