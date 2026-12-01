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

  // ══════════════════ Étape C : journal boutons / rougeurs, calendrier et lien avec le cycle (tout est calculé ici, sur l'appareil) ══════════════════
  // Journal : [{ d:'AAAA-MM-JJ', b:[zones de boutons], r:[zones de rougeurs] }] — un tableau (Firestore remplace un tableau en entier : jamais de reste d'un jour effacé)
  const ZONES = ['chin', 'jaw', 'forehead', 'cheeks'];
  const ZONE_LABEL = { chin: 'Menton', jaw: 'Mâchoire', forehead: 'Front', cheeks: 'Joues' };
  const JOURNAL_MAX = 400;
  const MIN_FLARES = 4;       // en dessous, trop peu de poussées pour dire quoi que ce soit
  const MIN_CYCLES = 2;       // il faut au moins 2 cycles complets avec des jours notés
  const SHARE = 0.6;          // au moins 60 % des poussées dans la fenêtre du cycle

  const _zones = a => (Array.isArray(a) ? a : []).filter((z, i, s) => ZONES.indexOf(z) >= 0 && s.indexOf(z) === i);
  function cleanJournal(j) {
    const byDate = {};
    (Array.isArray(j) ? j : []).forEach(e => {
      if (!e || dayNum(e.d) === null) return;
      const b = _zones(e.b), r = _zones(e.r);
      if (b.length || r.length) byDate[e.d] = { d: e.d, b, r };
    });
    return Object.keys(byDate).sort().slice(-JOURNAL_MAX).map(k => byDate[k]);
  }
  // kind : 'b' (boutons) | 'r' (rougeurs) ; zones : [] = effacer ce jour-là pour ce type. Renvoie un NOUVEAU journal.
  function setJournal(j, date, kind, zones) {
    if (dayNum(date) === null || (kind !== 'b' && kind !== 'r')) return cleanJournal(j);
    const cur = cleanJournal(j).filter(e => e.d !== date);
    const old = cleanJournal(j).find(e => e.d === date) || { d: date, b: [], r: [] };
    const e = { d: date, b: old.b.slice(), r: old.r.slice() }; e[kind] = _zones(zones);
    cur.push(e);
    return cleanJournal(cur);
  }
  const entryOf = (j, date) => cleanJournal(j).find(e => e.d === date) || null;

  // Dates de règles connues (triées, uniques), lastStart comprise
  function startsOf(c) {
    const n = ((c && c.starts) || []).map(dayNum).filter(x => x !== null);
    const l = c ? dayNum(c.lastStart) : null; if (l !== null) n.push(l);
    return n.filter((x, i, s) => s.indexOf(x) === i).sort((a, b) => a - b);
  }
  // Cycles COMPLETS (deux débuts de règles qui se suivent, 21 à 45 jours d'écart) : [{ s, n, len }] (numéros de jour)
  function completedCycles(c) {
    const st = startsOf(c), out = [];
    for (let i = 1; i < st.length; i++) { const g = st[i] - st[i - 1]; if (g >= LIMITS.cycleLen[0] && g <= LIMITS.cycleLen[1]) out.push({ s: st[i - 1], n: st[i], len: g }); }
    return out;
  }
  // Historique pour l'écran : du plus récent au plus ancien — [{ start:'AAAA-MM-JJ', len:null|nombre (null = en cours) }]
  function history(c, max) {
    const st = startsOf(c), out = [];
    for (let i = st.length - 1; i >= 0; i--) { const g = i < st.length - 1 ? st[i + 1] - st[i] : null; out.push({ start: isoOf(st[i]), len: (g !== null && g >= LIMITS.cycleLen[0] && g <= LIMITS.cycleLen[1]) ? g : null, current: i === st.length - 1 }); }
    return out.slice(0, max || 4);
  }
  // Phase d'un jour donné (passé, aujourd'hui ou à venir) : utilise la durée réelle du cycle quand la suivante est connue, et projette les prochains cycles
  function phaseAt(date, c, today) {
    const t = dayNum(date); if (t === null || !c) return null;
    const st = startsOf(c); if (!st.length) return null;
    const td = dayNum(today || todayIso());
    let s = null, next = null;
    for (let i = 0; i < st.length; i++) { if (st[i] <= t) s = st[i]; else { next = st[i]; break; } }
    if (s === null) return null;
    let L = cleanLen(c.cycleLen); const R = cleanPeriod(c.periodLen);
    if (next !== null) { const g = next - s; if (g >= LIMITS.cycleLen[0] && g <= LIMITS.cycleLen[1]) L = g; }
    else if (td !== null && t > td && t - s >= L) { s = s + Math.floor((t - s) / L) * L; }   // jours à venir : on projette les cycles suivants (prévision)
    const p = phaseOf({ lastStart: isoOf(s), cycleLen: L, periodLen: R }, date);
    return p ? Object.assign({ predicted: td !== null && t > td }, p) : null;
  }
  // Phase de chaque jour d'un cycle de L jours (règles R jours) : ['M','F',…] — M menstruelle, F folliculaire, O ovulatoire, L lutéale
  function phaseMap(L, R) {
    L = cleanLen(L); R = Math.min(cleanPeriod(R), L - 1); const out = [], k = { menstrual: 'M', follicular: 'F', ovulatory: 'O', luteal: 'L' };
    for (let d = 1; d <= L; d++) out.push(k[phaseOf({ lastStart: '2001-01-01', cycleLen: L, periodLen: R }, isoOf(dayNum('2001-01-01') + d - 1)).phase]);
    return out;
  }

  // Lien entre la peau et le cycle, sur les cycles COMPLETS seulement (les 4 derniers).
  //  • boutons : seules les poussées au menton / à la mâchoire comptent ; « dans les 7 jours avant les règles » = les 7 derniers jours du cycle
  //  • rougeurs : toutes zones ; « pendant les règles » = les jours de règles du cycle
  function analyze(journal, c) {
    const j = cleanJournal(journal), cyc = completedCycles(c).slice(-4), R = cleanPeriod(c && c.periodLen);
    const b = { total: 0, inWindow: 0 }, r = { total: 0, inWindow: 0 };
    let withNotes = 0;
    cyc.forEach(cy => {
      let any = false;
      j.forEach(e => {
        const t = dayNum(e.d); if (t < cy.s || t >= cy.n) return;
        const day = t - cy.s + 1;
        any = true;
        if (e.b.some(z => z === 'chin' || z === 'jaw')) { b.total++; if (day > cy.len - 7) b.inWindow++; }
        if (e.r.length) { r.total++; if (day <= Math.min(R, cy.len - 1)) r.inWindow++; }
      });
      if (any) withNotes++;
    });
    const pct = x => (x.total ? x.inWindow / x.total : 0);
    const enough = withNotes >= MIN_CYCLES;
    const judge = x => (enough && x.total >= MIN_FLARES) ? (pct(x) >= SHARE ? 'follows' : 'none') : 'unknown';
    return { cycles: cyc.length, withNotes, enough, boutons: Object.assign({ verdict: judge(b) }, b), rougeurs: Object.assign({ verdict: judge(r) }, r) };
  }
  // Données du graphique : pour chaque jour du cycle (1…N), dans combien de cycles complets on a noté des boutons / des rougeurs
  function profile(journal, c) {
    const j = cleanJournal(journal), cyc = completedCycles(c).slice(-4);
    const N = cyc.length ? Math.max.apply(null, cyc.map(x => x.len)) : cleanLen(c && c.cycleLen);
    const cols = []; for (let i = 0; i < N; i++) cols.push({ day: i + 1, b: 0, r: 0 });
    cyc.forEach(cy => { j.forEach(e => { const t = dayNum(e.d); if (t < cy.s || t >= cy.n) return; const col = cols[t - cy.s]; if (!col) return; if (e.b.length) col.b++; if (e.r.length) col.r++; }); });
    return { cols, cycles: cyc.length, L: cyc.length ? Math.round(cyc.reduce((a, x) => a + x.len, 0) / cyc.length) : cleanLen(c && c.cycleLen) };
  }

  const api = { DEF, LIMITS, LATE_MAX, PHASE_LABEL, SKIN, dayNum, isoOf, todayIso, cleanLen, cleanPeriod, phaseOf, averageLen, startPeriod, activePhases, needsJournal, cycleAdvice,
                ZONES, ZONE_LABEL, MIN_FLARES, MIN_CYCLES, SHARE, cleanJournal, setJournal, entryOf, startsOf, completedCycles, history, phaseAt, phaseMap, analyze, profile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CycleCalc = api;
})(typeof window !== 'undefined' ? window : null);
