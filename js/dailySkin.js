/* ============================================================
   dailySkin.js — « Ma ville » + carte « Ma peau aujourd'hui » (météo du jour).
   • Ville : autocomplétion Open-Meteo (gratuit, sans clé). On ne garde QUE le nom de la ville (+ région, pays) : jamais de coordonnées.
   • Météo : Open-Meteo (UV, température, humidité) + Open-Meteo Air Quality (pollution), appelés directement depuis l'appareil
     avec le seul nom de la ville géocodé. Aucune donnée de santé n'est envoyée à ces services.
   • Cache 3 h par ville. Si l'API ne répond pas : la routine s'affiche normalement, sans carte météo.
   • La carte AJOUTE un « ajustement du jour » : la routine de base ne change jamais.
   • Produits : ceux qu'elle possède déjà (« Ma routine actuelle ») d'abord, puis le catalogue.
   Conseils et règles : lib/dailyAdjust.js (fonctions pures, testées).
   ============================================================ */

const DailySkin = (() => {
  'use strict';

  const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
  const FORECAST = 'https://api.open-meteo.com/v1/forecast';
  const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  const CACHE_MS = 3 * 60 * 60 * 1000;     // 3 h
  const KEY_CITY = 'glow_city_v1';         // copie locale (nom de la ville seulement)
  const KEY_WX = 'glow_wx_v1_';            // cache météo par ville
  const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  let _sug = [];          // suggestions affichées
  let _timer = null;
  let _wxMemo = null;     // { key, data } météo déjà lue pendant cette session

  // ─── Ville : lecture / écriture ───────────────────────────────
  function getCity() {
    const a = (typeof AppState !== 'undefined' && AppState.questionnaire && AppState.questionnaire.answers) || {};
    if (a.city && a.city.name) return a.city;
    try { const c = JSON.parse(lsGet(KEY_CITY) || 'null'); if (c && c.name) return c; } catch (e) {}
    return null;
  }
  function _label(c) { return c ? [c.name, c.admin && c.admin !== c.name ? c.admin : '', c.country || ''].filter(Boolean).join(', ') : ''; }

  function setCity(c) {
    const clean = c ? { name: String(c.name).slice(0, 80), admin: String(c.admin || '').slice(0, 80), country: String(c.country || '').slice(0, 60), cc: String(c.cc || '').slice(0, 2).toUpperCase() } : null;
    if (typeof AppState !== 'undefined') {
      if (!AppState.questionnaire) AppState.questionnaire = { answers: {}, completed: false, currentQ: 0, photoPreFill: {} };
      if (!AppState.questionnaire.answers) AppState.questionnaire.answers = {};
      if (clean) AppState.questionnaire.answers.city = clean; else delete AppState.questionnaire.answers.city;
    }
    if (clean) lsSet(KEY_CITY, JSON.stringify(clean)); else { try { localStorage.removeItem(KEY_CITY); } catch (e) {} }
    try { if (typeof RoutineSaver !== 'undefined' && RoutineSaver.saveProfile) RoutineSaver.saveProfile(); } catch (e) {}
  }

  // ─── Autocomplétion ───────────────────────────────────────────
  function cityFieldHtml(id, withSkip) {
    const c = getCity();
    return `<div class="ds-city" id="${id}">
      <input type="text" class="q-textarea ds-city-input" id="${id}Input" autocomplete="off" maxlength="60" inputmode="text"
             placeholder="Ex : Lyon" value="${esc(c ? _label(c) : '')}" aria-label="Ma ville"
             oninput="DailySkin.onInput(this, '${id}')">
      <div class="ds-city-sug" id="${id}Sug" role="listbox"></div>
      <p class="ds-city-hint">On garde uniquement le nom de ta ville, jamais ta position précise.</p>
      ${c ? `<button type="button" class="ds-city-clear" onclick="DailySkin.clear('${id}')">Retirer ma ville</button>` : ''}
      ${withSkip ? '<span class="q-textarea-skip" onclick="Questionnaire.next()">Passer →</span>' : ''}
    </div>`;
  }

  function onInput(el, id) {
    clearTimeout(_timer);
    const q = (el.value || '').trim();
    const box = document.getElementById(id + 'Sug');
    if (q.length < 2) { _sug = []; if (box) box.innerHTML = ''; return; }
    _timer = setTimeout(async () => {
      try {
        const r = await fetch(GEO + '?name=' + encodeURIComponent(q) + '&count=6&language=fr&format=json', { signal: AbortSignal.timeout(6000) });
        const j = await r.json();
        _sug = (j.results || []).map(x => ({ name: x.name, admin: x.admin1 || '', country: x.country || '', cc: x.country_code || '' }));
      } catch (e) { _sug = []; }
      if (box) box.innerHTML = _sug.map((c, i) => `<button type="button" class="ds-city-opt" role="option" onclick="DailySkin.pick(${i}, '${id}')">${esc(_label(c))}</button>`).join('');
    }, 250);
  }
  function pick(i, id) {
    const c = _sug[i]; if (!c) return;
    setCity(c); _sug = [];
    const input = document.getElementById(id + 'Input'); if (input) input.value = _label(c);
    const box = document.getElementById(id + 'Sug'); if (box) box.innerHTML = '';
    if (typeof showToast === 'function') showToast('Ville enregistrée : ' + c.name, 'success', 2200);
    _refreshProfilBlock(id);
  }
  function clear(id) { setCity(null); _refreshProfilBlock(id); const el = document.getElementById(id + 'Input'); if (el) el.value = ''; }
  function _refreshProfilBlock(id) { if (id === 'dsProfilCity') { const b = document.getElementById('dsProfilCityWrap'); if (b) b.innerHTML = profilBlockInner(); } }

  // « Mon profil » : bloc modifiable à tout moment
  function profilBlockInner() { return cityFieldHtml('dsProfilCity', false); }
  function profilBlock() {
    return `<div class="pf-row pf-row--stack"><span class="pf-row-l">Ma ville</span><div id="dsProfilCityWrap" style="width:100%">${profilBlockInner()}</div></div>`;
  }

  // ─── Météo (cache 3 h par ville) ──────────────────────────────
  async function _geocode(c) {
    const url = GEO + '?name=' + encodeURIComponent(c.name) + '&count=10&language=fr&format=json' + (c.cc ? '&countryCode=' + encodeURIComponent(c.cc) : '');
    const j = await (await fetch(url, { signal: AbortSignal.timeout(6000) })).json();
    const list = j.results || [];
    const hit = list.find(x => (!c.admin || x.admin1 === c.admin)) || list[0];
    return hit ? { lat: hit.latitude, lon: hit.longitude } : null;
  }

  async function getWeather(c) {
    c = c || getCity(); if (!c) return null;
    const key = KEY_WX + slug(_label(c));
    if (_wxMemo && _wxMemo.key === key && Date.now() - _wxMemo.t < CACHE_MS) return _wxMemo.data;
    try {
      const cached = JSON.parse(lsGet(key) || 'null');
      if (cached && Date.now() - cached.t < CACHE_MS) { _wxMemo = { key, t: cached.t, data: cached.data }; return cached.data; }
    } catch (e) {}
    try {
      const pos = await _geocode(c);
      if (!pos) return null;
      const q = 'latitude=' + pos.lat + '&longitude=' + pos.lon;
      const [f, a] = await Promise.all([
        fetch(FORECAST + '?' + q + '&current=temperature_2m,relative_humidity_2m&daily=uv_index_max&timezone=auto&forecast_days=1', { signal: AbortSignal.timeout(7000) }).then(r => r.json()).catch(() => null),
        fetch(AIR + '?' + q + '&current=european_aqi&timezone=auto', { signal: AbortSignal.timeout(7000) }).then(r => r.json()).catch(() => null)
      ]);
      const data = {
        temp: f && f.current ? f.current.temperature_2m : null,
        humidity: f && f.current ? f.current.relative_humidity_2m : null,
        uv: f && f.daily && f.daily.uv_index_max ? f.daily.uv_index_max[0] : null,
        aqi: a && a.current ? a.current.european_aqi : null
      };
      if (data.temp == null && data.uv == null && data.humidity == null && data.aqi == null) return null;
      const t = Date.now();
      _wxMemo = { key, t, data }; lsSet(key, JSON.stringify({ t, data }));
      return data;
    } catch (e) { return null; }   // API indisponible : la routine s'affiche sans carte météo
  }

  // ─── Produits : ceux qu'elle possède d'abord, puis le catalogue ───
  const _cat = () => (typeof AppState !== 'undefined' && AppState.products && AppState.products.catalog) || [];
  const _has = (p, key) => { try { return RoutineRenderer.productHasActive(p, key); } catch (e) { return false; } };
  const _spfOf = p => Number(p.spfValue) || parseInt((/SPF\s*(\d{2})/i.exec(p.name || '') || [])[1], 10) || 0;
  const _short = p => (p.brand && !String(p.name).toLowerCase().startsWith(String(p.brand).toLowerCase()) ? p.brand + ' ' : '') + p.name;

  function _owned() {
    try {
      return (CurrentRoutine.list() || []).map(e => (e.id ? _cat().find(p => p.id === e.id) : null)).filter(Boolean);
    } catch (e) { return []; }
  }
  function _matches(p, key) {
    if (key === 'spf') return (p.category === 'spf' || p.category === 'sunscreen') && _spfOf(p) >= 50;
    return _has(p, key);
  }
  function suggestProduct(key) {
    if (!key) return null;
    const mine = _owned().find(p => _matches(p, key));
    if (mine) return { owned: true, product: mine };
    if (key === 'spf') return null;                                  // l'étape SPF de la routine s'en charge
    const a = (AppState.questionnaire && AppState.questionnaire.answers) || {};
    const wantCats = key === 'ceramide' ? ['moisturizer'] : ['serum', 'treatment'];
    let pool = _cat().filter(p => p.active !== false && !p.discontinued && p.routineEligible !== false && wantCats.indexOf(p.category) >= 0 && _matches(p, key) && p.price > 0);
    try { if (typeof AgeGuard !== 'undefined') pool = AgeGuard.filter(pool, AgeGuard.age(a)); } catch (e) {}
    const low = a.budget === 'low' || a.budget === 'petits-prix';
    if (low) { const cheap = pool.filter(p => p.price <= 25); if (cheap.length) pool = cheap; }
    pool.sort((x, y) => ((y.rating || 0) - (x.rating || 0)) || (x.price - y.price));
    return pool[0] ? { owned: false, product: pool[0] } : null;
  }

  // ─── Actifs clés présents dans la routine affichée (matin / soir) ───
  const KEYS_CHECK = ['retinoid', 'vitaminec', 'niacinamide', 'ceramide', 'hyaluronic'];
  function _sectionKeys(section) {
    const keys = new Set();
    (RoutineRenderer.resolveSection(section) || []).forEach(r => {
      if (r.removed) return;
      let p = r.product;
      if (!p && r.kept && r.kept.id) p = _cat().find(x => x.id === r.kept.id) || null;
      if (r.step && r.step.step === 'spf') keys.add('spf');
      if (!p) return;
      if (p.category === 'spf' || p.category === 'sunscreen' || p.includesSPF || _spfOf(p) >= 15) keys.add('spf');
      KEYS_CHECK.forEach(k => { if (_has(p, k)) keys.add(k); });
    });
    return [...keys];
  }
  function _profileFlags() {
    const a = (AppState.questionnaire && AppState.questionnaire.answers) || {};
    const age = (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null;
    const pregnant = Array.isArray(a.labels) && a.labels.includes('grossesse');
    let retinoidOk = !pregnant;
    try { if (retinoidOk && typeof AgeGuard !== 'undefined' && AgeGuard.isRestricted) { const rr = AgeGuard.isRestricted({ name: 'rétinol', ingredientTags: ['retinol'] }, age); if (rr && rr.restricted) retinoidOk = false; } } catch (e) {}
    if (age != null && age < 18) retinoidOk = false;
    const concerns = [].concat(a.concerns || [], a.complexes || []);
    const sensitive = a.skinType === 'sensible' || (typeof a.sensitivity === 'number' && a.sensitivity >= 6) || concerns.includes('rougeurs');
    return { retinoidOk, sensitive, wantsWrinkles: concerns.includes('rides') || a.objectives === 'anti-age' };
  }
  // Conseil lié au cycle (si le suivi est activé) : calculé sur l'appareil, seule la PHASE sert (jamais une date)
  function _cycleCtx() {
    try {
      if (typeof Cycle === 'undefined' || !Cycle.isActive()) return { label: '', advice: [] };
      const fl = _profileFlags();
      return { label: Cycle.phaseLabel(), advice: Cycle.advice({ retinoidOk: fl.retinoidOk && !fl.sensitive }) };
    } catch (e) { return { label: '', advice: [] }; }
  }

  function _gapAdvice() {
    try {
      if (typeof RoutineRenderer === 'undefined' || !RoutineRenderer.resolveSection) return [];
      if (!AppState.routine || !AppState.routine.ruleApplied) return [];          // pas de routine : rien à compléter
      const a = (AppState.questionnaire && AppState.questionnaire.answers) || {};
      const low = RoutineRenderer.isLowBudget && RoutineRenderer.isLowBudget();
      // Petit budget : le soir est volontairement réduit (nettoyant + crème du matin) : pas de suggestion de produit en plus
      const sec = s => ((RoutineRenderer.resolveSection(s) || []).length ? _sectionKeys(s) : null);    // moment sans étape : pas de suggestion
      const presence = { matin: sec('matin'), soir: low ? null : sec('soir') };
      const age = (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null;
      const pregnant = Array.isArray(a.labels) && a.labels.includes('grossesse');
      let retinoidOk = !pregnant;
      try { if (retinoidOk && typeof AgeGuard !== 'undefined' && AgeGuard.isRestricted) { const rr = AgeGuard.isRestricted({ name: 'rétinol', ingredientTags: ['retinol'] }, age); if (rr && rr.restricted) retinoidOk = false; } } catch (e) {}
      if (age != null && age < 18) retinoidOk = false;
      const concerns = [].concat(a.concerns || [], a.complexes || []);
      const sensitive = a.skinType === 'sensible' || (typeof a.sensitivity === 'number' && a.sensitivity >= 6) || concerns.includes('rougeurs');
      return window.DailyAdjust.gapAdvice(presence, { retinoidOk, sensitive, wantsWrinkles: concerns.includes('rides') || a.objectives === 'anti-age' });
    } catch (e) { return []; }
  }

  // ─── Carte « Ma peau aujourd'hui » ────────────────────────────
  function placeholder() { return '<div id="dailySkinCard"></div>'; }

  function _cardHtml(city, weather, cyc) {
    const DA = window.DailyAdjust; if (!DA) return '';
    cyc = cyc || { label: '', advice: [] };
    const advice = DA.pick((weather ? DA.weatherAdvice(weather) : []).concat(cyc.advice, _gapAdvice()), 2);
    const line = DA.summaryLine(city ? city.name : '', weather || {}, cyc.label);
    const items = advice.map(a => {
      const s = suggestProduct(a.active);
      const prod = s ? `<p class="ds-prod">${s.owned ? '✓ Dans ta routine : ' : 'Notre sélection : '}<a href="#" onclick="event.preventDefault();ProductCatalog.openProductModal('${esc(s.product.id)}')">${esc(_short(s.product))}</a>${!s.owned && s.product.price ? ' · ' + String(s.product.price.toFixed(2)).replace('.', ',') + ' €' : ''}</p>` : '';
      return `<li class="ds-advice"><p class="ds-advice-t">${esc(a.text)}</p><p class="ds-advice-why">${esc(a.why)}</p>${prod}</li>`;
    }).join('');
    return `<section class="ds-card" data-no-track aria-label="Ma peau aujourd’hui">
      <h2 class="ds-card-h">Ma peau aujourd’hui</h2>
      <p class="ds-card-line">${esc(line)}</p>
      ${_factsHtml(weather)}
      ${items ? `<ul class="ds-advices">${items}</ul>` : '<p class="ds-card-ok">Rien de particulier aujourd’hui : ta routine est parfaite telle quelle ✦</p>'}
    </section>`;
  }
  // Les chiffres du jour, en clair : température, humidité, indice UV, qualité de l'air (seulement ceux que la météo a renvoyés)
  function _factsHtml(weather) {
    const DA = window.DailyAdjust, w = (DA && weather) ? DA.normalizeWeather(weather) : null; if (!w) return '';
    const f = [];
    if (w.temp !== null) f.push(['Température', Math.round(w.temp) + ' °C']);
    if (w.humidity !== null) f.push(['Humidité', Math.round(w.humidity) + ' %']);
    if (w.uv !== null) f.push(['Indice UV', String(Math.round(w.uv))]);
    if (w.aqi !== null && DA.pollutionLevel) { const p = DA.pollutionLevel(w.aqi); if (p) f.push(['Qualité de l’air', p === 'élevée' ? 'pollution élevée' : p]); }
    return f.length ? `<dl class="ds-facts">${f.filter(x => x[1]).map(x => `<div class="ds-fact"><dt>${esc(x[0])}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl>` : '';
  }
  function _inviteHtml(inProfil) {
    return `<section class="ds-card ds-card--invite"><p class="ds-card-line">📍 Ajoute ta ville pour des conseils selon la météo du jour.</p>
      <button type="button" class="btn btn-outline ds-invite-btn" onclick="${inProfil ? "Profil.setTab('peau')" : "showScreen('profil')"}">Ajouter ma ville</button></section>`;
  }

  // Appelée à la fin de l'affichage de la routine : remplit le conteneur (sans bloquer la routine)
  async function mount(opts) {
    const box = document.getElementById('dailySkinCard'); if (!box) return;
    const city = getCity(), cyc = _cycleCtx();
    // Ni ville ni suivi du cycle : simple invitation (facultative). Sinon la carte : météo si la ville répond, cycle si activé.
    if (!city && !cyc.label && !cyc.advice.length) { box.innerHTML = _inviteHtml(!!(opts && opts.profil)); return; }
    const w = city ? await getWeather(city) : null;
    const again = document.getElementById('dailySkinCard'); if (!again) return;
    again.innerHTML = (w || cyc.label || cyc.advice.length) ? _cardHtml(city, w, cyc) : '';
  }

  return { getCity, setCity, cityFieldHtml, onInput, pick, clear, profilBlock, getWeather, suggestProduct, placeholder, mount, profileFlags: _profileFlags };
})();

if (typeof window !== 'undefined') window.DailySkin = DailySkin;
