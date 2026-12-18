/* ============================================================
   wishlist.js — « Ma liste d'envies » : les produits scannés qu'elle veut garder pour plus tard (10 produits au plus).
   • Données : champ « wishlist » du document users/{uid} (Firebase) : UNE entrée par produit, écrite et supprimée individuellement
     (un ajout ne peut jamais écraser ni polluer les autres, même depuis deux appareils). Copie locale pour l'affichage immédiat.
     Invitée : liste sur l'appareil, rejointe à son compte à la connexion.
   • Ce n'est PAS le cœur « J'adore, à garder » de « Ma routine actuelle » (autre fonction, intacte).
   • Le rappel « doublon » est RECALCULÉ à chaque affichage avec ce qu'elle possède à ce moment-là.
   ============================================================ */

const Wishlist = (() => {
  'use strict';

  const MAX = 10;
  const KEY = 'glow_wishlist_v1';             // + « _<uid> » si connectée
  let _m = null;                              // { id: item }

  const _uid = () => (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid) || null;
  const _key = () => (_uid() ? KEY + '_' + _uid() : KEY);
  const _ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function _hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  // Entrée complète et normalisée (tous les champs toujours présents)
  function _item(p, id) {
    return {
      id, name: String(p.name || '').slice(0, 120), brand: String(p.brand || '').slice(0, 80), category: String(p.category || 'other').slice(0, 30),
      catId: p.catId || null, imageUrl: p.imageUrl || null, thumb: (typeof p.thumb === 'string' && p.thumb.length < 12000) ? p.thumb : null,
      verdict: ['green', 'orange', 'red', 'unknown'].indexOf(p.verdict) >= 0 ? p.verdict : 'unknown', why: String(p.why || '').slice(0, 160),
      actifs: (p.actifs || []).slice(0, 8).map(a => ({ id: String(a.id || ''), fr: String(a.fr || ''), pos: a.pos || null })),
      addedAt: p.addedAt || new Date().toISOString()
    };
  }
  function _map() {
    if (_m) return _m;
    try { const j = JSON.parse(_ls.get(_key()) || '{}'); _m = (j && typeof j === 'object' && !Array.isArray(j)) ? j : {}; } catch (e) { _m = {}; }
    return _m;
  }
  function _save() { if (!_ls.set(_key(), JSON.stringify(_map()))) console.error('[Wishlist] écriture locale impossible'); }

  function list() { return Object.values(_map()).sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt))); }
  function count() { return Object.keys(_map()).length; }
  function find(p) {
    if (!p) return null;
    const id = p.id || null;
    return list().find(it => (id && it.id === id) || (p.catId && it.catId === p.catId) || (typeof SameProduct !== 'undefined' && SameProduct.same({ brand: p.brand, name: p.name }, { brand: it.brand, name: it.name }))) || null;
  }
  function has(p) { return !!find(p); }

  // ─── Ajout / retrait : appareil + compte ──────────────────────
  async function add(p) {
    if (find(p)) return { ok: false, reason: 'dup' };
    if (count() >= MAX) return { ok: false, reason: 'full' };
    const id = 'w_' + slug((p.brand || '') + ' ' + (p.name || '')).slice(0, 48) + '_' + _hash(((p.brand || '') + '|' + (p.name || '')).toLowerCase());
    const it = _item(p, id);
    _map()[id] = it; _save(); refreshBadges();
    let cloudFailed = false, error = null;
    const uid = _uid();
    if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.saveWish) {
      const r = await FirestoreProfile.saveWish(uid, it);
      if (r && r.ok === false) { cloudFailed = true; error = r.error; console.error('[Wishlist] enregistrement sur le compte échoué', r.error); }
    }
    return { ok: true, reason: 'saved', id, cloudFailed, error };
  }
  async function remove(id) {
    if (!_map()[id]) return { ok: true };
    delete _map()[id]; _save(); refreshBadges();
    const uid = _uid();
    if (uid && typeof FirestoreProfile !== 'undefined' && FirestoreProfile.deleteWish) {
      const r = await FirestoreProfile.deleteWish(uid, id);
      if (r && r.ok === false) { console.error('[Wishlist] suppression sur le compte échouée', r.error); if (typeof showToast === 'function') showToast("Retiré sur cet appareil, mais pas encore sur ton compte. Vérifie ta connexion.", 'error', 5500); return { ok: false, error: r.error }; }
    }
    return { ok: true };
  }
  async function removeAndRefresh(id) { await remove(id); render(); }

  // ─── Connexion : on retrouve la liste du compte, et celle de l'invitée la rejoint ───
  async function syncFromCloud(uid) {
    if (!uid || typeof FirestoreProfile === 'undefined' || !FirestoreProfile.loadWish) return;
    try {
      const remote = await FirestoreProfile.loadWish(uid);          // { id: item } ou null si la lecture a échoué
      if (remote === null) return;                                    // lecture impossible : on garde l'affichage local, on n'écrase rien
      _m = null;
      const guest = (() => { try { const j = JSON.parse(_ls.get(KEY) || '{}'); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; } })();
      const merged = {};
      Object.keys(remote).forEach(id => { if (remote[id] && remote[id].name) merged[id] = _item(remote[id], id); });
      // produits ajoutés en invitée : ils rejoignent le compte (dans la limite de 10)
      for (const id of Object.keys(guest)) {
        if (Object.keys(merged).length >= MAX) break;
        if (merged[id] || !guest[id] || !guest[id].name) continue;
        merged[id] = _item(guest[id], id);
        await FirestoreProfile.saveWish(uid, merged[id]);
      }
      _ls.del(KEY);
      _m = merged; _save(); refreshBadges();
    } catch (e) { console.error('[Wishlist] lecture du compte impossible', e && e.message); }
  }

  // ─── Affichage ────────────────────────────────────────────────
  const VERDICT = { green: ['✅', 'Fait pour toi'], orange: ['⚠️', 'Pas idéal'], red: ['❌', 'Pas adapté'], unknown: ['🤔', 'À analyser'] };
  const _date = iso => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };

  function refreshBadges() {
    try { document.querySelectorAll('.js-wl-count').forEach(el => { el.textContent = count(); }); } catch (e) {}
  }
  function profilCard() {
    return `<button type="button" class="pf-wl" onclick="showScreen('wishlist')"><span>💗 Ma liste d'envies</span><strong>${count()}/${MAX}</strong></button>`;
  }
  function _dupLine(it) {
    let d = null;
    try { if (typeof ScanProduct !== 'undefined' && ScanProduct.duplicateWithOwned) d = ScanProduct.duplicateWithOwned({ brand: it.brand, name: it.name, category: it.category, actifs: it.actifs }); } catch (e) {}
    if (!d) return '';
    return d.same ? '<p class="wl-dup">🔁 Il est déjà dans ta routine.</p>' : `<p class="wl-dup">🔁 Doublon avec « ${esc(d.label)} » dans ta routine.</p>`;
  }
  function _card(it) {
    const v = VERDICT[it.verdict] || VERDICT.unknown;
    const img = it.imageUrl ? `<img src="${esc(it.imageUrl)}" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode('🧴'))">` : (it.thumb ? `<img src="${esc(it.thumb)}" alt="">` : '🧴');
    return `<li class="wl-card">
      <div class="wl-img">${img}</div>
      <div class="wl-main">
        <span class="wl-brand">${esc(it.brand)}</span>
        <span class="wl-name">${esc(ProductName.withoutBrand(it.brand, it.name))}</span>
        <span class="wl-chip wl-chip--${esc(it.verdict)}">${v[0]} ${v[1]}</span>
        <span class="wl-date">Ajouté le ${esc(_date(it.addedAt))}</span>
        ${_dupLine(it)}
        <div class="wl-actions">
          <button type="button" class="btn btn-dark wl-btn" data-id="${esc(it.id)}" onclick="Wishlist.toRoutine(this.dataset.id)">Passer dans ma routine</button>
          <button type="button" class="btn btn-outline wl-btn" data-id="${esc(it.id)}" onclick="Wishlist.dupe(this.dataset.id)">Voir un dupe</button>
          <button type="button" class="wl-remove" data-id="${esc(it.id)}" onclick="Wishlist.removeAndRefresh(this.dataset.id)">Retirer</button>
        </div>
      </div>
    </li>`;
  }
  function render() {
    const c = document.getElementById('wishlistContent');
    if (!c) return;
    const items = list();
    c.innerHTML = `<div class="wl-wrap">
      <h1 class="wl-title">💗 Ma liste d'envies <span>(${items.length}/${MAX})</span></h1>
      <p class="wl-sub">Les produits qui te font envie, gardés pour plus tard. Le rappel « doublon » se met à jour avec ta routine.</p>
      ${items.length ? `<ul class="wl-list">${items.map(_card).join('')}</ul>`
        : `<div class="wl-empty"><p>Ta liste est vide pour l'instant.</p><p>Scanne un produit et touche le cœur pour le garder ici.</p><button type="button" class="btn btn-dark" onclick="showScreen('scan-product')">📷 Scanner un produit</button></div>`}
      ${items.length >= MAX ? `<p class="wl-full">Ta liste est pleine : retires-en un pour en ajouter un autre.</p>` : ''}
      ${items.length ? `<button type="button" class="scan-again" onclick="showScreen('scan-product')">📷 Scanner un autre produit</button>` : ''}
    </div>`;
    refreshBadges();
  }
  function initScreen() { render(); }

  // Actions par produit
  const _byId = id => _map()[id] || null;
  function toRoutine(id) {
    const it = _byId(id); if (!it || typeof ScanProduct === 'undefined') return;
    if (typeof showScreen === 'function') showScreen('scan-product');                // écran de résultat à jour : elle choisit « Ajouter » ou « Remplacer »
    ScanProduct.analyzeProduct({ brand: it.brand, name: it.name, category: it.category, keyActives: (it.actifs || []).map(a => a.fr) }, { fromWish: id, thumb: it.thumb || null });
  }
  function dupe(id) {
    const it = _byId(id); if (!it) return;
    if (typeof DupeFinder !== 'undefined' && DupeFinder.startFromScan) DupeFinder.startFromScan({ brand: it.brand, name: it.name, category: it.category });
  }

  if (typeof window !== 'undefined') setTimeout(refreshBadges, 0);

  return { MAX, list, count, has, find, add, remove, removeAndRefresh, syncFromCloud, initScreen, render, refreshBadges, profilCard, toRoutine, dupe };
})();

if (typeof window !== 'undefined') window.Wishlist = Wishlist;
