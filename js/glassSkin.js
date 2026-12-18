/* ============================================================
   glassSkin.js — écran « Scan Glass Skin » (le plus simple possible).
   Je scanne un produit → je vois tout de suite combien des 5 actifs « glass skin » il contient.

   NE RECONSTRUIT RIEN, réutilise :
   • la caméra et la réduction de photo de « Scanner un produit » (ScanProduct._capturePhoto / _compress / _thumb)
   • /api/identifyProduct (photo → marque + nom)
   • la fiche du catalogue (ScanProduct._ownEntry), sinon /api/inci (recherche de la composition, puis photo de la liste d'ingrédients)
   • la liste d'envies (Wishlist.add)
   Les actifs, les phrases, les verdicts et le nombre de scans gratuits sont dans lib/glassSkin.js.
   Règles : compte obligatoire ; 3 scans gratuits par mois (comptés par le serveur) ; offre payante sur le site web seulement (jamais dans l'app iPhone).
   ============================================================ */
const GlassSkinScan = (() => {
  'use strict';

  let S = { view: 'intro' };
  const G = () => (typeof GlassSkin !== 'undefined' ? GlassSkin : null);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid && !AppState.user.isGuest) ? AppState.user.uid : null;
  const answers = () => (typeof AppState !== 'undefined' && AppState.questionnaire && AppState.questionnaire.answers) || {};
  const catalog = () => (typeof AppState !== 'undefined' && AppState.products && AppState.products.catalog) || [];
  const isNative = () => !!(typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  const toast = (m, k, d) => { if (typeof showToast === 'function') showToast(m, k || 'info', d || 3500); };
  const newId = () => 'gs' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  async function post(path, payload, timeoutMs) {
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

  // ─── Cycle de vie ─────────────────────────────────────────────
  function initScreen() { S = { view: uid() ? 'intro' : 'login', quota: null }; render(); if (uid()) loadQuota(); }
  async function loadQuota() {
    const r = await post('/api/inci', { mode: 'glassQuota' }, 8000);
    if (r.ok && r.data && r.data.quota) { S.quota = r.data.quota; if (S.view === 'intro') { if (S.quota.remaining === 0) S.view = 'limit'; render(); } }
  }
  function render() {
    const c = document.getElementById('glassSkinContent'); if (!c) return;
    c.innerHTML = ({ login: vLogin, intro: vIntro, loading: vLoading, name: vName, inci: vInci, result: vResult, limit: vLimit }[S.view] || vIntro)();
  }
  function reset() { S = { view: uid() ? 'intro' : 'login', quota: S.quota || null }; render(); if (uid()) loadQuota(); }

  // ─── Vues ─────────────────────────────────────────────────────
  const head = sub => `<div class="scan-hero"><span class="scan-hero-emoji">🪞</span><h1 class="scan-title">Scan Glass Skin</h1><p class="scan-sub">${sub}</p></div>`;
  function vLogin() {
    return `<div class="scan-wrap">${head('Scanne un produit et vois tout de suite s’il contient les actifs de la glass skin.')}
      <div class="scan-actions"><button class="btn btn-dark scan-cta" onclick="GlassSkinScan.login()">Me connecter pour scanner</button></div>
      <p class="scan-tip">Un compte gratuit suffit : ${G() ? G().FREE_PER_MONTH : 3} scans offerts chaque mois.</p></div>`;
  }
  function quotaLine() {
    const q = S.quota; if (!q || q.limit == null) return '';
    return `<p class="scan-tip gs-quota">${q.remaining > 0 ? 'Il te reste <strong>' + q.remaining + ' scan' + (q.remaining > 1 ? 's' : '') + '</strong> gratuit' + (q.remaining > 1 ? 's' : '') + ' ce mois-ci.' : 'Tu as utilisé tes ' + q.limit + ' scans gratuits de ce mois-ci.'}</p>`;
  }
  // Bouton photo : sur le SITE, un vrai champ fichier dans la page (un champ créé par le code est souvent ignoré par Safari sur iPhone, et la photo « disparaît ») ;
  // dans l'APP, l'appareil photo natif. Même méthode que « Choisir dans la galerie » du scan existant.
  function photoBtn(label, kind) {
    if (isNative()) return `<button class="btn btn-dark scan-cta" onclick="GlassSkinScan.${kind === 'inci' ? 'inciPhoto' : 'scan'}()">${label}</button>`;
    return `<label class="btn btn-dark scan-cta gs-file">${label}<input type="file" accept="image/*" style="display:none" onchange="GlassSkinScan.${kind === 'inci' ? 'onInciFile' : 'onFile'}(this)"></label>`;
  }
  function vIntro() {
    return `<div class="scan-wrap">${head('Prends un produit en photo : Glow Up lit sa liste d’ingrédients et compte ses actifs glass skin.')}
      <div class="scan-actions">${photoBtn('📸 Scanner un produit', 'scan')}</div>
      ${quotaLine()}
      <button type="button" class="scan-byname" onclick="GlassSkinScan.byName()">✍️ Pas de photo ? Écris le nom du produit</button></div>`;
  }
  function vLoading() { return `<div class="scan-wrap"><div class="scan-loading"><span class="ra-mini-spin"></span><p>${esc(S.msg || 'Glow Up regarde ton produit…')}</p></div></div>`; }
  function vName() {
    return `<div class="scan-wrap">${head(S.notRecognized ? 'Je n’ai pas reconnu ce produit. Écris son nom, je m’occupe du reste.' : 'Écris la marque et le nom du produit.')}
      <div class="gs-form">
        <input type="text" id="gsBrand" class="ra-input" placeholder="Marque (ex : CeraVe)" value="${esc((S.product && S.product.brand) || '')}">
        <input type="text" id="gsName" class="ra-input" placeholder="Nom du produit" value="${esc((S.product && S.product.name) || '')}">
        <button class="btn btn-dark scan-cta" onclick="GlassSkinScan.submitName()">Voir ses actifs glass skin</button>
      </div>
      <button type="button" class="scan-byname" onclick="GlassSkinScan.reset()">← Retour</button></div>`;
  }
  function vInci() {
    const p = S.product || {};
    return `<div class="scan-wrap">${head('Je n’ai pas trouvé la composition de <strong>' + esc(ProductName.display(p.brand, p.name || 'ce produit')) + '</strong>. Retourne-le et prends en photo sa liste d’ingrédients.')}
      <div class="scan-actions">${photoBtn('📷 Photographier la liste d’ingrédients', 'inci')}</div>
      <p class="scan-tip">Astuce : cadre de près la ligne qui commence par « Ingredients » ou « Aqua », bien nette.</p>
      <button type="button" class="scan-byname" onclick="GlassSkinScan.reset()">Scanner un autre produit</button></div>`;
  }
  function prodImg(p, photo) {
    const src = (p && p.imageUrl) || photo || '';
    return src ? `<img src="${esc(src)}" class="gs-img" alt="" onerror="this.style.visibility='hidden'">` : '<span class="gs-img gs-img--none" aria-hidden="true">🧴</span>';
  }
  const fullName = p => { const b = String((p && p.brand) || '').trim(), n = String((p && p.name) || ''); return (b && n.toLowerCase().indexOf(b.toLowerCase()) !== 0 ? b + ' ' : '') + n; };
  function vResult() {
    const r = S.result, p = S.product || {}, own = S.own, sug = S.suggestion;
    const row = (x, bonus) => `<li class="gs-row ${x.ok ? 'gs-row--ok' : 'gs-row--no'}"><span class="gs-ic" aria-hidden="true">${x.ok ? '✓' : (bonus ? '·' : '✗')}</span><span class="gs-txt"><strong>${esc(x.label)}</strong><em>${esc(x.role)}</em></span></li>`;
    const bonus = r.bonus.filter(b => b.ok);
    const via = { catalogue: 'fiche vérifiée par Glow Up', web: 'composition trouvée en ligne', photo: 'lue sur ta photo' }[S.via] || '';
    const sugHtml = sug ? `<div class="gs-sug">
        <p class="gs-sug-h">Pour compléter : ${esc(sug.brings.join(' + '))}</p>
        <div class="gs-sug-prod">${prodImg(sug.product)}
          <span class="gs-sug-info"><span class="gs-sug-brand">${esc(sug.product.brand || '')}</span><span class="gs-sug-name">${esc(ProductName.withoutBrand(sug.product.brand, sug.product.name))}</span>
          <span class="gs-sug-meta">${sug.result.score}/${sug.result.total} actifs glass skin${sug.product.price != null ? ' · ' + Number(sug.product.price).toFixed(2).replace('.', ',') + ' €' : ''}</span></span></div>
        ${(typeof ProductCatalog !== 'undefined' && ProductCatalog.openProductModal) ? `<button type="button" class="gs-sug-btn" onclick="ProductCatalog.openProductModal('${esc(sug.product.id)}')">Voir le produit</button>` : ''}
      </div>` : '';
    return `<div class="scan-wrap gs-result">
      <div class="gs-prod">${prodImg(own, S.photo)}<div class="gs-prod-txt"><span class="gs-prod-name">${esc(fullName(p))}</span>${via ? `<span class="gs-prod-via">${r.count} ingrédients lus · ${via}</span>` : ''}</div></div>
      <p class="gs-score"><strong>${r.score}/${r.total}</strong> actifs glass skin</p>
      <p class="gs-verdict">${esc(r.verdict)}</p>
      <ul class="gs-list">${r.core.map(x => row(x, false)).join('')}</ul>
      ${bonus.length ? `<p class="gs-bonus-h">En bonus, selon ta peau</p><ul class="gs-list gs-list--bonus">${bonus.map(x => row(x, true)).join('')}</ul>` : ''}
      ${sugHtml}
      <div class="scan-actions">
        <button class="btn btn-dark scan-cta" onclick="GlassSkinScan.reset()">Scanner un autre produit</button>
        <button class="btn btn-outline scan-cta" onclick="GlassSkinScan.addWish()"${S.wished ? ' disabled' : ''}>${S.wished ? 'Dans ta liste d’envies ♥' : 'Ajouter à ma liste d’envies'}</button>
      </div></div>`;
  }
  function nextMonthLabel() { const d = new Date(); return ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][(d.getMonth() + 1) % 12]; }
  function vLimit() {
    const g = G(), n = (S.quota && S.quota.limit) || (g ? g.FREE_PER_MONTH : 3);
    // L'offre payante n'existe que sur le site web (Apple interdit un paiement externe dans l'app iPhone) et seulement quand le tarif est créé dans Stripe.
    const offer = (g && g.OFFER && g.OFFER.enabled && !isNative()) ? `<div class="scan-actions"><button class="btn btn-dark scan-cta" onclick="GlassSkinScan.checkout()">${esc(g.OFFER.label)}</button></div>` : '';
    return `<div class="scan-wrap">${head('Tu as utilisé tes ' + n + ' scans Glass Skin gratuits de ce mois-ci. Ils reviennent le 1er ' + nextMonthLabel() + '.')}
      ${offer}
      <button type="button" class="scan-byname" onclick="showScreen('home')">← Retour à l’accueil</button></div>`;
  }

  // ─── Actions ──────────────────────────────────────────────────
  function login() { if (typeof openAuthModal === 'function') openAuthModal('login', () => initScreen()); }
  function gate() {
    if (!uid()) { S.view = 'login'; render(); return false; }
    if (S.quota && S.quota.remaining === 0) { S.view = 'limit'; render(); return false; }
    return true;
  }
  function byName() { if (!gate()) return; S.product = { brand: '', name: '', category: 'other' }; S.notRecognized = false; S.photo = null; S.view = 'name'; render(); }
  function submitName() {
    const brand = (document.getElementById('gsBrand') || {}).value || '', name = (document.getElementById('gsName') || {}).value || '';
    if (!String(name).trim()) { toast('Écris au moins le nom du produit', 'warning'); return; }
    S.product = { brand: String(brand).trim(), name: String(name).trim(), category: 'other' };
    S.scanId = S.scanId || newId();
    findCompo();
  }

  function readFile(input, then) {
    const f = input.files && input.files[0]; input.value = '';
    if (!f) return;
    if (!gate()) return;
    const rd = new FileReader();
    rd.onload = e => then(e.target.result);
    rd.onerror = () => toast('Lecture de la photo impossible. Réessaie.', 'error');
    rd.readAsDataURL(f);
  }
  function onFile(input) { readFile(input, raw => scan(raw)); }
  function onInciFile(input) { readFile(input, raw => inciPhoto(raw)); }

  async function scan(rawIn) {
    if (S.busy || !gate()) return;
    const SP = (typeof ScanProduct !== 'undefined') ? ScanProduct : null;
    if (!SP || !SP._compress) return;
    const raw = rawIn || await SP._capturePhoto();
    if (!raw) return;   // annulé
    if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) { toast('Sans ton accord, la photo n’est pas envoyée à notre IA.', 'info', 4500); return; }
    S.busy = true; S.scanId = newId(); S.view = 'loading'; S.msg = 'Glow Up regarde ton produit…'; render();
    try {
      const photo = await SP._compress(raw);
      S.photo = SP._thumb ? await SP._thumb(photo) : null;
      const resp = await fetch(apiUrl('/api/identifyProduct'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo }) });
      const prod = await resp.json().catch(() => null);
      S.busy = false;
      if (!resp.ok || !prod || (!prod.brand && !prod.name)) { S.product = { brand: '', name: '', category: 'other' }; S.notRecognized = true; S.view = 'name'; render(); return; }
      S.product = { brand: prod.brand || '', name: prod.name || '', category: prod.category || 'other' };
      await findCompo();
    } catch (e) { S.busy = false; S.view = 'intro'; render(); try { console.warn('[GlassSkin] scan échoué :', e && e.stack || e); } catch (_) {} toast('Le scan n’a pas abouti (' + String((e && e.message) || e).slice(0, 80) + '). Réessaie.', 'error', 7000); }
  }

  // La composition : fiche du catalogue, sinon recherche automatique, sinon photo de la liste d'ingrédients
  async function findCompo() {
    const p = S.product, SP = (typeof ScanProduct !== 'undefined') ? ScanProduct : null;
    S.view = 'loading'; S.msg = 'Glow Up lit sa liste d’ingrédients…'; render();
    const own = (SP && SP._ownEntry) ? SP._ownEntry(p) : null;
    S.own = own;
    const list = own && Array.isArray(own.inciNormalized) && own.inciNormalized.length >= 5 ? own.inciNormalized : (own && own.inciRaw ? own.inciRaw : null);
    if (list && G().evaluate(list).readable) return show(list, 'catalogue');
    const r = await post('/api/inci', { mode: 'scan', from: 'glass', searchId: S.scanId, brand: p.brand || '', name: p.name || '' }, 45000);
    if (r.status === 429 && r.data && r.data.error === 'glass-quota') { S.quota = r.data.quota; S.view = 'limit'; render(); return; }
    if (r.status === 401) { S.view = 'login'; render(); return; }
    const d = r.ok && r.data;
    if (d && d.found && Array.isArray(d.inciList) && d.inciList.length >= 8) return show(d.inciList, 'web');
    S.view = 'inci'; render();
  }
  async function inciPhoto(rawIn) {
    const SP = (typeof ScanProduct !== 'undefined') ? ScanProduct : null;
    if (S.busy || !SP || !SP._compress) return;
    const raw = rawIn || await SP._capturePhoto();
    if (!raw) return;
    if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) { toast('Photo non envoyée', 'info'); return; }
    S.busy = true; S.view = 'loading'; S.msg = 'Glow Up lit la liste d’ingrédients…'; render();
    const photo = await SP._compress(raw);
    const r = await post('/api/inci', { mode: 'photo', from: 'glass', searchId: S.scanId, photo }, 40000);
    S.busy = false;
    if (r.status === 429 && r.data && r.data.error === 'glass-quota') { S.quota = r.data.quota; S.view = 'limit'; render(); return; }
    const d = r.ok && r.data;
    if (d && d.found && Array.isArray(d.inciList) && d.inciList.length >= 5) return show(d.inciList, 'photo');
    S.view = 'inci'; render();
    toast('Liste illisible : reprends la photo de plus près, bien nette.', 'warning', 4500);
  }

  // Le résultat s'affiche : c'est à ce moment que le scan est compté (une seule fois), par le serveur
  async function show(list, via) {
    const g = G(), res = g.evaluate(list);
    if (!res.readable) { S.view = 'inci'; render(); return; }
    const c = await post('/api/inci', { mode: 'glassCount', searchId: S.scanId }, 12000);
    if (c.status === 429) { S.quota = (c.data && c.data.quota) || S.quota; S.view = 'limit'; render(); return; }
    if (c.status === 401) { S.view = 'login'; render(); return; }
    if (c.ok && c.data && c.data.quota) S.quota = c.data.quota;
    res.count = Array.isArray(list) ? list.length : String(list).split(',').filter(x => x.trim()).length;
    S.result = res; S.via = via; S.wished = false;
    const a = answers(), pregnant = (a.labels || []).indexOf('grossesse') >= 0, MA = (typeof MissingActive !== 'undefined') ? MissingActive : null;
    S.suggestion = g.suggest(res, {
      catalog: catalog(), answers: a, category: (S.own && S.own.category) || (S.product && S.product.category), excludeId: S.own && S.own.id,
      filter: (typeof AgeGuard !== 'undefined') ? (l => AgeGuard.filter(l, AgeGuard.age(a))) : null,
      unsafe: (pregnant && MA) ? (p => ['retinoid', 'salicylic_acid', 'glycolic_acid', 'lactic_acid'].some(k => MA.has(p, k))) : null
    });
    S.view = 'result'; render();
  }

  async function addWish() {
    const p = S.product, own = S.own, r = S.result;
    if (!p || !r || S.wishing || typeof Wishlist === 'undefined') return;
    S.wishing = true;
    try {
      const res = await Wishlist.add({ brand: p.brand || (own && own.brand) || '', name: p.name || (own && own.name) || '', category: (own && own.category) || p.category || 'other', catId: own ? own.id : null,
        imageUrl: own && own.imageUrl ? own.imageUrl : null, thumb: (own && own.imageUrl) ? null : (S.photo || null), verdict: 'unknown',
        why: (r.score + '/' + r.total + ' actifs glass skin. ' + r.verdict).slice(0, 160), actifs: r.core.filter(x => x.ok).map(x => ({ id: x.id, fr: x.label, pos: null })) });
      if (res.reason === 'full') toast('Ta liste d’envies est pleine (' + Wishlist.MAX + ' produits) : retires-en un pour en ajouter un autre.', 'info', 5000);
      else if (res.reason === 'dup') { S.wished = true; toast('Ce produit est déjà dans ta liste d’envies ✦', 'info', 2800); }
      else { S.wished = true; toast('Ajouté à ta liste d’envies ♥', 'success', 2600); }
    } finally { S.wishing = false; render(); }
  }

  // Offre payante : site web seulement, et seulement si le tarif existe (lib/glassSkin.js, OFFER.enabled)
  async function checkout() {
    const g = G(); if (!g || !g.OFFER.enabled || isNative()) return;
    toast('Redirection vers le paiement…', 'info', 2000);
    const r = await post('/api/createCheckout', { priceKey: g.OFFER.priceKey }, 20000);
    if (r.ok && r.data && r.data.url) window.location.href = r.data.url; else toast('Le paiement n’a pas pu s’ouvrir. Réessaie plus tard.', 'error');
  }

  return { initScreen, render, reset, login, scan, onFile, onInciFile, byName, submitName, inciPhoto, addWish, checkout };
})();
if (typeof window !== 'undefined') window.GlassSkinScan = GlassSkinScan;
