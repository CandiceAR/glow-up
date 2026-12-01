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
  let _sheet = null;                    // feuille « boutons / rougeurs » ouverte : { kind:'b'|'r', date }
  let _month = null;                    // mois affiché du calendrier : { y, m } (null = le mois en cours)
  let _edit = false;                    // « Modifier mes infos » déplié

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
      skin: (d.skin || []).filter(x => CC().SKIN.indexOf(x) >= 0), updatedAt: d.updatedAt || null,
      journal: CC().cleanJournal(d.journal),   // jours où elle a noté des boutons / rougeurs : [{ d, b:[zones], r:[zones] }]
      adapt: { b: d.adapt && (d.adapt.b === 'yes' || d.adapt.b === 'no') ? d.adapt.b : null, r: d.adapt && (d.adapt.r === 'yes' || d.adapt.r === 'no') ? d.adapt.r : null }   // son choix « adapter ma routine ? » (oui / non / pas encore demandé)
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
  // ── Étape C : journal boutons / rougeurs ─────────────────────────
  const _cdata = () => { const d = data(); return { starts: d.starts, lastStart: d.lastStart, cycleLen: d.cycleLen, periodLen: d.periodLen }; };
  function openSheet(kind, date) {
    if (!isActive()) return;
    const t = CC().todayIso(); if (date && (CC().dayNum(date) === null || date > t)) return;   // pas de jour à venir
    _sheet = { kind: kind === 'r' ? 'r' : 'b', date: date || t }; _refresh();
  }
  function setSheetKind(kind) { if (_sheet) { _sheet.kind = kind === 'r' ? 'r' : 'b'; _refresh(); } }
  function closeSheet() { _sheet = null; _refresh(); }
  // Chaque zone touchée est enregistrée tout de suite (appareil + compte) : pas de bouton « Valider »
  async function toggleZone(z) {
    if (!_sheet || !isActive() || CC().ZONES.indexOf(z) < 0) return;
    const d = data(), cur = ((CC().entryOf(d.journal, _sheet.date) || {})[_sheet.kind] || []).slice();
    const i = cur.indexOf(z); if (i >= 0) cur.splice(i, 1); else cur.push(z);
    d.journal = CC().setJournal(d.journal, _sheet.date, _sheet.kind, cur);
    await _save(); _refresh();
  }
  async function clearDay() {
    if (!_sheet || !isActive()) return;
    const d = data(); d.journal = CC().setJournal(d.journal, _sheet.date, _sheet.kind, []); _sheet = null;
    await _save(); if (typeof showToast === 'function') showToast('C’est retiré ✦', 'success', 1800); _refresh();
  }
  function monthMove(delta) {
    const n = new Date(), m = _month || { y: n.getFullYear(), m: n.getMonth() };
    const x = new Date(Date.UTC(m.y, m.m + (delta < 0 ? -1 : 1), 1)); _month = { y: x.getUTCFullYear(), m: x.getUTCMonth() }; _refresh();
  }
  function toggleEdit() { _edit = !_edit; _refresh(); }
  // « Tu veux qu'on adapte ta routine ? » : seulement si elle dit oui. Cela ajoute la réponse correspondante à « Ta peau change… » (conseils du jour) ; ni profil ni routine ne bougent.
  async function adapt(kind, yes) {
    if (!isActive() || (kind !== 'b' && kind !== 'r')) return;
    const d = data(); d.adapt[kind] = yes ? 'yes' : 'no';
    if (yes) { d.skin = d.skin.filter(x => x !== 'none' && x !== 'unknown'); const a = kind === 'b' ? 'acne' : 'sensitive'; if (d.skin.indexOf(a) < 0) d.skin.push(a); }
    await _save();
    if (typeof showToast === 'function') showToast(yes ? 'C’est adapté : tes conseils tiendront compte de ça ✦ Tu peux le changer dans « Modifier mes infos ».' : 'Pas de souci, on ne change rien ✦', 'success', yes ? 4500 : 2400);
    _refresh(); _dailyRefresh();
  }

  function askDelete() { _confirmDelete = true; _refresh(); }
  function cancelDelete() { _confirmDelete = false; _refresh(); }
  // Efface TOUT, immédiatement : appareil + compte
  async function deleteAll() {
    _confirmDelete = false; _d = null; _step = 'idle'; _sheet = null; _edit = false; _month = null;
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
  function _refresh() { const b = document.getElementById('cycleBlockWrap'); if (b) b.innerHTML = _inner(); }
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
  // ── Écran « Mon profil » : cercle du cycle, conseil du jour, calendrier, journal, historique, observation ──
  const PH = { menstrual: 'M', follicular: 'F', ovulatory: 'O', luteal: 'L' };
  const RING = { M: '#D9948B', F: '#B7CCAE', O: '#E8C766', L: '#B9ACD6' };
  const _plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const _isToday = iso => iso === CC().todayIso();
  const _dateWords = iso => (_isToday(iso) ? 'aujourd’hui' : 'le ' + _fr(iso));

  function _ringHtml(p) {
    const map = CC().phaseMap(p.cycleLen, p.periodLen), L = map.length, stops = [];
    for (let i = 0; i < L;) { let j = i; while (j < L && map[j] === map[i]) j++; stops.push(RING[map[i]] + ' ' + (i / L * 360).toFixed(2) + 'deg ' + (j / L * 360).toFixed(2) + 'deg'); i = j; }
    const ang = (((p.late ? L : p.day) - 0.5) / L * 360).toFixed(2), day = p.late ? L : p.day;
    return `<div class="cyc-ring" role="img" aria-label="Jour ${day} sur ${L}, ${esc(p.label)}">
      <div class="cyc-ring-bar" style="background:conic-gradient(${stops.join(',')})"></div>
      <div class="cyc-ring-dot" style="transform:rotate(${ang}deg) translateY(-92px)"></div>
      <div class="cyc-ring-mid"><span class="cyc-ring-day">Jour ${day}</span><span class="cyc-sub">sur ${L}</span><strong>${esc(p.label)}</strong></div>
    </div>`;
  }
  function _legend() {
    return '<div class="cyc-legend"><span><i style="background:#D9948B"></i>Règles</span><span><i style="background:#B7CCAE"></i>Phase folliculaire</span><span><i style="background:#E8C766"></i>Ovulation</span><span><i style="background:#B9ACD6"></i>Phase lutéale</span></div>';
  }
  function _adviceHtml() {
    let fl = {}; try { fl = (typeof DailySkin !== 'undefined' && DailySkin.profileFlags) ? DailySkin.profileFlags() : {}; } catch (e) {}
    const a = advice({ retinoidOk: !!fl.retinoidOk && !fl.sensitive })[0];
    return a ? `<div class="cyc-card"><span class="cyc-tag">Aujourd’hui, pour ta peau</span><p class="cyc-p"><strong>${esc(a.text)}</strong></p><p class="cyc-sub">${esc(a.why)}</p></div>` : '';
  }
  const _MON = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  function _calendar() {
    const d = data(), t = CC().todayIso(), n = new Date(), m = _month || { y: n.getFullYear(), m: n.getMonth() };
    const first = new Date(Date.UTC(m.y, m.m, 1)), count = new Date(Date.UTC(m.y, m.m + 1, 0)).getUTCDate(), off = (first.getUTCDay() + 6) % 7;
    const title = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }), cd = _cdata();
    let cells = ''; for (let i = 0; i < off; i++) cells += '<span class="cyc-day cyc-blank"></span>';
    for (let k = 1; k <= count; k++) {
      const iso = m.y + '-' + String(m.m + 1).padStart(2, '0') + '-' + String(k).padStart(2, '0');
      const p = CC().phaseAt(iso, cd, t), e = CC().entryOf(d.journal, iso), fut = iso > t;
      const cls = 'cyc-day' + (p ? ' ph-' + PH[p.phase] : '') + (fut ? ' cyc-fut' : '') + (iso === t ? ' cyc-today-d' : '');
      const dots = (e && e.b.length ? '<i class="cyc-dot cyc-dot-b"></i>' : '') + (e && e.r.length ? '<i class="cyc-dot cyc-dot-r"></i>' : '');
      const lab = k + ' ' + first.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' }) + (p ? ', ' + p.label.toLowerCase() : '') + (e && e.b.length ? ', boutons notés' : '') + (e && e.r.length ? ', rougeurs notées' : '') + (fut ? ', prévision' : '');
      cells += fut ? `<span class="${cls}" aria-label="${esc(lab)}">${k}</span>`
                   : `<button type="button" class="${cls}" aria-label="${esc(lab)}" onclick="Cycle.openSheet('b','${iso}')">${k}<span class="cyc-dots">${dots}</span></button>`;
    }
    const hint = CC().needsJournal(d.skin) ? '<p class="cyc-sub">Tu ne sais pas si ta peau change ? Note tes boutons ou tes rougeurs pendant 2 cycles : Glow Up te dira si ça suit ton cycle.</p>' : '';
    return `<div class="cyc-card">
      <div class="cyc-cal-head"><button type="button" class="cyc-nav" aria-label="Mois précédent" onclick="Cycle.monthMove(-1)">‹</button><h3 class="cyc-h">${esc(title)}</h3><button type="button" class="cyc-nav" aria-label="Mois suivant" onclick="Cycle.monthMove(1)">›</button></div>
      <div class="cyc-cal-grid cyc-cal-wd">${_MON.map(x => '<span>' + x + '</span>').join('')}</div>
      <div class="cyc-cal-grid">${cells}</div>
      <div class="cyc-legend cyc-legend-s"><span><i class="cyc-sw ph-M"></i>Règles</span><span><i class="cyc-sw ph-F"></i>Folliculaire</span><span><i class="cyc-sw ph-O"></i>Ovulation</span><span><i class="cyc-sw ph-L"></i>Lutéale</span><span><i class="cyc-dot cyc-dot-b"></i>Boutons</span><span><i class="cyc-dot cyc-dot-r"></i>Rougeurs</span></div>
      <p class="cyc-sub">Les jours à venir sont des prévisions, calculées sur ton appareil. Touche un jour pour y noter ta peau.</p>
      <div class="cyc-actions"><button type="button" class="btn btn-outline" onclick="Cycle.openSheet('b')">J’ai des boutons aujourd’hui</button><button type="button" class="btn btn-outline" onclick="Cycle.openSheet('r')">J’ai des rougeurs aujourd’hui</button></div>
      ${hint}
    </div>`;
  }
  function _historyHtml() {
    const d = data(), h = CC().history(_cdata(), 4);
    if (!h.length) return '';
    const rows = h.map(x => `<div class="cyc-row"><span>Règles du <strong>${esc(_fr(x.start))}</strong></span><span class="cyc-sub">${x.current ? 'en cours' : (x.len ? 'cycle de ' + x.len + ' jours' : 'dates à vérifier')}</span></div>`).join('');
    return `<div class="cyc-card"><h3 class="cyc-h">Mes derniers cycles</h3>
      <p class="cyc-sub">Ton historique se remplit à chaque « Mes règles ont commencé aujourd’hui ». Plus il est long, plus les prévisions sont justes.</p>
      <div>${rows}</div><p class="cyc-p">Durée de cycle utilisée : <strong>${d.cycleLen} jours</strong></p></div>`;
  }
  // Graphique : pour chaque jour du cycle, dans combien de cycles complets elle a noté des boutons / des rougeurs
  function _lane(title, key, pr, colors, unit, map) {
    const cols = pr.cols.map(c => `<div class="cyc-col ph-${map[c.day - 1] || 'F'}"><div class="cyc-bar" style="height:${c[key] * unit}px;background:${colors}"></div></div>`).join('');
    return `<div class="cyc-lane-w"><span class="cyc-lane-t">${title}</span><div class="cyc-lane">${cols}</div></div>`;
  }
  function _observation() {
    const d = data(); if (!d.journal.length) return '';
    const a = CC().analyze(d.journal, _cdata());
    if (!a.enough) {
      return `<div class="cyc-card"><span class="cyc-tag">Tes boutons et ton cycle</span><p class="cyc-p"><strong>Encore un peu de patience.</strong></p>
        <p class="cyc-sub">Il faut au moins 2 cycles complets avec des jours notés pour dire quelque chose de fiable. D’ici là, Glow Up ne tire aucune conclusion : tu vois simplement ton calendrier.</p></div>`;
    }
    const pr = CC().profile(d.journal, _cdata()), map = CC().phaseMap(pr.L, d.periodLen), unit = Math.floor(56 / Math.max(2, pr.cycles));
    const ticks = pr.cols.map(c => `<span>${[1, 7, 14, 21, 28, 35, 42].indexOf(c.day) >= 0 ? c.day : ''}</span>`).join('');
    const stat = (n, lab, x, win) => x.verdict === 'unknown'
      ? (x.total ? `<div class="cyc-stat"><span class="cyc-sub">${lab} : pas encore assez de poussées notées (${x.total}) pour conclure.</span></div>` : '')
      : `<div class="cyc-stat"><span class="cyc-big">${x.inWindow}/${x.total}</span><span class="cyc-p"><strong>${lab}</strong> : ${x.inWindow} sur ${x.total} ${win}.</span></div>`;
    const follows = a.boutons.verdict === 'follows' || a.rougeurs.verdict === 'follows';
    const head = follows ? 'Ta peau semble suivre ton cycle.' : ((a.boutons.verdict === 'none' || a.rougeurs.verdict === 'none') ? 'Pas de lien net entre ta peau et ton cycle pour l’instant.' : 'Pas encore assez de jours notés pour conclure.');
    return `<div class="cyc-card"><h3 class="cyc-h">Tes ${pr.cycles} derniers cycles</h3>
      <p class="cyc-sub">Chaque barre montre dans combien de cycles tu as noté quelque chose ce jour-là. Calculé sur ton appareil.</p>
      ${_lane('Boutons', 'b', pr, '#2C2A27', unit, map)}${_lane('Rougeurs', 'r', pr, '#C9908A', unit, map)}
      <div class="cyc-ticks">${ticks}</div><p class="cyc-sub cyc-center">Jour du cycle</p>
      ${_legend()}
      <h3 class="cyc-h">Ce que Glow Up a remarqué</h3>
      ${stat('b', 'Boutons (menton, mâchoire)', a.boutons, 'sont arrivés dans les 7 jours avant tes règles')}${stat('r', 'Rougeurs', a.rougeurs, 'sont apparues pendant tes règles')}
      <p class="cyc-head">${esc(head)}</p>
      <p class="cyc-sub">C’est une observation indicative, pas un diagnostic. Elle ne remplace pas l’avis d’un médecin ou d’un dermatologue.</p></div>`;
  }
  // Proposition « adapter ta routine ? » : seulement si le lien est net, qu'elle ne l'avait pas dit, et qu'elle n'a pas déjà répondu
  function _adaptHtml() {
    const d = data(); if (!d.journal.length) return '';
    const a = CC().analyze(d.journal, _cdata()), out = [];
    if (a.boutons.verdict === 'follows' && d.adapt.b === null && !d.skin.some(x => x === 'acne' || x === 'oily')) out.push(['b', 'boutons', 'Avant tes règles : niacinamide et texture légère sur le menton et la mâchoire.']);
    if (a.rougeurs.verdict === 'follows' && d.adapt.r === null && !d.skin.some(x => x === 'sensitive' || x === 'dry')) out.push(['r', 'rougeurs', 'Pendant tes règles : céramides, acide hyaluronique et soins apaisants.']);
    return out.map(([k, w, adv]) => `<div class="cyc-card"><p class="cyc-p"><strong>On dirait que tes ${w} suivent ton cycle. Tu veux qu’on adapte ta routine ?</strong></p>
      <p class="cyc-sub">Si tu dis oui, Glow Up te donnera aux bons jours un conseil adapté. ${esc(adv)} Rien d’autre ne change sans ton accord, et tu peux revenir en arrière dans « Modifier mes infos ».</p>
      <div class="cyc-actions"><button type="button" class="btn btn-dark" onclick="Cycle.adapt('${k}', true)">Oui, adapte</button><button type="button" class="btn btn-ghost" onclick="Cycle.adapt('${k}', false)">Non merci</button></div></div>`).join('');
  }
  function _sheetHtml() {
    if (!_sheet || !isActive()) return '';
    const d = data(), e = CC().entryOf(d.journal, _sheet.date) || { b: [], r: [] }, sel = e[_sheet.kind], isB = _sheet.kind === 'b';
    const p = CC().phaseAt(_sheet.date, _cdata());
    const title = _isToday(_sheet.date) ? (isB ? 'J’ai des boutons aujourd’hui' : 'J’ai des rougeurs aujourd’hui') : ((isB ? 'Boutons' : 'Rougeurs') + ' du ' + _fr(_sheet.date));
    const chips = CC().ZONES.map(z => `<button type="button" class="cyc-chip${sel.indexOf(z) >= 0 ? ' on' : ''}" aria-pressed="${sel.indexOf(z) >= 0}" onclick="Cycle.toggleZone('${z}')">${esc(CC().ZONE_LABEL[z])}</button>`).join('');
    return `<div class="cyc-sheet-bg" onclick="Cycle.closeSheet()"></div>
      <section class="cyc-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="cyc-sheet-handle"></div>
        <div class="cyc-chips cyc-kinds"><button type="button" class="cyc-chip${isB ? ' on' : ''}" aria-pressed="${isB}" onclick="Cycle.setSheetKind('b')">Boutons</button><button type="button" class="cyc-chip${isB ? '' : ' on'}" aria-pressed="${!isB}" onclick="Cycle.setSheetKind('r')">Rougeurs</button></div>
        <h3 class="cyc-h">${esc(title)}</h3>
        <p class="cyc-sub">Où ? Plusieurs zones possibles. Ça s’enregistre dès que tu touches, sans bouton « Valider ».</p>
        <div class="cyc-chips">${chips}</div>
        ${sel.length ? `<p class="cyc-ok">C’est noté ${esc(_dateWords(_sheet.date))}${p ? ', jour ' + (p.late ? p.cycleLen : p.day) + ' du cycle' : ''}.</p>` : ''}
        <p class="cyc-sub">Après 2 cycles, Glow Up pourra te dire si ça suit ton cycle.</p>
        <div class="cyc-actions cyc-sheet-actions"><button type="button" class="cyc-link" onclick="Cycle.clearDay()">${_isToday(_sheet.date) ? 'Retirer pour aujourd’hui' : 'Retirer pour ce jour'}</button><button type="button" class="btn btn-dark" onclick="Cycle.closeSheet()">Fermer</button></div>
      </section>`;
  }
  function _editHtml() {
    const d = data(), today = CC().todayIso();
    const body = _edit ? `<div class="cyc-fields">
        <label>Dernières règles <input type="date" max="${today}" value="${esc(d.lastStart || '')}" onchange="Cycle.setDate(this.value)"></label>
        <label>Durée du cycle <input type="number" min="21" max="45" value="${d.cycleLen}" onchange="Cycle.setLen(this.value)"> jours</label>
        <label>Durée des règles <input type="number" min="2" max="10" value="${d.periodLen}" onchange="Cycle.setPeriod(this.value)"> jours</label>
      </div>
      <h4 class="cyc-q">Ta peau change-t-elle avant ou pendant tes règles ?</h4>
      <p class="cyc-sub">Plusieurs choix possibles. Facultatif. Tout s’enregistre tout seul.</p>
      <div class="cyc-chips" id="cycQuestion">${_chips()}</div>` : '';
    return `<div class="cyc-card"><button type="button" class="cyc-fold" aria-expanded="${_edit}" onclick="Cycle.toggleEdit()"><span class="cyc-h">Modifier mes infos</span><span aria-hidden="true">${_edit ? '▴' : '▾'}</span></button>
      ${body}
      <p class="cyc-sub">Tes données de cycle sont à toi : elles restent privées, sans IA, et tu peux les supprimer en un clic.</p>
      ${_confirmDelete
        ? `<div class="cyc-del"><p class="cyc-p">Supprimer définitivement toutes tes données de cycle (dates, boutons, rougeurs) ?</p><button type="button" class="btn btn-dark" onclick="Cycle.deleteAll()">Oui, tout supprimer</button> <button type="button" class="btn btn-ghost" onclick="Cycle.cancelDelete()">Annuler</button></div>`
        : '<button type="button" class="cyc-link cyc-danger" onclick="Cycle.askDelete()">Supprimer mes données de cycle</button>'}</div>`;
  }
  function _activeView() {
    const d = data(), p = phase();
    let status;
    if (!d.lastStart) status = '<p class="cyc-status">Indique la date de tes dernières règles pour voir ta phase du jour.</p><div class="cyc-fields"><label>Dernières règles <input type="date" max="' + CC().todayIso() + '" onchange="Cycle.setDate(this.value)"></label></div>';
    else if (!p) status = '<p class="cyc-status">Tes dates ont besoin d’une mise à jour : un tap sur « Mes règles ont commencé aujourd’hui » ou une nouvelle date, et c’est reparti.</p>';
    else status = _ringHtml(p) + `<p class="cyc-p cyc-center">${p.late ? 'Règles attendues depuis ' + _plural(p.late, 'jour') + '.' : 'Prochaines règles vers le <strong>' + esc(_fr(p.nextStart)) + '</strong>, dans ' + _plural(p.daysToNext, 'jour') + '.'}</p>` + _legend();
    return `<div class="cyc-stack">
      <div class="cyc-card"><h3 class="cyc-h">Suivi de mon cycle <em>(facultatif)</em></h3><p class="cyc-sub">🔒 Privé : ces informations ne sont visibles que par toi.</p>${status}
        <button type="button" class="btn btn-dark cyc-today" onclick="Cycle.startToday()">Mes règles ont commencé aujourd’hui</button></div>
      ${p ? _adviceHtml() : ''}
      ${d.lastStart ? _calendar() : ''}
      ${_adaptHtml()}
      ${_observation()}
      ${_historyHtml()}
      ${_editHtml()}
    </div>${_sheetHtml()}`;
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
  // Bloc de « Mon profil » (rien du tout pour une mineure ou une femme enceinte)
  function profilBlock() {
    if (!eligible()) return '';
    _sheet = null;   // une feuille restée ouverte ne réapparaît pas quand on revient sur le profil
    return `<div class="pf-row pf-row--stack" data-no-track><span class="pf-row-l">Suivi de mon cycle</span><div id="cycleBlockWrap" style="width:100%">${_inner()}</div></div>`;
  }

  // Question du questionnaire (affichée seulement si le suivi est activé)
  function questionHtml() {
    return `<div data-no-track><div class="cyc-chips" id="cycQuestion">${_chips()}</div><p class="cyc-sub">Ces réponses restent privées.</p><span class="q-textarea-skip" onclick="Questionnaire.next()">Passer →</span></div>`;
  }

  async function init() {
    try { const r = await fetch('data/site-flags.json', { cache: 'no-cache' }); const j = await r.json(); _flags.cycleRequiresPremium = !!j.cycleRequiresPremium; } catch (e) { /* par défaut : gratuit */ }
  }

  return { data, eligible, allowed, isActive, isOff, phase, phaseLabel, advice, init, syncFromCloud, profilBlock, questionHtml,
           openConsent, closeConsent, tickConsent, enable, setOff, setOn, setDate, setLen, setPeriod, startToday, toggleSkin, askDelete, cancelDelete, deleteAll, _resetMemory,
           openSheet, setSheetKind, closeSheet, toggleZone, clearDay, monthMove, toggleEdit, adapt };
})();

if (typeof window !== 'undefined') { window.Cycle = Cycle; try { Cycle.init(); } catch (e) {} }
