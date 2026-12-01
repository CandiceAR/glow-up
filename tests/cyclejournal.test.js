/* ============================================================
   tests/cyclejournal.test.js — Étape C : journal boutons / rougeurs, lien avec le cycle (calculs purs de lib/cycleCalc.js)
   ============================================================ */
'use strict';
const { ROOT, check, done, path } = require('./helpers.js');
const CC = require(path.join(ROOT, 'lib', 'cycleCalc.js'));

const base = { starts: ['2026-10-06', '2026-11-03', '2026-12-01'], lastStart: '2026-12-01', cycleLen: 28, periodLen: 5 };
const day = (start, n) => CC.isoOf(CC.dayNum(start) + n - 1);
const mk = (spec) => { let j = []; spec.forEach(([start, n, kind, zones]) => { j = CC.setJournal(j, day(start, n), kind, zones); }); return j; };

console.log('── Journal : écriture et nettoyage ──');
let j = CC.setJournal([], '2026-12-08', 'b', ['chin', 'jaw']);
check('on note des boutons au menton et à la mâchoire pour un jour', JSON.stringify(j) === '[{"d":"2026-12-08","b":["chin","jaw"],"r":[]}]', JSON.stringify(j));
j = CC.setJournal(j, '2026-12-08', 'r', ['cheeks']);
check('les rougeurs du même jour s’ajoutent sans effacer les boutons', JSON.stringify(j) === '[{"d":"2026-12-08","b":["chin","jaw"],"r":["cheeks"]}]', JSON.stringify(j));
j = CC.setJournal(j, '2026-12-08', 'b', ['jaw']);
check('toucher une zone la remplace proprement (pas de doublon)', CC.entryOf(j, '2026-12-08').b.join() === 'jaw');
j = CC.setJournal(j, '2026-12-08', 'b', []); j = CC.setJournal(j, '2026-12-08', 'r', []);
check('retirer les zones efface le jour du journal (aucun reste)', j.length === 0, JSON.stringify(j));
check('zones inconnues, dates absurdes et doublons sont écartés', JSON.stringify(CC.cleanJournal([{ d: '2026-02-31', b: ['chin'] }, { d: '2026-03-01', b: ['nez', 'chin', 'chin'] }, { d: '2026-03-01', b: ['jaw'] }, null, { d: 'x' }])) === '[{"d":"2026-03-01","b":["jaw"],"r":[]}]');
check('le journal garde au plus 400 jours', CC.cleanJournal(Array.from({ length: 450 }, (_, i) => ({ d: CC.isoOf(20000 + i), b: ['chin'] }))).length === 400);

console.log('\n── Phase de chaque jour (calendrier) ──');
const ph = (d) => CC.phaseAt(d, base, '2026-12-08');
check('le 8 décembre, règles du 1er : jour 8, phase folliculaire, pas une prévision', ph('2026-12-08').day === 8 && ph('2026-12-08').phase === 'follicular' && ph('2026-12-08').predicted === false);
check('le passé utilise la durée RÉELLE du cycle (28 j du 6 oct. au 3 nov.)', ph('2026-10-30').phase === 'luteal' && ph('2026-11-02').phase === 'luteal' && ph('2026-11-03').phase === 'menstrual');
check('avant la première date connue : aucune phase', ph('2026-10-01') === null);
check('jours à venir : prévision, puis les règles suivantes projetées (29 déc. = jour 1)', ph('2026-12-20').predicted === true && ph('2026-12-29').phase === 'menstrual' && ph('2026-12-29').day === 1, JSON.stringify(ph('2026-12-29')));
check('la carte du cycle de 28 j : M5 F6 O5 F5 L7', CC.phaseMap(28, 5).join('').replace(/(.)\1*/g, m => m[0] + m.length) === 'M5F6O5F5L7');
check('historique : le plus récent d’abord, « en cours » puis 28 jours', (() => { const h = CC.history(base); return h.length === 3 && h[0].start === '2026-12-01' && h[0].current && h[0].len === null && h[1].len === 28 && h[2].len === 28; })());

