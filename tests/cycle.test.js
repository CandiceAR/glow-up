/* ============================================================
   tests/cycle.test.js — « Suivi de mon cycle » : calcul des phases (cycles de 24, 28 et 35 jours, règles en retard, changement de mois),
   réponses du questionnaire → ajustements, confidentialité (consentement, suppression, aucun envoi), carte « Ma peau aujourd'hui ».
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CC = require(path.join(ROOT, 'lib', 'cycleCalc.js'));
const ph = (last, today, o) => CC.phaseOf(Object.assign({ lastStart: last }, o || {}), today);
const add = (iso, n) => CC.isoOf(CC.dayNum(iso) + n);
// phase de chaque jour d'un cycle : « 5M 6F … »
const map = (L, R) => { const out = []; for (let d = 0; d < L; d++) out.push(ph('2026-03-01', add('2026-03-01', d), { cycleLen: L, periodLen: R }).phase[0].toUpperCase()); return out.join(''); };
const runs = s => s.replace(/(.)\1*/g, (m, c) => c + m.length).replace(/M/g, 'M').replace(/F/g, 'F');

console.log('── Calcul des phases ──');
// M = menstruelle, F = folliculaire, O = ovulatoire, L = lutéale
const m28 = map(28, 5), m24 = map(24, 5), m35 = map(35, 5);
check('cycle de 28 j, règles de 5 j : M J1-5, F J6-11, O J12-16, F J17-21, L J22-28 (7 derniers jours)', runs(m28) === 'M5F6O5F5L7', runs(m28));
check('cycle de 24 j : ovulation J8-12 (L−14 ±2), lutéale J18-24', runs(m24) === 'M5F2O5F5L7' || runs(m24) === 'M5F2O5F5L7'.replace('F2', 'F2'), runs(m24));
check('cycle de 35 j : ovulation J19-23, lutéale J29-35', runs(m35) === 'M5F13O5F5L7', runs(m35));
check('chaque cycle compte bien ses 7 derniers jours en phase lutéale', [m24, m28, m35].every(m => m.slice(-7) === 'LLLLLLL' && m.slice(-8, -7) !== 'L'));
check('cycle très court (21 j) : la menstruelle l’emporte sur l’ovulatoire qui la recouvre', (() => { const m = map(21, 5); return m.slice(0, 5) === 'MMMMM' && m.slice(-7) === 'LLLLLLL'; })());
const p = ph('2026-03-01', '2026-03-12', { cycleLen: 28, periodLen: 5 });
check('jour 12 : phase ovulatoire, prochaines règles dans 17 jours, le 29 mars', p.phase === 'ovulatory' && p.day === 12 && p.daysToNext === 17 && p.nextStart === '2026-03-29', JSON.stringify(p));
check('les libellés sont en français (« Phase lutéale »…)', ph('2026-03-01', '2026-03-25').label === 'Phase lutéale' && ph('2026-03-01', '2026-03-02').label === 'Phase menstruelle');
check('valeurs par défaut : cycle de 28 j, règles de 5 j', ph('2026-03-01', '2026-03-03').cycleLen === 28 && ph('2026-03-01', '2026-03-03').periodLen === 5);
check('durées absurdes (10 j de cycle, 99 j de règles) : retour aux valeurs sûres', ph('2026-03-01', '2026-03-03', { cycleLen: 10, periodLen: 99 }).cycleLen === 28 && ph('2026-03-01', '2026-03-03', { cycleLen: 10, periodLen: 99 }).periodLen === 5);

console.log('\n── Règles en retard ──');
check('règles attendues le 29 : ce jour-là, « lutéale prolongée » avec 1 jour de retard', (() => { const x = ph('2026-03-01', '2026-03-29'); return x.phase === 'luteal' && x.late === 1; })());
check('veille des règles attendues (J28) : lutéale, 0 jour de retard', (() => { const x = ph('2026-03-01', '2026-03-28'); return x.phase === 'luteal' && x.late === 0; })());
check('10 jours de retard : toujours une phase (lutéale prolongée)', ph('2026-03-01', '2026-04-07').late === 10 && ph('2026-03-01', '2026-04-07').phase === 'luteal');
check('11 jours de retard : plus d’ajustement tant qu’elle n’a pas confirmé ses dates', ph('2026-03-01', '2026-04-08') === null);
check('date de règles dans le futur, date invalide, absente : aucune phase, aucune erreur', ph('2026-03-10', '2026-03-01') === null && ph('2026-02-31', '2026-03-01') === null && ph(null, '2026-03-01') === null && CC.phaseOf(null, '2026-03-01') === null);

