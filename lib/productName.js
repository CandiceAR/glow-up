/* ============================================================
   productName.js — Nom d'un produit à AFFICHER : « Marque Nom », sans répéter la marque.
   Beaucoup de fiches ont déjà la marque dans le nom (« Beauty of Joseon Dynasty Cream ») :
   la marque n'est ajoutée devant que si le nom ne commence pas déjà par elle
   (comparaison insensible à la casse, aux accents et à la ponctuation : « La Roche-Posay » = « LA ROCHE POSAY »).
   Sert UNIQUEMENT à l'affichage (et aux recherches web) — jamais aux identifiants ni aux comparaisons.
   Double export : global navigateur (window.ProductName) + module Node.
   ============================================================ */
(function (root) {
  'use strict';
  const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  /** display('Beauty of Joseon', 'Beauty of Joseon Dynasty Cream') → 'Beauty of Joseon Dynasty Cream'
   *  display('Augustinus Bader', 'The Cream') → 'Augustinus Bader The Cream' */
  function display(brand, name) {
    const b = String(brand == null ? '' : brand).trim(), n = String(name == null ? '' : name).trim();
    if (!b) return n;
    if (!n) return b;
    const fb = fold(b), fn = fold(n);
    if (fb && (fn === fb || fn.startsWith(fb + ' '))) return n;
    return b + ' ' + n;
  }

  const api = { display, fold };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ProductName = api;
  if (typeof globalThis !== 'undefined') globalThis.ProductName = api;   // navigateur : globalThis === window
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
