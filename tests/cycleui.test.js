/* ============================================================
   tests/cycleui.test.js — Étape C dans l'appli (vrai code js/cycle.js, stockage et compte simulés) :
   cercle du cycle, calendrier, journal boutons / rougeurs, observation après 2 cycles, « adapter ma routine ? » (consentement), confidentialité.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const cloud = {};
const now = new Date(2026, 11, 8, 10, 0, 0);   // 8 décembre 2026
const FakeDate = class extends Date { constructor(...a) { if (a.length) super(...a); else super(now.getTime()); } static now() { return now.getTime(); } };
const store = {}, holder = { innerHTML: '' }, holder2 = { innerHTML: '' }, toasts = [], els = {};
const elOf = id => (els[id] = els[id] || { id, checked: false, disabled: true, innerHTML: '' });
const ctx = { console: { log() {}, warn() {}, info() {}, error() {} }, Date: FakeDate, JSON, Promise, Intl, setTimeout, clearTimeout, AbortSignal,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  AppState: { user: { uid: 'u1' }, questionnaire: { answers: { ageGroup: '30-40', labels: [], concerns: ['rides'], objectives: 'anti-age' }, completed: true }, routine: null, products: { catalog: [], recommended: [] } },
  showToast: (m, t) => toasts.push((t || 'info') + ': ' + m), location: { search: '', href: '', origin: '', hostname: 'localhost' },
  fetch: async u => (/site-flags/.test(u) ? { ok: true, json: async () => ({ cycleRequiresPremium: false }) } : { ok: false, status: 500, json: async () => null }),
  document: { getElementById: id => (id === 'dailySkinCard' ? holder : id === 'cycleBlockWrap' ? holder2 : elOf(id)), querySelectorAll: () => [], addEventListener() {} },
  FirestoreProfile: { saveCycle: async (uid, d) => { cloud[uid] = JSON.parse(JSON.stringify(d)); return { ok: true }; }, loadCycle: async uid => cloud[uid] || null, deleteCycle: async uid => { delete cloud[uid]; return { ok: true }; } },
  Subscription: { canAccess: () => true } };
ctx.window = ctx; vm.createContext(ctx);
['lib/cycleCalc.js', 'lib/dailyAdjust.js', 'js/ageGuard.js', 'js/dailySkin.js', 'js/cycle.js'].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
vm.runInContext('globalThis.CY = Cycle; globalThis.DS = DailySkin;', ctx);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const html = () => holder2.innerHTML;
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const dayOf = (start, n) => ctx.CycleCalc.isoOf(ctx.CycleCalc.dayNum(start) + n - 1);

(async () => {
  await sleep(10);
  const CY = ctx.CY;
  CY.profilBlock(); holder2.innerHTML = '';
  elOf('cycConsentBox').checked = true; CY.openConsent(); await CY.enable();
  await CY.setDate('2026-12-01');
  const d0 = CY.data(); d0.starts = ['2026-10-06', '2026-11-03', '2026-12-01']; await CY.setLen(28);

  console.log('── Écran « Mon profil » : le cycle d’un coup d’œil ──');
  const v = html();
  check('cercle du cycle : « Jour 8 sur 28 », phase folliculaire, 4 couleurs de phases', /Jour 8/.test(v) && /sur 28/.test(v) && /Phase folliculaire/.test(v) && /conic-gradient\([^)]*#D9948B[^)]*#B7CCAE[^)]*#E8C766[^)]*#B9ACD6/.test(v), strip(v).slice(0, 160));
  check('la mention « facultatif » et « privé » est visible en haut du suivi', /Suivi de mon cycle <em>\(facultatif\)<\/em>/.test(v) && /Privé : ces informations ne sont visibles que par toi/.test(v));
  check('le point du jour est placé sur le cercle (jour 8 sur 28 = 96°)', /rotate\(96\.43deg\)/.test(v));
  check('« Prochaines règles vers le 29 décembre, dans 21 jours »', /Prochaines règles vers le <strong>29 décembre<\/strong>, dans 21 jours/.test(v), strip(v).slice(0, 400));
  check('conseil du jour de la phase affiché dans le profil (rétinol / vitamine C)', /Aujourd’hui, pour ta peau/.test(v) && /vitamine C/.test(v));
  check('calendrier de décembre 2026, semaine commençant le lundi (1er décembre = mardi → 1 case vide)', /décembre 2026/.test(v) && (v.match(/cyc-blank/g) || []).length === 1 && (v.match(/class="cyc-day[^"]*"[^>]*>\d+/g) || []).length === 31);
  check('jours de règles, jour d’aujourd’hui et prévisions repérés', /class="cyc-day ph-M"[^>]*aria-label="1 décembre, phase menstruelle"/.test(v) && /cyc-today-d/.test(v) && /class="cyc-day ph-M cyc-fut"[^>]*aria-label="29 décembre, phase menstruelle, prévision"/.test(v), v.match(/aria-label="29 décembre[^"]*"/));
  check('les jours à venir ne sont pas cliquables (pas de journal dans le futur)', !/onclick="Cycle.openSheet\('b','2026-12-09'\)"/.test(v) && /onclick="Cycle.openSheet\('b','2026-12-08'\)"/.test(v));
  check('« Mes derniers cycles » : en cours, puis 28 jours, 28 jours', (() => { const t = strip(v); return /Règles du 1 décembre en cours/.test(t) && /Règles du 3 novembre cycle de 28 jours/.test(t) && /Règles du 6 octobre cycle de 28 jours/.test(t); })(), strip(v).slice(0, 700));
  check('« Modifier mes infos » est replié (écran léger) puis se déplie', !/type="date"/.test(v) && (CY.toggleEdit(), /type="date"/.test(html()) && /Ta peau change-t-elle/.test(html())));
  CY.toggleEdit();

  console.log('\n── Noter des boutons : sans bouton « Valider » ──');
  CY.openSheet('b');
  let s = html();
  check('la feuille « J’ai des boutons aujourd’hui » propose Menton, Mâchoire, Front, Joues', /J’ai des boutons aujourd’hui/.test(s) && ['Menton', 'Mâchoire', 'Front', 'Joues'].every(z => s.includes('>' + z + '<')) && !/Valider<|Enregistrer</.test(s));
  await CY.toggleZone('chin'); await CY.toggleZone('jaw');
  check('chaque zone touchée est enregistrée tout de suite, sur l’appareil ET sur le compte', JSON.stringify(cloud.u1.journal) === '[{"d":"2026-12-08","b":["chin","jaw"],"r":[]}]' && /"journal":\[\{"d":"2026-12-08"/.test(store.glow_cycle_v1_u1), JSON.stringify(cloud.u1.journal));
  check('confirmation : « C’est noté aujourd’hui, jour 8 du cycle »', /C’est noté aujourd’hui, jour 8 du cycle/.test(html()) && /aria-pressed="true" onclick="Cycle.toggleZone\('chin'\)"/.test(html()));
  CY.setSheetKind('r'); await CY.toggleZone('cheeks');
  check('les rougeurs du même jour s’ajoutent sans effacer les boutons', JSON.stringify(cloud.u1.journal) === '[{"d":"2026-12-08","b":["chin","jaw"],"r":["cheeks"]}]', JSON.stringify(cloud.u1.journal));
  CY.closeSheet();
  check('le calendrier montre un point boutons et un point rougeurs sur ce jour', /aria-label="8 décembre[^"]*boutons notés, rougeurs notées"[^>]*>8<span class="cyc-dots"><i class="cyc-dot cyc-dot-b"><\/i><i class="cyc-dot cyc-dot-r"><\/i>/.test(html()), (html().match(/aria-label="8 décembre[^"]*"/) || [])[0]);
  CY.openSheet('b', '2026-12-03'); await CY.toggleZone('forehead');
  check('on peut noter un jour passé (oubli d’hier) : « Boutons du 3 décembre »', /Boutons du 3 décembre/.test(html()) && cloud.u1.journal.some(e => e.d === '2026-12-03' && e.b.join() === 'forehead'));
  await CY.clearDay();
  check('« Retirer » efface ce jour-là (aucun reste dans le compte)', !cloud.u1.journal.some(e => e.d === '2026-12-03') && cloud.u1.journal.length === 1 && toasts.some(t => /C’est retiré/.test(t)));
  CY.openSheet('b', '2026-12-20'); CY.openSheet('b', 'pas-une-date');
  check('un jour à venir ou une date absurde ne peut pas être noté', !/cyc-sheet/.test(html().replace(/cyc-sheet-bg[^"]*"[^>]*>/, '')) || cloud.u1.journal.length === 1);
  CY.closeSheet();
  const before = JSON.stringify(cloud.u1.journal); await CY.toggleZone('chin');
  check('sans feuille ouverte, toucher une zone ne fait rien', JSON.stringify(cloud.u1.journal) === before);
  check('1 jour noté seulement : message « Encore un peu de patience », aucune conclusion', /Encore un peu de patience/.test(html()) && !/semble suivre/.test(html()));

  console.log('\n── Après 2 cycles : l’exemple de la maquette ──');
  const spec = [[12, 'b', 'chin'], [23, 'b', 'chin'], [25, 'b', 'jaw'], [26, 'b', 'chin'], [1, 'r', 'cheeks'], [2, 'r', 'cheeks'], [3, 'r', 'forehead']];
  const spec2 = [[22, 'b', 'chin'], [24, 'b', 'jaw'], [25, 'b', 'chin'], [27, 'b', 'jaw'], [2, 'r', 'cheeks'], [3, 'r', 'cheeks']];
  for (const [n, k, z] of spec) { CY.openSheet(k, dayOf('2026-10-06', n)); await CY.toggleZone(z); }
  for (const [n, k, z] of spec2) { CY.openSheet(k, dayOf('2026-11-03', n)); await CY.toggleZone(z); }
  CY.closeSheet(); CY.monthMove(0);
  const o = html();
  check('graphique des 2 derniers cycles : lignes Boutons et Rougeurs, 28 colonnes, jour du cycle', /Tes 2 derniers cycles/.test(o) && (o.match(/class="cyc-col ph-/g) || []).length === 56 && /Jour du cycle/.test(o));
  check('les colonnes sont teintées par phase et les barres proportionnelles au nombre de cycles', /cyc-col ph-M/.test(o) && /cyc-col ph-L/.test(o) && /height:56px;background:#2C2A27/.test(o) && /height:28px;background:#2C2A27/.test(o));
  check('chiffres clés : « 7 sur 8 » boutons avant les règles, « 5 sur 5 » rougeurs pendant les règles', /7 sur 8 sont arrivés dans les 7 jours avant tes règles/.test(strip(o)) && /5 sur 5 sont apparues pendant tes règles/.test(strip(o)), strip(o).slice(strip(o).indexOf('Ce que Glow Up'), strip(o).indexOf('Ce que Glow Up') + 300));
  check('phrase de conclusion + mention de prudence médicale', /Ta peau semble suivre ton cycle\./.test(o) && /pas un diagnostic/.test(o) && /ne remplace pas l’avis d’un médecin ou d’un dermatologue/.test(o));
  check('le message « patience » a disparu', !/Encore un peu de patience/.test(o));

  console.log('\n── « Tu veux qu’on adapte ta routine ? » : seulement avec son accord ──');
  const skinBefore = JSON.stringify(CY.data().skin);
  check('elle n’avait rien répondu à « Ta peau change… » : la question est posée, pour les boutons ET les rougeurs', /On dirait que tes boutons suivent ton cycle\. Tu veux qu’on adapte ta routine \?/.test(o) && /On dirait que tes rougeurs suivent ton cycle/.test(o) && skinBefore === '[]');
  check('RIEN n’a changé sans son accord (réponses de peau inchangées)', JSON.stringify(CY.data().skin) === skinBefore && CY.data().adapt.b === null);
  await CY.adapt('b', false);
  check('« Non merci » : rien ne change, la question ne revient plus', JSON.stringify(CY.data().skin) === skinBefore && CY.data().adapt.b === 'no' && !/tes boutons suivent ton cycle\. Tu veux/.test(html()) && /tes rougeurs suivent/.test(html()) && cloud.u1.adapt.b === 'no');
  CY.data().skin = ['none']; await CY.adapt('r', true);
  check('« Oui, adapte » (rougeurs) : « Pas de changement » est remplacé, les conseils tiendront compte des règles sensibles', CY.data().skin.join() === 'sensitive' && CY.data().adapt.r === 'yes' && cloud.u1.skin.join() === 'sensitive' && toasts.some(t => /^success: C’est adapté/.test(t)));
  check('la question ne revient pas une fois répondue', !/Tu veux qu’on adapte/.test(html()));

  console.log('\n── Confidentialité et suppression ──');
  const prof = CY.profilBlock();
  check('tout le bloc est exclu du suivi des clics (data-no-track)', /data-no-track/.test(prof));
  check('aucune donnée de santé dans les réponses du questionnaire ni dans le reste du stockage', !/chin|jaw|2026-12-08|journal/.test(JSON.stringify(ctx.AppState.questionnaire.answers)) && !Object.keys(store).filter(k => !/cycle/.test(k)).some(k => /chin|"journal"/.test(store[k])));
  await CY.startToday();
  check('« Mes règles ont commencé aujourd’hui » conserve le journal et les choix', cloud.u1.journal.length >= 14 && cloud.u1.adapt.b === 'no' && cloud.u1.skin.join() === 'sensitive' && cloud.u1.lastStart === '2026-12-08', JSON.stringify(cloud.u1.adapt));
  CY.askDelete(); await CY.deleteAll();
  check('« Supprimer mes données » efface TOUT : dates, boutons, rougeurs (appareil + compte)', !cloud.u1 && !Object.keys(store).some(k => /cycle/.test(k) && k !== 'glow_cycle_off_v1') && CY.data().journal.length === 0 && CY.data().adapt.b === null);
  check('après suppression, plus aucune feuille ni calendrier', !/cyc-sheet|cyc-cal-grid/.test(html()));
  done('Étape C — écran du profil');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
