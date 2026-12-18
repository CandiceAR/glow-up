/* ============================================================
   routineHistory.js — « Mes routines » : TOUTES les routines de l'utilisatrice, chacune avec sa date. Aucune ne s'efface toute seule.
   • Chaque routine a sa propre fiche sur le compte : users/{uid}/routines/{id} (voir firestoreProfile.js). Une nouvelle routine
     ne remplace jamais une ancienne. Avant (jusqu'au 18/12/2026) : un seul tableau users/{uid}.routineHistory limité à 3,
     la plus ancienne s'effaçait. Ce tableau est LU et COPIÉ dans les fiches (jamais effacé), il n'est plus écrit.
   • Au moment de la génération (beginNewRoutine) : une « photo » de l'ancienne routine (produits tels que vus) est ajoutée à sa fiche,
     puis TOUS les choix précédents (produits ajoutés / remplacés / retirés) sont effacés pour la nouvelle routine.
   • Copie sur l'appareil : glow_routine_history_v1_{uid} (affichage hors ligne). Lecture du compte ratée → rien n'est écrasé.
   • Données : noms de produits, étapes, date. Supprimées avec le compte.
   ============================================================ */
const RoutineHistory = (() => {
  'use strict';

  const KEY = 'glow_routine_history_v1';
  const MAX = Infinity;                             // plus de limite : aucune routine ne s'efface toute seule
  const _uid = () => (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid) || null;
  const _key = () => (_uid() ? KEY + '_' + _uid() : KEY);
  const _ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Étapes d'une routine sans « photo » (fiche créée par l'enregistrement) : les étapes de la routine elle-même
  function _stepsFromRoutine(r) {
    const map = arr => (Array.isArray(arr) ? arr : []).map(s => ({ label: s.label || s.step || '', brand: (s.product && s.product.brand) || '', name: (s.product && s.product.name) || '' }));
    return (r && (Array.isArray(r.matin) || Array.isArray(r.soir))) ? { matin: map(r.matin), soir: map(r.soir) } : null;
  }
  // Une entrée = { generatedAt, ruleName, steps:{matin,soir}, archivedAt? }
  function _entry(e) {
    if (!e || !e.generatedAt) return null;
    const steps = (e.steps && (Array.isArray(e.steps.matin) || Array.isArray(e.steps.soir))) ? e.steps : _stepsFromRoutine(e.routine);
    return { id: e.id || ('rh_' + String(e.generatedAt).replace(/[^0-9A-Za-z]/g, '')), generatedAt: e.generatedAt, archivedAt: e.archivedAt || null,
             ruleName: e.ruleName || (e.routine && e.routine.ruleName) || '', steps: steps || { matin: [], soir: [] } };
  }
  // Fusion par date : la version avec « photo » des produits gagne ; jamais de doublon ; plus récente d'abord ; AUCUNE coupe
  function _merge(lists) {
    const byDate = {};
    lists.forEach(l => (Array.isArray(l) ? l : []).forEach(raw => {
      const e = _entry(raw); if (!e) return;
      const cur = byDate[e.generatedAt];
      const rich = x => x && x.steps && ((x.steps.matin || []).some(s => s.name) || (x.steps.soir || []).some(s => s.name));
      if (!cur || (!rich(cur) && rich(e))) byDate[e.generatedAt] = Object.assign({}, cur || {}, e, { archivedAt: e.archivedAt || (cur && cur.archivedAt) || null });
    }));
    return Object.values(byDate).sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
  }
  function all() {
    try { return _merge([JSON.parse(_ls.get(_key()) || '[]')]); } catch (e) { return []; }
  }
  // Anciennes routines = toutes sauf l'actuelle
  function list() {
    const cur = (typeof AppState !== 'undefined' && AppState.routine && AppState.routine.generatedAt) || null;
    return all().filter(e => e.generatedAt !== cur);
  }

  // Date de la routine ACTUELLE : celle où elle a été générée (sinon la date de son dernier enregistrement)
  function _generatedAt() {
    const r = (typeof AppState !== 'undefined' && AppState.routine) || {};
    if (r.generatedAt) return r.generatedAt;
    try { if (typeof RoutineSaver !== 'undefined' && RoutineSaver.load) { const d = RoutineSaver.load(); if (d && d.savedAt) return d.savedAt; } } catch (e) {}
    return new Date().toISOString();
  }

  /** À appeler JUSTE AVANT de générer une nouvelle routine : range l'ancienne (avec ses produits), puis efface tous les choix précédents. */
  function beginNewRoutine() {
    let entry = null;
    try {
      if (typeof AppState !== 'undefined' && AppState.routine && AppState.routine.ruleApplied && typeof RoutineRenderer !== 'undefined' && RoutineRenderer.snapshotRoutine) {
        const snap = RoutineRenderer.snapshotRoutine();
        if (snap && (snap.matin.length || snap.soir.length)) {
          entry = { id: 'rh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), generatedAt: _generatedAt(), archivedAt: new Date().toISOString(), ruleName: snap.ruleName, steps: { matin: snap.matin, soir: snap.soir } };
          const ok = _ls.set(_key(), JSON.stringify(_merge([[entry], all()])));
          if (!ok) console.error('[RoutineHistory] écriture locale impossible');
          const uid = _uid();
          if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.saveRoutineSnapshot) {
            FirestoreProfile.saveRoutineSnapshot(uid, entry).then(r => { if (r && r.ok === false) console.error('[RoutineHistory] enregistrement sur le compte échoué', r.error); });
          }
        }
      }
    } catch (e) { console.error('[RoutineHistory] archivage impossible :', e && e.message); }
    // Tout change : les produits qu'elle avait ajoutés / remplacés ne sont PAS reportés sur la nouvelle routine
    try { if (typeof RoutineEdit !== 'undefined' && RoutineEdit.resetAll) RoutineEdit.resetAll(); } catch (e) { console.error('[RoutineHistory] effacement des choix impossible :', e && e.message); }
    return entry;
  }

  // Au login : toutes les routines du compte (fiches + ancien tableau + cet appareil). Les anciennes routines de l'ancien tableau
  // et de cet appareil qui n'ont pas encore de fiche sont COPIÉES dans une fiche (rien n'est effacé). Lecture ratée → rien n'est écrit.
  async function syncFromCloud(uid) {
    if (!uid || typeof FirestoreProfile === 'undefined' || !FirestoreProfile.listRoutines) return;
    try {
      const docs = await FirestoreProfile.listRoutines(uid);
      const legacy = FirestoreProfile.loadRoutineHistory ? await FirestoreProfile.loadRoutineHistory(uid) : [];
      if (docs === null || legacy === null) return;
      let local = []; try { local = JSON.parse(_ls.get(KEY + '_' + uid) || '[]'); } catch (e) {}
      const merged = _merge([docs, legacy, local]);
      _ls.set(KEY + '_' + uid, JSON.stringify(merged));
      const have = new Set(docs.map(d => d && d.generatedAt));
      const richDoc = new Set(docs.filter(d => d && d.steps).map(d => d.generatedAt));
      for (const e of _merge([legacy, local])) {
        if (!have.has(e.generatedAt) || (!richDoc.has(e.generatedAt) && e.steps && ((e.steps.matin || []).length || (e.steps.soir || []).length))) {
          const r = await FirestoreProfile.saveRoutineSnapshot(uid, e);
          if (r && r.ok === false) { console.error('[RoutineHistory] copie d’une ancienne routine échouée', r.error); break; }
        }
      }
    } catch (e) { console.error('[RoutineHistory] lecture du compte impossible', e && e.message); }
  }

  // ─── Affichage (onglet « Mes routines » de Mon profil) ───
  const _fr = iso => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  function _stepsHtml(arr) {
    return (arr || []).map(s => {
      const prod = ((s.brand ? s.brand + ' ' : '') + (s.name || '')).trim();
      return `<li class="rh-step"><span class="rh-img">${s.imageUrl ? `<img src="${esc(s.imageUrl)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '🧴'}</span>
      <span class="rh-txt"><span class="rh-lab">${esc(s.label)}</span>${prod ? `<strong>${esc(prod)}</strong>` : ''}${s.mine ? '<em class="rh-mine">ajouté par moi</em>' : ''}</span></li>`;
    }).join('');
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
      <p class="pf-muted rh-note">Glow Up garde toutes tes routines, chacune avec sa date.</p></section>`;
  }

  return { MAX, list, all, beginNewRoutine, syncFromCloud, tabHtml, _generatedAt };
})();
if (typeof window !== 'undefined') window.RoutineHistory = RoutineHistory;
