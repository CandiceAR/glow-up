/* ============================================================
   cycle.js — « Suivi de mon cycle » (FACULTATIF). Données de santé (RGPD art. 9) :
   • consentement explicite, SÉPARÉ, case NON cochée par défaut, révocable ; « Supprimer mes données de cycle » efface tout immédiatement ;
   • stockage minimal : dates de règles, durées, réponses « ma peau change… » ; jamais dans les réponses du questionnaire
     (qui partent vers l'IA et la sauvegarde du profil) : champ séparé users/{uid}.cycle, lisible par la seule utilisatrice ;
   • jamais envoyé à un service tiers (ni météo, ni statistiques : tout ce bloc est exclu du suivi des clics, data-no-track) ;
   • aucune IA : la phase et les conseils sont calculés ici, sur l'appareil (lib/cycleCalc.js).
   Léger : tout est optionnel, un seul bloc dans « Mon profil » ; la question du questionnaire n'apparaît que si le suivi est activé.
   « Je n'ai pas de cycle régulier / contraception / périménopause / ménopause » : on n'adapte rien, sans insister (rien d'autre n'est gardé).
   ============================================================ */

const Cycle = (() => {
  'use strict';

  const CC = () => window.CycleCalc;
  const KEY = 'glow_cycle_v1';          // + « _<uid> » si connectée
  const KEY_OFF = 'glow_cycle_off_v1';  // « pas de suivi » : un simple oui/non, rien d'autre
  let _d = null;                        // données en mémoire (null = jamais chargées)
  let _flags = { cycleRequiresPremium: false };   // réglable dans data/site-flags.json
  let _step = 'idle';                   // 'idle' | 'consent'
  let _confirmDelete = false;

  const _uid = () => (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid) || null;
  const _key = () => (_uid() ? KEY + '_' + _uid() : KEY);
  const _ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Donnée complète et normalisée (tous les champs toujours écrits : Firestore fusionne les objets)
  function _norm(d) {
    d = d || {};
    return {
      v: 1, consent: d.consent && d.consent.at ? { at: String(d.consent.at) } : null, enabled: !!d.enabled,
      lastStart: CC().dayNum(d.lastStart) !== null ? d.lastStart : null,
      cycleLen: CC().cleanLen(d.cycleLen), periodLen: CC().cleanPeriod(d.periodLen),
      starts: (d.starts || []).filter(x => CC().dayNum(x) !== null).slice(-12),
      skin: (d.skin || []).filter(x => CC().SKIN.indexOf(x) >= 0), updatedAt: d.updatedAt || null
    };
  }
  function data() {
    if (_d) return _d;
    try { _d = _norm(JSON.parse(_ls.get(_key()) || 'null')); } catch (e) { _d = _norm(null); }
    return _d;
  }
  function _resetMemory() { _d = null; }

  // ─── Accès : âge, grossesse, flag Premium ─────────────────────
  function _answers() { return (typeof AppState !== 'undefined' && AppState.questionnaire && AppState.questionnaire.answers) || {}; }
  function eligible() {
    const a = _answers();
    const age = (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null;
    if (age != null && age < 18) return false;                                   // mineures : pas de suivi de cycle
    if (Array.isArray(a.labels) && a.labels.includes('grossesse')) return false; // grossesse : pas de suivi des règles
    return true;
  }
  function allowed() {
    if (!eligible()) return false;
    if (_flags.cycleRequiresPremium && typeof Subscription !== 'undefined' && Subscription.canAccess && !Subscription.canAccess('cycle')) return false;
    return true;
  }
  function isOff() { return _ls.get(KEY_OFF) === '1'; }
  function isActive() { const d = data(); return !!(d.enabled && d.consent && allowed() && !isOff()); }

  // ─── Sauvegarde : appareil + compte (erreurs signalées, jamais en silence) ───
  async function _save() {
    const d = data(); d.updatedAt = new Date().toISOString();
    const ok = _ls.set(_key(), JSON.stringify(d));
    if (!ok) console.error('[Cycle] écriture locale impossible');
    const uid = _uid();
    if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.saveCycle) {
      const r = await FirestoreProfile.saveCycle(uid, d);
      if (r && r.ok === false) {
        console.error('[Cycle] enregistrement sur le compte échoué', r.error);
        if (typeof showToast === 'function') showToast('Tes données de cycle sont enregistrées sur cet appareil, mais pas encore sur ton compte. Vérifie ta connexion.', 'error', 5500);
      }
    }
    return ok;
  }
  // Au login : relire la copie du compte (la plus récente gagne)
  async function syncFromCloud(uid) {
    if (!uid || typeof FirestoreProfile === 'undefined' || !FirestoreProfile.loadCycle) return;
    try {
      const remote = await FirestoreProfile.loadCycle(uid);
      _resetMemory();
      const local = data();
      if (remote && remote.consent && (!local.updatedAt || (remote.updatedAt || '') >= local.updatedAt)) { _d = _norm(remote); _ls.set(KEY + '_' + uid, JSON.stringify(_d)); }
      _refresh();
    } catch (e) { console.error('[Cycle] lecture du compte impossible', e && e.message); }
  }

  // ─── Calculs ──────────────────────────────────────────────────
  function phase() { const d = data(); return d.lastStart ? CC().phaseOf(d, CC().todayIso()) : null; }
  // La phase s'affiche dans la carte sauf si « Pas de changement » (alors : seulement la météo)
  function phaseLabel() { const p = isActive() ? phase() : null; return (p && CC().activePhases(data().skin).length) ? p.label : ''; }
  function advice(profile) { return isActive() ? CC().cycleAdvice(phase(), data().skin, profile) : []; }

  // ─── Actions ──────────────────────────────────────────────────
  function openConsent() { _step = 'consent'; _refresh(); }
  function closeConsent() { _step = 'idle'; _refresh(); }
  function tickConsent(el) { const b = document.getElementById('cycConsentGo'); if (b) b.disabled = !el.checked; }
  async function enable() {
    const box = document.getElementById('cycConsentBox');
    if (!box || !box.checked) return;                                  // case non cochée par défaut : rien n'est enregistré sans elle
    const d = data(); d.consent = { at: new Date().toISOString() }; d.enabled = true; _ls.del(KEY_OFF);
    _step = 'idle'; await _save(); _refresh();
  }
  function setOff() { _ls.set(KEY_OFF, '1'); _step = 'idle'; if (typeof showToast === 'function') showToast('Pas de souci : on n’adapte pas ta routine au cycle. Tu peux changer d’avis quand tu veux ✦', 'info', 4200); _refresh(); }
  function setOn() { _ls.del(KEY_OFF); _refresh(); }
  async function setDate(v) { const d = data(); if (CC().dayNum(v) === null || v > CC().todayIso()) return; d.lastStart = v; if (d.starts.indexOf(v) < 0) { d.starts.push(v); d.starts.sort(); d.starts = d.starts.slice(-12); } await _save(); _refresh(); _dailyRefresh(); }
  async function setLen(v) { const d = data(); d.cycleLen = CC().cleanLen(v); await _save(); _refresh(); _dailyRefresh(); }
  async function setPeriod(v) { const d = data(); d.periodLen = CC().cleanPeriod(v); await _save(); _refresh(); _dailyRefresh(); }
  async function startToday() {
    _d = Object.assign(_norm(CC().startPeriod(data(), CC().todayIso())), { consent: data().consent, enabled: true, skin: data().skin });
    await _save(); if (typeof showToast === 'function') showToast('C’est noté : tes prochaines dates sont recalculées ✦', 'success', 2600); _refresh(); _dailyRefresh();
  }
  async function toggleSkin(v) {
    const d = data(); const i = d.skin.indexOf(v);
    if (i >= 0) d.skin.splice(i, 1);
    else { if (v === 'none' || v === 'unknown') d.skin = []; else d.skin = d.skin.filter(x => x !== 'none' && x !== 'unknown'); d.skin.push(v); }
    await _save(); _refresh(); _dailyRefresh();
    const q = document.getElementById('cycQuestion'); if (q) q.innerHTML = _chips();
  }
  function askDelete() { _confirmDelete = true; _refresh(); }
  function cancelDelete() { _confirmDelete = false; _refresh(); }
  // Efface TOUT, immédiatement : appareil + compte
  async function deleteAll() {
    _confirmDelete = false; _d = null; _step = 'idle';
    _ls.del(_key()); _ls.del(KEY); _ls.del(KEY_OFF);
    const uid = _uid(); let cloudOk = true;
    if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.deleteCycle) {
      const r = await FirestoreProfile.deleteCycle(uid);
      if (r && r.ok === false) { cloudOk = false; console.error('[Cycle] suppression sur le compte échouée', r.error); }
    }
    if (typeof showToast === 'function') showToast(cloudOk ? 'Tes données de cycle sont supprimées ✦' : 'Supprimées de cet appareil, mais pas encore de ton compte : vérifie ta connexion et réessaie.', cloudOk ? 'success' : 'error', cloudOk ? 2800 : 6000);
    _refresh(); _dailyRefresh();
  }

  // ─── Rafraîchissements d'écran ────────────────────────────────
  function _refresh() { const b = document.getElementById('cycleBlockWrap'); if (b) b.innerHTML = _inner(); try { refreshHome(); } catch (e) {} }
  function _dailyRefresh() { try { if (typeof DailySkin !== 'undefined' && DailySkin.mount) DailySkin.mount(); } catch (e) {} }

  // ─── Affichage ────────────────────────────────────────────────
  const SKIN_LABEL = { acne: 'Boutons sur le menton ou la mâchoire', oily: 'Peau plus grasse, pores plus visibles', sensitive: 'Peau plus sensible ou rouge',
    dry: 'Peau plus sèche ou plus terne', none: 'Pas de changement', unknown: 'Je ne sais pas' };
  function _chips() {
    const d = data();
    return CC().SKIN.map(k => `<button type="button" class="cyc-chip${d.skin.indexOf(k) >= 0 ? ' on' : ''}" aria-pressed="${d.skin.indexOf(k) >= 0}" onclick="Cycle.toggleSkin('${k}')">${esc(SKIN_LABEL[k])}</button>`).join('');
  }
  const _fr = iso => { try { const n = CC().dayNum(iso); return new Date(n * 86400000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { return iso; } };

  function _consentView() {
    return `<div class="cyc-card">
      <h3 class="cyc-h">Suivre mon cycle <em>(facultatif)</em></h3>
      <p class="cyc-p">Glow Up peut adapter tes conseils à la phase de ton cycle. Ce sont des <strong>données de santé</strong> : elles restent à toi, ne sont partagées avec personne et ne quittent jamais Glow Up. Tu peux tout supprimer en un clic.</p>
      <label class="cyc-consent"><input type="checkbox" id="cycConsentBox" onchange="Cycle.tickConsent(this)"> <span>J’accepte que Glow Up enregistre les données de mon cycle (données de santé) pour adapter mes conseils. Je peux retirer mon accord à tout moment.</span></label>
      <div class="cyc-actions">
        <button type="button" class="btn btn-dark" id="cycConsentGo" disabled onclick="Cycle.enable()">Activer le suivi</button>
        <button type="button" class="btn btn-ghost" onclick="Cycle.closeConsent()">Pas maintenant</button>
      </div>
      <button type="button" class="cyc-link" onclick="Cycle.setOff()">Je n’ai pas de cycle régulier (contraception, périménopause, ménopause…)</button>
    </div>`;
  }
  function _activeView() {
    const d = data(), p = phase();
    const today = CC().todayIso();
    let status;
    if (!d.lastStart) status = '<p class="cyc-status">Indique la date de tes dernières règles pour voir ta phase du jour.</p>';
    else if (!p) status = '<p class="cyc-status">Tes dates ont besoin d’une mise à jour : un tap sur « Mes règles ont commencé aujourd’hui » ou une nouvelle date, et c’est reparti.</p>';
    else status = `<p class="cyc-status"><strong>${esc(p.label)}</strong> · jour ${p.late ? p.cycleLen : p.day}${p.late ? ' · règles attendues depuis ' + p.late + ' jour' + (p.late > 1 ? 's' : '') : ' · prochaines règles vers le ' + esc(_fr(p.nextStart))}</p>`;
    return `<div class="cyc-card">
      <h3 class="cyc-h">Suivi de mon cycle</h3>
      ${status}
      <button type="button" class="btn btn-dark cyc-today" onclick="Cycle.startToday()">Mes règles ont commencé aujourd’hui</button>
      <div class="cyc-fields">
        <label>Dernières règles <input type="date" max="${today}" value="${esc(d.lastStart || '')}" onchange="Cycle.setDate(this.value)"></label>
        <label>Durée du cycle <input type="number" min="21" max="45" value="${d.cycleLen}" onchange="Cycle.setLen(this.value)"> jours</label>
        <label>Durée des règles <input type="number" min="2" max="10" value="${d.periodLen}" onchange="Cycle.setPeriod(this.value)"> jours</label>
      </div>
      <h4 class="cyc-q">Ta peau change-t-elle avant ou pendant tes règles ?</h4>
      <p class="cyc-sub">Plusieurs choix possibles. Facultatif.</p>
      <div class="cyc-chips" id="cycQuestion">${_chips()}</div>
      ${_confirmDelete
        ? `<div class="cyc-del"><p class="cyc-p">Supprimer définitivement toutes tes données de cycle ?</p><button type="button" class="btn btn-dark" onclick="Cycle.deleteAll()">Oui, tout supprimer</button> <button type="button" class="btn btn-ghost" onclick="Cycle.cancelDelete()">Annuler</button></div>`
        : '<button type="button" class="cyc-link cyc-danger" onclick="Cycle.askDelete()">Supprimer mes données de cycle</button>'}
    </div>`;
  }
  function _inner() {
    if (_step === 'consent') return _consentView();
    if (isActive()) return _activeView();
    if (isOff()) return `<div class="cyc-card"><p class="cyc-p">Ta routine n’est pas adaptée au cycle, comme tu l’as choisi.</p><button type="button" class="cyc-link" onclick="Cycle.setOn()">Changer d’avis</button></div>`;
    const d = data();
    if (d.enabled && d.consent && !allowed()) return '<div class="cyc-card"><p class="cyc-p">Le suivi du cycle est réservé aux membres Premium.</p></div>';
    return `<div class="cyc-card"><h3 class="cyc-h">Suivi de mon cycle <em>(facultatif)</em></h3><p class="cyc-p">Adapte tes conseils à ta phase du cycle. Tu peux passer cette étape : ta routine fonctionne très bien sans.</p>
      <button type="button" class="btn btn-outline" onclick="Cycle.openConsent()">En savoir plus</button></div>`;
  }
  // Petite ligne de l'accueil : « Jour 14 de ton cycle · Phase ovulatoire » (rien si le suivi n'est pas activé). Calculée sur l'appareil, rien ne sort.
  function homeHtml() {
    if (!isActive()) return '';
    const p = phase(); if (!p) return '';
    const txt = p.late
      ? `Règles attendues depuis ${p.late} jour${p.late > 1 ? 's' : ''} · ${esc(p.label)}`
      : `Jour ${p.day} de ton cycle · ${esc(p.label)}`;
    return `<button type="button" class="cyc-home" data-no-track onclick="showScreen('profil')" aria-label="Mon suivi de cycle">🌙 <span>${txt}</span></button>`;
  }
  function refreshHome() { const b = document.getElementById('homeCycleLine'); if (b) b.innerHTML = homeHtml(); }

  // Bloc de « Mon profil » (rien du tout pour une mineure ou une femme enceinte)
  function profilBlock() {
    if (!eligible()) return '';
    return `<div class="pf-row pf-row--stack" data-no-track><span class="pf-row-l">Suivi de mon cycle</span><div id="cycleBlockWrap" style="width:100%">${_inner()}</div></div>`;
  }

  // Question du questionnaire (affichée seulement si le suivi est activé)
  function questionHtml() {
    return `<div data-no-track><div class="cyc-chips" id="cycQuestion">${_chips()}</div><p class="cyc-sub">Ces réponses restent privées.</p><span class="q-textarea-skip" onclick="Questionnaire.next()">Passer →</span></div>`;
  }

  async function init() {
    try { const r = await fetch('data/site-flags.json', { cache: 'no-cache' }); const j = await r.json(); _flags.cycleRequiresPremium = !!j.cycleRequiresPremium; } catch (e) { /* par défaut : gratuit */ }
  }

  return { data, eligible, allowed, isActive, isOff, phase, phaseLabel, advice, init, syncFromCloud, profilBlock, questionHtml, homeHtml, refreshHome,
           openConsent, closeConsent, tickConsent, enable, setOff, setOn, setDate, setLen, setPeriod, startToday, toggleSkin, askDelete, cancelDelete, deleteAll, _resetMemory };
})();

if (typeof window !== 'undefined') {
  window.Cycle = Cycle; try { Cycle.init(); } catch (e) {}
  try { if (typeof document !== 'undefined') { const go = () => { try { Cycle.refreshHome(); } catch (e) {} }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go(); } } catch (e) {}
}
