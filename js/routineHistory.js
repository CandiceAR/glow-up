/* ============================================================
   routineHistory.js — « Mes routines » : quand on génère une NOUVELLE routine, l'ancienne est rangée ici (avec sa date) ; on en garde 3, la plus ancienne s'efface.
   • Au moment de la génération (beginNewRoutine) : une « photo » de l'ancienne routine est archivée (produits tels que vus), puis TOUS les choix précédents
     (produits ajoutés / remplacés / retirés) sont effacés : tout change, y compris les produits qu'elle avait enregistrés.
   • Stockage : appareil (glow_routine_history_v1[_uid]) + compte (users/{uid}.routineHistory, un tableau remplacé en entier). Jamais d'écrasement si la lecture du compte échoue.
   • Données : noms de produits, étapes, date. Rien de plus ; supprimées avec le compte.
   ============================================================ */
const RoutineHistory = (() => {
  'use strict';

  const KEY = 'glow_routine_history_v1';
  const MAX = 3;                                    // routines ANCIENNES gardées
  const _uid = () => (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid) || null;
  const _key = () => (_uid() ? KEY + '_' + _uid() : KEY);
  const _ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function _clean(list) {
    return (Array.isArray(list) ? list : []).filter(e => e && e.generatedAt && e.steps && (Array.isArray(e.steps.matin) || Array.isArray(e.steps.soir)))
      .sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt))).slice(0, MAX);
  }
  function list() {
    try { return _clean(JSON.parse(_ls.get(_key()) || '[]')); } catch (e) { return []; }
  }
  async function _store(l) {
    l = _clean(l);
    const ok = _ls.set(_key(), JSON.stringify(l));
    if (!ok) console.error('[RoutineHistory] écriture locale impossible');
    const uid = _uid();
    if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.saveRoutineHistory) {
      const r = await FirestoreProfile.saveRoutineHistory(uid, l);
      if (r && r.ok === false) console.error('[RoutineHistory] enregistrement sur le compte échoué', r.error);
      return r;
    }
    return { ok, signedIn: false };
  }

  // Date de la routine ACTUELLE : celle où elle a été générée (sinon la date de son dernier enregistrement)
  function _generatedAt() {
    const r = (typeof AppState !== 'undefined' && AppState.routine) || {};
    if (r.generatedAt) return r.generatedAt;
    try { if (typeof RoutineSaver !== 'undefined' && RoutineSaver.load) { const d = RoutineSaver.load(); if (d && d.savedAt) return d.savedAt; } } catch (e) {}
    return new Date().toISOString();
  }

  /** À appeler JUSTE AVANT de générer une nouvelle routine : range l'ancienne, puis efface tous les choix précédents. Retourne l'entrée rangée (ou null). */
  function beginNewRoutine() {
    let entry = null;
    try {
      if (typeof AppState !== 'undefined' && AppState.routine && AppState.routine.ruleApplied && typeof RoutineRenderer !== 'undefined' && RoutineRenderer.snapshotRoutine) {
        const snap = RoutineRenderer.snapshotRoutine();
        if (snap && (snap.matin.length || snap.soir.length)) {
          const at = _generatedAt(), cur = list();
          if (!cur.some(e => e.generatedAt === at)) {                      // jamais deux fois la même routine
            entry = { id: 'rh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), generatedAt: at, archivedAt: new Date().toISOString(), ruleName: snap.ruleName, steps: { matin: snap.matin, soir: snap.soir } };
            _store([entry].concat(cur));
          }
        }
      }
    } catch (e) { console.error('[RoutineHistory] archivage impossible :', e && e.message); }
    // Tout change : les produits qu'elle avait ajoutés / remplacés ne sont PAS reportés sur la nouvelle routine
    try { if (typeof RoutineEdit !== 'undefined' && RoutineEdit.resetAll) RoutineEdit.resetAll(); } catch (e) { console.error('[RoutineHistory] effacement des choix impossible :', e && e.message); }
    return entry;
  }

  // Au login : retrouver l'historique du compte (jamais écrasé si la lecture échoue ; la copie la plus complète gagne)
  async function syncFromCloud(uid) {
    if (!uid || typeof FirestoreProfile === 'undefined' || !FirestoreProfile.loadRoutineHistory) return;
    try {
      const remote = await FirestoreProfile.loadRoutineHistory(uid);
      if (remote === null) return;
      const local = list(), byDate = {};
      remote.concat(local).forEach(e => { if (e && e.generatedAt && !byDate[e.generatedAt]) byDate[e.generatedAt] = e; });
      const merged = _clean(Object.values(byDate));
      _ls.set(KEY + '_' + uid, JSON.stringify(merged));
      if (JSON.stringify(merged) !== JSON.stringify(_clean(remote))) await _store(merged);
    } catch (e) { console.error('[RoutineHistory] lecture du compte impossible', e && e.message); }
  }

  // ─── Affichage (onglet « Mes routines » de Mon profil) ───
  const _fr = iso => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  function _stepsHtml(arr) {
    return (arr || []).map(s => `<li class="rh-step"><span class="rh-img">${s.imageUrl ? `<img src="${esc(s.imageUrl)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '🧴'}</span>
      <span class="rh-txt"><span class="rh-lab">${esc(s.label)}</span><strong>${esc((s.brand ? s.brand + ' ' : '') + s.name)}</strong>${s.mine ? '<em class="rh-mine">ajouté par moi</em>' : ''}</span></li>`).join('');
  }
  function _entryHtml(e) {
    return `<details class="rh-item"><summary><span class="rh-date">Routine du ${esc(_fr(e.generatedAt))}</span><span class="rh-rule">${esc(e.ruleName || '')}</span></summary>
      <div class="rh-body">${(e.steps.matin || []).length ? `<h4>☀️ Matin</h4><ul class="rh-list">${_stepsHtml(e.steps.matin)}</ul>` : ''}${(e.steps.soir || []).length ? `<h4>🌙 Soir</h4><ul class="rh-list">${_stepsHtml(e.steps.soir)}</ul>` : ''}</div></details>`;
  }
  function tabHtml() {
    const cur = (typeof AppState !== 'undefined' && AppState.routine && AppState.routine.ruleApplied) ? AppState.routine : null;
    const old = list();
    return `<section class="pf-section"><h2 class="pf-h2">Mes routines</h2>
      ${cur ? `<div class="rh-current"><span class="rh-badge">Actuelle</span><strong>Routine du ${esc(_fr(_generatedAt()))}</strong><span class="pf-muted">${esc(cur.ruleName || '')}</span></div>` : '<p class="pf-muted">Aucune routine pour l’instant. Crée la tienne en quelques minutes.</p>'}
      <h3 class="rh-h3">Mes anciennes routines</h3>
      ${old.length ? old.map(_entryHtml).join('') : '<p class="pf-muted">Quand tu génères une nouvelle routine, l’ancienne vient se ranger ici avec sa date.</p>'}
      <p class="pf-muted rh-note">Glow Up garde tes ${MAX} dernières anciennes routines : la plus ancienne s’efface quand une nouvelle arrive.</p></section>`;
  }

  return { MAX, list, beginNewRoutine, syncFromCloud, tabHtml, _generatedAt };
})();
if (typeof window !== 'undefined') window.RoutineHistory = RoutineHistory;
