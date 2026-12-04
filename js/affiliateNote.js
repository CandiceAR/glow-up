/* ============================================================
   affiliateNote.js — « Lien affilié » sous CHAQUE bouton qui mène à Amazon (obligation du Programme Partenaires Amazon : on ne cache pas qu'un lien est affilié).
   Un seul endroit pour tout l'appli : au chargement puis à chaque affichage de nouveaux produits (routine, fiche produit, dupes, résultats…).
   • un lien est « Amazon affilié » s'il va vers amazon.* avec un identifiant ?tag= (ou rel="sponsored")
   • un lien qui englobe toute une carte (image, blocs) est ignoré : ses boutons ont leur propre mention
   • la mention est un petit texte placé juste après le bouton, sans rien déplacer : sur une ligne de boutons elle passe en dessous
   Aucune donnée n'est lue ni envoyée : c'est de l'affichage seulement.
   ============================================================ */
(function (root) {
  'use strict';
  const NOTE = 'Lien affilié';

  function isAffiliate(a) {
    const href = a.getAttribute('href') || '';
    if (!/^https?:\/\/(www\.)?amazon\.[a-z.]+\//i.test(href)) return false;
    return /[?&]tag=/.test(href) || /(^|\s)sponsored(\s|$)/.test(a.getAttribute('rel') || '');
  }

  function decorate(scope) {
    const doc = (scope && scope.ownerDocument) || root.document;
    if (!doc) return 0;
    let added = 0;
    (scope || doc).querySelectorAll('a[href*="amazon."]').forEach(a => {
      if (a.getAttribute('data-aff-note')) return;
      a.setAttribute('data-aff-note', '1');
      if (!isAffiliate(a)) return;
      if (a.closest && a.closest('[data-aff-skip]')) return;                      // écran de routine : la mention est affichée UNE fois, en bas de page
      if (a.querySelector('div, img, section, figure, ul')) return;               // lien-carte : on ne le double pas
      const next = a.nextElementSibling;
      if (next && next.classList && next.classList.contains('aff-note')) return;
      const n = doc.createElement('small');
      n.className = 'aff-note'; n.textContent = NOTE;
      try {
        const cs = root.getComputedStyle(a);
        if (cs && cs.display === 'inline') n.className += ' aff-note--inline';       // lien dans une phrase : la mention suit sur la même ligne
        const p = a.parentElement, ps = p && root.getComputedStyle(p);
        if (ps && /flex/.test(ps.display) && ps.flexWrap === 'nowrap') p.style.flexWrap = 'wrap';   // une ligne de boutons : la mention passe dessous
      } catch (e) { /* affichage seulement */ }
      a.insertAdjacentElement('afterend', n);
      added++;
    });
    return added;
  }

  let _t = null;
  function schedule() { if (_t) return; _t = setTimeout(() => { _t = null; try { decorate(); } catch (e) {} }, 120); }
  function start() {
    if (!root.document || !root.document.body) return;
    decorate();
    try { new root.MutationObserver(schedule).observe(root.document.body, { childList: true, subtree: true }); } catch (e) { /* anciens navigateurs : une seule passe */ }
  }
  const api = { NOTE, isAffiliate, decorate, start };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.AffiliateNote = api; if (root.document) { if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start); else start(); } }
})(typeof window !== 'undefined' ? window : null);
