/* ============================================================
   profil.js — « Mon Profil » : tableau de bord central.
   En-tête (3 mesures) + sous-onglets (Ta peau · Mes produits ·
   Mon évolution · Mes dupes). Réutilise les données/features
   existantes — ne recode pas la routine/dupe/analyse.
   ============================================================ */

const Profil = (() => {

  let _tab = 'overview';          // overview | peau | produits | evolution | dupe
  let _moment = 'matin';

  function initScreen() {
    _tab = 'overview';
    _ensureProfileLoaded();   // ne pas reproposer le questionnaire s'il est déjà fait
    render();
  }

  // Si le profil est déjà complété (sauvegardé) mais pas chargé en mémoire → le restaurer
  function _ensureProfileLoaded() {
    try {
      const loaded = AppState?.questionnaire?.answers?.skinType || AppState?.routine?.ruleApplied;
      if (loaded) return;
      if (typeof RoutineSaver !== 'undefined' && RoutineSaver.hasCompletedProfile && RoutineSaver.hasCompletedProfile()
          && RoutineSaver.restoreProfile) {
        RoutineSaver.restoreProfile();
      }
    } catch (e) {}
  }
  function setTab(t)   { _tab = t; render(); }
  function setMoment(m){ _moment = m; render(); }

  const _answers = () => AppState?.questionnaire?.answers || {};
  const _face    = () => AppState?.face?.skinAnalysis || null;
  function _name() {
    const d = AppState?.user?.displayName;
    if (d) return d.split(' ')[0];
    // Sans prénom : on n'affiche JAMAIS le début de l'adresse e-mail tel quel (« candice_arav »). On ne le garde que s'il ressemble à
    // un prénom (lettres seulement) ; sinon on dit simplement « Bonjour ✨ ».
    const e = AppState?.user?.email;
    if (e) { const p = e.split('@')[0]; if (/^[A-Za-zÀ-ÿ]{2,20}$/.test(p)) return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); }
    return '';
  }
  function _today() {
    return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
  }

  // ─── 4 critères (source unique : SkinJourney.metricsFromAnalysis) ─
  const _METRIC_DEFS = [
    { key: 'hydratation', label: 'Hydratation', icon: '💧', color: '#4a90d9' },
    { key: 'rougeurs',    label: 'Rougeurs',    icon: '🌸', color: '#cf7b6b' },
    { key: 'texture',     label: 'Texture',     icon: '◍',  color: '#7a9e7e' },
    { key: 'eclat',       label: 'Éclat',       icon: '☀️', color: '#e0a04d' }
  ];
  function _metricDefs() {
    return (typeof SkinJourney !== 'undefined' && SkinJourney.METRICS) ? SkinJourney.METRICS : _METRIC_DEFS;
  }
  function _metrics() {
    const f = _face();
    if (!f) return null;
    if (typeof SkinJourney !== 'undefined' && SkinJourney.metricsFromAnalysis) {
      return SkinJourney.metricsFromAnalysis(f);
    }
    return null;
  }
  function _renderMetrics() {
    const m = _metrics();
    if (!m) return `<div class="pf-metrics-empty" onclick="startGlowUp()">📸 Fais ton analyse de peau pour voir tes indicateurs →</div>`;
    const card = (ic, label, val, color) => `
      <div class="pf-metric">
        <span class="pf-metric-ic" style="color:${color}">${ic}</span>
        <span class="pf-metric-label">${label}</span>
        <strong class="pf-metric-val">${val}%</strong>
        <div class="pf-bar"><div class="pf-bar-fill" style="width:${val}%;background:${color}"></div></div>
      </div>`;
    return `<div class="pf-metrics pf-metrics-4">
      ${_metricDefs().map(d => card(d.icon, d.label, m[d.key], d.color)).join('')}
    </div>`;
  }

  // ─── Sous-onglets ─────────────────────────────────────────────
  const TABS = [['peau', '💧', 'Ta peau'], ['produits', '🧴', 'Mes produits'], ['routines', '🗓', 'Mes routines'], ['evolution', '📈', 'Mon évolution'], ['dupe', '✨', 'Mes dupes']];
  function _renderTabs() {
    return `<div class="pf-tabs">${TABS.map(([k, e, l]) =>
      `<button class="pf-tab${_tab === k ? ' active' : ''}" onclick="Profil.setTab('${k}')"><span class="pf-tab-ic">${e}</span><span class="pf-tab-l">${l}</span></button>`).join('')}</div>`;
  }

  // ─── Contenus ─────────────────────────────────────────────────
  function _renderContent() {
    switch (_tab) {
      case 'peau':      return _cPeau();
      case 'produits':  return _cProduits();
      case 'routines':  return (typeof RoutineHistory !== 'undefined') ? RoutineHistory.tabHtml() : '';
      case 'evolution': return _cEvolution();
      case 'dupe':      return _cDupe();
      default:          return _cOverview();
    }
  }

  // En haut de « Mon profil » : le dernier score de peau (avec sa date) et le bouton « Refaire mon analyse de peau »
  const _scoreCard = () => (typeof SkinRetake !== 'undefined') ? SkinRetake.cardHtml('profil') : '';
  function _cOverview() { return (typeof DailySkin !== 'undefined' ? DailySkin.placeholder() : '') + (typeof Wishlist !== 'undefined' ? Wishlist.profilCard() : '') + _scoreCard() + _routineActuelle() + _evolutionTeaser() + _aiConsentBlock(); }

  // Photos & IA : l'utilisatrice peut retirer à tout moment l'accord donné avant l'envoi d'une photo
  function _aiConsentBlock() {
    if (typeof AIConsent === 'undefined' || !AIConsent.granted()) return '';
    return `<section class="pf-section pf-ai">
      <h2 class="pf-h2">Photos & IA</h2>
      <p class="pf-muted">Tu as autorisé l'envoi de tes photos à notre prestataire d'intelligence artificielle pour les analyser.</p>
      <button class="btn btn-outline pf-cta" onclick="Profil.revokeAI()">Retirer mon accord</button>
    </section>`;
  }
  function revokeAI() {
    if (typeof AIConsent !== 'undefined') AIConsent.revoke();
    if (typeof showToast === 'function') showToast('Accord retiré — tes photos ne seront plus envoyées', 'success', 3200);
    render();
  }

  function _routineActuelle() {
    const r = AppState.routine;
    if (!r || !r.ruleApplied) {
      return `<section class="pf-section pf-empty">
        <p>Tu n'as pas encore de routine personnalisée.</p>
        <button class="btn btn-dark" onclick="goToSkincare()">Créer ma routine ✦</button>
      </section>`;
    }
    // Même sélection que l'écran « routine complète » (choix personnalisés inclus)
    let prods = [], rowsAll = [];
    try {
      rowsAll = (typeof RoutineRenderer !== 'undefined' && RoutineRenderer.resolveSection)
        ? RoutineRenderer.resolveSection(_moment === 'soir' ? 'soir' : 'matin').filter(x => !x.removed && (x.product || x.kept))
        : [];
      prods = rowsAll.map(x => x.product).filter(Boolean).slice(0, 4);
    } catch (e) { prods = []; rowsAll = []; }
    // Qui a choisi chaque produit : « Ajouté par moi » (choix de l'utilisatrice, produit scanné ou déjà possédé) ou « Proposé par Glow Up »
    const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const who = rowsAll.map(x => {
      const p = x.product || x.kept || {};
      const mine = !!(x.overridden || x.kept);
      return `<li class="pf-who"><span class="pf-who-n">${esc(((p.brand && !String(p.name || '').toLowerCase().startsWith(String(p.brand).toLowerCase())) ? p.brand + ' ' : '') + (p.name || ''))}</span> <em class="pf-badge${mine ? ' pf-badge--mine' : ''}">${mine ? 'Ajouté par moi' : 'Proposé par Glow Up'}</em></li>`;
    }).join('');
    const thumbs = prods.length
      ? prods.map(p => `<div class="pf-rprod">${p.imageUrl ? `<img src="${p.imageUrl}" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="pf-rprod-ph">🧴</div>'}</div>`).join('')
      : '<p class="pf-muted">—</p>';
    return `<section class="pf-section">
      <h2 class="pf-h2">Ta routine actuelle</h2>
      <div class="pf-moment">
        <button class="pf-moment-btn${_moment === 'matin' ? ' active' : ''}" onclick="Profil.setMoment('matin')">Matin</button>
        <button class="pf-moment-btn${_moment === 'soir' ? ' active' : ''}" onclick="Profil.setMoment('soir')">Soir</button>
      </div>
      <div class="pf-routine-prods">${thumbs}</div>
      ${who ? `<ul class="pf-who-list">${who}</ul>` : ''}
      <button class="btn btn-outline pf-cta" onclick="goToRoutine()">Voir ma routine complète →</button>
      ${typeof RoutineEdit !== 'undefined' ? `<button class="btn btn-ghost pf-cta pf-cta-edit" onclick="RoutineEdit.open('${_moment === 'soir' ? 'soir' : 'matin'}')">✏️ Modifier ma routine</button>` : ''}
    </section>`;
  }

  function _evolutionTeaser() {
    const s = (typeof SkinJourney !== 'undefined' && SkinJourney.summary) ? SkinJourney.summary() : null;
    const sub = s
      ? `<span class="pf-evo-badge ${s._global >= 0 ? 'sj-pos' : 'sj-neg'}">${(s._global >= 0 ? '+' : '') + s._global}% depuis J0</span>`
      : `<p class="pf-muted">Suis ta progression dans le temps.</p>`;
    return `<section class="pf-section pf-evo" onclick="Profil.setTab('evolution')" role="button" tabindex="0">
      <div class="pf-evo-head"><h2 class="pf-h2">Évolution de ta peau</h2><span class="pf-evo-arrow">→</span></div>
      ${sub}
    </section>`;
  }

  // ─── « Mon actif phare » + « Mes cernes » : modifiables ici sans refaire le questionnaire (enregistrés sur le compte, la routine se met à jour) ───
  function _flagshipBlock(a) {
    if (typeof Flagship === 'undefined') return '';
    const cur = a.flagshipActive || 'none', lvl = Flagship.cernesLevel(a);
    const pills = Flagship.ACTIFS.map(x => {
      const why = Flagship.blockedReason(x.id, a);
      return why ? `<button type="button" class="fl-pill" disabled><strong>${x.fr}</strong><span>${why}</span></button>`
                 : `<button type="button" class="fl-pill${cur === x.id ? ' on' : ''}" aria-pressed="${cur === x.id}" onclick="Profil.setFlagship('${x.id}')"><strong>${x.fr}</strong><span>${x.pill}</span></button>`;
    }).join('') + `<button type="button" class="fl-pill${cur === 'none' ? ' on' : ''}" aria-pressed="${cur === 'none'}" onclick="Profil.setFlagship('none')"><strong>Pas de préférence</strong><span>Glow Up choisit pour toi.</span></button>`;
    const chips = [['aucune', 'Pas de cernes'], ['legeres', 'Légères'], ['marquees', 'Marquées']].map(([v, l]) => `<button type="button" class="cyc-chip${lvl === v ? ' on' : ''}" aria-pressed="${lvl === v}" onclick="Profil.setCernes('${v}')">${l}</button>`).join('');
    return `<div class="pf-row pf-row--stack" data-pf-flagship><span class="pf-row-l">Mon actif phare <em>(facultatif)</em></span><div class="fl-pills" style="width:100%">${pills}</div>
      <p class="fl-note">Ta routine contiendra au moins un produit avec cet actif.</p></div>
      <div class="pf-row pf-row--stack"><span class="pf-row-l">Mes cernes</span><div class="cyc-chips" style="width:100%">${chips}</div>
      <p class="fl-note">Cernes légères : un peu de fatigue, ça va et vient. Marquées : visibles tous les jours, même après une bonne nuit. Dans les deux cas, un contour des yeux à l’acide hyaluronique, matin et soir.</p></div>`;
  }
  // Enregistre (appareil + compte) puis régénère la routine avec les mêmes réponses : les produits que tu as ajoutés toi-même ne changent pas.
  function _applyPrefChange(mutate, msg) {
    try {
      const q = AppState.questionnaire = AppState.questionnaire || { answers: {}, completed: true };
      q.answers = q.answers || {}; mutate(q.answers); q.completed = true;
      if (typeof RulesEngine !== 'undefined' && AppState.routine && AppState.routine.ruleApplied) {
        const answers = Object.assign({}, q.answers);
        if (answers.complexes && !answers.concerns) answers.concerns = answers.complexes;
        const { routine } = RulesEngine.evaluate(answers);
        if (routine) { routine.seed = AppState.routine.seed; routine.generatedAt = AppState.routine.generatedAt; AppState.routine = routine; }
      }
      if (typeof RoutineSaver !== 'undefined') { RoutineSaver.saveProfile(); if (AppState.routine) RoutineSaver.save(); }
      if (typeof showToast === 'function') showToast(msg, 'success', 2600);
    } catch (e) { console.error('[Profil] préférence non enregistrée :', e && e.message); if (typeof showToast === 'function') showToast('Impossible d’enregistrer pour l’instant. Réessaie dans un instant.', 'error', 4000); }
    render();
  }
  function setFlagship(id) {
    if (typeof Flagship === 'undefined' || (id !== 'none' && !Flagship.known(id))) return;
    if (id !== 'none' && Flagship.blockedReason(id, _answers())) return;
    _applyPrefChange(a => { a.flagshipActive = id; }, id === 'none' ? 'C’est noté : pas d’actif phare ✦' : 'Ton actif phare : ' + Flagship.BY_ID[id].fr + ' ✦ Ta routine est mise à jour.');
  }
  function setCernes(level) {
    if (['aucune', 'legeres', 'marquees'].indexOf(level) < 0) return;
    _applyPrefChange(a => {
      a.cernesLevel = level;
      const has = (a.complexes || []).indexOf('cernes') >= 0;
      if (level === 'aucune') { a.complexes = (a.complexes || []).filter(x => x !== 'cernes'); a.concerns = (a.concerns || []).filter(x => x !== 'cernes'); }
      else if (!has) { a.complexes = (a.complexes || []).concat('cernes'); a.concerns = (a.concerns || []).concat('cernes'); }
    }, level === 'aucune' ? 'C’est noté : pas de cernes ✦' : 'Cernes ' + (level === 'legeres' ? 'légères' : 'marquées') + ' ✦ Ta routine est mise à jour.');
  }

  function _cPeau() {
    const a = _answers(), f = _face();
    const stLabel = { normale: 'Normale', grasse: 'Grasse', seche: 'Sèche', mixte: 'Mixte', sensible: 'Sensible' };
    const ageLabel = { 'moins-15': 'Moins de 15 ans', 'moins-20': '15 – 20 ans', '20-25': '20 – 25 ans', '25-30': '25 – 30 ans', '30-40': '30 – 40 ans', '40+': '40 ans et plus' };
    const row = (l, v) => v ? `<div class="pf-row"><span class="pf-row-l">${l}</span><span class="pf-row-v">${v}</span></div>` : '';
    const besoins = (a.complexes || []).join(' · ');
    const prefs = [...(a.labels || []), ...((a.avoidIngredients || []).map(x => 'sans ' + x))].join(' · ');
    const hasData = a.skinType || f?.skinType?.type || a.ageGroup;
    return `<section class="pf-section">
      <h2 class="pf-h2">Ta peau</h2>
      ${hasData ? `
        ${row('Âge', ageLabel[a.ageGroup] || a.ageGroup)}
        ${row('Type de peau', stLabel[a.skinType || f?.skinType?.type] || a.skinType)}
        ${row('Besoins', besoins)}
        ${row('Texture préférée', a.texture)}
        ${row('Budget', a.budget)}
        ${row('Préférences', prefs)}
        ${_flagshipBlock(a)}
        ${typeof DailySkin !== 'undefined' ? DailySkin.profilBlock() : ''}
        ${typeof Cycle !== 'undefined' ? Cycle.profilBlock() : ''}
      ` : `<div class="pf-empty"><p>Fais ton diagnostic pour compléter ton profil.</p><button class="btn btn-dark" onclick="startGlowUp()">Commencer ✦</button></div>`}
    </section>`;
  }

  function _cProduits() {
    const list = (typeof CurrentRoutine !== 'undefined' && CurrentRoutine.list) ? CurrentRoutine.list() : [];
    const ra = AppState.routineAnalysis;
    const prods = list.length ? list : (ra?.products || []);
    if (!prods.length) {
      return `<section class="pf-section"><h2 class="pf-h2">Mes produits utilisés</h2>
        <div class="pf-empty"><p>Ajoute les produits que tu utilises pour un suivi personnalisé.</p>
        <button class="btn btn-dark" onclick="showScreen('routine-analyzer')">Analyser ma routine 🔬</button></div></section>`;
    }
    const img = p => p.photo || (p.id ? (AppState.products.catalog || []).find(x => x.id === p.id)?.imageUrl : null);
    return `<section class="pf-section"><h2 class="pf-h2">Mes produits utilisés</h2>
      <div class="pf-prod-list">${prods.map(p => {
        const src = img(p);
        return `<div class="pf-prod">${src ? `<img src="${src}" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="pf-prod-ph">🧴</div>'}
          <span class="pf-prod-name">${p.brand ? p.brand + ' ' : ''}${p.name}</span></div>`;
      }).join('')}</div></section>`;
  }

  function _cEvolution() {
    const s = (typeof SkinJourney !== 'undefined' && SkinJourney.summary) ? SkinJourney.summary() : null;
    if (s) {
      const g = s._global;
      const minis = _metricDefs().map(m =>
        `<div class="pf-evo-mini">
           <span class="pf-evo-mini-ic" style="color:${m.color}">${m.icon}</span>
           <span class="pf-evo-mini-l">${m.label}</span>
           <strong class="${s[m.key] >= 0 ? 'sj-pos' : 'sj-neg'}">${(s[m.key] >= 0 ? '+' : '') + s[m.key]}%</strong>
         </div>`).join('');
      return `<section class="pf-section">
        <h2 class="pf-h2">Évolution de ta peau</h2>
        <div class="pf-evo-global ${g >= 0 ? 'sj-pos' : 'sj-neg'}">${(g >= 0 ? '+' : '') + g}% <span>depuis J0</span></div>
        <div class="pf-evo-minis">${minis}</div>
        <button class="btn btn-dark pf-cta" onclick="goToSkinJourney()">Voir mon Skin Journey →</button>
      </section>`;
    }
    return `<section class="pf-section"><h2 class="pf-h2">Évolution de ta peau</h2>
      <div class="pf-empty"><span class="pf-empty-ic">📈</span>
        <p>Reprends une photo tous les 4 jours pour suivre les progrès de ta peau. Ta courbe apparaîtra ici ✦</p>
        <button class="btn btn-dark" onclick="goToSkinJourney()">Démarrer mon suivi →</button>
      </div></section>`;
  }

  function _cDupe() {
    return `<section class="pf-section"><h2 class="pf-h2">Mes produits dupe</h2>
      <p class="pf-muted">Les équivalents malins des produits qui te font envie.</p>
      <div class="pf-empty"><span class="pf-empty-ic">✨</span>
        <p>Scanne un produit que tu veux acheter — on te trouve son dupe au meilleur prix.</p>
        <button class="btn btn-dark" onclick="showScreen('dupe-finder')">Trouver un dupe 🔍</button>
      </div></section>`;
  }

  function render() {
    const c = document.getElementById('profilContent');
    if (!c) return;
    c.innerHTML = `
      <div class="pf-header">
        <div class="pf-hello">
          <h1>Bonjour${_name() ? ' ' + _name() : ''} ✨</h1>
          <div class="pf-today"><span>Ta peau aujourd'hui</span><span class="pf-date">${_today()}</span></div>
        </div>
        ${_renderMetrics()}
      </div>
      ${typeof Contest !== 'undefined' ? Contest.html('profil') : ''}
      <div class="pf-body">${_renderContent()}</div>
      ${_renderTabs()}`;
    if (typeof Contest !== 'undefined') Contest.mount();
    // Météo, indice UV et conseils du jour : ici seulement (ils ne sont plus sur l'écran de la routine)
    try { if (typeof DailySkin !== 'undefined' && DailySkin.mount) DailySkin.mount({ profil: true }); } catch (e) { /* le profil s'affiche sans la carte */ }
  }

  return { initScreen, render, setTab, setMoment, revokeAI, setFlagship, setCernes };
})();

if (typeof window !== 'undefined') window.Profil = Profil;
