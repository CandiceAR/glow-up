/* ============================================================
   tests/affiliatenote.test.js — « Lien affilié » sous chaque bouton Amazon + phrase officielle du Programme Partenaires (pied de page, pages dupes, confidentialité)
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// Mini DOM : juste ce qu'utilise js/affiliateNote.js
class El {
  constructor(tag, attrs, display) { this.tag = tag; this.attrs = Object.assign({}, attrs); this.children = []; this.parentElement = null; this.display = display || 'block'; this.flexWrap = 'nowrap'; this.style = {}; this.className = ''; this.textContent = ''; this.ownerDocument = null; }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  get classList() { const s = this; return { contains: c => (s.className || '').split(/\s+/).includes(c) }; }
  append(c) { c.parentElement = this; c.ownerDocument = this.ownerDocument; this.children.push(c); return c; }
  get nextElementSibling() { const p = this.parentElement; if (!p) return null; return p.children[p.children.indexOf(this) + 1] || null; }
  insertAdjacentElement(where, el) { const p = this.parentElement; el.parentElement = p; el.ownerDocument = this.ownerDocument; p.children.splice(p.children.indexOf(this) + 1, 0, el); return el; }
  all() { return this.children.reduce((a, c) => a.concat([c], c.all()), []); }
  querySelector(sel) { const tags = sel.split(',').map(s => s.trim()); return this.all().find(c => tags.includes(c.tag)) || null; }
  querySelectorAll(sel) { return this.all().filter(c => c.tag === 'a' && /amazon\./.test(c.getAttribute('href') || '')); }
}
const doc = { createElement: t => { const e = new El(t); e.ownerDocument = doc; return e; }, readyState: 'complete', body: null, addEventListener() {} };
const body = new El('body'); body.ownerDocument = doc; doc.body = body; doc.querySelectorAll = sel => body.querySelectorAll(sel);
const ctx = { document: doc, getComputedStyle: e => ({ display: e.display, flexWrap: e.flexWrap }), setTimeout, clearTimeout, console };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(read('js/affiliateNote.js'), ctx, { filename: 'js/affiliateNote.js' });
const AN = ctx.AffiliateNote;
const TAGGED = 'https://www.amazon.fr/dp/B0G2N164LF?tag=glowupapp21-21';
const mkA = (href, rel, display) => { const a = new El('a', { href, rel: rel || '' }, display || 'block'); a.ownerDocument = doc; return a; };

(() => {
  console.log('── Quels liens reçoivent « Lien affilié » ──');
  check('lien Amazon avec identifiant → affilié', AN.isAffiliate(mkA(TAGGED)));
  check('lien Amazon marqué « sponsored » → affilié', AN.isAffiliate(mkA('https://www.amazon.fr/dp/B0G2N164LF', 'noopener nofollow sponsored')));
  check('lien d’un autre site (comparateur de prix) → pas concerné', !AN.isAffiliate(mkA('https://www.google.com/search?q=creme&tbm=shop')));
  check('lien Amazon sans identifiant ni « sponsored » → pas affilié', !AN.isAffiliate(mkA('https://www.amazon.fr/dp/B0G2N164LF')));

  console.log('\n── La mention est ajoutée juste sous le bouton ──');
  const card = body.append(new El('div', {}, 'flex')); card.display = 'flex';
  const compare = card.append(mkA('https://www.google.com/search?q=x'));
  const buy = card.append(mkA(TAGGED, 'noopener nofollow sponsored'));
  const added = AN.decorate();
  const after = buy.nextElementSibling;
  check('1 mention ajoutée, juste après le bouton « Acheter »', added === 1 && after && after.classList.contains('aff-note') && after.textContent === 'Lien affilié' && after.tag === 'small');
  check('le bouton « Comparer les prix » n’a pas de mention', !(compare.nextElementSibling && compare.nextElementSibling.classList.contains('aff-note')));
  check('une ligne de boutons peut passer à la ligne (la mention se met dessous)', card.style.flexWrap === 'wrap');
  check('on ne l’ajoute jamais deux fois (nouveaux affichages)', AN.decorate() === 0 && card.children.filter(c => c.classList.contains('aff-note')).length === 1);

  console.log('\n── Cas particuliers ──');
  const wrap = body.append(new El('div'));
  const big = wrap.append(mkA(TAGGED, 'sponsored')); big.append(new El('div'));                 // lien qui englobe toute une carte
  const inl = wrap.append(mkA(TAGGED, 'sponsored', 'inline'));
  AN.decorate();
  check('un lien qui englobe toute une carte n’est pas doublé (ses boutons ont leur mention)', !(big.nextElementSibling && big.nextElementSibling.classList.contains('aff-note')));
  check('un lien dans une phrase : la mention suit sur la même ligne', inl.nextElementSibling && inl.nextElementSibling.className.includes('aff-note--inline'));
  const later = body.append(new El('div')); later.append(mkA('https://www.amazon.fr/dp/B000000001?tag=glowupapp21-21', 'sponsored'));
  check('un produit affiché plus tard (routine, fenêtre produit…) reçoit aussi sa mention', AN.decorate() === 1);

  console.log('\n── Phrase officielle du Programme Partenaires Amazon ──');
  const SENT = 'En tant que Partenaire Amazon, je réalise un bénéfice sur les achats remplissant les conditions requises.';
  check('pied de page de l’appli', read('index.html').includes(SENT));
  check('page confidentialité', read('confidentialite/index.html').includes(SENT));
  check('chaque page dupe (bouton « Voir … sur Amazon »)', fs.readdirSync(path.join(ROOT, 'dupes'), { withFileTypes: true }).filter(d => d.isDirectory()).every(d => { const h = read('dupes/' + d.name + '/index.html'); return !/amazon\.fr/.test(h) || h.includes(SENT); }));
  check('le générateur de pages dupes aussi (les prochaines pages l’auront)', read('build-dupes.js').includes(SENT));
  check('le script est chargé par l’appli et mis en cache hors ligne', /js\/affiliateNote\.js/.test(read('index.html')) && /affiliateNote\.js/.test(read('sw.js')));
  done('Lien affilié');
})();
