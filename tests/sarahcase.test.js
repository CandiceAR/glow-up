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
const readMain = f => { try { return cp.execSync('git show main:' + f, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); } catch (e) { return null; } };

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
  const toasts = [], screens = [], timers = [];
  let authCb = null, me = null;
  const docApi = p => ({
    collection: c => ({ doc: id => docApi(p + '/' + c + '/' + id) }),
    async set(data, opt) {
      cloud.writes++;
      if (cloud.failWrites) throw Object.assign(new Error('réseau coupé'), { code: 'unavailable' });
      const owner = p.split('/')[1];
      if (!me || me !== owner) { cloud.refused.push(p); throw Object.assign(new Error('refusé'), { code: 'permission-denied' }); }
      const next = merge(opt && opt.merge ? clone(cloud.docs[p] || {}) : {}, data);
      if (JSON.stringify(next).length > LIMIT) { cloud.refused.push(p); throw Object.assign(new Error('Document exceeds maximum size'), { code: 'invalid-argument' }); }
      cloud.docs[p] = next;
    },
    async get() {
      if (cloud.failReads) throw Object.assign(new Error('réseau coupé'), { code: 'unavailable' });
      const owner = p.split('/')[1];
      if (!me || me !== owner) throw Object.assign(new Error('refusé'), { code: 'permission-denied' });
      const d = cloud.docs[p]; return { exists: !!d, data: () => clone(d || {}) };
    },
    async delete() { delete cloud.docs[p]; }
  });
  const db = { collection: c => ({ doc: id => docApi(c + '/' + id), where: () => ({ limit: () => ({ get: async () => ({ empty: true, docs: [] }) }) }), add: async () => {} }) };
  const firestoreFn = () => db; firestoreFn.FieldValue = { serverTimestamp: () => TS, delete: () => DEL };
  const fakeAuth = { setPersistence: () => ({ catch() {} }), onAuthStateChanged: cb => { authCb = cb; }, signOut: async () => { me = null; authCb(null); } };
  const firebase = { apps: [1], initializeApp() {}, firestore: firestoreFn, auth: Object.assign(() => fakeAuth, { Auth: { Persistence: { LOCAL: 'local' } } }) };
  const ctx = {
    console: { log() {}, warn() {}, error() {} }, localStorage, sessionStorage, firebase, JSON, Date, Math, Promise, Object, Array, String,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {},
    showToast: (m, t) => toasts.push({ m, t }), closeModal() {}, openModal() {}, updateAuthUI() {}, apiUrl: x => x,
    showScreen: n => { screens.push(n); ctx.AppState.screen = n; }
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.AppState = { screen: 'home', user: { uid: null, isGuest: true }, questionnaire: { answers: {}, completed: false }, routine: {}, face: {} };
  vm.createContext(ctx);
  return {
    name, ctx, store, toasts, screens, timers,
    boot(read) {
      for (const [f, g] of [['js/firestoreProfile.js', 'FirestoreProfile'], ['js/routineSaver.js', 'RoutineSaver'], ['js/routineHistory.js', 'RoutineHistory'], ['js/auth.js', 'Auth']])
        vm.runInContext(read(f) + `\n;globalThis.${g} = ${g};`, ctx, { filename: f });
      ctx.Auth.init();
    },
    async login(uid) { me = uid; authCb({ uid, email: uid + '@test.invalid', displayName: 'Test' }); await settle(); },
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
  check('panne qui dure : les nouveaux essais s’arrêtent après quelques échecs (' + tries + ' envois en tout), jamais en boucle', tries <= 12 && c6.writes === tries && ph6.timers.length === 0);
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

  done('Cas réel : routine restée dans le navigateur (partie 1)');
})();
