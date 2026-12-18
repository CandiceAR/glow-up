/* ============================================================
   routineAnalyzer.js — « Analyser ma routine actuelle »
   Produits + photo + mini-quiz → analyse experte IA :
   verdict par produit, cohérence globale, routine optimisée, score /100.
   Aperçu gratuit (score + 3 actions) · détail Premium.
   ============================================================ */

const RoutineAnalyzer = (() => {

  let S = { view: 'intro', products: [], quiz: { objectives: [], skinDesc: [], bother: [], duration: '', notes: '' },
            faceSummary: null, photo: null, result: null, busy: false };

  // ─── Mini-questionnaire (4 questions) ─────────────────────────
  const QUIZ = [
    { key: 'objectives', label: 'Quel est ton objectif principal ?', max: 3, multi: true, options: [
      ['acne', 'Acné / imperfections'], ['rides', 'Rides'], ['ridules', 'Ridules'], ['taches', 'Taches pigmentaires'],
      ['rougeurs', 'Rougeurs'], ['hydratation', 'Hydratation'], ['eclat', 'Éclat'], ['pores', 'Pores visibles'],
      ['sebum', 'Excès de sébum'], ['sensibilite', 'Sensibilité'] ] },
    { key: 'skinDesc', label: 'Comment décrirais-tu ta peau ?', max: 3, multi: true, options: [
      ['seche', 'Sèche'], ['mixte', 'Mixte'], ['grasse', 'Grasse'], ['normale', 'Normale'], ['deshydratee', 'Déshydratée'],
      ['sensible', 'Sensible'], ['reactive', 'Réactive'], ['mature', 'Mature'], ['jenesaispas', 'Je ne sais pas'] ] },
    { key: 'bother', label: 'Qu\'est-ce qui te dérange le plus aujourd\'hui ?', max: 3, multi: true, options: [
      ['boutons', 'Boutons'], ['points_noirs', 'Points noirs'], ['rougeurs', 'Rougeurs'], ['tiraillements', 'Tiraillements'],
      ['brillance', 'Brillance'], ['rides', 'Rides'], ['taches', 'Taches'], ['manque_eclat', 'Manque d\'éclat'],
      ['texture', 'Texture irrégulière'], ['pores', 'Pores visibles'] ] },
    { key: 'duration', label: 'Depuis combien de temps utilises-tu cette routine ?', max: 1, multi: false, options: [
      ['commence', 'Je viens de commencer'], ['moins1mois', 'Moins d\'un mois'], ['1a3mois', '1 à 3 mois'],
      ['plus3mois', 'Plus de 3 mois'], ['plus6mois', 'Plus de 6 mois'], ['plus1an', 'Plus d\'un an'] ] }
  ];

  function _isPremium() { return typeof Subscription !== 'undefined' && Subscription.getPlan && Subscription.getPlan() !== 'free'; }
  function _catProd(p) { return p.id ? (AppState.products.catalog || []).find(x => x.id === p.id) : null; }
  function _mkKey() { return 'ra_' + Math.random().toString(36).slice(2, 9); }

  // ─── Cycle de vie ─────────────────────────────────────────────
  function initScreen() {
    S = { view: 'intro', moment: null, products: [], quiz: { objectives: [], skinDesc: [], bother: [], duration: '', notes: '' },
          faceSummary: null, photo: null, result: null, busy: false };
    render();
    _loadAnalysisFromCloud();   // recharge la dernière analyse (autre appareil) → affiche "Revoir"
  }

  function start(moment) { S.moment = moment; S.view = 'products'; render(); }
  function _momentLabel() { return S.moment === 'soir' ? 'du soir 🌙' : S.moment === 'matin' ? 'du matin ☀️' : ''; }

  function render() {
    const c = document.getElementById('routineAnalyzerContent');
    if (!c) return;
    let html = '';
    switch (S.view) {
      case 'intro':     html = _vIntro(); break;
      case 'products':  html = _vProducts(); break;
      case 'photo':     html = _vPhoto(); break;
      case 'quiz':      html = _vQuiz(); break;
      case 'analyzing': html = _vLoading(); break;
      case 'results':   html = _vResults(); break;
      default:          html = _vIntro();
    }
    c.innerHTML = html;
    if (S.view === 'analyzing') _startLoadingAnim(); else _stopLoadingAnim();
  }

  function _vIntro() {
    return `
      <div class="ra-intro">
        <span class="ra-hero-emoji">🔬</span>
        <h1>Analyser ma routine</h1>
        <p>Ajoute les produits que tu utilises, prends une photo (optionnel) et réponds à 4 questions. Glow Up analyse toute ta routine comme un vrai expert : ce qui te va, ce qu'il faut changer, et ta note sur 100.</p>
        <div class="ra-steps-preview">
          <div class="ra-step-prev"><span>1</span> Ta routine</div>
          <div class="ra-step-prev"><span>2</span> Photo + 4 questions</div>
          <div class="ra-step-prev"><span>3</span> Ton analyse</div>
        </div>
        <p class="ra-moment-q">Quelle routine veux-tu analyser&nbsp;?</p>
        <div class="ra-moment-choice">
          <button class="btn btn-dark ra-btn-main" onclick="RoutineAnalyzer.start('matin')">☀️ Ma routine du matin</button>
          <button class="btn btn-dark ra-btn-main" onclick="RoutineAnalyzer.start('soir')">🌙 Ma routine du soir</button>
        </div>
        ${_savedAnalysis() ? `<button class="btn btn-ghost ra-btn-alt" onclick="RoutineAnalyzer.reconsult()">📄 Revoir ma dernière analyse</button>` : ''}
      </div>`;
  }

  // ─── Étape 1 : produits ───────────────────────────────────────
  function _vProducts() {
    return `
      <div class="ra-products">
        <div class="ra-head"><span class="ra-step-badge">Étape 1/3 · Routine ${_momentLabel()}</span><h2>Ta routine ${_momentLabel()}</h2>
          <p>Ajoute les produits que tu utilises ${S.moment === 'soir' ? 'le soir' : 'le matin'} : nettoyant, sérum, crème, contour des yeux${S.moment === 'matin' ? ', SPF' : ''}, traitements…</p></div>

        <button type="button" class="btn btn-dark ra-photo-add" onclick="RoutineAnalyzer.pickProductPhoto()">📷 Ajouter un produit en photo</button>
        <div id="raProdIdMsg" class="ra-prodid-msg"></div>
        <div class="ra-or"><span>ou</span></div>

        <div class="ra-search-wrap">
          <input type="text" id="raSearch" class="ra-input" autocomplete="off"
                 placeholder="🔍 Rechercher un produit (ex : CeraVe, Effaclar…)" oninput="RoutineAnalyzer.search(this.value)">
          <div id="raSearchResults" class="ra-search-results"></div>
        </div>
        <div id="raManualZone" class="ra-manual-zone"></div>
        <button type="button" class="ra-manual-toggle" onclick="RoutineAnalyzer.toggleManual()">⌨️ Saisir à la main (marque, nom, type)</button>
        <div id="raList" class="ra-list">${_renderList()}</div>
        <div class="ra-nav">
          <button class="btn btn-ghost" onclick="RoutineAnalyzer.go('intro')">← Retour</button>
          <button class="btn btn-dark" onclick="RoutineAnalyzer.toStep2()">Continuer →</button>
        </div>
        <input type="file" id="raProdPhoto" accept="image/*" style="display:none" onchange="RoutineAnalyzer.onProductPhoto(this)">
        <input type="file" id="raInciPhoto" accept="image/*" style="display:none" onchange="RoutineAnalyzer.onInciPhoto(this)">
      </div>`;
  }

  // Image d'un produit : photo prise par l'utilisatrice (prioritaire) sinon image catalogue
  function _prodImg(e) {
    if (e.photo) return e.photo;
    if (e.id) { const p = (AppState.products.catalog || []).find(x => x.id === e.id); if (p?.imageUrl) return p.imageUrl; }
    return null;
  }

  function _renderList() {
    if (!S.products.length) return '<p class="ra-empty">Aucun produit pour l\'instant.</p>';
    return S.products.map(e => {
      const img = _prodImg(e);
      return `
      <div class="ra-item">
        ${img ? `<img src="${img}" class="ra-item-img" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="ra-item-img ra-item-noimg">🧴</div>'}
        <div class="ra-item-main">
          <span class="ra-item-cat">${_catLabel(e.category)}</span>
          <span class="ra-item-name">${(e.brand && String(e.name || '').toLowerCase().indexOf(String(e.brand).toLowerCase()) !== 0) ? e.brand + ' ' : ''}${e.name}</span>
          ${_compoLine(e)}
        </div>
        <button type="button" class="ra-remove" onclick="RoutineAnalyzer.removeProduct('${e._key}')">×</button>
      </div>`;
    }).join('');
  }

  function _catLabel(c) { return (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.catLabel(c) : c; }

  // ─── Composition de chaque produit ajouté : trouvée TOUTE SEULE, par trois filets dans l'ordre ───
  //  1) la fiche du catalogue (liste d'ingrédients vérifiée) ; 2) la recherche automatique (/api/inci, mode « scan » : bases ouvertes puis web vérifié,
  //  gardée en mémoire côté serveur) ; 3) la photo de la liste d'ingrédients au dos du produit (/api/inci, mode « photo »). Jamais rien de deviné à partir du nom.
  //  e.compo = { state: 'loading' | 'ok' | 'none', list: [...], via: 'catalogue' | 'web' | 'photo', reason }
  const _VIA = { catalogue: 'fiche vérifiée par Glow Up', web: 'composition trouvée en ligne', photo: 'lue sur ta photo' };
  async function _raPost(path, payload, timeoutMs) {
    const controller = new AbortController(), tid = setTimeout(() => controller.abort(), timeoutMs || 30000);
    try {
      const u = (typeof firebase !== 'undefined') && firebase.auth && firebase.auth().currentUser;
      const idToken = u ? await u.getIdToken() : null;
      if (!idToken) return { status: 401, ok: false, data: null };
      const resp = await fetch(apiUrl(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, payload, { idToken })), signal: controller.signal });
      return { status: resp.status, ok: resp.ok, data: await resp.json().catch(() => null) };
    } catch (e) { return { status: 0, ok: false, data: null }; }
    finally { clearTimeout(tid); }
  }
  function _catalogInci(e) {
    const c = _catalogFor(e);
    if (!c || typeof MissingActive === 'undefined' || !MissingActive.hasInci(c)) return null;
    return (Array.isArray(c.inciNormalized) && c.inciNormalized.length >= 5) ? c.inciNormalized : String(c.inciRaw || '').split(',').map(s => s.trim()).filter(Boolean);
  }
  function _resolveCompo(e) {
    if (!e) return Promise.resolve();
    const own = _catalogInci(e);
    if (own) { e.compo = { state: 'ok', list: own, via: 'catalogue' }; return Promise.resolve(); }
    e.compo = { state: 'loading' };
    e._compoP = (async () => {
      const r = await _raPost('/api/inci', { mode: 'scan', brand: e.brand || '', name: e.name || '' }, 45000);
      const d = r.ok && r.data;
      if (d && d.found && Array.isArray(d.inciList) && d.inciList.length >= 8) e.compo = { state: 'ok', list: d.inciList.slice(0, 80), via: 'web' };
      else e.compo = { state: 'none', reason: r.status === 401 ? 'login' : (r.status === 429 ? 'limit' : 'notfound') };
      if (S.products.indexOf(e) >= 0 && S.view === 'products') _refreshList();
    })();
    return e._compoP;
  }
  // La fiche servant à lire les actifs : celle du catalogue si elle a sa liste, sinon le produit avec la composition trouvée
  function _productFor(e) {
    if (!e) return null;
    const c = _catalogFor(e);
    if (c && typeof MissingActive !== 'undefined' && MissingActive.hasInci(c)) return c;
    if (e.compo && e.compo.state === 'ok' && Array.isArray(e.compo.list))
      return Object.assign({}, c || {}, { id: (c && c.id) || e.id || e._key, brand: e.brand || (c && c.brand) || '', name: e.name || (c && c.name) || '', category: e.category || (c && c.category) || 'other',
        inciNormalized: e.compo.list.map(x => String(x).toLowerCase()), inciRaw: e.compo.list.join(', ') });
    return c || { id: e.id || e._key, brand: e.brand || '', name: e.name || '', category: e.category || 'other' };
  }
  function _compoLine(e) {
    const k = e.compo; if (!k || typeof MissingActive === 'undefined') return '';
    if (k.state === 'loading') return '<span class="ra-compo ra-compo--load"><span class="ra-mini-spin"></span> Glow Up lit sa composition…</span>';
    if (k.state === 'ok') {
      const p = _productFor(e), acts = MissingActive.activesOf(p).slice(0, 5);
      return `<span class="ra-compo ra-compo--ok"><strong>${MissingActive.inciCount(p)} ingrédients lus</strong> · ${_VIA[k.via] || ''}</span>
          ${acts.length ? `<span class="ra-compo-chips">${acts.map(a => `<span class="ra-compo-chip">✓ ${_esc(a.label)}</span>`).join('')}</span>` : ''}`;
    }
    if (k.reason === 'login') return `<span class="ra-compo ra-compo--none">Connecte-toi pour que Glow Up lise sa composition.</span>
          <button type="button" class="ra-compo-btn" onclick="RoutineAnalyzer.loginForCompo()">Me connecter</button>`;
    return `<span class="ra-compo ra-compo--none">Composition pas encore connue : retourne ton produit.</span>
          <button type="button" class="ra-compo-btn" onclick="RoutineAnalyzer.pickInciPhoto('${e._key}')">📷 Photographier la liste d’ingrédients</button>`;
  }
  function loginForCompo() {
    if (typeof openAuthModal === 'function') openAuthModal('login', () => { S.products.forEach(e => { if (e.compo && e.compo.state === 'none') _resolveCompo(e); }); _refreshList(); });
  }
  // 3e filet : la liste d'ingrédients photographiée au dos du produit (recopiée mot pour mot par le serveur ; illisible = rien)
  function pickInciPhoto(key) { S._inciKey = key; document.getElementById('raInciPhoto')?.click(); }
  function onInciPhoto(input) {
    const file = input.files?.[0]; input.value = '';
    const e = S.products.find(x => x._key === S._inciKey);
    if (!file || !e) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) { showToast('Photo non envoyée', 'info', 3000); return; }
      const photo = await _compress(ev.target.result);
      const before = e.compo;
      e.compo = { state: 'loading' }; _refreshList();
      const r = await _raPost('/api/inci', { mode: 'photo', from: 'routine', photo }, 40000);
      const d = r.ok && r.data;
      if (d && d.found && Array.isArray(d.inciList) && d.inciList.length >= 5) {
        e.compo = { state: 'ok', list: d.inciList.slice(0, 80), via: 'photo' };
        showToast('✓ Composition lue', 'success', 2200);
      } else {
        e.compo = (r.status === 401) ? { state: 'none', reason: 'login' } : (before && before.state === 'none' ? before : { state: 'none', reason: 'notfound' });
        showToast(r.status === 401 ? 'Connecte-toi pour lire la composition' : 'Liste illisible : reprends la photo de plus près, bien nette', 'warning', 4000);
      }
      _refreshList();
    };
    reader.readAsDataURL(file);
  }

  function search(q) {
    const box = document.getElementById('raSearchResults');
    if (!box) return;
    const res = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.searchCatalog(q) : [];
    if (!q || q.trim().length < 2) { box.innerHTML = ''; return; }
    if (!res.length) { box.innerHTML = '<div class="ra-noresult">Aucun résultat — ajoute-le à la main 👇</div>'; return; }
    box.innerHTML = res.map(p => `
      <div class="ra-result" onclick="RoutineAnalyzer.addFromCatalog('${p.id}')">
        <span class="ra-result-brand">${p.brand || ''}</span>
        <span class="ra-result-name">${ProductName.withoutBrand(p.brand, p.name)}</span>
        <span class="ra-result-add">+ Ajouter</span>
      </div>`).join('');
  }

  function addFromCatalog(id) {
    const p = (AppState.products.catalog || []).find(x => x.id === id);
    if (!p || S.products.some(e => e.id === id)) return;
    const _e = { _key: _mkKey(), id: p.id, brand: p.brand || '', name: p.name || '', category: p.category || 'other', fromCatalog: true };
    S.products.push(_e); _resolveCompo(_e);
    const inp = document.getElementById('raSearch'); if (inp) inp.value = '';
    const box = document.getElementById('raSearchResults'); if (box) box.innerHTML = '';
    _refreshList();
  }

  function toggleManual() {
    const zone = document.getElementById('raManualZone');
    if (!zone) return;
    if (zone.dataset.open === '1') { zone.dataset.open = '0'; zone.innerHTML = ''; return; }
    zone.dataset.open = '1';
    const cats = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.CATEGORIES : [{ value: 'other', label: 'Autre' }];
    const opts = cats.map(c => `<option value="${c.value}">${c.label}</option>`).join('');
    zone.innerHTML = `
      <div class="ra-manual-form">
        <input type="text" id="raBrand" class="ra-input" placeholder="Marque (ex : CeraVe)">
        <input type="text" id="raName"  class="ra-input" placeholder="Nom du produit *">
        <select id="raCat" class="ra-input">${opts}</select>
        <button type="button" class="btn btn-dark" onclick="RoutineAnalyzer.addManual()">Ajouter</button>
      </div>`;
  }

  function addManual() {
    const brand = document.getElementById('raBrand')?.value?.trim() || '';
    const name  = document.getElementById('raName')?.value?.trim() || '';
    const cat   = document.getElementById('raCat')?.value || 'other';
    if (!name) { showToast('Indique au moins le nom du produit', 'warning'); return; }
    const _e = { _key: _mkKey(), id: null, brand, name, category: cat, fromCatalog: false };
    S.products.push(_e); _resolveCompo(_e);
    const zone = document.getElementById('raManualZone'); if (zone) { zone.dataset.open = '0'; zone.innerHTML = ''; }
    showToast('Produit ajouté ✦', 'success', 1500);
    _refreshList();
  }

  function removeProduct(key) { S.products = S.products.filter(e => e._key !== key); _refreshList(); }
  function _refreshList() { const el = document.getElementById('raList'); if (el) el.innerHTML = _renderList(); }

  // ─── Ajout d'un produit par PHOTO (identification IA) ─────────
  function pickProductPhoto() { document.getElementById('raProdPhoto')?.click(); }

  function _compress(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1100 / Math.max(img.naturalWidth, img.naturalHeight), 1);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * scale);
        cv.height = Math.round(img.naturalHeight * scale);
        const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // Petite vignette (~220px) légère, conservée pour l'afficher dans la routine
  function _thumb(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(220 / Math.max(img.naturalWidth, img.naturalHeight), 1);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * scale);
        cv.height = Math.round(img.naturalHeight * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function _openManualPrefill(d) {
    const zone = document.getElementById('raManualZone');
    if (zone && zone.dataset.open !== '1') toggleManual();
    setTimeout(() => {
      const b = document.getElementById('raBrand'); if (b) b.value = d.brand || '';
      const n = document.getElementById('raName');  if (n) n.value = d.name || '';
      const c = document.getElementById('raCat');   if (c && d.category) c.value = d.category;
    }, 0);
  }

  function onProductPhoto(input) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const msg = document.getElementById('raProdIdMsg');
    if (msg) msg.innerHTML = '<div class="ra-prodid-loading"><span class="ra-mini-spin"></span> 🔍 Identification du produit…</div>';
    const reader = new FileReader();
    reader.onload = async (e) => {
      const photo = await _compress(e.target.result);
      const thumb = await _thumb(e.target.result);   // petite vignette conservée pour la routine
      if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) {
        if (msg) msg.innerHTML = '';
        showToast('Photo non envoyée — ajoute le produit à la main', 'info', 3500);
        _openManualPrefill({});
        return;
      }
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 25000);
        const resp = await fetch(apiUrl('/api/identifyProduct'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photo }), signal: controller.signal
        });
        clearTimeout(tid);
        const data = await resp.json().catch(() => null);
        if (msg) msg.innerHTML = '';
        if (!resp.ok || !data || (!data.brand && !data.name)) {
          showToast('Produit non reconnu — ajoute-le à la main', 'info', 3000);
          _openManualPrefill(data || {});
          return;
        }
        // Corriger la catégorie à partir du nom (l'IA se trompe parfois : sérum ↔ crème…)
        const cat = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.inferCategory(data.name, data.category) : (data.category || 'other');
        const _e = { _key: _mkKey(), id: null, brand: data.brand || '', name: data.name || '', category: cat, fromCatalog: false, photo: thumb };
        S.products.push(_e); _resolveCompo(_e);
        showToast(`✓ ${ProductName.display(data.brand, data.name)} ajouté`, 'success', 2600);
        _refreshList();
      } catch (err) {
        if (msg) msg.innerHTML = '';
        showToast('Identification impossible — ajoute-le à la main', 'error');
        _openManualPrefill({});
      }
    };
    reader.readAsDataURL(file);
  }

  function toStep2() {
    if (!S.products.length) { showToast('Ajoute au moins un produit', 'warning'); return; }
    S.view = 'photo'; render();
  }

  // Analyse visage déjà disponible (création de routine / précédemment)
  function _existingFace() {
    return AppState?.face?.skinAnalysis
      || ((typeof RoutineSaver !== 'undefined' && RoutineSaver.load) ? RoutineSaver.load()?.skinAnalysis : null);
  }

  // Réutiliser l'analyse visage existante → on saute directement au quiz
  function reuseFace() {
    const ex = _existingFace();
    if (!ex) { S.view = 'photo'; render(); return; }
    S.faceAnalysis = ex;
    S.faceSummary = {
      skinType:  ex.skinType?.type || null,
      undertone: ex.undertone?.type || null,
      cernes:    ex.cernes?.detected ? (ex.cernes.type || 'oui') : 'non',
      rougeurs:  ex.rougeurs?.niveau || null,
      eclat:     ex.eclat || null,
      taches:    ex.taches || null
    };
    S.view = 'quiz'; render();
  }

  // ─── Étape 2a : photo (optionnelle) ───────────────────────────
  function _vPhoto() {
    const hasExisting = !!_existingFace();
    // Si une analyse existe déjà → proposer de la réutiliser OU d'en refaire une
    const reuseBlock = hasExisting ? `
        <div class="ra-reuse">
          <p class="ra-reuse-txt">✦ Tu as déjà une analyse de ton visage. Tu peux la réutiliser, ou en refaire une nouvelle.</p>
          <button class="btn btn-dark ra-btn-main" onclick="RoutineAnalyzer.reuseFace()">Réutiliser mon analyse ✓</button>
        </div>` : '';
    return `
      <div class="ra-photo">
        <div class="ra-head"><span class="ra-step-badge">Étape 2/3</span><h2>Une photo de ton visage&nbsp;?</h2>
          <p>Optionnel — ça affine l'analyse. Tu peux passer, l'analyse marche aussi sans.</p></div>
        <span class="ra-hero-emoji">📸</span>
        ${reuseBlock}
        <div class="ra-actions">
          <button class="btn ${hasExisting ? 'btn-outline' : 'btn-dark ra-btn-main'}" onclick="RoutineAnalyzer.pickCam()">📷 ${hasExisting ? 'Reprendre une photo' : 'Prendre une photo'}</button>
          <button class="btn btn-outline" onclick="RoutineAnalyzer.pickGal()">🖼 Importer une photo</button>
          <button class="btn btn-ghost" onclick="RoutineAnalyzer.skipPhoto()">Passer cette étape →</button>
        </div>
        <input type="file" id="raCamIn" accept="image/*" capture="user" style="display:none" onchange="RoutineAnalyzer.onPhoto(this)">
        <input type="file" id="raGalIn" accept="image/*" style="display:none" onchange="RoutineAnalyzer.onPhoto(this)">
      </div>`;
  }

  function pickCam() { document.getElementById('raCamIn')?.click(); }
  function pickGal() { document.getElementById('raGalIn')?.click(); }
  function skipPhoto() { S.faceSummary = null; S.view = 'quiz'; render(); }

  function onPhoto(input) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    S.view = 'analyzing'; S._loadingMsg = 'Analyse de ta photo…'; render();
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        if (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.analyzeFromPhoto) {
          const an = await SkinAnalysis.analyzeFromPhoto(e.target.result);
          if (an) {
            S.faceAnalysis = an;              // analyse complète (réutilisée dans le questionnaire)
            S.photo = e.target.result;
            S.faceSummary = {
              skinType:  an.skinType?.type || null,
              undertone: an.undertone?.type || null,
              cernes:    an.cernes?.detected ? (an.cernes.type || 'oui') : 'non',
              rougeurs:  an.rougeurs?.niveau || null,
              eclat:     an.eclat || null,
              taches:    an.taches || null
            };
          }
        }
      } catch (err) { console.warn('[RoutineAnalyzer] analyse photo échouée:', err.message); }
      S._loadingMsg = null;
      S.view = 'quiz'; render();
    };
    reader.readAsDataURL(file);
  }

  // ─── Étape 2b : mini-quiz ─────────────────────────────────────
  function _vQuiz() {
    const blocks = QUIZ.map(q => {
      const sel = q.multi ? (S.quiz[q.key] || []) : [S.quiz[q.key]];
      const chips = q.options.concat([['autre', 'Autre']]).map(([v, l]) => {
        const on = sel.includes(v);
        return `<button type="button" class="ra-chip${on ? ' selected' : ''}" data-q="${q.key}" data-v="${v}"
                   onclick="RoutineAnalyzer.qToggle('${q.key}','${v}',${q.multi},${q.max})">${l}</button>`;
      }).join('');
      return `<div class="ra-q">
        <p class="ra-q-label">${q.label}${q.multi ? ` <span class="ra-q-hint">(jusqu'à ${q.max})</span>` : ''}</p>
        <div class="ra-chips">${chips}</div>
      </div>`;
    }).join('');
    return `
      <div class="ra-quiz">
        <div class="ra-head"><span class="ra-step-badge">Étape 2/3</span><h2>4 petites questions</h2></div>
        ${blocks}
        <div class="ra-q">
          <p class="ra-q-label">Autre chose à préciser ? <span class="ra-q-hint">(optionnel)</span></p>
          <textarea id="raNotes" class="ra-input" rows="2" placeholder="Allergies, grossesse, contexte…" oninput="RoutineAnalyzer.setNotes(this.value)">${S.quiz.notes || ''}</textarea>
        </div>
        <div class="ra-nav">
          <button class="btn btn-ghost" onclick="RoutineAnalyzer.go('photo')">← Retour</button>
          <button class="btn btn-dark" onclick="RoutineAnalyzer.analyze()">Analyser ma routine ✦</button>
        </div>
      </div>`;
  }

  function qToggle(key, val, multi, max) {
    if (!multi) {
      S.quiz[key] = val;
      document.querySelectorAll(`.ra-chip[data-q="${key}"]`).forEach(c => c.classList.toggle('selected', c.dataset.v === val));
      return;
    }
    const arr = S.quiz[key] = Array.isArray(S.quiz[key]) ? S.quiz[key] : [];
    const el = document.querySelector(`.ra-chip[data-q="${key}"][data-v="${val}"]`);
    const i = arr.indexOf(val);
    if (i >= 0) { arr.splice(i, 1); el?.classList.remove('selected'); }
    else { if (arr.length >= max) { showToast(`Maximum ${max} réponses`, 'warning'); return; } arr.push(val); el?.classList.add('selected'); }
  }
  function setNotes(v) { S.quiz.notes = v; }

  // ─── Étape 3 : analyse ────────────────────────────────────────
  let _loadTimer = null;
  const _LOAD_STEPS = [
    '🔍 Lecture de tes produits…',
    '🧪 Analyse des actifs et de la composition…',
    '⚗️ Vérification des associations et doublons…',
    '🧴 Comparaison avec ton profil de peau…',
    '📊 Calcul de ton score…'
  ];

  function _vLoading() {
    // Photo (rapide) : simple spinner. Analyse routine (~25s) : barre + étapes.
    if (S._loadingMsg) {
      return `<div class="ra-loading"><div class="ra-spinner"></div><h2>${S._loadingMsg}</h2></div>`;
    }
    return `<div class="ra-loading">
      <div class="ra-spinner"></div>
      <h2>🔬 Analyse experte de ta routine…</h2>
      <div class="ra-progress"><div class="ra-progress-fill" id="raProgress"></div></div>
      <p id="raLoadStep" class="ra-load-step">On démarre l'analyse…</p>
      <p class="ra-load-sub">Un vrai expert regarde toute ta routine — ça prend quelques secondes ✦</p>
    </div>`;
  }

  function _startLoadingAnim() {
    const bar = document.getElementById('raProgress');
    if (!bar) return;                        // pas la vue analyse routine
    requestAnimationFrame(() => { bar.style.width = '92%'; }); // 0 → 92% en ~24s (CSS)
    const step = document.getElementById('raLoadStep');
    if (step) step.textContent = _LOAD_STEPS[0];
    _stopLoadingAnim();
    let i = 0;
    _loadTimer = setInterval(() => {
      i = (i + 1) % _LOAD_STEPS.length;
      const s = document.getElementById('raLoadStep');
      if (s) s.textContent = _LOAD_STEPS[i];
    }, 4800);
  }
  function _stopLoadingAnim() { if (_loadTimer) { clearInterval(_loadTimer); _loadTimer = null; } }

  async function analyze() {
    S.view = 'analyzing'; S._loadingMsg = null; render();
    // compositions encore en cours de lecture : on leur laisse jusqu'à 12 s (l'analyse ne reste jamais bloquée)
    try { await Promise.race([Promise.all(S.products.map(p => p._compoP).filter(Boolean)), new Promise(r => setTimeout(r, 12000))]); } catch (e) {}
    const payloadProducts = S.products.map(p => {
      const cat = _catProd(p);
      const read = (typeof MissingActive !== 'undefined' && p.compo && p.compo.state === 'ok') ? MissingActive.activesOf(_productFor(p)).map(a => a.label) : [];   // actifs LUS dans la liste d'ingrédients
      return { brand: p.brand, name: p.name, category: p.category,
               ingredientTags: (cat?.ingredientTags && cat.ingredientTags.length) ? cat.ingredientTags : read, description: cat?.description || '' };
    });
    _saveUnknowns();
    // Besoins couverts / manquants (table problématique → actifs) — additif pour l'IA
    let _concernHint = null;
    if (typeof SkinConcern !== 'undefined') {
      try {
        const cat = AppState.products.catalog || [];
        const currentFull = S.products.map(p => (p.id && cat.find(x => x.id === p.id)) || p);
        const covered = SkinConcern.concernsCovered(currentFull);
        const userTags = (AppState.questionnaire.answers && (AppState.questionnaire.answers.concerns || AppState.questionnaire.answers.complexes)) || [];
        const missing = SkinConcern.concernsForTags(userTags).filter(k => !covered[k]);
        const lbl = k => { const c = SkinConcern.concern(k); return c && c.label; };
        _concernHint = {
          covered: Object.keys(covered).map(lbl).filter(Boolean),
          missing: missing.map(lbl).filter(Boolean),
          missingActives: missing.map(k => ({ concern: lbl(k), actives: (SkinConcern.RULES[k].primary || []).map(a => SkinConcern.ACTIVE_LABEL[a]) }))
        };
      } catch (e) {}
    }
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 55000);
      const resp = await fetch(apiUrl('/api/analyzeRoutine'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products: payloadProducts, quiz: S.quiz, skin: S.faceSummary, moment: S.moment,
          ageConstraint: (typeof AgeGuard !== 'undefined') ? AgeGuard.aiConstraint(AppState.questionnaire?.answers) : null,
          concernHint: _concernHint }),
        signal: controller.signal
      });
      clearTimeout(tid);
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || typeof data.score !== 'number') throw new Error('réponse invalide');
      S.result = data;
      try { if (typeof Campaign !== 'undefined') Campaign.event('analyse_routine_terminee', { moment: S.moment || 'non_precise' }); } catch (e) {}   // Google Analytics (si cookies acceptés)
      _persistAnalysis(data);        // garde l'analyse + les bons produits à réintégrer
      S.view = 'results'; render();
    } catch (err) {
      console.warn('[RoutineAnalyzer] analyse échouée:', err.message);
      showToast('L\'analyse a échoué, réessaie dans un instant', 'error');
      S.view = 'quiz'; render();
    }
  }

  // Produits à garder : UNIQUEMENT ceux dont le verdict est « Adapté » (la liste « à garder » proposée par l'IA ne compte plus :
  // elle pouvait contredire les verdicts et faire passer un produit « Peu adapté » pour « validé »).
  function _computeKeep(result) {
    const refs = new Set((typeof RoutineVerdict !== 'undefined') ? RoutineVerdict.keepRefs(result)
      : (result.products || []).filter(p => p.verdict === 'adapted').map(p => p.ref));
    return [...refs].map(ref => S.products[ref]).filter(Boolean).map(p => ({
      id: p.id || null, brand: p.brand || '', name: p.name || '', category: p.category || 'other', fromCatalog: !!p.id,
      photo: p.photo || null   // vignette de la photo prise par l'utilisatrice
    }));
  }

  function _persistAnalysis(result) {
    // Produits avec vignette (pour reconsulter l'analyse à l'identique)
    const _keepCompo = p => (p.compo && p.compo.state === 'ok' && p.compo.via !== 'catalogue') ? { compo: { state: 'ok', list: p.compo.list, via: p.compo.via } } : {};
    const productsFull = S.products.map(p => Object.assign({ id: p.id || null, brand: p.brand || '', name: p.name || '', category: p.category || 'other', fromCatalog: !!p.id, photo: p.photo || null }, _keepCompo(p)));
    const payload = {
      score: result.score,
      moment: S.moment || null,
      result,                                                     // analyse complète (pour reconsultation)
      keepProducts: _computeKeep(result),
      products: productsFull,
      quiz: S.quiz ? JSON.parse(JSON.stringify(S.quiz)) : null,
      faceAnalysis: S.faceAnalysis || null,
      photo: S.photo || null,
      savedAt: Date.now()
    };
    AppState.routineAnalysis = payload;
    // localStorage : sans la grosse photo visage (les vignettes produits restent)
    try { localStorage.setItem('glow_routine_analysis', JSON.stringify({ ...payload, photo: null })); } catch (e) {}
    _saveAnalysisFirestore(result);
  }

  async function _saveAnalysisFirestore(result) {
    try {
      const uid = AppState?.user?.uid;
      if (!uid || typeof firebase === 'undefined' || !firebase.apps.length) return;
      const ra = AppState.routineAnalysis || {};
      // Produits sans vignette pour Firestore (limite de taille du document)
      const productsLite = (ra.products || []).map(p => Object.assign({ id: p.id, brand: p.brand, name: p.name, category: p.category, fromCatalog: p.fromCatalog }, p.compo ? { compo: p.compo } : {}));
      await firebase.firestore().collection('users').doc(uid).set({
        routineAnalysis: {
          score: result.score, moment: ra.moment || null, result, products: productsLite,
          keepProducts: ra.keepProducts, updatedAt: new Date().toISOString()
        }
      }, { merge: true });
    } catch (err) { console.warn('[RoutineAnalyzer] save analyse Firestore échoué:', err.message); }
  }

  // Recharge la dernière analyse depuis Firestore (autre appareil / nouvelle connexion)
  async function _loadAnalysisFromCloud() {
    try {
      if (AppState.routineAnalysis) return;
      const uid = AppState?.user?.uid;
      if (!uid || typeof firebase === 'undefined' || !firebase.apps.length) return;
      const doc = await firebase.firestore().collection('users').doc(uid).get();
      const ra = doc.data()?.routineAnalysis;
      if (ra && ra.result) {
        AppState.routineAnalysis = ra;
        try { localStorage.setItem('glow_routine_analysis', JSON.stringify(ra)); } catch {}
        if (S.view === 'intro') render();   // rafraîchir pour afficher "Revoir mon analyse"
      }
    } catch (err) { console.warn('[RoutineAnalyzer] load cloud échoué:', err.message); }
  }

  // Reconsulter la dernière analyse enregistrée
  function _savedAnalysis() {
    let ra = AppState.routineAnalysis;
    if (!ra) { try { ra = JSON.parse(localStorage.getItem('glow_routine_analysis') || 'null'); if (ra) AppState.routineAnalysis = ra; } catch {} }
    return (ra && ra.result) ? ra : null;
  }
  function reconsult() {
    const ra = _savedAnalysis();
    if (!ra) { showToast('Aucune analyse enregistrée', 'info'); return; }
    S.result   = ra.result;
    S.products  = (ra.products || []).map(p => ({ _key: _mkKey(), ...p }));
    S.products.forEach(e => { if (!(e.compo && e.compo.state === 'ok')) { const own = _catalogInci(e); if (own) e.compo = { state: 'ok', list: own, via: 'catalogue' }; else delete e.compo; } });
    if (ra.quiz) S.quiz = JSON.parse(JSON.stringify(ra.quiz));
    S.moment    = ra.moment || null;
    S.faceSummary = null;
    S.view = 'results'; render();
  }

  function saveAndRegister() {
    if (typeof openAuthModal === 'function') {
      openAuthModal('register', () => {
        _saveAnalysisFirestore(S.result || {});
        showToast('Analyse enregistrée ✦', 'success');
        render();
      });
    }
  }

  async function _saveUnknowns() {
    const manual = S.products.filter(p => !p.fromCatalog);
    if (!manual.length) return;
    try {
      if (typeof firebase === 'undefined' || !firebase.apps.length) return;
      const db = firebase.firestore();
      const batch = db.batch();
      manual.forEach(p => {
        const ref = db.collection('userProducts').doc();
        batch.set(ref, { brand: p.brand || '', name: p.name || '', category: p.category || 'other',
          source: 'routine-analysis', uid: AppState?.user?.uid || null,   // uid seulement : l'e-mail reste dans Firebase Auth
          createdAt: new Date().toISOString(), status: 'pending_review' });
      });
      await batch.commit();
    } catch (err) { console.warn('[RoutineAnalyzer] save unknowns échoué:', err.message); }
  }

  // ─── Résultats ────────────────────────────────────────────────
  // Les libellés viennent de la même source que la décision « à garder » (lib/routineVerdict.js)
  const _LB = (typeof RoutineVerdict !== 'undefined') ? RoutineVerdict.LABEL : { adapted: 'Adapté à ta peau', weak: 'Peu adapté', discouraged: 'Déconseillé' };
  const VERDICT = {
    adapted:     { icon: '✅', label: _LB.adapted,      cls: 'ra-v-ok' },
    weak:        { icon: '⚠️', label: _LB.weak,         cls: 'ra-v-warn' },
    discouraged: { icon: '❌', label: _LB.discouraged,  cls: 'ra-v-bad' }
  };
  const ACT = { keep: '✅', replace: '🔄', add: '➕' };

  function _pName(ref) {
    const p = S.products[ref]; if (!p) return `produit ${ref + 1}`;
    const b = String(p.brand || '').trim(), n = String(p.name || '');
    return (b && n.toLowerCase().indexOf(b.toLowerCase()) !== 0 ? b + ' ' : '') + n;   // la marque n'est pas répétée si le nom commence déjà par elle
  }

  function _scoreColor(s) { return s >= 80 ? 'var(--success)' : s >= 55 ? 'var(--orange)' : 'var(--error)'; }

  function _vResults() {
    const r = S.result || {};
    const col = _scoreColor(r.score);
    const ring = `
      <div class="ra-score" style="background: conic-gradient(${col} ${r.score * 3.6}deg, var(--sand) 0);">
        <div class="ra-score-inner"><strong>${r.score}</strong><span>/100</span></div>
      </div>`;

    const actions = (r.priorityActions || []).map(a => `
      <div class="ra-action"><span class="ra-action-ic">${ACT[a.type] || '✅'}</span><p>${a.text}</p></div>`).join('');

    const freeBlock = `
      <div class="ra-result-head">
        <span class="ra-step-badge">Ton analyse</span>
        <h2>Score de ta routine ${_momentLabel()}</h2>
        ${ring}
      </div>
      ${_activesTable()}
      ${r.strengths?.length ? `<div class="ra-panel"><h3>💪 Points forts</h3><ul class="ra-ul-ok">${r.strengths.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      ${r.improvements?.length ? `<div class="ra-panel"><h3>🎯 Axes d'amélioration</h3><ul class="ra-ul-warn">${r.improvements.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      ${actions ? `<div class="ra-panel ra-actions-panel"><h3>⚡ Tes 3 actions prioritaires</h3>${actions}</div>` : ''}`;

    // Détail : Premium
    let detail;
    if (!_isPremium()) {
      detail = `
        <div class="ra-lock">
          <span class="ra-lock-ic">🔒</span>
          <h3>Débloque l'analyse complète</h3>
          <p>Analyse produit par produit (✅/⚠️/❌ + ingrédients), incompatibilités, doublons d'actifs et ta <strong>routine optimisée</strong> — on garde ce qui te va, on remplace seulement le nécessaire.</p>
          <button class="btn btn-dark ra-btn-main" onclick="showScreen('premium')">Passer Premium ✦</button>
        </div>`;
    } else {
      detail = _renderDetail(r);
    }

    return `<div class="ra-results">
      ${_saveBanner()}
      ${freeBlock}${detail}
      <div class="ra-newroutine">
        <h3>✨ Passe à ta routine améliorée</h3>
        <p>On garde automatiquement tes produits adaptés et on complète seulement ce qu'il manque.</p>
        <button class="btn btn-dark ra-btn-main" onclick="RoutineAnalyzer.buildNewRoutine()">Créer ma nouvelle routine →</button>
      </div>
      <button class="btn btn-ghost ra-btn" onclick="RoutineAnalyzer.go('intro')">🔬 Analyser une autre routine</button>
    </div>`;
  }

  function _saveBanner() {
    if (AppState?.user?.uid) return `<div class="ra-saved">✓ Ton analyse est enregistrée dans ton compte</div>`;
    return `<div class="ra-savecta">
      <span class="ra-savecta-ic">💾</span>
      <div class="ra-savecta-txt">
        <strong>Garde ton analyse</strong>
        <p>Crée ton compte pour la retrouver et intégrer tes bons produits à ta prochaine routine.</p>
      </div>
      <button class="btn btn-dark" onclick="RoutineAnalyzer.saveAndRegister()">Enregistrer</button>
    </div>`;
  }

  function buildNewRoutine() {
    if (typeof goToSkincare === 'function') goToSkincare();
    else if (typeof Questionnaire !== 'undefined') Questionnaire.startSkincare();
  }

  // ── Routine optimisée : choisir un vrai produit + le présenter avec photo/achat ──
  const _CAT_BUCKET = { sunscreen: 'spf', eye_cream: 'eye', nightmask: 'moisturizer', mist: 'toner' };
  function _catBucket(c) { return _CAT_BUCKET[c] || c; }
  function _userSkinTypeRA() {
    return AppState?.face?.skinAnalysis?.skinType?.type
        || AppState?.questionnaire?.answers?.skinType
        || S.faceSummary?.skinType || null;
  }
  function _pickProductFor(text) {
    const catalog = AppState.products?.catalog || [];
    if (!catalog.length) return null;
    const cat = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.inferCategory(text, null) : null;
    if (!cat || cat === 'other') return null;
    const b = _catBucket(cat);
    let pool = catalog.filter(p => _catBucket(p.category) === b && p.name && p.active !== false);
    if (!pool.length) return null;
    const st = _userSkinTypeRA();
    if (st) { const ad = pool.filter(p => !p.skinTypeTags?.length || p.skinTypeTags.includes(st)); if (ad.length) pool = ad; }
    // Adéquation à l'âge — règle CENTRALE (AgeGuard)
    if (typeof AgeGuard !== 'undefined') pool = AgeGuard.filter(pool, AgeGuard.age(AppState.questionnaire?.answers));
    pool.sort((a, b2) => (b2.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0) || (b2.rating || 0) - (a.rating || 0));
    return pool[0] || null;
  }
  function _amazonSearch(q) { return `https://www.amazon.fr/s?k=${encodeURIComponent((q || '').slice(0, 80))}&tag=glowupapp21-21`; }

  function _optProductCard(p, buy) {
    const url = p.amazonUrl || p.shopUrl || '#';
    const isAff = !!p.amazonUrl;
    return `
      <div class="ra-opt-prod">
        ${p.imageUrl ? `<img src="${p.imageUrl}" class="ra-opt-prod-img" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="ra-opt-prod-img ra-opt-prod-noimg">🧴</div>'}
        <div class="ra-opt-prod-info">
          <span class="ra-opt-prod-brand">${p.brand || ''}</span>
          <span class="ra-opt-prod-name">${ProductName.withoutBrand(p.brand, p.name)}</span>
          ${p.price != null ? `<span class="ra-opt-prod-price">${p.price.toFixed(2).replace('.', ',')} €</span>` : ''}
        </div>
        ${buy ? `<a class="ra-opt-buy" href="${url}" target="_blank" rel="noopener nofollow${isAff ? ' sponsored' : ''}" ${isAff ? `onclick="if(typeof trackAmazonClick==='function')trackAmazonClick('${p.id}')"` : ''}>Voir →</a>` : ''}
      </div>`;
  }
  function _optSearchCard(text) {
    return `
      <div class="ra-opt-prod">
        <div class="ra-opt-prod-img ra-opt-prod-noimg">🔎</div>
        <div class="ra-opt-prod-info"><span class="ra-opt-prod-name">${text}</span><span class="ra-opt-prod-brand">Suggestion</span></div>
        <a class="ra-opt-buy" href="${_amazonSearch(text)}" target="_blank" rel="noopener nofollow sponsored">Voir →</a>
      </div>`;
  }
  function _optOwned(ref) {
    const e = S.products[ref];
    const img = e ? _prodImg(e) : null;
    return `
      <div class="ra-opt-prod ra-opt-prod--owned">
        ${img ? `<img src="${img}" class="ra-opt-prod-img" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="ra-opt-prod-img ra-opt-prod-noimg">🧴</div>'}
        <div class="ra-opt-prod-info"><span class="ra-opt-prod-name">${_pName(ref)}</span></div>
      </div>`;
  }

  // ── « L'actif manquant » (lib/missingActive.js) : lu dans la LISTE D'INGRÉDIENTS de la fiche catalogue ; rien si la fiche n'en a pas ──
  const _esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function _catalogFor(e) {
    if (!e) return null;
    const byId = _catProd(e); if (byId) return byId;
    const cat = AppState.products.catalog || [];
    return (typeof RoutineVerdict !== 'undefined') ? (cat.find(x => RoutineVerdict.same(x, { brand: e.brand, name: e.name })) || null) : null;
  }
  // Le profil de CETTE analyse : les réponses du mini-questionnaire d'abord (objectif, type de peau, ce qui dérange), sinon celles du grand questionnaire
  function _profile() {
    const a = AppState.questionnaire?.answers || {}, q = S.quiz || {};
    const BOTHER = { boutons: 'acne', points_noirs: 'acne', tiraillements: 'deshydratation', brillance: 'sebum', manque_eclat: 'eclat', rides: 'rides', taches: 'taches', rougeurs: 'rougeurs', texture: 'texture', pores: 'pores' };
    const SKIN = { seche: 'secheresse', deshydratee: 'deshydratation', sensible: 'rougeurs', reactive: 'rougeurs' };
    const quiz = [].concat(q.objectives || [], (q.skinDesc || []).map(x => SKIN[x]).filter(Boolean), (q.bother || []).map(x => BOTHER[x]).filter(Boolean));
    const tags = (quiz.length ? quiz : [].concat(a.concerns || [], a.complexes || [])).filter((t, i, arr) => arr.indexOf(t) === i);
    return Object.assign({}, a, { concerns: tags, complexes: [] });
  }
  // « Les actifs de ta routine » : chaque actif recommandé pour sa peau → dans quel produit il se trouve, ou « manque à ta routine »
  function _activesTable() {
    if (typeof MissingActive === 'undefined' || !S.products.length) return '';
    const prods = S.products.map(_productFor).filter(Boolean);
    const t = MissingActive.routineTable(prods, _profile(), S.moment || null);
    if (!t.rows.length) return '';
    const short = p => { const b = String(p.brand || '').trim(); let n = String(p.name || ''); if (b && n.toLowerCase().indexOf(b.toLowerCase()) === 0) n = n.slice(b.length).trim() || n; return (b ? b + ' ' : '') + n.split(/\s+/).slice(0, 3).join(' '); };
    const rows = t.rows.map(r => r.in.length
      ? `<li class="ra-act-row ra-act-row--ok"><span class="ra-act-ic" aria-hidden="true">✓</span><span class="ra-act-txt"><strong>${_esc(r.label)}</strong><em>dans ${r.in.slice(0, 2).map(p => _esc(short(p))).join(' et ')}${r.in.length > 2 ? ' +' + (r.in.length - 2) : ''}</em></span></li>`
      : `<li class="ra-act-row ra-act-row--miss"><span class="ra-act-ic" aria-hidden="true">+</span><span class="ra-act-txt"><strong>${_esc(r.label)}</strong><em>manque à ta routine · ${_esc((MissingActive.WHY[r.id] || '').replace(/\.$/, ''))}</em></span></li>`).join('');
    const unread = t.unread.filter(p => !['spf', 'sunscreen', 'cleanser'].includes(p.category));   // un SPF ou un nettoyant sans liste lue ne change rien au tableau
    return `<div class="ra-panel ra-acts">
        <h3>Les actifs de ta routine</h3>
        <p class="ra-acts-sum">Ta routine contient <strong>${t.have} des ${t.total} actifs</strong> recommandés pour ta peau.</p>
        <ul class="ra-act-list">${rows}</ul>
        ${unread.length ? `<p class="ra-acts-note">Composition non lue : ${unread.slice(0, 3).map(p => _esc(short(p))).join(', ')}. Ajoute la photo de sa liste d’ingrédients pour un résultat complet.</p>` : ''}
      </div>`;
  }

  function _missingActiveFor(ref) {
    if (typeof MissingActive === 'undefined') return null;
    const prod = _productFor(S.products[ref]); if (!prod) return null;
    const routineHasSpf = S.products.some(e => MissingActive.hasSpf(_productFor(e)));
    try {
      return MissingActive.analyze(prod, {
        answers: _profile(), moment: S.moment || null, catalog: AppState.products.catalog || [], routineHasSpf,
        ageFilter: (typeof AgeGuard !== 'undefined') ? (list => AgeGuard.filter(list, AgeGuard.age(AppState.questionnaire?.answers))) : null
      });
    } catch (e) { return null; }
  }
  function _missingActiveBlock(ref) {
    const m = _missingActiveFor(ref);
    if (!m) return '';
    if (m.status === 'complete') return `<p class="ra-miss-ok">✓ ${_esc(m.message)}</p>`;
    if (m.status !== 'partial') return '';
    const a = m.alternative;
    const altHtml = a ? `
        <div class="ra-miss-alt">
          <p class="ra-miss-alt-h">Avec ${_esc(MissingActive.MISS[m.top])} en plus</p>
          <div class="ra-miss-prod">
            ${a.imageUrl ? `<img src="${_esc(a.imageUrl)}" class="ra-miss-img" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ''}
            <div class="ra-miss-info">
              <span class="ra-miss-brand">${_esc(a.brand || '')}</span>
              <span class="ra-miss-name">${_esc(ProductName.withoutBrand(a.brand, a.name))}</span>
              <span class="ra-miss-meta">${[a.price != null ? Number(a.price).toFixed(2).replace('.', ',') + ' €' : '', a.volumeMl ? a.volumeMl + ' ml' : ''].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
          ${m.highlights.length ? `<ul class="ra-miss-list">${m.highlights.map(h => `<li>✓ ${_esc(h)}</li>`).join('')}</ul>` : ''}
          ${(typeof ProductCatalog !== 'undefined' && ProductCatalog.openProductModal) ? `<button type="button" class="ra-miss-btn" onclick="ProductCatalog.openProductModal('${_esc(a.id)}')">Voir le produit</button>` : ''}
          ${m.spfNote ? `<p class="ra-miss-spf">☀️ ${_esc(m.spfNote)}</p>` : ''}
        </div>` : '';
    return `<div class="ra-miss">
        <p class="ra-miss-msg"><strong>${_esc(m.message)}</strong> ${_esc(m.why)}</p>
        ${altHtml}
        <p class="ra-miss-keep">Ton produit reste dans ta routine, à toi de choisir.</p>
      </div>`;
  }

  function _renderDetail(r) {
    // Cartes produit
    const cards = (r.products || []).map(p => {
      const v = VERDICT[p.verdict] || VERDICT.weak;
      const img = S.products[p.ref] ? _prodImg(S.products[p.ref]) : null;
      return `
        <div class="ra-pcard ${v.cls}">
          <div class="ra-pcard-head">
            ${img ? `<img src="${img}" class="ra-pcard-img" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="ra-pcard-img ra-pcard-noimg">🧴</div>'}
            <span class="ra-pcard-name">${_pName(p.ref)}</span>
            <span class="ra-pcard-verdict">${v.icon} ${v.label}</span>
          </div>
          ${p.why ? `<p class="ra-pcard-why">${p.why}</p>` : ''}
          ${p.goodIngredients?.length ? `<div class="ra-ing"><span class="ra-ing-h ra-ing-good">Actifs +</span>${p.goodIngredients.map(x => `<span class="ra-tag ra-tag-good">${x}</span>`).join('')}</div>` : ''}
          ${p.problemIngredients?.length ? `<div class="ra-ing"><span class="ra-ing-h ra-ing-bad">À surveiller</span>${p.problemIngredients.map(x => `<span class="ra-tag ra-tag-bad">${x}</span>`).join('')}</div>` : ''}
          ${p.redundantWith != null ? `<p class="ra-pcard-note">🔁 Fait doublon avec <strong>${_pName(p.redundantWith)}</strong></p>` : ''}
          ${p.missingNote ? `<p class="ra-pcard-note">➕ ${p.missingNote}</p>` : ''}
          ${p.verdict === 'discouraged' ? '' : _missingActiveBlock(p.ref)}
        </div>`;
    }).join('');

    // Analyse globale
    const R = r.routine || {};
    const globalRows = [
      R.comment ? `<p class="ra-global-comment">${R.comment}</p>` : '',
      R.incompatibilities?.length ? `<p class="ra-global-h">⚠️ Incompatibilités</p><ul>${R.incompatibilities.map(x => `<li>${x}</li>`).join('')}</ul>` : '',
      R.duplicateActives?.length ? `<p class="ra-global-h">🔁 Actifs en double</p><ul>${R.duplicateActives.map(x => `<li>${x}</li>`).join('')}</ul>` : '',
      R.uselessProducts?.length ? `<p class="ra-global-h">🗑 Produits redondants</p><ul>${R.uselessProducts.map(ref => `<li>${_pName(ref)}</li>`).join('')}</ul>` : '',
      R.missingSteps?.length ? `<p class="ra-global-h">➕ Étapes manquantes</p><ul>${R.missingSteps.map(x => `<li>${x}</li>`).join('')}</ul>` : '',
      `<p class="ra-coherence">${R.amCoherent ? '✅' : '⚠️'} Matin cohérent&nbsp;·&nbsp;${R.pmCoherent ? '✅' : '⚠️'} Soir cohérent</p>`
    ].join('');

    // Routine complète optimisée — étapes numérotées, simple et visuelle
    const steps = _buildSteps(r);
    const routineHtml = steps.map((s, i) => _renderStep(s, i + 1)).join('');

    return `
      <div class="ra-panel"><h3>🧴 Produit par produit</h3><div class="ra-pcards">${cards}</div></div>
      <div class="ra-panel"><h3>⚗️ Cohérence de ta routine</h3><div class="ra-global">${globalRows}</div></div>
      <div class="ra-panel ra-routine"><h3>✨ Ta routine ${_momentLabel()} optimisée</h3>
        <p class="ra-opt-intro">On garde ce qui te va, on complète le reste — prête à l'emploi.</p>
        <div class="ra-steps-routine">${routineHtml}</div></div>`;
  }

  // ── Construit la routine complète en étapes (garde les produits adaptés, complète le reste) ──
  function _buildSteps(r) {
    const order = S.moment === 'soir'
      ? [['cleanser', 'Nettoyant', true], ['serum', 'Sérum / Traitement', false], ['eye', 'Contour des yeux', false], ['moisturizer', 'Crème hydratante', true]]
      : [['cleanser', 'Nettoyant', true], ['serum', 'Sérum / Traitement', false], ['eye', 'Contour des yeux', false], ['moisturizer', 'Crème hydratante', true], ['spf', 'Protection solaire', true]];
    const vmap = {};
    (r.products || []).forEach(p => { vmap[p.ref] = p.verdict; });
    const steps = [];
    order.forEach(([bucket, label, essential]) => {
      const idxs = S.products.map((p, i) => ({ p, i })).filter(o => _catBucket(o.p.category) === bucket);
      const adapted = idxs.find(o => vmap[o.i] === 'adapted');
      if (adapted) { steps.push({ label, kind: 'keep', ref: adapted.i }); return; }
      const owned = idxs[0];
      if (owned) { steps.push({ label, kind: 'replace', ref: owned.i, product: _pickProductFor(label) }); return; }
      if (essential) {
        const prod = _pickProductFor(label);
        steps.push(prod ? { label, kind: 'new', product: prod } : { label, kind: 'new-search', text: label });
      }
    });
    return steps;
  }

  function _stepOwnedCard(ref) {
    const e = S.products[ref];
    const img = e ? _prodImg(e) : null;
    return `<div class="ra-opt-prod ra-opt-prod--owned">
      ${img ? `<img src="${img}" class="ra-opt-prod-img" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="ra-opt-prod-img ra-opt-prod-noimg">🧴</div>'}
      <div class="ra-opt-prod-info"><span class="ra-opt-prod-name">${_pName(ref)}</span><span class="ra-opt-prod-keep">✓ Tu la gardes</span></div>
    </div>`;
  }

  function _renderStep(step, n) {
    let card = '';
    if (step.kind === 'keep')        card = _stepOwnedCard(step.ref);
    else if (step.kind === 'replace') card = `<p class="ra-step-note">🔄 À la place de ton <strong>${_pName(step.ref)}</strong></p>${step.product ? _optProductCard(step.product, true) : _optSearchCard(step.label)}`;
    else if (step.kind === 'new')     card = _optProductCard(step.product, true);
    else                              card = _optSearchCard(step.text);
    return `<div class="ra-rstep">
      <span class="ra-rstep-num">${String(n).padStart(2, '0')}</span>
      <div class="ra-rstep-body"><div class="ra-rstep-label">${step.label}</div>${card}</div>
    </div>`;
  }

  // ─── Navigation ───────────────────────────────────────────────
  function go(view) { S.view = view; render(); }

  return {
    initScreen, render, go, start, reconsult,
    search, addFromCatalog, toggleManual, addManual, removeProduct, toStep2,
    pickProductPhoto, onProductPhoto, pickInciPhoto, onInciPhoto, loginForCompo,
    pickCam, pickGal, skipPhoto, onPhoto, reuseFace,
    qToggle, setNotes, analyze, saveAndRegister, buildNewRoutine
  };
})();

if (typeof window !== 'undefined') window.RoutineAnalyzer = RoutineAnalyzer;