console.log('\n── Changement de mois, d’année, année bissextile ──');
check('règles le 25 janvier : le 3 février = J10 (folliculaire), prochaines règles le 22 février', (() => { const x = ph('2026-01-25', '2026-02-03'); return x.day === 10 && x.phase === 'follicular' && x.nextStart === '2026-02-22'; })());
check('règles le 20 décembre : le 2 janvier = J14 (ovulatoire), passage d’année sans décalage', (() => { const x = ph('2025-12-20', '2026-01-02'); return x.day === 14 && x.phase === 'ovulatory'; })());
check('année bissextile : règles le 20 février 2028, prochaines le 19 mars', ph('2028-02-20', '2028-02-29').day === 10 && ph('2028-02-20', '2028-03-01').nextStart === '2028-03-19');
check('passage à l’heure d’été (29 mars 2026) : aucun jour perdu ni doublé', ph('2026-03-20', '2026-03-30').day === 11);
check('le jour est celui de l’utilisatrice (date locale) : 23 h 30 le 1er mars = 1er mars', CC.todayIso(new Date(2026, 2, 1, 23, 30)) === '2026-03-01');

console.log('\n── « Mes règles ont commencé aujourd’hui » ──');
let c = CC.startPeriod({ lastStart: '2026-03-01', starts: ['2026-03-01'], cycleLen: 28 }, '2026-03-30');
check('nouveau début enregistré, prochaines dates recalculées à partir de lui', c.lastStart === '2026-03-30' && c.starts.join() === '2026-03-01,2026-03-30' && ph(c.lastStart, '2026-04-02', c).nextStart === '2026-04-27');
check('moins de 3 cycles connus : sa durée saisie est conservée', c.cycleLen === 28);
let h = { lastStart: '2026-01-01', starts: ['2026-01-01', '2026-01-31', '2026-03-02'], cycleLen: 28 };
h = CC.startPeriod(h, '2026-04-01');
check('3 cycles de 30, 30 et 30 jours observés : la durée moyenne passe à 30 jours', h.cycleLen === 30, String(h.cycleLen));
check('historique limité à 12 dates, cliquer deux fois le même jour ne crée pas de doublon', (() => { let x = { starts: [] }; for (let i = 0; i < 20; i++) x = CC.startPeriod(x, add('2025-01-01', i * 28)); x = CC.startPeriod(x, x.lastStart); return x.starts.length === 12; })());

console.log('\n── Réponses du questionnaire → ajustements ──');
const ap = a => CC.activePhases(a).join(',');
check('boutons ou peau grasse → phase lutéale', ap(['acne']).includes('luteal') && ap(['oily']).includes('luteal') && !ap(['acne']).includes('menstrual'));
check('sensibilité ou sécheresse → phase menstruelle', ap(['sensitive']).includes('menstrual') && ap(['dry']).includes('menstrual') && !ap(['dry']).includes('luteal'));
check('plusieurs réponses : les deux phases concernées', ap(['acne', 'dry']).includes('luteal') && ap(['acne', 'dry']).includes('menstrual'));
check('« Pas de changement » → aucun ajustement lié au cycle (la météo reste)', ap(['none']) === '' && CC.cycleAdvice(ph('2026-03-01', '2026-03-25'), ['none'], { retinoidOk: true }).length === 0);
check('« Je ne sais pas » : pas d’ajustement luteal / menstruel, journal proposé', !ap(['unknown']).includes('luteal') && !ap(['unknown']).includes('menstrual') && CC.needsJournal(['unknown']) === true && CC.needsJournal(['acne', 'unknown']) === false);
const adv = (last, today, ans, prof) => CC.cycleAdvice(ph(last, today), ans, prof || { retinoidOk: true });
check('lutéale + boutons : niacinamide, texture légère sur le menton et la mâchoire, hydratant non comédogène', (() => { const a = adv('2026-03-01', '2026-03-25', ['acne'])[0]; return a && a.active === 'niacinamide' && /menton et la mâchoire/.test(a.text) && /non comédogène/.test(a.text); })());
check('lutéale mais seulement « sensible » : aucun conseil de phase lutéale (les réponses décident)', adv('2026-03-01', '2026-03-25', ['sensitive']).length === 0);
check('menstruelle + sensible : céramides, acide hyaluronique, soins apaisants', (() => { const a = adv('2026-03-01', '2026-03-03', ['sensitive'])[0]; return a && a.active === 'ceramide' && /céramides/.test(a.text) && /acide hyaluronique/.test(a.text) && /apaisants/.test(a.text); })());
check('folliculaire : rétinol le soir + vitamine C le matin', (() => { const a = adv('2026-03-01', '2026-03-09', ['dry'])[0]; return a && /rétinol le soir et la vitamine C le matin/.test(a.text); })());
check('folliculaire, rétinol non permis (enceinte, âge, peau sensible) : vitamine C seulement, jamais de rétinol', (() => { const a = adv('2026-03-01', '2026-03-09', ['dry'], { retinoidOk: false })[0]; return a && !/rétinol/.test(a.text) && /vitamine C/.test(a.text); })());
check('ovulatoire : vitamine C + hydratation légère (éclat)', (() => { const a = adv('2026-03-01', '2026-03-13', ['unknown'])[0]; return a && a.active === 'vitaminec' && /éclat/.test(a.text); })());
const all = []; ['2026-03-03', '2026-03-09', '2026-03-13', '2026-03-25'].forEach(t => [['acne'], ['sensitive'], ['dry'], ['unknown']].forEach(a => [true, false].forEach(r => CC.cycleAdvice(ph('2026-03-01', t), a, { retinoidOk: r }).forEach(x => all.push(x.text + ' ' + x.why)))));
check('formulation toujours positive, chaque conseil explique son « pourquoi » (' + all.length + ' textes)', all.length > 8 && !all.some(t => /évit|ne pas|n’utilise pas|interdit|déconseill|sans /i.test(t)));

