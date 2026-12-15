/* ============================================================
   routineScreen.js — Refonte de l'écran « routine générée » : on vend un ACTIF, pas un produit. L'actif est fixe, le produit est interchangeable.
   AFFICHAGE SEULEMENT : aucune logique de génération de routine n'est ici (voir rulesEngine.js, routineRenderer.js, lib/flagship.js).
   • header : titre + diagnostic de 2 lignes (la 2e : la météo du jour)
   • frise « TES N ACTIFS » : une pastille par actif de la routine ; l'actif phare choisi est en terracotta plein
   • stepCard : « 02 · SÉRUM · MATIN » → l'ACTIF en grand → bénéfice → « Pour toi » → produit en petit → dupe en une ligne → UN bouton → 2 blocs repliés
   • budget en deux niveaux : l'essentiel (3 produits prioritaires) et la routine complète
   L'actif affiché vient de la LISTE D'INGRÉDIENTS du produit (lib/stepActive.js), jamais du titre de l'étape.
   ============================================================ */
const RoutineScreen = (() => {
  'use strict';

  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = n => String(Number(n).toFixed(2)).replace('.', ',') + ' €';
  const SA = () => (typeof StepActive !== 'undefined' ? StepActive : null);
  const answers = () => (typeof AppState !== 'undefined' && AppState.questionnaire && AppState.questionnaire.answers) || {};
  const TYPE_LABEL = { cleanser: 'NETTOYANT', toner: 'LOTION', serum: 'SÉRUM', treatment: 'SOIN CIBLÉ', exfoliant: 'EXFOLIANT', moisturizer: 'CRÈME', eye: 'CONTOUR DES YEUX', spf: 'PROTECTION SOLAIRE',
    oil: 'HUILE', mask: 'MASQUE', nightmask: 'MASQUE DE NUIT', eyepatch: 'PATCHS YEUX', lipbalm: 'BAUME LÈVRES' };
  const SHORT_CONCERN = { rides: 'rides', fermete: 'perte de fermeté', taches: 'taches', eclat: 'teint terne', deshydratation: 'déshydratation', secheresse: 'sécheresse', rougeurs: 'rougeurs',
    pores: 'pores visibles', acne: 'imperfections', cernes: 'cernes', anti_age: 'prévention anti-âge' };
  const SKIN = { normale: 'normale', grasse: 'grasse', seche: 'sèche', mixte: 'mixte', sensible: 'sensible' };
  const UNDERTONE = { cool: 'sous-ton froid', warm: 'sous-ton chaud', neutral: 'sous-ton neutre', froid: 'sous-ton froid', chaud: 'sous-ton chaud', neutre: 'sous-ton neutre' };

  // ── Diagnostic : ligne 1 (peau, sous-ton, préoccupations) ; ligne 2 = météo, remplie après coup ──
  function diagLine1() {
    const a = answers(), f = (typeof AppState !== 'undefined' && AppState.face && AppState.face.skinAnalysis) || {};
    const skin = SKIN[a.skinType || (f.skinType && f.skinType.type)] || null;
    const ut = UNDERTONE[(f.undertone && f.undertone.type) || ''] || null;
    const tags = [].concat(a.complexes || [], a.concerns || []).filter((x, i, s) => s.indexOf(x) === i).map(t => SHORT_CONCERN[t]).filter(Boolean).slice(0, 2);
    const parts = [skin ? 'Peau ' + skin : 'Ta peau'].concat(ut ? [ut] : [], tags);
    return parts.join(', ') + '.';
  }
  function header(routine, opts) {
    const edit = (typeof RoutineEdit !== 'undefined') ? '<button type="button" class="rs-link" onclick="RoutineEdit.open()">Modifier ma routine</button>' : '';
    return `<header class="rs-head">
      <p class="rs-kicker">Ta routine personnalisée</p>
      <h1 class="rs-title">${esc(routine.ruleName || 'Ta routine')}</h1>
      <p class="rs-diag">${esc(diagLine1())}<br><span id="rsWeather" class="rs-weather">${(opts && opts.weatherHtml) || ''}</span></p>
      ${edit}
    </header>`;
  }
  // 2e ligne : « Aujourd'hui à Lyon, 6 °C : texture riche, UV 1 » (même source que l'ancienne carte météo : ville + Open-Meteo, rien d'envoyé de plus)
  async function mountWeather() {
    const el = document.getElementById('rsWeather'); if (!el) return;
    try {
      if (typeof DailySkin === 'undefined') return;
      const city = DailySkin.getCity();
      if (!city) { el.innerHTML = '<a href="#" onclick="showScreen(\'profil\'); return false;">Ajoute ta ville dans Mon profil</a> pour adapter ta routine à la météo du jour.'; return; }
      const w = await DailySkin.getWeather(city), DA = window.DailyAdjust, n = DA && DA.normalizeWeather ? DA.normalizeWeather(w || {}) : (w || {});
      const again = document.getElementById('rsWeather'); if (!again) return;
      const bits = [];
      if (n.temp != null && n.temp <= 8) bits.push('texture riche'); else if (n.temp != null && n.temp >= 26) bits.push('texture légère');
      if (n.uv != null) bits.push('UV ' + Math.round(n.uv));
      again.textContent = n.temp != null ? 'Aujourd’hui à ' + city.name + ', ' + Math.round(n.temp) + ' °C' + (bits.length ? ' : ' + bits.join(', ') : '') + '.' : '';
    } catch (e) { /* la routine s'affiche sans la météo */ }
  }

  // ── Frise « TES N ACTIFS » ──
  function frise(items) {
    const seen = new Set(), chips = [];
    const phare = (answers().flagshipActive && answers().flagshipActive !== 'none') ? { hyaluronic: 'ha', retinoid: 'retinoid', vitaminec: 'vitc', niacinamide: 'niacinamide', ceramide: 'ceramide', spf: 'spf' }[answers().flagshipActive] : null;
    (items || []).forEach(it => { if (it && it.real && it.id && !seen.has(it.id)) { seen.add(it.id); chips.push(it); } });
    if (!chips.length) return '';
    chips.sort((a, b) => (b.id === phare) - (a.id === phare));
    // Habillage v2 : carte verre, numéro dans une pastille pêche, image de l'actif à droite quand elle existe (visuel seulement)
    const html = chips.map((c, i) => {
      const img = GU2_IMG[c.id] ? `<img class="gu2-actif-img" src="assets/gu2/${GU2_IMG[c.id]}.webp" alt="" aria-hidden="true" loading="lazy">` : '';
      return `<li class="rs-chip gu2-actif${c.id === phare ? ' rs-chip--phare' : ''}"><span class="gu2-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>`
        + `<span class="gu2-actif-txt"><span class="gu2-actif-name">${esc(c.fr)}</span>${c.id === phare ? '<span class="gu2-phare">ton actif phare</span>' : ''}`
        + `${c.benefit ? `<span class="gu2-actif-benefit">${esc(c.benefit)}</span>` : ''}</span>${img}</li>`;
    }).join('');
    return `<section class="rs-frise gu2-actifs" aria-label="Tes actifs"><p class="rs-label">${chips.length > 1 ? 'TES ' + chips.length + ' ACTIFS' : 'TON ACTIF'}</p><ol class="rs-chips gu2-actifs-list">${html}</ol></section>`;
  }
  const GU2_IMG = { ceramide: 'gu-ceramides', retinoid: 'gu-retinol', spf: 'gu-spf', vitc: 'gu-vitamine-c', niacinamide: 'gu-niacinamide', ha: 'gu-tube' };

  // ── Budget en deux niveaux ──
  function budget(essential, full) {
    if (!(full && full.total > 0)) return '';
    const plur = n => n + ' produit' + (n > 1 ? 's' : '');
    return `<section class="rs-budget" aria-label="Budget">
      ${essential && essential.total > 0 ? `<div class="rs-b-row"><span class="rs-b-name">L’essentiel</span><strong>${eur(essential.total)}</strong><em>${plur(essential.count)}</em></div>` : ''}
      <div class="rs-b-row"><span class="rs-b-name">Routine complète</span><strong>${eur(full.total)}</strong><em>${plur(full.count)}</em></div>
    </section>`;
  }

  // ── Fiche d'une étape ──
  function productBlock(p) {
    const brand = String(p.brand || '').trim();
    let name = String(p.name || '');
    if (brand && name.toLowerCase().indexOf(brand.toLowerCase()) === 0) name = name.slice(brand.length).replace(/^[\s\-–:]+/, '') || name;   // la marque n'est pas répétée dans le nom
    const img = p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '';
    const meta = p.rating ? '★ ' + String(p.rating).replace('.', ',') : '';
    const price = p.price != null ? `<span class="rs-pprice">${eur(p.price)}</span>` : '';
    return `<div class="rs-product"><span class="rs-pimg">${img}</span><span class="rs-ptxt"><span class="rs-pbrand">${esc(brand)}</span><span class="rs-pname">${esc(name)}</span>${meta ? `<span class="rs-pmeta">${meta}</span>` : ''}</span>${price}</div>`;
  }
  function dupeLine(d) {
    if (!d || !d.dupe || !(d.savings > 0)) return '';
    const click = (d.dupe.id && typeof ProductCatalog !== 'undefined' && ProductCatalog.openProductModal) ? `onclick="ProductCatalog.openProductModal('${esc(d.dupe.id)}')"` : '';
    return `<button type="button" class="rs-dupe" ${click}>Même actif, −${esc(String(d.savings).replace('.', ','))} € avec le dupe <span aria-hidden="true">›</span></button>`;
  }
  /**
   * o : { index, section, step, product, kept, replaced, applyHtml, altsHtml, dupe (résultat de ProductCatalog.findDupe), isRetinolSoir }
   * Retourne { html, active } (active : l'actif affiché, pour la frise)
   */
  function stepCard(o) {
    const s = SA(), st = o.step, p = o.product || o.kept;
    const act = (s && p) ? s.mainActive(p, st, answers()) : { id: null, fr: (TYPE_LABEL[st.step] || '').toLowerCase(), benefit: '', others: [], real: false };
    const eyebrow = `${String(o.index).padStart(2, '0')} · ${TYPE_LABEL[st.step] || String(st.step || '').toUpperCase()} · ${o.section === 'soir' ? 'SOIR' : 'MATIN'}`;
    const retinolPill = (act.id === 'retinoid') ? '<p class="rs-pillwrap"><span class="rs-pill">2 soirs par semaine pour commencer</span></p>' : '';
    const prod = o.kept ? `<div class="rs-kept"><span class="rs-pbrand">Ton produit actuel</span>${(typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.renderKeptCard(o.kept) : productBlock(o.kept)}</div>` : (o.product ? productBlock(o.product) : '');
    let btn = '';
    if (o.product && !o.kept) {
      const pr = o.product;
      btn = (pr.custom || !pr.id || typeof ProductCatalog === 'undefined' || !ProductCatalog.openProductModal)
        ? (pr.amazonUrl ? `<a class="rs-btn" href="${esc(pr.amazonUrl)}" target="_blank" rel="noopener nofollow sponsored">Voir le produit</a>` : '')
        : `<button type="button" class="rs-btn" onclick="ProductCatalog.openProductModal('${esc(pr.id)}')">Voir le produit</button>`;
    }
    const others = (act.others && act.others.length) ? `<p class="rs-others">Aussi : ${act.others.map(esc).join(' · ')}</p>` : '';
    const html = `<article class="rs-step" data-active="${esc(act.id || '')}">
      <p class="rs-eyebrow">${esc(eyebrow)}</p>
      <h3 class="rs-active">${esc(act.fr)}</h3>
      ${act.benefit ? `<p class="rs-benefit">${esc(act.benefit)}</p>` : ''}
      <p class="rs-foryou">${esc(s ? s.forYou(act.id, answers(), st) : '')}</p>
      ${others}${retinolPill}
      ${o.replaced ? `<p class="rs-note">À la place de ton <strong>${esc((o.replaced.brand ? o.replaced.brand + ' ' : '') + o.replaced.name)}</strong></p>` : ''}
      <div class="rs-buy">${prod}${btn}${o.product && !o.kept ? dupeLine(o.dupe) : ''}</div>
      ${o.applyHtml ? `<details class="rs-fold"><summary>Comment l’appliquer</summary><div class="rs-foldbody">${o.applyHtml}</div></details>` : ''}
      ${o.altsHtml ? `<details class="rs-fold"><summary>Autres produits avec le même actif</summary><div class="rs-foldbody rs-alts">${o.altsHtml}</div></details>` : ''}
    </article>`;
    return { html, active: act };
  }

  function section(title, cards) { return cards.length ? `<section class="rs-section"><h2 class="rs-h2">${esc(title)}</h2>${cards.join('')}</section>` : ''; }
  // Les conseils généraux de l'ancien bloc « Points importants » disparaissent (repris par la frise et le diagnostic) ; les notes de SÉCURITÉ (grossesse, avis médical…) restent, en clair.
  function safetyNotes(warnings) {
    const keep = (warnings || []).filter(w => /^\s*⚠️|grossesse|enceinte|m[ée]decin|gyn[ée]co|dermatolog|allerg/i.test(String(w)));
    return keep.length ? `<ul class="rs-safety">${keep.map(w => `<li>${w}</li>`).join('')}</ul>` : '';
  }
  function affiliateNote() {
    return '<p class="rs-aff"><strong>Lien affilié</strong> : si tu achètes via Glow Up, nous touchons une petite commission, sans surcoût pour toi. En tant que Partenaire Amazon, je réalise un bénéfice sur les achats remplissant les conditions requises.</p>';
  }

  return { header, mountWeather, frise, budget, stepCard, section, safetyNotes, affiliateNote, diagLine1, enabled: true };
})();
if (typeof window !== 'undefined') window.RoutineScreen = RoutineScreen;
