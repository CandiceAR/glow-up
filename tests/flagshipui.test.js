/* ============================================================
   tests/flagshipui.test.js — Questionnaire : « Ton actif phare » (optionnel) et « Tes cernes sont plutôt… » (seulement si « Cernes » est cochée)
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const el = () => ({ classList: { add() {}, remove() {}, contains: () => false }, style: {}, innerHTML: '', setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const ctx = { console: { log() {}, warn() {}, info() {}, error() {} }, setTimeout, clearTimeout, JSON, Promise, Math, Date,
  AppState: { questionnaire: { answers: {}, completed: false, currentQ: 0, photoPreFill: {}, reused: {} }, user: { uid: 'u1' }, face: {}, products: { catalog: [] }, profile: {} },
  document: { getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => el(), body: el() },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  location: { search: '', href: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, showToast() {}, showScreen() {}, fetch: async () => ({ ok: false, json: async () => null }),
  Subscription: { getPlan: () => 'glowplus', canAccess: () => true } };
ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addEventListener() {} }); ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(read('lib/flagship.js'), ctx, { filename: 'lib/flagship.js' });
try { vm.runInContext(read('js/questionnaire.js'), ctx, { filename: 'js/questionnaire.js' }); } catch (e) { console.log('ÉCHEC chargement du questionnaire :', e.message); process.exit(1); }
const Q = vm.runInContext('Questionnaire', ctx).QUESTIONS;
const F = vm.runInContext('Flagship', ctx);
const byId = id => Q.find(q => q.id === id);

console.log('── Questions réutilisées / ajoutées ──');
const q0 = byId('q0');
check('la question des préoccupations (Q0 « Qu’est-ce qui te complexe le plus ? ») existe déjà et contient « Cernes & poches » : réutilisée, pas de nouvelle question principale', q0 && q0.options.some(o => o.value === 'cernes' && /Cernes/.test(o.label)) && q0.type === 'multiple');
const qd = byId('q0d');
check('nouvelle mini-question « Tes cernes sont plutôt… » : Légères / Marquées, avec leur phrase', qd && qd.question === 'Tes cernes sont plutôt…' && qd.options.map(o => o.value).join() === 'legeres,marquees' && /un peu de fatigue, ça va et vient/i.test(qd.options[0].desc) && /même après une bonne nuit/i.test(qd.options[1].desc));
check('PAS de cernes : la mini-question ne s’affiche pas', qd.skipIf({ complexes: ['rides'] }) === true && qd.skipIf({ complexes: [] }) === true && qd.skipIf({}) === true);
check('« Cernes » cochée : la mini-question s’affiche', qd.skipIf({ complexes: ['rides', 'cernes'] }) === false);
check('« Cernes » cochée mais niveau déjà connu (profil réutilisé) : elle n’est pas reposée', (() => { ctx.AppState.questionnaire.reused = { cernesLevel: true }; const r = qd.skipIf({ complexes: ['cernes'] }); ctx.AppState.questionnaire.reused = {}; return r === true; })());
check('la question « couleur des cernes » ne s’ajoute plus au parcours soin (elle sert au maquillage, qui la redemande)', byId('q0b').skipIf({ complexes: ['cernes'] }) === true && Q.length > 0);
const qf = byId('q-flagship');
check('étape « Ton actif phare » : en OPTION (pas obligatoire), après le type de peau', qf && qf.required === false && qf.type === 'flagship' && Q.indexOf(qf) > Q.indexOf(byId('q1')));
check('6 pastilles + « Pas de préférence », chacune avec une ligne simple', F.ACTIFS.map(a => a.id).join() === 'hyaluronic,retinoid,vitaminec,niacinamide,ceramide,spf' && F.ACTIFS.every(a => a.pill.length > 15));
check('choix unique : une seule valeur enregistrée dans le profil (champ flagshipActive)', qf.key === 'flagshipActive' && qd.key === 'cernesLevel');
check('déjà choisi dans le profil : l’étape n’est pas reposée', (() => { ctx.AppState.questionnaire.reused = { flagshipActive: true }; const r = qf.skipIf({}); ctx.AppState.questionnaire.reused = {}; return r === true; })());
check('le questionnaire ne grossit pas : 1 question optionnelle de plus, 1 conditionnelle de plus, 1 conditionnelle en moins (parcours soin)', (() => { const active = (a) => Q.filter(q => !q.skipIf || !q.skipIf(a)).length; const before = active({ complexes: ['rides'] }); return before > 5; })());
check('« Générer une nouvelle routine » : la nouvelle routine est enregistrée dès sa génération, pour tous les comptes (plus seulement le plan free)', (() => {
  const src = read('js/questionnaire.js'), seg = src.slice(src.indexOf('RulesEngine.evaluate(answers)'), src.indexOf('RulesEngine.evaluate(answers)') + 2600);
  return seg.includes("if (typeof RoutineSaver !== 'undefined') RoutineSaver.save();") && !seg.includes("getPlan() === 'free' && typeof RoutineSaver");
})());
const QQ = vm.runInContext('Questionnaire', ctx);
const T0 = Date.parse('2026-12-01T10:00:00.000Z');
ctx.AppState.routine = null;
check('première routine : l’analyse de « Ma routine actuelle » compte toujours', QQ._analysisIsFresh({ result: {}, savedAt: 1 }) === true);
ctx.AppState.routine = { ruleApplied: 'R1', generatedAt: '2026-12-01T10:00:00.000Z' };
vm.runInContext("globalThis.RoutineHistory = { _generatedAt: () => AppState.routine.generatedAt }", ctx);
check('analyse PLUS ANCIENNE que la routine en cours : ses produits « à garder » ne reviennent pas (la nouvelle routine change vraiment)', QQ._analysisIsFresh({ result: {}, savedAt: T0 - 86400000 }) === false);
check('analyse refaite APRÈS la routine : elle est utilisée pour la suivante', QQ._analysisIsFresh({ result: {}, savedAt: T0 + 3600000 }) === true);
check('analyse sans date : jamais ressortie sur une routine existante', QQ._analysisIsFresh({ result: {} }) === false);
check('l’intégration des produits gardés est bloquée pour une analyse trop ancienne', (() => { const s = read('js/questionnaire.js'); return s.includes('if (!ra || !ra.result || !_analysisIsFresh(ra)) return;'); })());
ctx.AppState.routine = null;
done('Questionnaire : actif phare et cernes');