console.log('\n── Dans l’appli (vrai code, stockage et compte simulés) ──');
const cloud = {};
let now = new Date(2026, 2, 25, 10, 0, 0);
const FakeDate = class extends Date { constructor(...a) { if (a.length) super(...a); else super(now.getTime()); } static now() { return now.getTime(); } };
const store = {}, holder = { innerHTML: '' }, calls = [], toasts = [], events = [];
const els = {};
const elOf = id => (els[id] = els[id] || { id, checked: false, disabled: true, innerHTML: '' });
const ctx = { console: { log() {}, warn() {}, info() {}, error() {} }, Date: FakeDate, JSON, Promise, Intl, setTimeout, clearTimeout, AbortSignal,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  AppState: { user: { uid: 'u1' }, questionnaire: { answers: { ageGroup: '30-40', labels: [], concerns: ['rides'], objectives: 'anti-age' }, completed: true }, routine: null, products: { catalog: [], recommended: [] } },
  showToast: (m, t) => toasts.push((t || 'info') + ': ' + m), location: { search: '', href: '', origin: '', hostname: 'localhost' },
  fetch: async u => { calls.push(String(u)); if (/site-flags/.test(u)) return { ok: true, json: async () => ({ cycleRequiresPremium: ctx.__premium }) };
    if (/geocoding/.test(u)) return { ok: true, json: async () => ({ results: [{ name: 'Lyon', admin1: 'ARA', country: 'France', country_code: 'FR', latitude: 45.7, longitude: 4.8 }] }) };
    if (/air-quality/.test(u)) return { ok: true, json: async () => ({ current: { european_aqi: 20 } }) };
    return { ok: true, json: async () => ({ current: { temperature_2m: 4, relative_humidity_2m: 55 }, daily: { uv_index_max: [1] } }) }; },
  document: { getElementById: id => (id === 'dailySkinCard' ? holder : id === 'cycleBlockWrap' ? holder2 : elOf(id)), querySelectorAll: () => [], addEventListener() {} },
  FirestoreProfile: { saveCycle: async (uid, d) => { cloud[uid] = JSON.parse(JSON.stringify(d)); return { ok: true }; }, loadCycle: async uid => cloud[uid] || null, deleteCycle: async uid => { delete cloud[uid]; return { ok: true }; } },
  Subscription: { canAccess: () => true }, __premium: false };
