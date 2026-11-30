/* ============================================================
   lib/cycleCalc.js — Phase du cycle du jour + ajustements de routine (fonctions PURES, sans stockage, sans réseau).
   Entrée : les dates du cycle de l'utilisatrice. Sortie : une phase (« lutéale ») et des conseils — c'est tout ce qui peut sortir de ce module :
   jamais une date vers l'extérieur. Double export : navigateur (window.CycleCalc) + Node (tests).

   Phases (J1 = premier jour des règles ; longueur du cycle L, durée des règles R) :
     • menstruelle : J1 à JR
     • ovulatoire  : autour de l'ovulation, J(L−14) ± 2   (28 j → J12 à J16 ; 24 j → J8 à J12 ; 35 j → J19 à J23)
     • lutéale     : les 7 derniers jours avant les règles suivantes
     • folliculaire : le reste
     Si deux phases se chevauchent (cycle court) : menstruelle > lutéale > ovulatoire > folliculaire.
   Règles en retard : lutéale prolongée (« règles attendues ») jusqu'à 10 jours de retard ; au-delà, aucune phase (dates à confirmer).
   Formulation TOUJOURS positive : on dit quoi privilégier, jamais quoi éviter.
   ============================================================ */
(function (root) {
  'use strict';

  const DEF = { cycleLen: 28, periodLen: 5 };
  const LIMITS = { cycleLen: [21, 45], periodLen: [2, 10] };
  const LATE_MAX = 10;
  const PHASE_LABEL = { menstrual: 'Phase menstruelle', follicular: 'Phase folliculaire', ovulatory: 'Phase ovulatoire', luteal: 'Phase lutéale' };

  // Dates « AAAA-MM-JJ » → numéro de jour (calcul en UTC : aucun décalage d'heure d'été, changement de mois sans surprise)
  function dayNum(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(t);
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;   // 31 février…
    return Math.round(t / 86400000);
  }
  function isoOf(n) { const d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function todayIso(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }   // jour LOCAL de l'utilisatrice

  const clamp = (v, [lo, hi], def) => { v = Math.round(Number(v)); return (isFinite(v) && v >= lo && v <= hi) ? v : def; };
  function cleanLen(v) { return clamp(v, LIMITS.cycleLen, DEF.cycleLen); }
  function cleanPeriod(v) { return clamp(v, LIMITS.periodLen, DEF.periodLen); }

  /**
   * cycle : { lastStart:'AAAA-MM-JJ', cycleLen?, periodLen? } ; today : 'AAAA-MM-JJ'
   * → null (pas de date, date future ou trop ancienne) ou
   *   { phase, label, day, cycleLen, periodLen, daysToNext, nextStart, late }
   *   late : nombre de jours de retard (0 = à l'heure)
   */
  function phaseOf(cycle, today) {
    if (!cycle) return null;
    const s = dayNum(cycle.lastStart), t = dayNum(today);
    if (s === null || t === null || t < s) return null;
    const L = cleanLen(cycle.cycleLen), R = Math.min(cleanPeriod(cycle.periodLen), L - 1);
    const diff = t - s;                       // 0 = J1
    const late = Math.max(0, diff - (L - 1));  // règles attendues à J(L+1)
    if (late > LATE_MAX) return null;          // trop de retard : dates à confirmer, aucune adaptation
    const day = diff + 1;
    let phase;
    if (late > 0) phase = 'luteal';
    else if (day <= R) phase = 'menstrual';
    else if (day > L - 7) phase = 'luteal';
    else { const ov = L - 14; phase = (day >= ov - 2 && day <= ov + 2) ? 'ovulatory' : 'follicular'; }
    return { phase, label: PHASE_LABEL[phase], day: late > 0 ? L : day, cycleLen: L, periodLen: R, nextStart: isoOf(s + L), daysToNext: Math.max(0, L - diff), late };
  }

  // Durée moyenne du cycle déduite de l'historique des débuts de règles (au moins 3 intervalles plausibles), sinon celle saisie
  function averageLen(starts, fallback) {
    const n = (starts || []).map(dayNum).filter(x => x !== null).sort((a, b) => a - b);
    const gaps = []; for (let i = 1; i < n.length; i++) { const g = n[i] - n[i - 1]; if (g >= LIMITS.cycleLen[0] && g <= LIMITS.cycleLen[1]) gaps.push(g); }
    const last = gaps.slice(-6);
    if (last.length < 3) return cleanLen(fallback);
    return cleanLen(last.reduce((a, b) => a + b, 0) / last.length);
  }

  // « Mes règles ont commencé aujourd'hui » : nouveau début, historique à jour (12 dates au plus), durée moyenne recalculée
  function startPeriod(cycle, today) {
    const c = Object.assign({}, cycle || {});
    if (dayNum(today) === null) return c;
    const starts = (c.starts || []).filter(d => dayNum(d) !== null && d !== today);
    starts.push(today); starts.sort();
    c.starts = starts.slice(-12); c.lastStart = today;
    c.cycleLen = averageLen(c.starts, c.cycleLen);
    return c;
  }

  // ── Réponses « Ta peau change-t-elle avant ou pendant tes règles ? » → phases où des ajustements s'appliquent ──
  const SKIN = ['acne', 'oily', 'sensitive', 'dry', 'none', 'unknown'];
  function activePhases(answers) {
    const a = (answers || []).filter(x => SKIN.indexOf(x) >= 0);
    if (a.indexOf('none') >= 0 && a.length === 1) return [];                 // « Pas de changement » : aucun ajustement lié au cycle (la météo reste)
    const out = [];
    if (a.indexOf('acne') >= 0 || a.indexOf('oily') >= 0) out.push('luteal');         // boutons ou peau grasse → phase lutéale
    if (a.indexOf('sensitive') >= 0 || a.indexOf('dry') >= 0) out.push('menstrual');  // sensibilité ou sécheresse → phase menstruelle
    // phases « positives » (folliculaire, ovulatoire) : dès que le suivi est actif, sauf « Pas de changement »
    out.push('follicular', 'ovulatory');
    return out;
  }
  const needsJournal = answers => (answers || []).indexOf('unknown') >= 0 && (answers || []).filter(x => ['acne', 'oily', 'sensitive', 'dry'].indexOf(x) >= 0).length === 0;

  const ADVICE = {
    menstrual:  { priority: 2.5, active: 'ceramide', moment: 'jour',
      text: 'Pendant tes règles, privilégie les céramides, l’acide hyaluronique et des soins apaisants.',
      why: 'Ta peau est souvent plus sensible à ce moment : ces actifs renforcent sa barrière et l’apaisent.' },
    follicular: { priority: 2.6, active: 'retinoid', moment: 'soir',
      text: 'Bon moment pour le rétinol le soir et la vitamine C le matin.',
      why: 'En début de cycle, la peau tolère généralement mieux les actifs.' },
    follicularNoRetinol: { priority: 2.6, active: 'vitaminec', moment: 'matin',
      text: 'Bon moment pour la vitamine C le matin.',
      why: 'En début de cycle, la peau tolère généralement mieux les actifs.' },
    ovulatory:  { priority: 2.7, active: 'vitaminec', moment: 'matin',
      text: 'Mise sur la vitamine C et une hydratation légère pour l’éclat.',
      why: 'Autour de l’ovulation, la peau est souvent plus lumineuse : on la met en valeur.' },
    luteal:     { priority: 2.4, active: 'niacinamide', moment: 'jour',
      text: 'Avant tes règles, privilégie la niacinamide, une texture légère sur le menton et la mâchoire, et un hydratant non comédogène.',
      why: 'La peau produit plus de sébum à cette période : la niacinamide l’équilibre et une texture légère reste confortable.' }
  };

  /**
   * Conseil du jour lié au cycle : 0 ou 1 conseil { id, priority, active, moment, text, why }.
   * phase : résultat de phaseOf ; answers : réponses du point 2 ; profile : { retinoidOk }
   */
  function cycleAdvice(phase, answers, profile) {
    if (!phase) return [];
    if (activePhases(answers).indexOf(phase.phase) < 0) return [];
    let key = phase.phase;
    if (key === 'follicular' && !(profile && profile.retinoidOk)) key = 'followNo';
    const a = key === 'followNo' ? ADVICE.follicularNoRetinol : ADVICE[key];
    return [Object.assign({ id: 'cycle-' + phase.phase }, a)];
  }

  const api = { DEF, LIMITS, LATE_MAX, PHASE_LABEL, SKIN, dayNum, isoOf, todayIso, cleanLen, cleanPeriod, phaseOf, averageLen, startPeriod, activePhases, needsJournal, cycleAdvice };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CycleCalc = api;
})(typeof window !== 'undefined' ? window : null);