console.log('\n── Lien avec le cycle : l’exemple de la maquette (2 cycles complets) ──');
const J = mk([
  ['2026-10-06', 12, 'b', ['chin']], ['2026-10-06', 23, 'b', ['chin']], ['2026-10-06', 25, 'b', ['jaw']], ['2026-10-06', 26, 'b', ['chin', 'jaw']],
  ['2026-11-03', 22, 'b', ['chin']], ['2026-11-03', 24, 'b', ['jaw']], ['2026-11-03', 25, 'b', ['chin']], ['2026-11-03', 27, 'b', ['jaw']],
  ['2026-10-06', 1, 'r', ['cheeks']], ['2026-10-06', 2, 'r', ['cheeks']], ['2026-10-06', 3, 'r', ['forehead']], ['2026-11-03', 2, 'r', ['cheeks']], ['2026-11-03', 3, 'r', ['cheeks']]]);
let a = CC.analyze(J, base);
check('2 cycles complets avec des jours notés → on peut conclure', a.cycles === 2 && a.withNotes === 2 && a.enough === true, JSON.stringify(a));
check('boutons : 7 sur 8 dans les 7 jours avant les règles → « suit le cycle »', a.boutons.total === 8 && a.boutons.inWindow === 7 && a.boutons.verdict === 'follows', JSON.stringify(a.boutons));
check('rougeurs : 5 sur 5 pendant les règles → « suit le cycle »', a.rougeurs.total === 5 && a.rougeurs.inWindow === 5 && a.rougeurs.verdict === 'follows', JSON.stringify(a.rougeurs));

console.log('\n── Garde-fous : jamais de conclusion hâtive ──');
check('1 seul cycle complet : pas de conclusion', CC.analyze(J, { starts: ['2026-11-03', '2026-12-01'], lastStart: '2026-12-01', cycleLen: 28, periodLen: 5 }).verdict === undefined && CC.analyze(J, { starts: ['2026-11-03', '2026-12-01'], lastStart: '2026-12-01', cycleLen: 28, periodLen: 5 }).boutons.verdict === 'unknown');
check('moins de 4 poussées : pas de conclusion (1 sur 1 ne prouve rien)', CC.analyze(mk([['2026-10-06', 24, 'b', ['chin']], ['2026-11-03', 25, 'b', ['chin']], ['2026-10-06', 2, 'r', ['cheeks']]]), base).boutons.verdict === 'unknown');
const spread = mk([['2026-10-06', 5, 'b', ['chin']], ['2026-10-06', 11, 'b', ['chin']], ['2026-10-06', 14, 'b', ['jaw']], ['2026-11-03', 8, 'b', ['chin']], ['2026-11-03', 13, 'b', ['jaw']], ['2026-11-03', 25, 'b', ['chin']]]);
check('poussées réparties sur tout le cycle (1 sur 6 avant les règles) : « pas de lien net »', CC.analyze(spread, base).boutons.verdict === 'none', JSON.stringify(CC.analyze(spread, base).boutons));
const foreheadOnly = mk([['2026-10-06', 23, 'b', ['forehead']], ['2026-10-06', 24, 'b', ['cheeks']], ['2026-10-06', 25, 'b', ['forehead']], ['2026-11-03', 22, 'b', ['cheeks']], ['2026-11-03', 25, 'b', ['forehead']]]);
check('boutons au front ou aux joues : notés, mais ils ne comptent pas pour le lien avec le cycle', CC.analyze(foreheadOnly, base).boutons.total === 0 && CC.analyze(foreheadOnly, base).boutons.verdict === 'unknown');
const current = mk([['2026-12-01', 3, 'b', ['chin']], ['2026-12-01', 4, 'b', ['chin']], ['2026-12-01', 5, 'b', ['jaw']], ['2026-12-01', 6, 'b', ['chin']]]);
check('le cycle EN COURS n’est jamais compté (il n’est pas terminé)', CC.analyze(current, base).boutons.total === 0 && CC.analyze(current, base).withNotes === 0);
check('sans aucune note : rien à dire', CC.analyze([], base).enough === false && CC.analyze([], base).boutons.verdict === 'unknown');
check('dates de règles trop espacées (> 45 j) : ce n’est pas un cycle complet', CC.completedCycles({ starts: ['2026-01-01', '2026-03-15'], cycleLen: 28 }).length === 0);

console.log('\n── Graphique : jour du cycle × nombre de cycles ──');
const pr = CC.profile(J, base);
check('28 colonnes, 2 cycles', pr.cols.length === 28 && pr.cycles === 2 && pr.L === 28);
check('le jour 25 compte les 2 cycles pour les boutons, le jour 2 les 2 cycles pour les rougeurs', pr.cols[24].b === 2 && pr.cols[1].r === 2 && pr.cols[0].r === 1 && pr.cols[11].b === 1 && pr.cols[5].b === 0);
done('Étape C — calculs');