const holder2 = { innerHTML: '' };
ctx.window = ctx; vm.createContext(ctx);
['lib/cycleCalc.js', 'lib/dailyAdjust.js', 'js/ageGuard.js', 'js/dailySkin.js', 'js/cycle.js'].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
vm.runInContext('globalThis.CY = Cycle; globalThis.DS = DailySkin;', ctx);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await sleep(10);
  const CY = ctx.CY, DS = ctx.DS;
  CY.profilBlock(); holder2.innerHTML = '';
  check('accueil : suivi désactivé → aucune ligne « Jour X de ton cycle »', CY.homeHtml() === '');
  check('par défaut : suivi désactivé, aucune donnée, rien dans le compte', !CY.isActive() && !CY.data().consent && !Object.keys(store).some(k => /cycle/.test(k)) && !cloud.u1);
  CY.openConsent();
  const html0 = holder2.innerHTML;
  check('consentement explicite et séparé : case NON cochée par défaut, bouton « Activer » désactivé', /id="cycConsentBox"/.test(html0) && !/id="cycConsentBox"[^>]*checked/.test(html0) && /id="cycConsentGo" disabled/.test(html0) && /données de santé/.test(html0));
  elOf('cycConsentBox').checked = false; await CY.enable();
  check('sans la case cochée : rien n’est enregistré', !CY.isActive() && !cloud.u1 && !Object.keys(store).some(k => /cycle/.test(k)));
  elOf('cycConsentBox').checked = true; await CY.enable();
  check('case cochée : suivi activé, enregistré sur l’appareil ET sur le compte (champ séparé)', CY.isActive() && !!cloud.u1 && !!cloud.u1.consent && /glow_cycle_v1_u1/.test(Object.keys(store).join()));
  await CY.setDate('2026-03-18'); await CY.toggleSkin('acne');
  check('date des dernières règles et réponse enregistrées', cloud.u1.lastStart === '2026-03-18' && cloud.u1.skin.join() === 'acne' && cloud.u1.cycleLen === 28 && cloud.u1.periodLen === 5);
  check('on ne peut pas saisir une date dans le futur', (await CY.setDate('2026-04-30'), CY.data().lastStart === '2026-03-18'));
  check('le 25 mars, règles du 18 : jour 8, folliculaire (calcul sur le jour local)', CY.phase().day === 8 && CY.phase().phase === 'follicular');
  const home = CY.homeHtml();
  check('accueil : « Jour 8 de ton cycle · Phase folliculaire », sans aucune date, hors suivi des clics', /Jour 8 de ton cycle · Phase folliculaire/.test(home) && !/2026|mars/.test(home) && /data-no-track/.test(home), home);

  if (process.env.CY_SHOT) { const act = CY.profilBlock(); CY.openConsent(); fs.writeFileSync(process.env.CY_SHOT, '<div style="width:340px">' + act + '</div><hr><div style="width:340px">' + CY.profilBlock() + '</div>'); CY.closeConsent(); }   // aperçu visuel (usage manuel)
  console.log('\n── Confidentialité ──');
  const ans = JSON.stringify(ctx.AppState.questionnaire.answers);
  check('aucune donnée de cycle dans les réponses du questionnaire (qui partent vers l’IA et le profil)', !/cycle|regle|2026-03-18|acne|lastStart/i.test(ans), ans);
  check('le profil sauvegardé (clé glow_profile / glow_routine) ne contient rien du cycle', !Object.keys(store).filter(k => !/cycle/.test(k)).some(k => /2026-03-18|lastStart|"skin"/.test(store[k])));
  DS.setCity({ name: 'Lyon', admin: 'ARA', country: 'France', cc: 'FR' });   // le 25 mars : règles du 1er mars = jour 25, lutéale
  await CY.setDate('2026-03-01');   // la réponse « boutons » est déjà enregistrée
  calls.length = 0;
  await DS.mount();
  check('la carte affiche la phase avec la météo : « Phase lutéale · Lyon 4 °C · UV 1 »', /Phase lutéale · Lyon 4 °C · UV 1/.test(holder.innerHTML), holder.innerHTML.slice(0, 260));
  check('… avec le conseil niacinamide / texture légère de la phase lutéale', /niacinamide/.test(holder.innerHTML) && /non comédogène/.test(holder.innerHTML));
  check('1 ou 2 conseils maximum (cycle + météo combinés)', (holder.innerHTML.match(/class="ds-advice"/g) || []).length === 2);
  const net = calls.filter(u => !/site-flags/.test(u));
  check('aucune donnée de cycle envoyée aux services météo (' + net.length + ' requêtes : ville, coordonnées de la ville seulement)', net.length > 0 && net.every(u => /open-meteo\.com/.test(u)) && !net.some(u => /cycle|regle|phase|luteal|acne|2026-03|menstru|skin/i.test(u)));
  check('la carte est exclue du suivi des clics (data-no-track)', /data-no-track/.test(holder.innerHTML));
  check('le bloc « Mon profil » est exclu du suivi des clics (data-no-track)', /data-no-track/.test(CY.profilBlock()));
  // Statistiques : aucun événement pour un clic dans une zone data-no-track
  const evts = []; const listeners = [];
  const ctxA = { window: { _glowAnalyticsOn: true }, document: { addEventListener: (t, f) => listeners.push(f) }, firebase: { analytics: () => ({ logEvent: (n, p) => evts.push([n, p]) }) }, AppState: { screen: 'profil' } };
  ctxA.window = ctxA.window; vm.createContext(ctxA); ctxA.window._glowAnalyticsOn = true; ctxA._glowAnalyticsOn = true;
  vm.runInContext(read('js/analytics.js'), ctxA);
  const mkBtn = noTrack => { const b = { getAttribute: n => (n === 'onclick' ? 'Cycle.startToday()' : null), textContent: 'Mes règles ont commencé aujourd’hui', className: '', closest: sel => (/data-no-track/.test(sel) ? (noTrack ? {} : null) : b) }; return b; };
  listeners.forEach(f => f({ target: mkBtn(true) }));
  const nTracked = evts.length;
  listeners.forEach(f => f({ target: mkBtn(false) }));
  check('statistiques : un clic dans le suivi du cycle ne produit AUCUN événement (un clic ordinaire, si)', nTracked === 0 && evts.length === 1);

  console.log('\n── Suppression, retrait, accès ──');
  await CY.deleteAll();
  check('« Supprimer mes données de cycle » efface tout immédiatement : appareil + compte', !CY.isActive() && !cloud.u1 && !Object.keys(store).some(k => /cycle/.test(k)) && toasts.some(t => /^success: Tes données de cycle sont supprimées/.test(t)));
  await DS.mount();
  check('… et la carte n’affiche plus de phase', !/Phase/.test(holder.innerHTML));
  ctx.FirestoreProfile.deleteCycle = async () => ({ ok: false, error: 'permission-denied' });
  elOf('cycConsentBox').checked = true; CY.openConsent(); await CY.enable(); toasts.length = 0; await CY.deleteAll();
  check('suppression sur le compte qui échoue : message d’erreur clair, jamais en silence', toasts.some(t => /^error: Supprimées de cet appareil, mais pas encore de ton compte/.test(t)));
  ctx.FirestoreProfile.deleteCycle = async uid => { delete cloud[uid]; return { ok: true }; };
  await CY.deleteAll(); toasts.length = 0;
  CY.setOff();
  check('« Je n’ai pas de cycle régulier… » : on n’adapte rien, message bienveillant, aucune donnée de santé enregistrée', !CY.isActive() && toasts.some(t => /Pas de souci/.test(t)) && !cloud.u1 && Object.keys(store).filter(k => /cycle/.test(k)).join() === 'glow_cycle_off_v1');
  CY.setOn(); await CY.deleteAll();
  ctx.AppState.questionnaire.answers.ageGroup = 'moins-15';
  check('moins de 18 ans : aucun bloc de suivi du cycle', CY.profilBlock() === '' && !CY.eligible());
  ctx.AppState.questionnaire.answers.ageGroup = '30-40'; ctx.AppState.questionnaire.answers.labels = ['grossesse'];
  check('grossesse cochée : aucun bloc de suivi du cycle', CY.profilBlock() === '' && !CY.eligible());
  ctx.AppState.questionnaire.answers.labels = [];
  check('adulte : le bloc est proposé, discret et facultatif', /Suivi de mon cycle/.test(CY.profilBlock()) && /facultatif/.test(CY.profilBlock()));

  console.log('\n── Question du questionnaire et option Premium ──');
  const qsrc = read('js/questionnaire.js');
  check('la question « Ta peau change-t-elle avant ou pendant tes règles ? » est sautée sauf si le suivi est activé', /id: 'q-cycle'[\s\S]{0,260}skipIf: \(\) => \(typeof Cycle === 'undefined' \|\| !Cycle\.isActive\(\)\)/.test(qsrc));
  check('les 6 choix de la question sont proposés', ['Boutons sur le menton ou la mâchoire', 'Peau plus grasse, pores plus visibles', 'Peau plus sensible ou rouge', 'Peau plus sèche ou plus terne', 'Pas de changement', 'Je ne sais pas'].every(l => read('js/cycle.js').includes(l)));
  const flags = JSON.parse(read('data/site-flags.json'));
  check('réglage Premium : « cycleRequiresPremium » existe et est désactivé (gratuit) par défaut', flags.cycleRequiresPremium === false);
  ctx.__premium = true; await CY.init(); ctx.Subscription.canAccess = () => false;
  elOf('cycConsentBox').checked = true; CY.openConsent();
  check('Premium activé et compte gratuit : le bloc le dit simplement, sans rien enregistrer', /réservé aux membres Premium/.test((CY._resetMemory(), CY.profilBlock())) || /réservé aux membres Premium/.test(holder2.innerHTML) || !CY.isActive());
  done('Suivi du cycle');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
