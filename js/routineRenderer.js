/* ============================================================
   routineRenderer.js — Routine personnalisée + Paywall progressif
   Value-first : routine du matin gratuite,
                 routine du soir + maquillage verrouillés (Premium)
   GLOW UP
   ============================================================ */

'use strict';

const RoutineRenderer = (() => {

  // ─── Seed STABLE par routine ─────────────────────────────────
  // Les produits sont tirés de façon déterministe à partir du seed de
  // la routine → une routine affiche TOUJOURS les mêmes produits
  // (au re-rendu, au retour sur la page, à la reprise). Le seed est
  // persisté avec la routine (RoutineSaver), donc stable dans le temps.
  let _renderSeed = 'default';

  function newRoutineSeed() {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  // Nouvel écran (js/routineScreen.js) : chaque étape affichée est notée ici pour la frise des actifs et le budget (affichage seulement)
  const _rsCollect = [];
  function _refreshSeed() {
    const r = AppState.routine;
    if (r) {
      if (!r.seed) r.seed = newRoutineSeed();   // routine sans seed (legacy) → on en fige un
      _renderSeed = r.seed;
    } else {
      _renderSeed = 'default';
    }
    if (typeof SpfEngine !== 'undefined' && SpfEngine.setSeed) SpfEngine.setSeed(_renderSeed);
  }

  // ─── SPF : visuel de marque généré (fallback quand pas de vraie photo) ─
  // SVG dans la DA Glow Up : soleil + marque + SPF{protection}. Jamais vide.
  function _spfPlaceholder(brand, protection) {
    const b = String(brand || 'SPF').toUpperCase().slice(0, 18);
    const spf = protection ? ('SPF ' + protection) : 'SPF';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FBF7F2"/><stop offset="1" stop-color="#F1E2D4"/></linearGradient></defs>
      <rect width="320" height="200" fill="url(#g)"/>
      <g stroke="#F0913F" stroke-width="4" stroke-linecap="round">
        <line x1="160" y1="34" x2="160" y2="20"/><line x1="160" y1="94" x2="160" y2="108"/>
        <line x1="130" y1="64" x2="116" y2="64"/><line x1="190" y1="64" x2="204" y2="64"/>
        <line x1="139" y1="43" x2="129" y2="33"/><line x1="181" y1="43" x2="191" y2="33"/>
        <line x1="139" y1="85" x2="129" y2="95"/><line x1="181" y1="85" x2="191" y2="95"/></g>
      <circle cx="160" cy="64" r="20" fill="#F0913F"/>
      <text x="160" y="146" text-anchor="middle" font-family="DM Sans, Arial, sans-serif" font-size="19" font-weight="600" fill="#2C2A27">${b}</text>
      <text x="160" y="174" text-anchor="middle" font-family="DM Sans, Arial, sans-serif" font-size="14" letter-spacing="2" fill="#C9A98A">${spf}</text>
    </svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  // ─── Photos : on ne propose pas (quand un autre choix existe) un produit sans vraie photo. Le visuel SPF généré n'est pas une photo. ───
  function _hasRealPhoto(p) { const u = String((p && p.imageUrl) || '').trim(); return !!u && !/^data:image\/svg/i.test(u); }
  function _preferPhoto(list) { const w = (list || []).filter(_hasRealPhoto); return w.length ? w : (list || []); }

  // ─── SPF : convertir une fiche spfProducts → format carte produit ─
  function _spfAsProduct(p, description) {
    if (!p) return null;
    let buyUrl = p.buyUrl;
    if (!buyUrl) {
      // Pas de lien direct → recherche Amazon affiliée (honnête, monétisée)
      buyUrl = `https://www.amazon.fr/s?k=${encodeURIComponent(ProductName.display(p.brand, p.name))}&tag=glowupapp21-21`;
    }
    return {
      id: p.id, name: p.name, brand: p.brand,
      imageUrl: p.imageUrl && p.imageUrl.trim() ? p.imageUrl : _spfPlaceholder(p.brand, p.protection),
      amazonUrl: buyUrl,
      price: p.price ?? null,
      rating: null,
      description: description || ''
    };
  }

  // ─── SPF recommandé pour le profil courant (mémoïsé via SpfEngine) ─
  function _spfReco() {
    if (typeof SpfEngine === 'undefined') return null;
    if (!(AppState.products.spfCatalog || []).length) return null;
    try { return SpfEngine.getRecommendation(); } catch { return null; }
  }

  // ─── SPF : recommandation corps sous la carte ─────────────────
  // (Les alternatives SPF sont gérées par _renderAlternatives, comme les autres produits.)
  function _renderSpfExtras() {
    const reco = _spfReco();
    if (!reco) return '';

    const altHtml = '';
    const body = reco.body;
    const bodyHtml = body ? `
      <div class="spf-body-reco">
        <span class="spf-body-icon">🧴</span>
        <div class="spf-body-text">
          <strong>SPF corps recommandé · ${body.brand}</strong>
          <span>${body.name}</span>
          ${reco.bodyReason ? `<span class="spf-body-reason">${reco.bodyReason}</span>` : ''}
        </div>
        <a class="spf-body-cta"
           href="https://www.google.com/search?q=${encodeURIComponent(ProductName.display(body.brand, body.name))}&tbm=shop"
           target="_blank" rel="noopener">Voir →</a>
      </div>` : '';

    return (altHtml || bodyHtml) ? `<div class="spf-extras">${altHtml}${bodyHtml}</div>` : '';
  }

  // Hash déterministe seed + clé → float [0, 1)
  function _seededRandom(key) {
    const str = _renderSeed + key;
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(31, h) + str.charCodeAt(i) | 0;
    }
    return (h >>> 0) / 4294967296;
  }

  const STEP_ICONS = {
    cleanser:    '🫧',
    toner:       '💧',
    serum:       '✨',
    treatment:   '⚗️',
    eye:         '👁️',
    eyepatch:    '🩹',
    moisturizer: '🌿',
    oil:         '🌸',
    exfoliant:   '🔬',
    spf:         '☀️',
    lipbalm:     '💋',
    default:     '◇'
  };

  // Conseils d'application par étape — comment & où
  const STEP_APPLY_TIPS = {
    cleanser:    '💧 Masser en douceur sur visage humide (30 sec), en insistant sur la zone T. Rincer à l\'eau tiède.',
    toner:       '🤲 Verser sur un coton ou dans les paumes. Tapoter sur le visage juste après le nettoyage.',
    serum:       '✨ 3 à 4 gouttes dans les paumes réchauffées. Presser doucement sur le visage du centre vers l\'extérieur.',
    treatment:   '⚗️ Fine couche sur les zones ciblées uniquement. Éviter le contour des yeux. Laisser pénétrer avant la crème.',
    eye:         '👁️ 1 point de produit par œil. Tapoter très délicatement avec l\'annulaire, du coin interne vers le tempe.',
    moisturizer: '🌿 Appliquer sur visage et cou avec des mouvements ascendants. Insister sur les joues et le contour des lèvres.',
    oil:         '🌸 2 à 3 gouttes à réchauffer entre les paumes. Presser sur le visage en dernier, après la crème.',
    exfoliant:   '🔬 2 fois par semaine, le soir sur peau sèche. Éviter le contour des yeux. Rincer après 10 min.',
    spf:         '☀️ Dernière étape du matin, sur visage, cou et oreilles. Quantité généreuse — environ 1/4 de cuillère à café.',
    lipbalm:     '💋 Appliquer sur les lèvres matin et soir, et dès que tu en ressens le besoin. Insister sur le contour.',
    eyepatch_matin: '🧊 Place les patchs froids (conserve-les au réfrigérateur pour un effet anti-poches décuplé) directement sous les yeux. Laisse poser 10 à 15 minutes — le temps de ton café. Retire délicatement et tapote le résidu de sérum avec l\'annulaire sans rincer. ✦ Bienfaits : effet décongestionnant immédiat, regard reposé et lumineux.',
    eyepatch_soir:  '🌙 Applique les patchs après ton démaquillage, avant le sérum et la crème. Laisse poser 15 à 20 minutes (certains patchs peuvent rester jusqu\'à 30 min). La peau se régénère la nuit, les actifs pénètrent 2x mieux le soir. ✦ Bienfaits selon le produit : acide hyaluronique → hydratation profonde · caféine → drainage · rétinol → anti-rides · vitamine C → éclat.'
  };

  // Mapping étape routine → catégorie(s) catalogue (ordre de priorité)
  const STEP_TO_CATEGORIES = {
    cleanser:    ['cleanser'],
    toner:       ['serum'],
    serum:       ['serum'],
    treatment:   ['serum'],
    eye:         ['eye'],
    eyepatch:    ['eye'],
    moisturizer: ['moisturizer'],
    oil:         ['moisturizer'],
    exfoliant:   ['serum'],
    spf:         ['spf'],
    lipbalm:     ['lipbalm']
  };

  // ─── Cohérence libellé ↔ produit : l'actif promis dans le libellé de l'étape
  //     (issu de rules.json, ex. « Crème hydratante + Peptides ») doit être présent
  //     dans le produit choisi. Sinon le produit sur-promet. ────────────────────
  const LABEL_ACTIVE_MAP = [
    [/peptide/i, 'peptide'], [/collag[eè]/i, 'peptide'],
    [/niacinamide/i, 'niacinamide'],
    [/vitamine?\s*c|vit\.?\s*c|ascorb/i, 'vitaminec'],
    [/r[ée]tino/i, 'retinoid'],
    [/c[ée]ramide/i, 'ceramide'],
    [/hyaluron/i, 'hyaluronic'],
    [/squalane/i, 'squalane'],
    [/az[ée]la/i, 'azelaic'],
    [/arbutin/i, 'arbutin'],
    [/centella|\bcica\b/i, 'centella'],
    [/panth[ée]nol/i, 'panthenol'],
    [/caf[ée]ine/i, 'caffeine'],
  ];
  const ACTIVE_MATCH = {
    peptide:    /peptide|matrixyl|argireline|hexapeptide|polypeptide|collag/i,
    niacinamide:/niacinamide/i,
    vitaminec:  /ascorb|vitaminec|vitamine?\s*c/i,
    retinoid:   /retinol|retinal|retinyl|retinoate|retinoid|bakuchiol/i,
    ceramide:   /ceramide|phytosphingosine/i,
    hyaluronic: /hyaluron/i,
    squalane:   /squalane/i,
    azelaic:    /az[ée]la/i,
    arbutin:    /arbutin/i,
    centella:   /centella|\bcica\b|madecass|asiatic|houttuynia/i,
    panthenol:  /panthenol/i,
    caffeine:   /caffeine|caf[ée]ine/i,
  };
  // Actifs EXIGÉS pour une étape : ceux que son titre promet + ceux que la personne a demandés pour cette étape (step.mustHave,
  // voir lib/requestedActives.js). Un produit qui ne les contient pas ne peut pas être choisi, et le titre ne les annonce pas à tort.
  function _stepRequiredActives(step) {
    const base = _labelRequiredActives(step);
    const must = (step && Array.isArray(step.mustHave)) ? step.mustHave : [];
    return must.length ? [...new Set([...base, ...must])] : base;
  }
  // Molécules demandées dans « Autre chose à me dire » (ex. acide hyaluronique + céramides)
  function _wantedActives() {
    try { return (typeof RequestedActives !== 'undefined') ? RequestedActives.parse(AppState.questionnaire?.answers?.freeText).wanted.map(w => w.id) : []; }
    catch (e) { return []; }
  }
  function _labelRequiredActives(step) {
    if (!step) return [];
    // 1) Le LIBELLÉ de l'étape fait foi : « Sérum rétinol » exige du rétinol, rien d'autre.
    //    (Avant, les mots de la note — ex. « collagène » — ajoutaient des actifs et laissaient passer
    //    des sérums peptides/niacinamide à la place du rétinol.)
    const label = step.label || '';
    const fromLabel = new Set();
    LABEL_ACTIVE_MAP.forEach(([re, a]) => { if (re.test(label)) fromLabel.add(a); });
    if (fromLabel.size) return [...fromLabel];
    // 2) Libellé neutre (« Sérum ») : on retombe sur la note (ex. « Vit C pour unifier le teint »)
    const out = new Set();
    LABEL_ACTIVE_MAP.forEach(([re, a]) => { if (re.test(step.note || '')) out.add(a); });
    return [...out];
  }
  function _productText(p) {
    return ((p.ingredientTags || []).join(' ') + ' ' + (p.inciNormalized || []).join(' ')
          + ' ' + (p.name || '') + ' ' + (p.concernTags || []).join(' ')).toLowerCase();
  }
  // Un produit dont la liste d'ingrédients est VÉRIFIÉE : cette liste décide, elle seule (une étiquette « céramides » de la fiche
  // ne peut pas contredire la liste : Cicaplast Baume B5+ et The Ordinary NMF + HA n'ont pas de céramides). Sans liste vérifiée :
  // fiche (étiquettes, nom), comme avant.
  function _inciVerified(p) {
    return Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5 && (!p.inciVerificationStatus || p.inciVerificationStatus === 'verified');
  }
  function _productHasActive(p, a) {
    const re = ACTIVE_MATCH[a];
    if (!re) return false;
    return re.test(_inciVerified(p) ? p.inciNormalized.join(' ').toLowerCase() : _productText(p));
  }

  // ─── Budget utilisateur ───────────────────────────────────────
  // Normalise les valeurs de budget (questionnaire: low/medium/high, ancien: petits-prix/bon-rapport/premium)
  function _normBudget() {
    const b = AppState.questionnaire.answers?.budget;
    if (b === 'low'    || b === 'petits-prix') return 'low';
    if (b === 'medium' || b === 'bon-rapport') return 'medium';
    if (b === 'high'   || b === 'premium')     return 'high';
    return b;
  }

  function _isLowBudget()    { return _normBudget() === 'low'; }
  function _isBudgetUnder40(){ const b = _normBudget(); return b === 'low' || b === 'medium'; }

  // ─── Routine réduite pour petit budget (3 étapes max) ─────────
  // cleanser + moisturizer + spf, produits ≤ prix plafond
  const LOW_BUDGET_PRICE_CAPS = {
    cleanser:    15,
    moisturizer: 20,
    spf:         17,
    treatment:   20     // sérum du soir (rétinol) en petit budget
  };

  // Aucun produit du catalogue ne convient : on prévient les sources externes (si branchées) et on garde la trace, jamais un produit sans l'actif.
  function _flagshipMissing(id, step) {
    try {
      AppState.flagshipMissing = AppState.flagshipMissing || {};
      AppState.flagshipMissing[id] = true;
      if (typeof ExternalSources !== 'undefined' && ExternalSources.requestForActive) ExternalSources.requestForActive(id, step);
    } catch (e) { /* trace seulement */ }
  }
  // Contour des yeux « cernes » : tous les contours (crèmes, sérums ; pas les patchs) dont la LISTE contient de l'acide hyaluronique.
  function _eyeHaPool(catalog) {
    let pool = catalog.filter(p => p.active !== false && Flagship.isEyeContour(p) && Flagship.has(p, 'hyaluronic'));
    if (_isPregnantProfile()) { const safe = pool.filter(p => !_pregnancyUnsafe(p)); if (safe.length) pool = safe; }     // ex. crème yeux au rétinal : écartée pendant la grossesse
    if (typeof AgeGuard !== 'undefined') pool = AgeGuard.filter(pool, AgeGuard.age(AppState.questionnaire?.answers));
    return _preferPhoto(pool);
  }
  function _pickEyeHA(step, catalog) {
    const pool = _eyeHaPool(catalog);
    if (!pool.length) { _flagshipMissing('hyaluronic-eye', step); return null; }
    const skinType = AppState.face?.skinAnalysis?.skinType?.type || AppState.questionnaire?.answers?.skinType || null;
    const fit = pool.filter(p => !skinType || !p.skinTypeTags || !p.skinTypeTags.length || p.skinTypeTags.includes(skinType));
    const base = fit.length ? fit : pool;
    // Cernes marquées : acide hyaluronique + caféine EN PRIORITÉ, dès que l'un d'eux convient au profil
    const pref = step.eyeLevel === 'marquees' ? base.filter(p => p.containsCaffeine === true) : [];
    const cand = pref.length ? pref : base;
    const scored = cand.map(p => {
      let s = (p.rating || 0) * 10 + (p.isFeatured ? 10 : 0) + (Number(p.routineBoost) || 0);
      if (_isLowBudget() && p.price > 0) s += (20 - Math.min(20, p.price)) * 2;
      s += _seededRandom('jit_eyeHA_' + p.id) * 15;
      return { p, s };
    }).sort((a, b) => b.s - a.s);
    const top = scored.slice(0, Math.min(3, scored.length));
    return top[Math.floor(_seededRandom('pick_eyeHA') * top.length)].p;       // même graine le matin et le soir : le MÊME contour matin et soir
  }
  function _isPregnantProfile() { const a = AppState.questionnaire?.answers || {}; return Array.isArray(a.labels) && a.labels.includes('grossesse'); }
  // Produit à écarter pendant la grossesse : un rétinoïde (n'importe où dans la liste) ou un AHA / BHA en tête de liste (rang 12 ou mieux : rôle d'actif, pas une trace)
  function _pregnancyUnsafe(p) {
    try {
      const A = (typeof Actifs !== 'undefined') ? Actifs : null;
      const list = Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5 ? p.inciNormalized : null;
      if (A && list) {
        return A.detect(list).some(x => x.id === 'retinoid' || (['glycolic', 'lactic', 'mandelic', 'salicylic'].includes(x.id) && x.pos <= 12));
      }
    } catch (e) { /* on retombe sur les mots-clés */ }
    const t = ((p.ingredientTags || []).join(' ') + ' ' + (p.name || '')).toLowerCase();
    return /r[ée]tin|salicyl|glycoli|lactique|mandeli|\baha\b|\bbha\b/.test(t);
  }

  // Le duo « baume démaquillant + mousse à l'acide salicylique » convient à : boutons / points noirs, et PAS à : peau sèche ou sensible,
  // rougeurs, sensibilité élevée, grossesse (acide salicylique). Les mineures sont filtrées par AgeGuard comme tous les produits.
  function _eveningComboFits() {
    const a = AppState.questionnaire?.answers || {};
    const tags = [].concat(a.concerns || [], a.complexes || []);
    if (!tags.some(t => ['acne', 'boutons', 'points_noirs', 'imperfections'].includes(t))) return false;
    const st = AppState.face?.skinAnalysis?.skinType?.type || a.skinType;
    if (st === 'seche' || st === 'sensible') return false;
    if (typeof a.sensitivity === 'number' && a.sensitivity >= 6) return false;
    if (tags.includes('rougeurs')) return false;
    if ((a.labels || []).includes('grossesse')) return false;
    return true;
  }

  // La routine du soir contient-elle un rétinoïde (rétinol, rétinal…) ? Lu sur les étapes ET sur les produits déjà choisis (liste d'ingrédients).
  function _soirHasRetinoid() {
    const soir = (AppState.routine && AppState.routine.soir) || [];
    if (soir.some(s => s && (s.flagship === 'retinoid' || /r[ée]tin/i.test(String(s.label || '')) || (Array.isArray(s.mustHave) && s.mustHave.some(a => /retin/i.test(a)))))) return true;
    if ((AppState.questionnaire?.answers || {}).flagshipActive === 'retinoid') return true;
    return false;
  }
  // Profils « à privilégier » d'une fiche produit (champ favorProfiles du catalogue) : un bonus de classement, jamais une exclusion.
  // { skinTypes:[…], concerns:[…], mature:true, retinoidSupport:true } — plafonné à 60 points (≈ l'écart d'une note de 4,5 à 0 sur 10 points près).
  function _favorBonus(p, skinType) {
    const f = p && p.favorProfiles; if (!f) return 0;
    const a = AppState.questionnaire?.answers || {};
    const tags = [].concat(a.concerns || [], a.complexes || []);
    let b = 0;
    if (skinType && Array.isArray(f.skinTypes) && f.skinTypes.includes(skinType)) b += 20;
    if (Array.isArray(f.concerns)) b += Math.min(2, tags.filter((t, i) => tags.indexOf(t) === i && f.concerns.includes(t)).length) * 15;
    if (typeof a.sensitivity === 'number' && a.sensitivity >= 6 && Array.isArray(f.skinTypes) && f.skinTypes.includes('sensible')) b += 10;
    if (f.mature && /^(40|45|50|55|60)/.test(String(a.ageGroup || ''))) b += 15;
    if (f.retinoidSupport && _soirHasRetinoid()) b += 25;
    return Math.min(60, b);
  }

  // ─── Trouver le meilleur produit pour une étape ───────────────
  // excludeIds : Set de product.id déjà utilisés dans la même section (évite les doublons)
  function findBestProductForStep(stepType, excludeIds = null, stepMeta = null) {
    // « routineEligible: false » : produit de référence (scan, dupes), jamais proposé comme produit de routine
    const catalog  = (AppState.products.catalog || []).filter(p => p.routineEligible !== false);
    if (!catalog.length) return null;
    const reqActives = _stepRequiredActives(stepMeta);   // actifs promis par le libellé
    // Étape « actif phare » ou « contour des yeux cernes » : l'actif est décidé par la LISTE d'ingrédients (jamais par le nom ni le marketing)
    const _has = (p, a) => (stepMeta && (stepMeta.flagship || stepMeta.eyeHA) && typeof Flagship !== 'undefined' && Flagship.known(a)) ? Flagship.has(p, a) : _productHasActive(p, a);
    // Contour des yeux « cernes » : acide hyaluronique obligatoire (marquées : avec caféine en priorité)
    if (stepMeta && stepMeta.eyeHA && typeof Flagship !== 'undefined') return _pickEyeHA(stepMeta, catalog);

    // ── SPF : sélection intelligente via la base SPF dédiée ──
    if (stepType === 'spf') {
      const reco = _spfReco();
      if (reco?.primary) { const sp = _spfAsProduct(reco.primary, reco.reason); if (_hasRealPhoto(sp)) return sp; }   // la base SPF n'a pas de photos : on lui préfère un SPF du catalogue qui en a une
      // sinon : catégorie spf du catalogue (avec photo)
    }

    // Skin type : analyse faciale en priorité, sinon questionnaire
    const skinType = AppState.face.skinAnalysis?.skinType?.type
                  || AppState.questionnaire.answers?.skinType
                  || null;

    const categories = STEP_TO_CATEGORIES[stepType] || [stepType];

    let pool = [];
    for (const cat of categories) {
      const found = catalog.filter(p => p.category === cat);
      if (found.length > 0) { pool = found; break; }
    }
    if (!pool.length) return null;
    pool = _preferPhoto(pool);     // jamais un produit sans photo quand un autre convient

    // Actif phare : au moins UN produit qui contient vraiment l'actif (liste d'ingrédients). Aucun dans la catégorie de l'étape → on élargit aux sérums et crèmes ;
    // toujours aucun → on le signale (sources externes) et l'étape reste sans produit plutôt que d'en proposer un qui ne l'a pas.
    if (stepMeta && stepMeta.flagship && stepMeta.flagship !== 'spf' && typeof Flagship !== 'undefined') {
      const fid = stepMeta.flagship;
      let strict = pool.filter(p => Flagship.has(p, fid));
      if (!strict.length) strict = catalog.filter(p => ['serum', 'moisturizer'].includes(p.category) && Flagship.has(p, fid));
      strict = _preferPhoto(strict);
      if (!strict.length) { _flagshipMissing(fid, stepMeta); return null; }
      pool = strict;
    }

    // Produits « du soir » (timeOfUse: 'soir' dans le catalogue : crèmes de nuit, sérums au rétinol…) : seulement pour une étape de la routine du SOIR
    // (les étapes du matin peuvent être des copies, et la crème du petit budget sert matin ET soir : on teste donc l'appartenance au soir). Ne vide jamais le choix.
    if (!(stepMeta && AppState.routine && (AppState.routine.soir || []).indexOf(stepMeta) >= 0)) {
      const dayOk = pool.filter(p => p.timeOfUse !== 'soir');
      if (dayOk.length) pool = dayOk;
    }

    // Duo de double nettoyage du soir (baume + mousse) : seulement dans la routine du SOIR, et seulement pour une peau à boutons / points noirs qui le supporte
    if (stepType === 'cleanser') {
      const inSoir = !!(stepMeta && AppState.routine && (AppState.routine.soir || []).indexOf(stepMeta) >= 0);
      const fits = inSoir && _eveningComboFits();
      pool = pool.filter(p => !p.eveningOnly || (p.isCombo && fits));
      if (!pool.length) return null;
    }

    // Étape « baume lèvres » : même sélection pertinente + variée que le bonus lèvres
    if (stepType === 'lipbalm') {
      const lipPick = _pickLipBalm(_lipBalmPool(excludeIds));
      if (lipPick) return lipPick;
    }

    // Garde-fou anti mauvaise catégorie : un produit dont le NOM indique un masque,
    // un nettoyant ou un démaquillant ne doit jamais servir de crème/sérum/etc.
    if (!['mask', 'nightmask', 'cleanser'].includes(stepType)) {
      const misfit = /masque|(^|[^a-z])mask([^a-z]|$)|nettoyant|cleanser|d[ée]maquillant|makeup remover|lait d[ée]maquillant/i;
      const clean = pool.filter(p => !misfit.test(p.name || ''));
      if (clean.length) pool = clean;
    }

    // Exclure les produits déjà assignés à d'autres étapes (évite les doublons)
    if (excludeIds && excludeIds.size > 0) {
      const deduped = pool.filter(p => !excludeIds.has(p.id));
      if (deduped.length > 0) pool = deduped;
      // Si tous exclus → on garde le pool complet (fallback, mieux que rien)
    }

    // Molécules DEMANDÉES pour cette étape (« Autre chose à me dire ») : on ne garde que les produits qui les contiennent
    // vraiment (tous si possible, sinon au moins un) — avant les filtres de budget et de peau, qui ne doivent pas les écarter.
    const must = (stepMeta && Array.isArray(stepMeta.mustHave)) ? stepMeta.mustHave : [];
    if (must.length) {
      const all = pool.filter(p => must.every(a => _has(p, a)));
      if (all.length) pool = all;
      else { const some = pool.filter(p => must.some(a => _has(p, a))); if (some.length) pool = some; }
    }

    // Filtrer par prix plafond si petit budget
    if (_isLowBudget() && LOW_BUDGET_PRICE_CAPS[stepType]) {
      const cheap = pool.filter(p => p.price > 0 && p.price <= LOW_BUDGET_PRICE_CAPS[stepType]);
      if (cheap.length > 0) pool = cheap;
    }

    // Filtrer par skinTypeTags si disponible
    if (skinType) {
      const filtered = pool.filter(p =>
        !p.skinTypeTags || p.skinTypeTags.length === 0 ||
        p.skinTypeTags.includes(skinType)
      );
      if (filtered.length > 0) pool = filtered;
    }

    // Adéquation à l'âge — règle CENTRALE (AgeGuard)
    if (typeof AgeGuard !== 'undefined') {
      pool = AgeGuard.filter(pool, AgeGuard.age(AppState.questionnaire?.answers));
    }

    // Grossesse : jamais de rétinol ni d'acides exfoliants (AHA / BHA) dans les produits proposés — comme le dit déjà l'avertissement de la routine.
    // (Avant, les étapes « sérum » pouvaient recevoir un sérum au rétinol : seul le libellé de l'étape était adapté.) Ne vide jamais le choix.
    if (_isPregnantProfile()) {
      const safe = pool.filter(p => !_pregnancyUnsafe(p));
      if (safe.length) pool = safe;
    }

    // Le duo du soir passe en priorité quand le profil s'y prête (il reste filtré par l'âge ci-dessus et par le budget)
    if (stepType === 'cleanser') {
      const combo = pool.find(p => p.isCombo && p.eveningOnly && !(excludeIds && excludeIds.has(p.id)));
      if (combo) return combo;
    }

    // Cohérence libellé : si le libellé promet un actif (peptides, vit C…), ne garder
    // que les produits qui le contiennent réellement (sinon on sur-promet).
    if (reqActives.length) {
      const matching = pool.filter(p => reqActives.some(a => _has(p, a)));
      if (matching.length) pool = matching;   // fallback : si aucun ne matche, on garde le pool
    }

    // Reco +30 : prioriser les produits qui adressent VRAIMENT les préoccupations de l'utilisatrice
    // (problématique → actifs, via la table centrale SkinConcern). N'ajoute pas d'étape, améliore juste le choix.
    const _ans = AppState.questionnaire.answers || {};
    const _userTags = _ans.concerns || _ans.complexes || [];
    const _concernKeys = (typeof SkinConcern !== 'undefined') ? SkinConcern.concernsForTags(_userTags) : [];
    // Anti-doublon (§7) : problématiques déjà couvertes par (a) les produits déjà choisis
    // dans la routine générée + (b) les produits que l'utilisatrice UTILISE DÉJÀ (Phase 4).
    let _covered = {};
    if (_concernKeys.length && typeof SkinConcern !== 'undefined') {
      const _chosen = (excludeIds && excludeIds.size) ? catalog.filter(p => excludeIds.has(p.id)) : [];
      let _current = [];
      if (typeof CurrentRoutine !== 'undefined' && CurrentRoutine.list) {
        try { _current = CurrentRoutine.list().map(e => (e && e.id && catalog.find(p => p.id === e.id)) || e).filter(Boolean); } catch (e) {}
      }
      if (_chosen.length || _current.length) _covered = SkinConcern.concernsCovered(_chosen.concat(_current));
    }

    const _wantedIds = _wantedActives();
    const _hostsActive = (id, type) => {
      const a = (typeof RequestedActives !== 'undefined') ? RequestedActives.ACTIVES.find(x => x.id === id) : null;
      const t = type === 'toner' ? 'serum' : type;
      return !!(a && a.host.indexOf(t) >= 0);
    };

    // Scorer : skinType match +20, rating ×10, isFeatured +10 (réduit pour ne pas dominer)
    pool = pool.map(p => {
      let score = (p.rating || 0) * 10;
      if (p.isFeatured) score += 10;
      if (p.routineBoost) score += Number(p.routineBoost) || 0;   // mise en avant décidée pour une fiche sans note (jamais au-delà d'une note moyenne) : voir routineBoostNote
      if (p.skinTypeTags && skinType && p.skinTypeTags.includes(skinType)) score += 20;
      const favor = _favorBonus(p, skinType);   // profils « à privilégier » enregistrés dans la fiche produit (favorProfiles)
      score += favor;
      p = Object.assign({}, p, { _favor: favor });
      // Bonus fort par actif promis réellement présent (cohérence libellé ↔ produit)
      score += reqActives.filter(a => _has(p, a)).length * 40;
      // Bonus pour les molécules demandées que ce type d'étape peut porter (couvre aussi la routine « essentielle » à petit budget)
      if (_wantedIds.length) score += _wantedIds.filter(a => _hostsActive(a, stepType) && _productHasActive(p, a)).length * 80;
      // Bonus +30 : adéquation problématique → actifs (priorité réduite si déjà couvert)
      if (_concernKeys.length && typeof SkinConcern !== 'undefined') {
        let cb = 0;
        _concernKeys.forEach(ck => { cb += SkinConcern.scoreProductForConcern(p, ck).score * (_covered[ck] ? 0.25 : 1); });
        score += cb * 0.8;
      }
      if (_isLowBudget() && p.price > 0) score += (20 - Math.min(20, p.price)) * 2;
      if (_isBudgetUnder40() && stepType === 'moisturizer' && _coversSpf(p)) score += 60;
      // Variance DÉTERMINISTE (seed de la routine) — stable au re-rendu
      score += _seededRandom('jit_' + stepType + '_' + p.id) * 15;
      return { ...p, _score: score };
    });

    pool.sort((a, b) => b._score - a._score);

    // Choix stable parmi les top-10 (déterministe via le seed de la routine)
    const topN = pool.slice(0, Math.min(10, pool.length));
    // Un produit dont la fiche désigne CE profil comme prioritaire (favorProfiles, bonus ≥ 45) compte triple dans le tirage ; les autres gardent une chance égale.
    const w = topN.map(p => (p._favor >= 45 ? 3 : 1)), tot = w.reduce((a, b) => a + b, 0);
    if (tot > topN.length) {
      let r = _seededRandom('pick_' + stepType) * tot;
      for (let i = 0; i < topN.length; i++) { r -= w[i]; if (r < 0) return topN[i]; }
    }
    return topN[Math.floor(_seededRandom('pick_' + stepType) * topN.length)] || null;
  }

  // Une crème avec SPF 30 ou plus protège déjà : on n'ajoute PAS de protection solaire en plus (moins de produits, donc moins de dépenses).
  // Un SPF 15 ne suffit pas : l'étape SPF reste. Valeur lue dans la fiche (spfValue), sinon dans le nom (« SPF30 », « SPF 50 »).
  function _spfValueOf(p) {
    if (!p) return 0;
    const v = Number(p.spfValue) || parseInt((/SPF\s*(\d{2})/i.exec(p.name || '') || [])[1], 10) || 0;
    return v;
  }
  function _coversSpf(p) {
    if (!p || p.category === 'spf' || p.category === 'sunscreen') return false;
    const v = _spfValueOf(p);
    return v >= 30 || (v === 0 && !!p.includesSPF);
  }

  // ─── Routine matin réduite pour petit budget (dynamique) ────────
  // Si la crème choisie inclut SPF → 2 étapes (pas de SPF séparé)
  function _buildLowBudgetRoutine() {
    const moisturizer = findBestProductForStep('moisturizer');
    if (_coversSpf(moisturizer)) {
      const v = _spfValueOf(moisturizer);
      return [
        { order: 1, step: 'cleanser',    label: 'Nettoyant doux',            note: 'Matin et soir' },
        { order: 2, step: 'moisturizer', label: 'Crème hydratante + SPF' + (v ? ' ' + v : ''), note: 'Hydrate et protège en une étape' }
      ];
    }
    return [
      { order: 1, step: 'cleanser',    label: 'Nettoyant doux',     note: 'Matin et soir' },
      { order: 2, step: 'moisturizer', label: 'Crème hydratante',   note: 'Légère et efficace' },
      { order: 3, step: 'spf',         label: 'Protection solaire', note: 'SPF 50 — indispensable' }
    ];
  }

  // ─── Filtrer SPF d'une routine si la crème hydratante l'inclut ─
  function _filterSpfIfIncluded(steps) {
    const moisturizer = findBestProductForStep('moisturizer');
    if (!_coversSpf(moisturizer)) return steps;
    const spfV = _spfValueOf(moisturizer);
    // Supprimer l'étape SPF et renommer l'étape moisturizer
    const spfFlag = (steps.find(s => s.step === 'spf') || {}).flagship;   // « Ton actif phare : SPF » passe à la crème qui protège
    return steps
      .filter(s => s.step !== 'spf')
      .map(s => s.step === 'moisturizer'
        ? { ...s, label: s.label.includes('SPF') ? s.label : s.label + ' + SPF' + (spfV ? ' ' + spfV : ''), note: 'Hydrate et protège en une étape', ...(spfFlag ? { flagship: spfFlag } : {}) }
        : s
      );
  }

  // ─── Mini carte produit inline dans la routine ────────────────
  function renderStepProduct(product) {
    if (!product) return '';
    const stars = '★'.repeat(Math.floor(product.rating || 0)) + (product.rating % 1 >= 0.5 ? '½' : '');
    return `
      <div class="step-product-card" onclick="event.stopPropagation(); ProductCatalog.openProductModal('${product.id}')">
        ${product.imageUrl ? `<img class="step-product-img" src="${product.imageUrl}" alt="${product.name}" onerror="this.onerror=null;this.style.display='none'">` : ''}
        <div class="step-product-info">
          <div class="step-product-brand">${product.brand}</div>
          <div class="step-product-name">${ProductName.withoutBrand(product.brand, product.name)}</div>
          <div class="step-product-meta">
            <span class="step-product-stars">${stars}</span>
            <span class="step-product-price">${product.price ? product.price.toFixed(2).replace('.', ',') + ' €' : ''}</span>
          </div>
        </div>
        <a class="btn-step-buy"
           href="${product.amazonUrl}"
           target="_blank"
           rel="noopener nofollow sponsored"
           onclick="event.stopPropagation(); trackAmazonClick('${product.id}')">
          🛒 Ajouter au panier
        </a>
        <a class="btn-compare-price"
           href="https://www.google.com/search?q=${encodeURIComponent(ProductName.display(product.brand, product.name))}&tbm=shop"
           target="_blank"
           rel="noopener"
           onclick="event.stopPropagation()">
          Comparer les prix →
        </a>
      </div>`;
  }

  // ─── Rendu principal ──────────────────────────────────────────
  // ─── Durée estimée par type de produit ───────────────────────
  // Basé sur usage quotidien, volumes moyens du marché
  const STEP_DURATION_MONTHS = {
    cleanser:    2,   // 150ml, 2x/jour
    toner:       2,   // 150ml, 1x/jour
    serum:       3,   // 30ml, 1-2 pompes/jour
    treatment:   3,   // 30ml, usage ciblé
    eye:         4,   // 15ml, usage délicat
    eyepatch:    3,   // boîte 60 patchs, 3-4x/semaine
    moisturizer: 3,   // 50ml, 2x/jour
    oil:         4,   // 30ml, quelques gouttes/jour
    exfoliant:   4,   // 2-3x/semaine
    spf:         2,   // 50ml, 1x/jour, dose généreuse
    lipbalm:     3
  };

  // ─── Calcul du total global + durée estimée ──────────────────
  function _computeGlobalTotal(routine) {
    const allSteps = [...(routine.matin || []), ...(routine.soir || [])];
    let total = 0;
    let minDuration = Infinity;
    const seen = new Set();      // dédup pour le prix (ne compter qu'une fois par produit)
    const usedIds = new Set();   // dédup pour le choix (même logique que renderRoutineSection)

    // clés des choix personnalisés (même numérotation que l'affichage : par section, triée par ordre)
    const keyOf = new Map();
    [['matin', routine.matin], ['soir', routine.soir]].forEach(([sec, list]) => {
      const occ = {};
      [...(list || [])].sort((a, b) => a.order - b.order).forEach(s => {
        const n = occ[s.step] = (occ[s.step] === undefined ? 0 : occ[s.step] + 1);
        keyOf.set(s, _stepKey(sec, s.step, n));
      });
    });

    for (const step of allSteps) {
      const p = _isRemoved(keyOf.get(step)) ? null : (_userChoice(keyOf.get(step)) || findBestProductForStep(step.step, usedIds, step));
      if (p) {
        usedIds.add(p.id);
        if (p.price && !seen.has(p.id)) {
          total += p.price;
          seen.add(p.id);
        }
      }
      const dur = STEP_DURATION_MONTHS[step.step];
      if (dur && dur < minDuration) minDuration = dur;
    }

    // Patchs yeux
    const hasEye = allSteps.some(s => s.step === 'eye');
    if (hasEye) {
      const patch = findBestProductForStep('eyepatch', usedIds);
      if (patch?.price && !seen.has(patch.id)) total += patch.price;
      const dur = STEP_DURATION_MONTHS.eyepatch;
      if (dur < minDuration) minDuration = dur;
    }

    const duration = minDuration === Infinity ? 3 : minDuration;
    return { total, duration };
  }

  function _durationLabel(months) {
    if (months <= 1) return '1 mois';
    if (months <= 2) return '2 mois';
    if (months <= 3) return '3 mois';
    if (months <= 4) return '4 mois';
    if (months <= 6) return '6 mois';
    return months + ' mois';
  }

  function renderGlobalTotal(routine, isLocked, noteOverride) {
    const { total, duration } = _computeGlobalTotal(routine);
    if (total <= 0) return '';

    const perMonth   = (total / duration).toFixed(0);
    const durLabel   = _durationLabel(duration);
    const routineNote = noteOverride || (isLocked
      ? 'Routine du matin uniquement'
      : 'Routine matin + soir complète');

    return `
      <div class="routine-global-total">
        <div>
          <div class="routine-global-total-label">Budget routine estimé</div>
          <div class="routine-global-total-price">${total.toFixed(2).replace('.', ',')} €</div>
          <div class="routine-global-total-duration">≈ ${perMonth} €/mois · Dure environ ${durLabel}</div>
          <div class="routine-global-total-note">${routineNote}</div>
        </div>
        <span style="font-size:2rem;opacity:0.35;">🛒</span>
      </div>`;
  }

  // ─── Résumé diagnostic 2 lignes : analyse photo + réponses ────
  function _buildDiagnosisSummary() {
    const a  = AppState.questionnaire?.answers || {};
    const sa = AppState.face?.skinAnalysis || null;

    const SKIN_LBL = { normale:'normale', grasse:'grasse', seche:'sèche', mixte:'mixte', sensible:'sensible' };
    const skinType = sa?.skinType?.type || a.skinType;
    const skinLbl  = SKIN_LBL[skinType] || null;

    // Observation visuelle principale (hors point positif)
    let visualObs = '';
    if (sa && typeof SkinAnalysis !== 'undefined' && SkinAnalysis.getTopInsights) {
      try {
        const ins = SkinAnalysis.getTopInsights(sa).filter(i => !i.positive);
        if (ins.length) {
          const OBS = {
            redness: 'une légère rougeur localisée',
            sebum:   'une zone T plus brillante',
            taches:  'quelques irrégularités de teint',
            terne:   'un teint à raviver',
            texture: 'un grain de peau à lisser',
            cernes:  'un regard à défatiguer',
          };
          visualObs = OBS[ins[0].key] || '';
        }
      } catch {}
    }

    const undertoneLbl = sa?.undertone?.label
      ? sa.undertone.label.split('·')[0].trim().toLowerCase()
      : null;

    // Ligne 1 — analyse visuelle
    let l1;
    if (sa && skinLbl) {
      l1 = `Ton analyse photo révèle une peau <strong>${skinLbl}</strong>`
         + (undertoneLbl ? `, sous-ton ${undertoneLbl}` : '')
         + (visualObs ? ` — ${visualObs} a été repérée` : '') + '.';
    } else if (skinLbl) {
      l1 = `D'après tes réponses, ta peau est <strong>${skinLbl}</strong>.`;
    } else {
      l1 = `Voici ton profil beauté personnalisé.`;
    }

    // Ligne 2 — réponses au questionnaire
    const CONCERN_LBL = {
      acne:'imperfections', taches:'taches', rides:'rides', cernes:'cernes',
      pores:'pores', eclat:'éclat', secheresse:'sécheresse', rougeurs:'rougeurs',
    };
    const concerns = (a.complexes || []).map(c => CONCERN_LBL[c]).filter(Boolean);
    const l2 = concerns.length
      ? `Couplée à tes priorités (${concerns.slice(0, 2).join(', ')}), voici ta routine pensée sur-mesure.`
      : `Voici ta routine pensée pour ton profil unique.`;

    return `${l1}<br>${l2}`;
  }

  // ─── Nouvel écran « routine générée » : on vend un ACTIF, pas un produit (affichage seulement ; la génération n'est pas touchée) ───
  function _renderResultsV2(c) {
    const { routine, matnSteps, lowBudget, lowSoir, isLocked, hasRetinol, totalNow } = c;
    const container = document.getElementById('resultsContent');
    _rsCollect.length = 0;
    const matinHtml = renderRoutineSection('Routine du matin', matnSteps, '🌅', hasRetinol);
    const soirHtml = lowBudget ? renderLowBudgetSoir(lowSoir, hasRetinol)
      : (isLocked ? renderLockedSection('Routine du soir', routine.soir, '🌙') : renderRoutineSection('Routine du soir', routine.soir, '🌙', hasRetinol));
    const ess = lowBudget ? null : (() => {
      const it = _rsCollect.filter(x => x.section === 'matin' && x.product && x.product.price && ['cleanser', 'moisturizer', 'spf'].includes(x.step.step));
      return { total: it.reduce((t, x) => t + x.product.price, 0), count: it.length };
    })();
    const full = { total: totalNow, count: _rsCollect.filter(x => x.product || x.kept).length };
    container.innerHTML = `<div class="rs-page" data-aff-skip>
      ${RoutineScreen.header(routine)}
      ${RoutineScreen.frise(_rsCollect.map(x => x.active))}
      ${RoutineScreen.budget(ess, full)}
      ${typeof CurrentRoutine !== 'undefined' ? CurrentRoutine.renderRecapBlock() : ''}
      ${RoutineScreen.safetyNotes(routine.warnings)}
      ${_renderAssociationsBlock()}
      ${matinHtml}
      ${_renderLipCareTip()}
      ${isLocked ? _renderVitrineBanner() : ''}
      ${soirHtml}
      ${typeof Contest !== 'undefined' ? Contest.html('results') : ''}
      ${renderSaveBanner()}
      ${(AppState.routineChoice !== 'makeup' && typeof SkinRetake !== 'undefined') ? SkinRetake.cardHtml('routine') : ''}
      ${AppState.routineChoice !== 'makeup' ? renderSkinJourneyTeaser() : ''}
      ${renderConversionBlocks(isLocked)}
      ${renderProductsCTA()}
      ${RoutineScreen.affiliateNote()}
      ${renderDebugLog(routine.log)}
    </div>`;
    if (typeof Contest !== 'undefined') Contest.mount();
    RoutineScreen.mountWeather();
  }

  function renderResults() {
    _refreshSeed(); // nouveau tirage produit à chaque génération
    const container = document.getElementById('resultsContent');
    if (!container) return;

    const { routine } = AppState;
    if (!routine.ruleApplied) {
      container.innerHTML = '<p class="empty-state">Complète le questionnaire pour voir ta routine.</p>';
      return;
    }

    const isLocked   = typeof Subscription !== 'undefined' ? !Subscription.canAccess('routine_second') : true;
    const lowBudget  = _isLowBudget();
    const matnSteps  = lowBudget
      ? _buildLowBudgetRoutine()
      : _filterSpfIfIncluded(routine.matin || []);
    // Titres cohérents avec les produits réellement choisis (pas de « rétinol » sans rétinol)
    try { _alignStepsWithProducts(matnSteps, 'matin'); _alignStepsWithProducts(routine.soir, 'soir'); } catch (e) { console.warn('[Routine] alignement titres:', e.message); }
    // Petit budget : le soir = nettoyant + crème du matin, plus le sérum rétinol quand la routine en prévoit un (il est affiché, compté et expliqué)
    const lowSoir = lowBudget ? _lowBudgetSoirStep() : null;
    const soirForTotal = lowBudget ? (lowSoir ? [lowSoir] : []) : routine.soir;
    const hasRetinol = _routineHasRetinol({ matin: matnSteps, soir: soirForTotal });
    const totalNow = _computeGlobalTotal({ ...routine, matin: matnSteps, soir: soirForTotal }).total;
    const lowCount = matnSteps.length + (lowSoir ? 1 : 0);
    if (typeof RoutineScreen !== 'undefined' && RoutineScreen.enabled) { _renderResultsV2({ routine, matnSteps, lowBudget, lowSoir, isLocked, hasRetinol, totalNow }); return; }

    container.innerHTML = `
      <div class="results-header">
        <span class="results-ready-tag">✦ Ta routine personnalisée est prête</span>
        <span class="section-tag">Diagnostic personnalisé</span>
        <h1>${routine.ruleName || 'Ta Routine'}</h1>
        <p class="results-diagnosis-summary">${_buildDiagnosisSummary()}</p>
        ${typeof RoutineEdit !== 'undefined' ? '<button type="button" class="btn btn-outline re-open-btn" onclick="RoutineEdit.open()">✏️ Modifier ma routine</button>' : ''}
      </div>

      <!-- ☀️ Ma peau aujourd'hui : ajustement du jour (météo), ajouté sans toucher à la routine de base -->
      ${typeof DailySkin !== 'undefined' ? DailySkin.placeholder() : ''}

      ${lowBudget ? `<div class="routine-budget-notice">🌱 Routine essentielle · Budget serré · ${lowCount} produits${totalNow > 0 ? ' · ' + totalNow.toFixed(2).replace('.', ',') + ' €' : ''}</div>` : ''}

      ${renderWarnings(routine.warnings, hasRetinol)}

      <!-- ✅ Ce que tu as demandé (« Autre chose à me dire ») : molécules présentes ou non dans la routine -->
      ${_renderRequestedRecap()}

      <!-- 🧴 Ta routine actuelle : ce qu'on garde / ce qu'on remplace -->
      ${typeof CurrentRoutine !== 'undefined' ? CurrentRoutine.renderRecapBlock() : ''}

      <!-- 🧪 Molécules clés pour ta peau (Premium) -->
      ${_renderMoleculesBlock()}

      <!-- ⚗️ Associations & précautions (Premium) -->
      ${_renderAssociationsBlock()}

      <!-- Total global -->
      ${renderGlobalTotal({ ...routine, matin: matnSteps, soir: soirForTotal }, isLocked, lowBudget ? (lowSoir ? 'Routine du matin + sérum du soir' : 'Routine du matin') : null)}
      ${_renderSavingsLine(totalNow)}

      <!-- ✅ GRATUIT : Routine du matin complète -->
      <div class="free-section-label">
        <span class="free-badge">✦ Inclus gratuitement</span>
      </div>
      ${renderRoutineSection('Routine du matin', matnSteps, '🌅', hasRetinol)}

      <!-- 💋 Bonus lèvres — additif : peau déshydratée/sèche ou lèvres sèches déclarées -->
      ${_renderLipCareTip()}

      <!-- ✨ Vitrine Premium — au pic d'intention, juste après la routine gratuite -->
      ${isLocked ? _renderVitrineBanner() : ''}

      <!-- 🔒 PREMIUM : Routine du soir -->
      ${lowBudget
        ? renderLowBudgetSoir(lowSoir, hasRetinol)
        : isLocked
          ? renderLockedSection('Routine du soir', routine.soir, '🌙')
          : renderRoutineSection('Routine du soir', routine.soir, '🌙', hasRetinol)}

      <!-- 🎁 Jeu concours — juste sous la routine (visible seulement pendant la période du concours) -->
      ${typeof Contest !== 'undefined' ? Contest.html('results') : ''}

      <!-- Bannière sauvegarde — juste après la routine -->
      ${renderSaveBanner()}

      <!-- Mon score de peau + « Refaire mon analyse de peau » (photo seulement) — skincare uniquement -->
      ${(AppState.routineChoice !== 'makeup' && typeof SkinRetake !== 'undefined') ? SkinRetake.cardHtml('routine') : ''}

      <!-- ✦ SKIN JOURNEY — skincare uniquement -->
      ${AppState.routineChoice !== 'makeup' ? renderSkinJourneyTeaser() : ''}

      <!-- Blocs conversion — après la routine, au pic d'engagement -->
      ${renderConversionBlocks(isLocked)}

      <!-- Produits recommandés -->
      ${renderProductsCTA()}

      ${renderDebugLog(routine.log)}
    `;
    if (typeof Contest !== 'undefined') Contest.mount();
    try { if (typeof DailySkin !== 'undefined') DailySkin.mount(); } catch (e) { /* la routine s'affiche sans la carte */ }
  }

  // Bandeau vitrine Premium (résultats, non-abonnées) — au pic d'intention
  function _renderVitrineBanner() {
    return `
      <div class="vitrine-banner" onclick="showScreen('premium')" role="button" tabindex="0">
        <span class="vitrine-banner-icon">✨</span>
        <div class="vitrine-banner-text">
          <strong>Découvre tout ce que débloque Glow Up Premium</strong>
          <span>Suivi de peau, alternatives, comparateur de prix, historique beauté…</span>
        </div>
        <span class="vitrine-banner-arrow">Voir tous les avantages →</span>
      </div>`;
  }

  function renderSaveBanner() {
    const isGuest = AppState?.user?.isGuest !== false;

    // Invitée non connectée → créer un compte (et garder la routine)
    if (isGuest) {
      return `
        <div class="save-banner">
          <span class="save-banner-icon">✦</span>
          <div class="save-banner-text">
            <strong>Garde ta routine</strong>
            <span>Crée un compte pour la retrouver à chaque connexion, sur tous tes appareils.</span>
          </div>
          <button class="btn btn-outline save-banner-btn" onclick="openAuthModal()">Créer mon compte →</button>
        </div>`;
    }

    // Connectée (tout plan) → bouton "Enregistrer ma routine" PERMANENT
    return `
      <div class="save-banner save-banner--save" id="saveRoutineBanner">
        <span class="save-banner-icon">💾</span>
        <div class="save-banner-text">
          <strong>Enregistrer cette routine ?</strong>
          <span>Retrouve-la automatiquement à chaque connexion, sur tous tes appareils.</span>
        </div>
        <button class="btn-orange-cta save-banner-btn" onclick="RoutineRenderer.saveRoutineNow()">
          Enregistrer ma routine ✦
        </button>
      </div>`;
  }

  // Sauvegarde explicite (abonnées) + confirmation
  function saveRoutineNow() {
    if (typeof RoutineSaver !== 'undefined') RoutineSaver.save();
    const banner = document.getElementById('saveRoutineBanner');
    if (banner) {
      banner.classList.add('save-banner--done');
      banner.innerHTML = `
        <span class="save-banner-icon">✓</span>
        <div class="save-banner-text">
          <strong>Routine enregistrée ✦</strong>
          <span>Tu la retrouveras automatiquement à chaque connexion.</span>
        </div>`;
    }
    if (typeof showToast === 'function') showToast('Routine enregistrée ✦', 'success', 2500);
  }

  // ─── Baume lèvres : sélection pertinente ET variée ────────────
  // Tirage [0,1[ de bonne qualité (cyrb53). Le hachage historique _seededRandom donne des valeurs
  // quasi identiques pour des clés qui ne diffèrent qu'à la fin (ex. 'lipbalm_m082' / 'lipbalm_m083') :
  // résultat, le même baume gagnait à chaque routine. On ne le modifie PAS (les routines déjà
  // enregistrées garderaient sinon d'autres produits) : on l'utilise seulement pour les baumes.
  function _rand01(key) {
    const s = _renderSeed + '|' + key;
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)) / 9007199254740992;
  }

  // Baumes ADAPTÉS aux lèvres gercées (pas les baumes teintés) et compatibles avec le profil.
  function _lipBalmPool(excludeIds) {
    const cat = (AppState.products && AppState.products.catalog) || [];
    const a = (AppState.questionnaire && AppState.questionnaire.answers) || {};
    const u = _reasonProfile();
    let pool = _preferPhoto(cat.filter(p => p.category === 'lipbalm' && p.active !== false));
    // 1) uniquement ceux étiquetés « lèvres gercées » (repli : tous les baumes si aucun n'est étiqueté)
    const suited = pool.filter(p => (p.concernTags || []).includes('levres_gercees'));
    if (suited.length) pool = suited;
    // 1b) « Oui, souvent » (tiraillements, gerçures, peau qui pèle) : soins de réparation intensive
    if (a.lipsDry === 'oui') {
      const strong = pool.filter(p => (p.concernTags || []).includes('levres_tres_gercees'));
      if (strong.length) pool = strong;
    }
    // 2) peau/lèvres sensibles ou « sans parfum » demandé : formules apaisantes uniquement
    if (u.sensitive || (u.avoid || []).includes('parfum')) {
      const gentle = pool.filter(p => (p.concernTags || []).includes('levres_sensibles'));
      if (gentle.length) pool = gentle;
    }
    // 3) règle d'âge centrale
    if (typeof AgeGuard !== 'undefined') pool = AgeGuard.filter(pool, AgeGuard.age(a));
    // 4) petit budget : baumes abordables si possible
    if (_isLowBudget()) {
      const cheap = pool.filter(p => p.price > 0 && p.price <= 10);
      if (cheap.length) pool = cheap;
    }
    // 5) pas deux fois le même produit dans la routine
    if (excludeIds && excludeIds.size) {
      const rest = pool.filter(p => !excludeIds.has(p.id));
      if (rest.length) pool = rest;
    }
    return pool;
  }

  // Choix varié : tirage pondéré légèrement par la note (tous les produits du pool sont pertinents).
  function _pickLipBalm(pool) {
    if (!pool.length) return null;
    // léger avantage aux produits qui ont une photo (le bonus lèvres l'affiche) ; ne sort jamais du pool pertinent
    const score = p => (p.rating || 4.3) * 0.15 + _rand01('lipbalm_' + p.id) + (p.imageUrl ? 0.3 : 0);
    return [...pool].sort((x, y) => score(y) - score(x))[0];
  }

  // ─── Section libre ────────────────────────────────────────────
  // ─── Bonus lèvres (additif) : proposé si lèvres sèches déclarées OU peau déshydratée/sèche ──
  function _renderLipCareTip() {
    const a = (AppState.questionnaire && AppState.questionnaire.answers) || {};
    const tags = [].concat(a.complexes || [], a.concerns || []);
    const dehydrated = tags.some(c => c === 'deshydratation' || c === 'secheresse') || a.skinType === 'seche';
    const lipsDry = a.lipsDry === 'oui' || a.lipsDry === 'parfois';
    if (!lipsDry && !dehydrated) return '';
    // Baume adapté aux lèvres gercées et au profil, varié d'une routine à l'autre
    const balm = _pickLipBalm(_lipBalmPool());
    if (!balm) return '';
    const url = balm.amazonUrl || balm.shopUrl || '#';
    const reason = lipsDry
      ? 'Tu nous as dit que tes lèvres sont souvent inconfortables.'
      : 'Ta peau est déshydratée ou sèche — les lèvres le sont souvent aussi.';
    return `
      <div class="lip-care-tip">
        <div class="lip-care-tip-head">💋 Bonus lèvres</div>
        <p class="lip-care-tip-reason">${reason} Un bon baume scelle l'hydratation et répare la barrière des lèvres.</p>
        <div class="lip-care-tip-prod">
          <span class="lip-care-tip-main">
            <span class="lip-care-tip-img">${balm.imageUrl
              ? `<img src="${balm.imageUrl}" alt="${balm.name}" loading="lazy" onerror="this.onerror=null;this.replaceWith(document.createTextNode('💋'))">`
              : '💋'}</span>
            <span class="lip-care-tip-name">${balm.brand} — ${balm.name}</span>
          </span>
          <a class="pc-cta pc-cta--buy lip-care-tip-cta" href="${url}" target="_blank"
             rel="noopener nofollow sponsored"
             onclick="event.stopPropagation();if(typeof trackAmazonClick==='function')trackAmazonClick('${balm.id}')">
            Voir le baume →
          </a>
        </div>
      </div>`;
  }

  // ─── Cohérence titre ↔ produit ────────────────────────────────
  // Un titre d'étape ne doit jamais annoncer un actif (rétinol, peptides…) que le produit
  // choisi ne contient pas. Si le catalogue n'a pas de produit adapté (âge, budget, peau…),
  // on retire la promesse du titre au lieu d'afficher « Sérum rétinol » sur un autre produit.
  const ACTIVE_STRIP = {
    retinoid:   /r[ée]tin(?:ol|al|o[iï]des?)|bakuchiol/gi,
    peptide:    /peptides?|collag[eè]nes?/gi,
    niacinamide:/niacinamide/gi,
    vitaminec:  /vitamines?\s*c\b|vit\.?\s*c\b/gi,
    ceramide:   /c[ée]ramides?/gi,
    hyaluronic: /acide\s+hyaluronique|hyaluronique/gi,
    squalane:   /squalane/gi,
    azelaic:    /(?:acide\s+)?az[ée]la[iï]que/gi,
    arbutin:    /arbutine?/gi,
    centella:   /centella(?:\s+asiatica)?|\bcica\b/gi,
    panthenol:  /panth[ée]nol/gi,
    caffeine:   /caf[ée]ine/gi
  };
  function _neutralLabel(label, missing) {
    if (missing.includes('retinoid')) return 'Sérum ciblé';
    let l = label || '';
    missing.forEach(a => { if (ACTIVE_STRIP[a]) l = l.replace(ACTIVE_STRIP[a], ' '); });
    l = l.replace(/\s{2,}/g, ' ')
         .replace(/\s*[+&·]\s*(?=[+&·]|$)/g, '')
         .replace(/^[+&·\s]+|[+&·\s,–—-]+$/g, '').trim();
    return l || 'Soin ciblé';
  }
  // Même sélection que renderRoutineSection (mêmes règles, même ordre) : le produit évalué ici
  // est celui qui sera affiché.
  // ─── Choix personnalisés (« Modifier ma routine » → RoutineEdit) ─
  // Clé stable d'une étape : section | type d'étape | n° d'occurrence. Elle ne dépend ni de la graine
  // ni des produits : une NOUVELLE routine qui contient la même étape retrouve donc le choix enregistré.
  function _stepKey(section, type, n) { return section + '|' + type + '|' + n; }
  function _isRemoved(key) {
    try { return (typeof RoutineEdit !== 'undefined' && RoutineEdit.isRemoved) ? RoutineEdit.isRemoved(key) : false; }
    catch (e) { return false; }
  }
  function _userChoice(key) {
    try { return (typeof RoutineEdit !== 'undefined' && RoutineEdit.resolve) ? RoutineEdit.resolve(key) : null; }
    catch (e) { return null; }
  }
  // Produit retenu pour chaque étape d'une section — MÊME sélection que l'écran « routine complète »
  // (choix perso > produit déjà possédé > recommandation). Sert au Profil, à l'éditeur et aux totaux.
  function resolveSection(section) {
    _refreshSeed();   // même graine que l'écran « routine complète », même si on arrive depuis le Profil
    const r = AppState.routine || {};
    const steps = section === 'matin'
      ? (_isLowBudget() ? _buildLowBudgetRoutine() : _filterSpfIfIncluded(r.matin || []))
      : (r.soir || []);
    const hasCR = typeof CurrentRoutine !== 'undefined';
    // Même ajustement des titres que l'écran de la routine (renderResults) AVANT le choix des produits : sans cela, le produit
    // annoncé ici (récapitulatif « Ce que tu as demandé », Profil, « Modifier ma routine ») pouvait différer de celui affiché
    // dans les étapes, car un titre ajusté change le choix.
    try { _alignStepsWithProducts(steps, section); } catch (e) { /* on garde les titres d'origine */ }
    const used = new Set(), usedKept = new Set(), occ = {};
    return [...steps].sort((a, b) => a.order - b.order).map(step => {
      const n = occ[step.step] = (occ[step.step] === undefined ? 0 : occ[step.step] + 1);
      const key = _stepKey(section, step.step, n);
      if (_isRemoved(key)) return { step, key, product: null, overridden: true, kept: null, removed: true };
      const chosen = _userChoice(key);
      if (chosen) { used.add(chosen.id); return { step, key, product: chosen, overridden: true, kept: null }; }
      const kept = hasCR ? CurrentRoutine.getKeptForStep(step.step, usedKept) : null;
      if (kept) { usedKept.add(kept._key); return { step, key, product: null, overridden: false, kept }; }
      const product = findBestProductForStep(step.step, used, step);
      if (product) used.add(product.id);
      return { step, key, product, overridden: false, kept: null };
    });
  }

  function _alignStepsWithProducts(steps, section) {
    if (!steps || !steps.length) return;
    const hasCR = typeof CurrentRoutine !== 'undefined';
    const used = new Set(), usedKept = new Set(), occ = {};
    [...steps].sort((a, b) => a.order - b.order).forEach(step => {
      const n = occ[step.step] = (occ[step.step] === undefined ? 0 : occ[step.step] + 1);
      // Étape choisie par l'utilisatrice : on ne touche pas au titre enregistré (adapté à l'affichage)
      if (section && _isRemoved(_stepKey(section, step.step, n))) return;
      const chosen = section ? _userChoice(_stepKey(section, step.step, n)) : null;
      if (chosen) { used.add(chosen.id); return; }
      const kept = hasCR ? CurrentRoutine.getKeptForStep(step.step, usedKept) : null;
      if (kept) { usedKept.add(kept._key); return; }
      const req = _stepRequiredActives(step);
      const product = findBestProductForStep(step.step, used, step);
      if (product) used.add(product.id);
      if (!req.length || !product) return;
      const missing = req.filter(a => !_productHasActive(product, a));
      if (!missing.length) return;
      step.label = _neutralLabel(step.label, missing);
      step.note  = '';          // la note décrivait l'actif retiré (ex. « rétinol : 2–3x/semaine »)
    });
  }

  function renderRoutineSection(title, steps, emoji, hasRetinol) {
    if (!steps || steps.length === 0) return '';

    const isMatin      = title.toLowerCase().includes('matin');
    const patchTipKey  = isMatin ? 'eyepatch_matin' : 'eyepatch_soir';
    const patchProduct = findBestProductForStep('eyepatch');

    const sortedSteps    = [...steps].sort((a, b) => a.order - b.order);
    let stepIndex = 0;
    const blocks    = [];
    const products  = []; // pour le total
    const usedProductIds = new Set(); // dédup : pas le même produit pour deux étapes différentes
    const usedKept       = new Set(); // produits « à garder » déjà placés
    const usedReplaced   = new Set(); // produits « à remplacer » déjà signalés
    const hasCR          = typeof CurrentRoutine !== 'undefined';

    const sectionName = isMatin ? 'matin' : 'soir';
    const occ = {};   // n° d'occurrence de chaque type d'étape → clé stable d'un choix personnalisé

    for (const step of sortedSteps) {
      // Choix personnalisé de l'utilisatrice (« Modifier ma routine ») : il passe avant tout le reste
      const n = occ[step.step] = (occ[step.step] === undefined ? 0 : occ[step.step] + 1);
      const _k = _stepKey(sectionName, step.step, n);
      if (_isRemoved(_k)) {
        // Étape volontairement vidée (« Retirer ce produit ») : on garde l'étape, sans produit
        stepIndex++;
        blocks.push(`
        <div class="cg-step">
          <div class="cg-step-meta">
            <span class="cg-step-num">${String(stepIndex).padStart(2, '0')}</span>
            <div class="cg-step-info"><h2 class="cg-step-title">${step.step === 'serum' ? 'Sérum' : step.label}</h2></div>
          </div>
          <div class="cg-step-right">
            <div class="cg-step-card" style="padding:16px;text-align:center;">
              <p style="margin:0 0 10px;"><strong>Étape libre</strong> — aucun produit pour l'instant.</p>
              <p style="margin:0 0 12px;font-size:.9rem;">Scanne un produit que tu aimes pour le mettre ici, ou choisis-en un.</p>
              <button type="button" class="btn btn-outline" onclick="RoutineEdit.open('${sectionName}')">✏️ Modifier cette étape</button>
            </div>
          </div>
        </div>`);
        continue;
      }
      const chosen = _userChoice(_k);
      // Produit que l'utilisatrice utilise déjà ET adapté → on le garde à sa place
      const kept = (!chosen && hasCR) ? CurrentRoutine.getKeptForStep(step.step, usedKept) : null;
      let product = null, replaced = null;
      if (chosen) {
        product = chosen;
        usedProductIds.add(chosen.id);
      } else if (kept) {
        usedKept.add(kept._key);
      } else {
        product = findBestProductForStep(step.step, usedProductIds, step);
        if (product) usedProductIds.add(product.id);
        // Produit actuel non adapté sur cette étape → note « à la place de… »
        if (hasCR) {
          replaced = CurrentRoutine.getReplacedForStep(step.step, usedReplaced);
          if (replaced) usedReplaced.add(replaced._key);
        }
      }
      const applyTip = (product && product.isCombo)
        ? '🌙 Étape 1 : masse le baume sur le visage, puis rince. Étape 2 : lave avec la mousse, puis rince à l\'eau tiède.'
        : (STEP_APPLY_TIPS[step.step] || '');
      stepIndex++;
      if (product?.price) products.push(product); // les produits gardés ne comptent pas dans le total

      // Titre/conseil cohérents : un produit choisi par l'utilisatrice peut ne pas contenir l'actif annoncé
      let stepLabel = step.label, stepNoteRaw = step.note || '';
      if (product && product.isCombo) { stepLabel = 'Double nettoyage du soir'; stepNoteRaw = 'Le baume démaquille, puis la mousse purifie les pores.'; }
      if (chosen && !chosen.custom) {
        const missing = _stepRequiredActives(step).filter(a => !_productHasActive(chosen, a));
        if (missing.length) { stepLabel = _neutralLabel(step.label, missing); stepNoteRaw = ''; }
      }

      // Nettoyer les mentions rétinol dans les notes si non applicable
      let stepNote = stepNoteRaw;
      if (!hasRetinol && stepNote) {
        // Retirer "· rétinol" ou "rétinol ·" ou "rétinol," patterns en liste
        stepNote = stepNote.replace(/·?\s*r[eé]tinol\s*(·|,|$)/gi, '').trim();
        // Retirer les mentions standalone restantes
        stepNote = stepNote.replace(/\br[eé]tinol\b/gi, '').replace(/\s{2,}/g, ' ').trim();
        // Nettoyer virgules/points orphelins
        stepNote = stepNote.replace(/^[,·\s]+|[,·\s]+$/g, '').trim();
      }

      // Étapes ajoutées avec un conseil précis (ex. rétinol : « le soir, 2–3x/semaine ») : il passe avant le conseil générique
      const tip = step.priorityNote ? (stepNote || applyTip || '') : (applyTip || stepNote || '');
      const spfExtras = step.step === 'spf' ? _renderSpfExtras() : '';
      if (typeof RoutineScreen !== 'undefined' && RoutineScreen.enabled && (product || kept)) {
        const m = STEP_APPLY_META[step.step] || null;
        const applyHtml = [m ? '<p><strong>' + m.qty + '</strong> · ' + m.freq + '</p>' : '', (m && m.how) ? '<p>' + m.how + '</p>' : '', tip ? '<p>' + tip + '</p>' : ''].join('');
        let dupe = null, altsHtml = '';
        if (product && !product.custom && !kept) {
          try { if (typeof ProductCatalog !== 'undefined' && ProductCatalog.findDupe) { const d = ProductCatalog.findDupe(product); if (d && d.status === 'found' && d.dupe) dupe = d; } } catch (e) {}
          try { altsHtml = getAlternatives(step, product).map(a => _altCard(a.product, a.reason)).join(''); } catch (e) {}
        }
        const card = RoutineScreen.stepCard({ index: stepIndex, section: sectionName, step: Object.assign({}, step, { label: stepLabel }), product: kept ? null : product, kept, replaced, applyHtml, altsHtml, dupe });
        blocks.push(card.html);
        _rsCollect.push({ section: sectionName, step, product: kept ? null : product, kept, active: card.active });
        continue;
      }
      blocks.push(`
        <div class="cg-step">
          <div class="cg-step-meta">
            <span class="cg-step-num">${String(stepIndex).padStart(2, '0')}</span>
            <div class="cg-step-info">
              <h2 class="cg-step-title">${step.step === 'serum' ? 'Sérum' : stepLabel}</h2>
              ${tip ? `<p class="cg-step-tip">${tip}</p>` : ''}
            </div>
          </div>
          <div class="cg-step-right">
            ${kept ? `
              ${CurrentRoutine.renderKeptCard(kept)}
              ${_renderApplyMeta(step, stepIndex, isMatin)}
            ` : `
              ${replaced ? `<div class="cr-replace-note">🔄 À la place de ton <strong>${ProductName.display(replaced.brand, replaced.name)}</strong> — ${CurrentRoutine.evaluate(replaced).reason}</div>` : ''}
              ${product ? `<div class="cg-step-card">${_renderPremiumProductCard(product, step)}</div>` : ''}
              ${(product && !product.custom) ? _renderDupeCompact(product) : ''}
              ${product ? _renderApplyMeta(step, stepIndex, isMatin) : ''}
              ${(product && !product.custom) ? _renderAlternatives(step, product) : ''}
              ${spfExtras}
            `}
          </div>
        </div>`);
    }

    if (typeof RoutineScreen !== 'undefined' && RoutineScreen.enabled) return RoutineScreen.section(isMatin ? 'Matin' : 'Soir', blocks);

    // Calcul total section
    const total = products.reduce((s, p) => s + (p.price || 0), 0);
    const totalHtml = total > 0 ? `
      <div class="cg-total">
        <span class="cg-total-label">Total routine (${stepIndex} produit${stepIndex > 1 ? 's' : ''})</span>
        <strong class="cg-total-amount">${total.toFixed(2).replace('.', ',')} €</strong>
      </div>` : '';

    return `
      <div class="routine-section">
        <div class="routine-section-header">
          <span class="routine-emoji">${emoji}</span>
          <h2>${title}</h2>
        </div>
        <div class="cg-steps">${blocks.join('')}</div>
        ${totalHtml}
      </div>`;
  }

  // ─── Carte produit premium (même rendu que la routine make-up) ──
  function _renderPremiumProductCard(product, step) {
    if (!product) return '';
    const { id, name, brand, imageUrl, amazonUrl, shopUrl, price, description, rating } = product;
    const url = amazonUrl || shopUrl || '#';
    const isAffiliate = !!amazonUrl;
    const canCompare = (typeof ProductCatalog !== 'undefined') ? ProductCatalog.isComparable(product) : true;
    const compareUrl = `https://www.google.com/search?q=${encodeURIComponent(ProductName.display(brand, name))}&tbm=shop`;
    // Carte compacte (page Routine). La phrase affichée EST la justification
    // personnalisée « pourquoi ce produit » (fusion → plus de bloc séparé).
    // Repli sur la description si le step n'est pas fourni.
    let sentence = '';
    if (product.userChoice) {
      // Produit choisi par l'utilisatrice : on ne prétend pas l'avoir sélectionné, et pour un produit
      // hors catalogue on n'affiche aucune information qu'elle n'a pas saisie elle-même.
      sentence = product.custom ? 'Produit choisi par toi pour cette étape.' : ((description || '') ? ('Choisi par toi. ' + description) : 'Produit choisi par toi pour cette étape.');
      if (!product.custom && sentence.length > 200) sentence = sentence.slice(0, 199) + '…';
    } else {
      try { sentence = step ? (buildProductReason(step, product).why || '') : ''; } catch (e) {}
      if (!sentence) sentence = description || '';
    }
    return `
      <article class="premium-card premium-card--compact" data-product-id="${id}">
        <a href="${url}" target="_blank" rel="noopener nofollow${isAffiliate ? ' sponsored' : ''}" class="premium-card-link"
           ${isAffiliate ? `onclick="trackAmazonClick('${id}')"` : ''}>
          <div class="premium-card-image-wrap">
            <div class="premium-card-glow"></div>
            ${imageUrl ? `<img src="${imageUrl}" alt="${name}" class="premium-card-image" loading="lazy" onerror="this.onerror=null;this.style.display='none'">` : ''}
          </div>
          <div class="premium-card-content">
            ${product.userChoice ? '<span class="user-choice-tag">✦ Ton choix</span>' : ''}
            ${(step && step.flagship && step.flagship === (AppState.questionnaire?.answers?.flagshipActive) && typeof Flagship !== 'undefined' && Flagship.has(product, step.flagship)) ? '<span class="flagship-badge">Ton actif phare ✨</span>' : ''}
            <span class="premium-card-brand">${brand || ''}</span>
            <h3 class="premium-card-name">${ProductName.withoutBrand(brand, name)}</h3>
            ${sentence ? `<p class="premium-card-desc">💡 ${sentence}</p>` : ''}
            <div class="premium-card-meta">
              ${rating ? `<span class="pc-rating">★ ${String(rating).replace('.', ',')}</span>` : ''}
              ${price != null ? `<span class="pc-price">${rating ? '· ' : ''}Dès ${price.toFixed(2).replace('.', ',')} €</span>` : ''}
            </div>
          </div>
        </a>
        ${(typeof Skinpedia !== 'undefined' && Skinpedia.renderRoutineImprovement && !product.custom)
            ? Skinpedia.renderRoutineImprovement(product, (step && step.step) || null, 0, _askedSkinpediaIds(product, step)) : ''}
        <div class="premium-card-ctas">
          ${canCompare ? `<a class="pc-cta pc-cta--compare" href="${compareUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Comparer les prix</a>` : ''}
          <a class="pc-cta pc-cta--buy" href="${url}" target="_blank" rel="noopener nofollow${isAffiliate ? ' sponsored' : ''}"
             onclick="event.stopPropagation();${isAffiliate ? ` trackAmazonClick('${id}')` : ''}">${isAffiliate ? 'Acheter maintenant →' : 'Voir le produit →'}</a>
        </div>
      </article>`;
  }

  // ─── CTA dupe compact (page Routine) — 💸 Dupe · −X% · Y € économisés ──
  function _renderDupeCompact(product) {
    if (typeof ProductCatalog === 'undefined' || !ProductCatalog.findDupe) return '';
    let r; try { r = ProductCatalog.findDupe(product); } catch (e) { return ''; }
    if (!r || r.status !== 'found' || !r.dupe) return '';
    const d = r.dupe;
    const url = d.amazonUrl || d.shopUrl || '#';
    return `<a class="dupe-cta" href="${url}" target="_blank" rel="noopener nofollow${d.amazonUrl ? ' sponsored' : ''}" onclick="event.stopPropagation()">
      <span class="dupe-cta-badge">💸 Dupe</span>
      <span class="dupe-cta-txt">−${r.pct}% · ${String(r.savings).replace(".", ",")} € économisés</span>
      <span class="dupe-cta-arrow">→</span>
    </a>`;
  }

  // ─── CTA partagés : Comparer (principal) + Acheter (secondaire) ─
  function _renderCardCtas(buyUrl, compareUrl, isAffiliate, id, canCompare = true) {
    return `
      <div class="premium-card-ctas">
        ${canCompare ? `<a class="pc-cta pc-cta--compare" href="${compareUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">
          🔍 Comparer les prix sur tout le marché
        </a>` : ''}
        <a class="pc-cta pc-cta--buy" href="${buyUrl}" target="_blank" rel="noopener nofollow${isAffiliate ? ' sponsored' : ''}"
           ${isAffiliate ? `onclick="event.stopPropagation(); trackAmazonClick('${id}')"` : 'onclick="event.stopPropagation()"'}>
          ${isAffiliate ? 'Acheter maintenant →' : 'Voir le produit →'}
        </a>
      </div>`;
  }

  // ─── 🧪 Molécules clés (Premium) — actifs recommandés selon le diagnostic ──
  const ACTIVES = [
    { k: ['niacinamide'],                     label: 'Niacinamide',            benefit: 'apaise, resserre les pores, unifie le teint' },
    { k: ['retinol', 'retinoide'],            label: 'Rétinol',                benefit: 'anti-rides & renouvellement — le soir uniquement' },
    { k: ['vitamine c', 'vitaminec'],         label: 'Vitamine C',             benefit: 'éclat & anti-taches — idéal le matin' },
    { k: ['acide hyaluronique', 'hyaluron'],  label: 'Acide hyaluronique',     benefit: 'hydratation intense, repulpe la peau' },
    { k: ['salicyl', 'bha'],                  label: 'Acide salicylique (BHA)',benefit: 'désincruste les pores, anti-imperfections' },
    { k: ['glycol', 'lactique', 'aha'],       label: 'AHA',                    benefit: 'exfolie en douceur, lisse le grain' },
    { k: ['peptide'],                         label: 'Peptides',               benefit: 'fermeté, effet repulpant' },
    { k: ['ceramide'],                        label: 'Céramides',              benefit: 'réparent la barrière cutanée' },
    { k: ['bakuchiol'],                       label: 'Bakuchiol',              benefit: 'alternative douce au rétinol' },
    { k: ['cafeine'],                         label: 'Caféine',                benefit: 'décongestionne cernes & poches' },
    { k: ['panthenol'],                       label: 'Panthénol (B5)',         benefit: 'apaise et réconforte' },
    { k: ['centella', 'cica'],                label: 'Centella (Cica)',        benefit: 'apaise, réduit les rougeurs' },
    { k: ['azela'],                           label: 'Acide azélaïque',        benefit: 'anti-rougeurs & anti-taches' },
  ];
  function _collectActives() {
    const r = AppState.routine || {};
    const norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    let hay = [...(r.matin || []), ...(r.soir || [])].map(s => (s.label || '') + ' ' + (s.note || '')).join(' ');
    (AppState.products.recommended || []).forEach(p => { hay += ' ' + (p.name || '') + ' ' + (p.ingredientTags || []).join(' '); });
    hay = norm(hay);
    const found = [];
    for (const a of ACTIVES) if (a.k.some(kw => hay.includes(kw))) found.push(a);
    return found.slice(0, 6);
  }
  // Molécules DEMANDÉES que ce produit contient (celles exigées pour son étape d'abord), au format des fiches Skinpedia :
  // le lien « Comprendre … » sous le produit parle alors de la molécule que la personne a demandée.
  const _SKINPEDIA_ID = { hyaluronic: 'hyaluronic-acid', ceramide: 'ceramides', niacinamide: 'niacinamide', vitaminec: 'vitamin-c', retinoid: 'retinol', peptide: 'peptides' };
  function _askedSkinpediaIds(product, step) {
    try {
      const wanted = _wantedActives();
      if (!wanted.length || !product) return [];
      const must = (step && Array.isArray(step.mustHave)) ? step.mustHave : [];
      const order = [...must.filter(a => wanted.includes(a)), ...wanted.filter(a => !must.includes(a))];
      return order.filter(a => _productHasActive(product, a)).map(a => _SKINPEDIA_ID[a]).filter(Boolean);
    } catch (e) { return []; }
  }

  // ─── « Ce que tu as demandé » : chaque molécule écrite dans « Autre chose à me dire » est-elle dans la routine ? ───
  // Coche uniquement si un produit PLACÉ dans la routine la contient vraiment (liste d'ingrédients ou fiche) ; sinon le dit franchement.
  function _renderRequestedRecap() {
    if (typeof RequestedActives === 'undefined') return '';
    const asked = RequestedActives.parse(AppState.questionnaire?.answers?.freeText).wanted;
    if (!asked.length) return '';
    let rows = [];
    // Petit budget : la routine du soir n'est pas détaillée à l'écran (nettoyant + crème du matin) → on ne cite que ce qui est affiché
    try { rows = _isLowBudget() ? resolveSection('matin') : [...resolveSection('matin'), ...resolveSection('soir')]; } catch (e) { rows = []; }
    const catalog = AppState.products.catalog || [];
    const prodOf = r => r.product || (r.kept && r.kept.id ? catalog.find(p => p.id === r.kept.id) : null);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const lines = asked.map(a => {
      const hit = rows.find(r => { const p = prodOf(r); return p && _productHasActive(p, a.id); });
      if (hit) {
        const p = prodOf(hit);
        return `<li class="rq-row rq-ok"><span class="rq-mark">✓</span><div><strong>${esc(cap(a.fr))}</strong> · dans ${esc(ProductName.display(p.brand, p.name))}</div></li>`;
      }
      return `<li class="rq-row rq-ko"><span class="rq-mark">✗</span><div><strong>${esc(cap(a.fr))}</strong> · pas inclus : aucun produit de notre sélection qui en contient, adapté à ton profil, n'a pu être placé dans ta routine.</div></li>`;
    }).join('');
    return `<section class="rq-card"><h2 class="rq-title">Ce que tu as demandé</h2><ul class="rq-list">${lines}</ul></section>`;
  }

  function _renderMoleculesBlock() {
    const actives = _collectActives();
    if (!actives.length) return '';
    const plan  = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
    const isSub = plan === 'glow' || plan === 'glowplus';
    const items = actives.map(a => `<div class="molecule-item"><strong>${a.label}</strong><span>${a.benefit}</span></div>`).join('');
    if (isSub) {
      const n = actives.length;
      const inner = `
        <div class="molecules-list">${items}</div>
        <button class="btn-ghost molecules-more" onclick="showScreen('skinpedia')">En savoir plus sur ces actifs →</button>`;
      return _accordion('🧪', 'Molécules clés pour ta peau',
        `${n} actif${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''} selon ton diagnostic`, inner);
    }
    return `
      <section class="molecules-block molecules-block--locked" onclick="Subscription.openLock('molecules')" role="button" tabindex="0">
        <div class="molecules-head">🧪 Molécules clés pour ta peau</div>
        <div class="molecules-list molecules-list--blur" aria-hidden="true">${items}</div>
        <div class="molecules-lock-cta">${actives.length} molécules identifiées pour ta peau · Débloque avec Premium →</div>
      </section>`;
  }

  // ─── ⚗️ Associations & incompatibilités d'actifs (Premium) ────
  function _activePresence() {
    const r = AppState.routine || {};
    const norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    let hay = [...(r.matin || []), ...(r.soir || [])].map(s => (s.label || '') + ' ' + (s.note || '')).join(' ');
    (AppState.products.recommended || []).forEach(p => { hay += ' ' + (p.name || '') + ' ' + (p.ingredientTags || []).join(' '); });
    hay = norm(hay);
    return {
      retinol: /(retinol|retinoide|bakuchiol)/.test(hay),
      vitc:    /(vitamine c|vitaminec)/.test(hay),
      exfo:    /(salicyl|glycol|lactique|\baha\b|\bbha\b|exfoli)/.test(hay),
      niacin:  /niacinamide/.test(hay),
      ha:      /(hyaluron)/.test(hay),
    };
  }
  function _buildActiveGuidance() {
    const a = _activePresence();
    const good = [], warn = [];
    if (a.retinol) warn.push('Rétinol : le soir uniquement, jamais le matin — et SPF le lendemain, sans exception.');
    if (a.retinol && a.exfo) warn.push('Ne combine pas rétinol et acides (AHA/BHA) le même soir : alterne un soir sur deux pour éviter les irritations.');
    if (a.exfo) warn.push('Exfoliants (AHA/BHA) : 2 à 3 fois par semaine maximum, le soir. Toujours un SPF le lendemain.');
    if (a.vitc && a.retinol) good.push('Vitamine C le matin + rétinol le soir : le duo parfait, à condition de bien séparer matin / soir.');
    else if (a.vitc) good.push('Vitamine C : le matin, suivie d\'un SPF pour protéger et prolonger l\'éclat.');
    if (a.niacin) good.push('Niacinamide : compatible avec tous tes autres actifs, matin comme soir.');
    if (a.ha) good.push('Acide hyaluronique : applique-le sur peau encore humide, avant ta crème, pour sceller l\'hydratation.');
    good.push('Termine toujours ta routine du matin par un SPF — c\'est le geste anti-âge n°1.');
    return { good, warn };
  }
  function _renderAssociationsBlock() {
    const g = _buildActiveGuidance();
    if (!g.good.length && !g.warn.length) return '';
    const plan  = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
    const isSub = plan === 'glow' || plan === 'glowplus';
    const body = `
      ${g.warn.length ? `<div class="assoc-group assoc-group--warn"><div class="assoc-group-title">⚠️ Précautions</div>${g.warn.map(t => `<p class="assoc-line">${t}</p>`).join('')}</div>` : ''}
      ${g.good.length ? `<div class="assoc-group assoc-group--good"><div class="assoc-group-title">✅ Bonnes associations</div>${g.good.map(t => `<p class="assoc-line">${t}</p>`).join('')}</div>` : ''}`;
    if (isSub) {
      return _accordion((typeof Gu2Icons !== 'undefined' ? '<span class="gu2-acc-ico" aria-hidden="true">' + Gu2Icons.named('shield') + '</span>' : '🛡️'), 'Associations & précautions',
        'Comment utiliser tes actifs sans irriter ta peau', body, { warn: true });
    }
    return `<section class="assoc-block assoc-block--locked" onclick="Subscription.openLock('associations')" role="button" tabindex="0">
      <div class="assoc-head">⚗️ Associations & précautions</div>
      <div class="assoc-body-blur" aria-hidden="true">${body}</div>
      <div class="assoc-lock-cta">Comment combiner tes actifs sans irritation · Débloque avec Premium →</div>
    </section>`;
  }

  // ─── « Comment l'appliquer » — quantité · moment · fréquence · étape ──
  const STEP_APPLY_META = {
    cleanser:    { qty: 'Noisette',       freq: 'Chaque jour',      how: 'Masser 30 s sur peau humide, puis rincer à l\'eau tiède.' },
    toner:       { qty: 'Qq gouttes',     freq: 'Chaque jour',      how: 'Tapoter sur peau propre avec les mains, sans rincer.' },
    serum:       { qty: '3-4 gouttes',    freq: 'Chaque jour',      how: 'Appliquer sur peau propre, avant la crème hydratante.' },
    treatment:   { qty: 'Fine couche',    freq: 'Selon tolérance',  how: 'Sur les zones ciblées le soir, augmenter progressivement.' },
    exfoliant:   { qty: 'Fine couche',    freq: '2×/semaine',       how: 'Sur peau sèche le soir, éviter le contour des yeux.' },
    eye:         { qty: '1 point/œil',    freq: 'Chaque jour',      how: 'Tapoter délicatement du bout de l\'annulaire.' },
    eyepatch:    { qty: '1 paire',        freq: '2-3×/sem.',        how: 'Poser 15-20 min sous les yeux, puis tapoter l\'excédent.' },
    moisturizer: { qty: 'Noisette',       freq: 'Chaque jour',      how: 'Masser en dernière étape, matin et soir.' },
    oil:         { qty: '2-3 gouttes',    freq: 'Le soir',          how: 'Réchauffer entre les mains, presser sur le visage en dernier.' },
    spf:         { qty: '≈ ¼ c. à café',  freq: 'Chaque matin',     how: 'En dernière étape, renouveler dans la journée si exposition.' },
    lipbalm:     { qty: 'Au besoin',      freq: 'Au besoin',        how: 'Appliquer sur les lèvres dès une sensation de sécheresse.' },
  };
  function _renderApplyMeta(step, order, isMatin) {
    const m = STEP_APPLY_META[step.step];
    if (!m) return '';
    // Compact & méthodique : ligne 1 « quantité · fréquence » + ligne 2 « comment ».
    // On ne répète ni « Moment » (section Matin/Soir) ni « Étape » (numéro au-dessus).
    return `<div class="apply-meta apply-meta--compact">
      <div class="apply-meta-line"><span class="apply-meta-ic">🧴</span> ${m.qty} · ${m.freq}</div>
      ${m.how ? `<div class="apply-meta-how">${m.how}</div>` : ''}
    </div>`;
  }

  // ─── « Pourquoi ce produit ? » — explication personnalisée ────
  // Basée sur le diagnostic peau, les réponses, l'objectif, le budget,
  // les préférences et les ingrédients à éviter. Dispo aussi en gratuit.
  const _STEP_NOUN = {
    cleanser: 'ce nettoyant', toner: 'ce soin', serum: 'ce sérum', treatment: 'ce soin ciblé',
    eye: 'ce contour des yeux', eyepatch: 'ces patchs', moisturizer: 'cette crème',
    oil: 'cette huile', exfoliant: 'cet exfoliant', spf: 'ce SPF', lipbalm: 'ce baume'
  };
  const _AVOID_LABEL = { alcool: 'sans alcool', parfum: 'sans parfum', silicones: 'sans silicones', parabens: 'sans parabènes' };

  function _reasonProfile() {
    const a  = AppState.questionnaire?.answers || {};
    const sa = AppState.face?.skinAnalysis || null;
    return {
      skinType:   sa?.skinType?.type || a.skinType || null,
      complexes:  Array.isArray(a.complexes) ? a.complexes : [],
      objectives: a.objectives || null,
      budget:     _normBudget(),
      avoid:      Array.isArray(a.avoidIngredients) ? a.avoidIngredients : [],
      korean:     a.skincareStyle === 'korean',
      sensitive:  (sa?.skinType?.type === 'sensible') || a.skinType === 'sensible'
                    || (Array.isArray(a.complexes) && a.complexes.includes('rougeurs'))
                    || (typeof a.sensitivity === 'number' && a.sensitivity >= 6),
    };
  }

  function buildProductReason(step, product) {
    const u = _reasonProfile();
    const noun = _STEP_NOUN[step.step] || 'ce produit';
    const SKIN = { normale: 'normale', grasse: 'grasse', seche: 'sèche', mixte: 'mixte', sensible: 'sensible' };

    // Molécule principale du produit → explication qui parle VRAIMENT du produit
    // (sa molécule + à quoi elle sert), et qui varie d'un produit à l'autre.
    let mainMol = null;
    try {
      if (typeof Skinpedia !== 'undefined' && Skinpedia.detectInText) {
        const txt = [(product.ingredientTags || []).join(' '),
                     (product.inciNormalized || []).join(' '),
                     product.name || '', product.description || ''].join(' ');
        const found = Skinpedia.detectInText(txt).filter(m => m.tier !== 'caution' && m.role);
        const ft = ((product.ingredientTags || [])[0] || '').toLowerCase();
        mainMol = (ft && found.find(m => m.keywords.some(k => {
          const kk = k.toLowerCase(); return ft.includes(kk) || kk.includes(ft);
        }))) || found[0] || null;
      }
    } catch (e) {}

    // Touche personnalisée selon le profil (pourquoi TOI tu en as besoin)
    const c = u.complexes;
    let perso;
    if (u.sensitive)                                            perso = 'tout en douceur pour ta peau sensible';
    else if (u.skinType === 'seche' || c.includes('secheresse')) perso = 'parfait quand ta peau manque de confort';
    else if (c.includes('acne') || c.includes('pores') || u.skinType === 'grasse') perso = 'adapté à ta zone T sans l\'agresser';
    else if (c.includes('taches') || u.objectives === 'uniformisation') perso = 'pour aider à unifier ton teint';
    else if (c.includes('rides') || c.includes('deshydratation') || u.objectives === 'anti-age') perso = 'pour lisser et prévenir les signes de l\'âge';
    else if (c.includes('eclat') || u.objectives === 'eclat')   perso = 'pour raviver ton éclat';
    else if (u.objectives === 'hydratation')                    perso = 'pour une hydratation optimale';
    else                                                        perso = `adapté à ta peau ${SKIN[u.skinType] || 'et à ton profil'}`.trim();

    // Explication dédiée du produit (ex : soins cernes ciblés) prioritaire
    let why;
    if (product.whyPitch) {
      why = product.whyPitch;
    } else if (step.step === 'spf' && product.description) {
      why = product.description;
    } else if (mainMol) {
      // Mène avec la molécule + son rôle (varie selon le produit) + touche perso.
      const role = (mainMol.role || '').replace(/\s*\.\s*$/, '');
      why = `${mainMol.name} : ${role.charAt(0).toLowerCase() + role.slice(1)} — ${perso}.`;
    } else {
      why = `Nous avons choisi ${noun} car il est ${perso}.`;
    }

    // « Pourquoi celui-ci plutôt qu'un autre ? »
    let vs;
    const avoidHit = u.avoid.find(x => _AVOID_LABEL[x]);
    if (avoidHit && (step.step !== 'spf'))            vs = `${_AVOID_LABEL[avoidHit].charAt(0).toUpperCase() + _AVOID_LABEL[avoidHit].slice(1)}, comme tu le souhaites.`;
    else if (u.sensitive)                             vs = `Plus doux et mieux toléré que les autres options pour ta peau sensible.`;
    else if (u.budget === 'low')                      vs = `Meilleur rapport qualité/prix parmi les options adaptées.`;
    else if (u.korean && product.isKorean)            vs = `Dans l'esprit K-Beauty que tu préfères.`;
    else if (u.objectives)                            vs = `Le plus cohérent avec ton objectif ${({'anti-age':'anti-âge','eclat':'éclat','hydratation':'hydratation','purification':'purification','uniformisation':'teint unifié','apaisement':'apaisement'})[u.objectives] || u.objectives}.`;
    else                                              vs = `Sélectionné parmi plusieurs options après comparaison, pour ta peau ${SKIN[u.skinType] || ''}.`.trim();

    return { why, vs };
  }

  function _renderWhyProduct(step, product) {
    if (!product) return '';
    // Compact : une seule justification personnalisée (2 lignes max).
    // On retire la 2ᵉ formulation « Pourquoi celui-ci plutôt qu'un autre ? »
    // (elle répétait l'explication). Le texte reste généré, on l'affiche moins.
    const { why } = buildProductReason(step, product);
    return `
      <div class="why-product why-product--compact">
        <p class="why-product-text"><span class="why-product-i">💡</span> ${why}</p>
      </div>`;
  }

  // ─── Alternatives produit (Lot 3) ────────────────────────────
  // Gratuit : floutées → carte Premium. Abonnées : liste complète + motif.
  function _altReason(p, chosen, step) {
    const u = _reasonProfile();
    if (chosen.price && p.price && (chosen.price - p.price) >= Math.max(2, chosen.price * 0.12)) return 'Moins cher';
    if (u.avoid.includes('parfum') && p.fragranceFree) return 'Sans parfum';
    if (u.sensitive && Array.isArray(p.skinTypeTags) && p.skinTypeTags.includes('sensible')) return 'Peau sensible';
    if (u.korean && p.isKorean && !chosen.isKorean) return 'Produit coréen';
    if (step.step === 'spf') {
      if (p.finish === 'matte') return 'Fini plus mat';
      if (p.finish === 'glow')  return 'Fini lumineux';
      if (p.texture === 'cream') return 'Plus hydratant';
      if (p.texture === 'fluid' || p.texture === 'gel') return 'Plus léger';
      return 'SPF alternatif';
    }
    if ((p.rating || 0) > (chosen.rating || 0)) return 'Mieux noté';
    return 'Bon rapport qualité/prix';
  }

  function getAlternatives(step, chosen) {
    if (!chosen) return [];
    // Contour des yeux « cernes » : TOUS les autres contours à l'acide hyaluronique restent proposés (aucun n'est écarté, pas de limite à 3)
    if (step.eyeHA && typeof Flagship !== 'undefined') {
      const marq = step.eyeLevel === 'marquees';
      return _eyeHaPool((AppState.products.catalog || []).filter(p => p.routineEligible !== false)).filter(p => p.id !== chosen.id)
        .map(p => ({ p, s: (marq && p.containsCaffeine ? 1000 : 0) + (p.rating || 0) * 10 + (p.price != null ? 1 : 0) }))
        .sort((a, b) => b.s - a.s)
        .map(x => ({ product: x.p, reason: 'Acide hyaluronique' + (x.p.containsCaffeine ? ' + caféine' : '') }));
    }
    // SPF : via le moteur SPF (déjà personnalisé)
    if (step.step === 'spf') {
      const reco = _spfReco();
      const alts = (reco?.alternatives || []).slice(0, 3).map(p => ({ product: _spfAsProduct(p), reason: _altReason(p, chosen, step) })).filter(a => _hasRealPhoto(a.product));
      if (alts.length) return alts;     // sinon : SPF du catalogue avec photo (ci-dessous)
    }
    const cats    = STEP_TO_CATEGORIES[step.step] || [step.step];
    const catalog = (AppState.products.catalog || []).filter(p => p.routineEligible !== false);
    const skinType = AppState.face.skinAnalysis?.skinType?.type
                  || AppState.questionnaire.answers?.skinType || null;
    let pool = [];
    for (const c of cats) { const f = catalog.filter(p => p.category === c); if (f.length) { pool = f; break; } }
    if (!['mask', 'nightmask', 'cleanser'].includes(step.step)) {
      const misfit = /masque|(^|[^a-z])mask([^a-z]|$)|nettoyant|cleanser|d[ée]maquillant|makeup remover/i;
      const clean = pool.filter(p => !misfit.test(p.name || ''));
      if (clean.length) pool = clean;
    }
    pool = _preferPhoto(pool.filter(p => p.id !== chosen.id));
    const altReq = _stepRequiredActives(step);
    if (altReq.length) {
      const matching = pool.filter(p => altReq.some(a => _productHasActive(p, a)));
      if (matching.length) pool = matching;
    }
    if (!pool.length) return [];
    pool = pool.map(p => {
      let s = (p.rating || 0) * 10;
      if (skinType && p.skinTypeTags?.includes(skinType)) s += 20;
      s += altReq.filter(a => _productHasActive(p, a)).length * 40;
      s += _seededRandom('alt_' + step.step + '_' + p.id) * 6;   // stable via le seed
      return { p, s };
    }).sort((a, b) => b.s - a.s);
    return pool.slice(0, 3).map(x => ({ product: x.p, reason: _altReason(x.p, chosen, step) }));
  }

  function _altCard(p, reason) {
    const compareUrl = `https://www.google.com/search?q=${encodeURIComponent(ProductName.display(p.brand, p.name))}&tbm=shop`;
    const nm0 = ProductName.withoutBrand(p.brand, p.name), nm = nm0.length > 40 ? (nm0.slice(0, 39) + '…') : nm0;   // marque déjà écrite au-dessus
    const canCompare = (typeof ProductCatalog !== 'undefined') ? ProductCatalog.isComparable(p) : true;
    return `
      <div class="alt-card">
        <div class="alt-card-info">
          <span class="alt-card-brand">${p.brand || ''}</span>
          <span class="alt-card-name">${nm}</span>
          <div class="alt-card-meta">
            ${reason ? `<span class="alt-card-reason">${reason}</span>` : ''}
            ${p.price != null ? `<span class="alt-card-price">${p.price.toFixed(2).replace('.', ',')} €</span>` : ''}
            ${p.rating ? `<span class="alt-card-rating">★ ${p.rating}</span>` : ''}
          </div>
        </div>
        ${canCompare ? `<a class="alt-card-compare" href="${compareUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Comparer →</a>` : ''}
      </div>`;
  }

  function _renderAlternatives(step, chosen) {
    const alts = getAlternatives(step, chosen);
    if (!alts.length) return '';
    const plan  = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
    const isSub = plan === 'glow' || plan === 'glowplus';
    if (isSub) {
      // Menu repliable : fermé par défaut pour ne pas alourdir l'écran routine
      return `
        <details class="alts alts--fold">
          <summary class="alts-sum">
            <span>${step.eyeHA ? `✦ Voir les ${alts.length} autre${alts.length > 1 ? 's' : ''} contour${alts.length > 1 ? 's' : ''} à l’acide hyaluronique` : `✦ Voir ${alts.length} alternative${alts.length > 1 ? 's' : ''} pour toi`}</span>
            <svg class="alts-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </summary>
          <div class="alts-list">${alts.map(a => _altCard(a.product, a.reason)).join('')}</div>
        </details>`;
    }
    // Gratuit : une seule ligne, le clic ouvre l'écran Premium (comme avant)
    return `
      <div class="alts alts--fold alts--locked" onclick="Subscription.openLock('alternatives')" role="button" tabindex="0">
        <div class="alts-sum">
          <span>🔓 ${alts.length} alternative${alts.length > 1 ? 's' : ''} avec Glow Up Premium</span>
          <svg class="alts-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </div>
      </div>`;
  }

  // ─── Section verrouillée (soir) ───────────────────────────────
  function renderLockedSection(title, steps, emoji) {
    // Même si steps est vide, on affiche un preview générique
    const preview = (steps && steps.length > 0)
      ? steps.sort((a, b) => a.order - b.order).slice(0, 2)
      : [
          { step: 'cleanser',    label: 'Double nettoyage',          note: 'Huile + nettoyant doux' },
          { step: 'treatment',   label: 'Actif ciblé de nuit',       note: 'Actif de nuit selon ton profil' }
        ];

    const remainCount = steps && steps.length > 2 ? steps.length - 2 : 2;

    const previewHtml = preview.map((step, i) => `
      <div class="routine-step">
        <div class="step-number">${i + 1}</div>
        <div class="step-icon">${STEP_ICONS[step.step] || STEP_ICONS.default}</div>
        <div class="step-info">
          <div class="step-label">${step.label}</div>
          ${step.note ? `<div class="step-note">${step.note}</div>` : ''}
        </div>
        <div class="step-type">${formatStepType(step.step)}</div>
      </div>`).join('');

    return `
      <div class="routine-section locked-section">
        <div class="routine-section-header">
          <span class="routine-emoji">${emoji}</span>
          <h2>${title}</h2>
          <span class="lock-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Premium
          </span>
        </div>
        <div class="locked-content-wrap">
          <div class="locked-blur" aria-hidden="true">
            <div class="routine-steps">${previewHtml}</div>
            <p class="locked-more">+ ${remainCount} étape${remainCount > 1 ? 's' : ''} personnalisée${remainCount > 1 ? 's' : ''} selon ton profil</p>
          </div>
          <div class="locked-overlay">
            ${typeof Subscription !== 'undefined' ? Subscription.lockCard({
              preset: 'routine',
              title: 'Débloquez votre routine du soir',
              text: 'Accédez à votre routine complète matin ET soir, personnalisée avec Glow Up Premium.'
            }) : ''}
          </div>
        </div>
      </div>`;
  }

  // ─── Section maquillage (locked ou non → même teaser IA) ────
  function renderLockedMakeup(tips) {
    return renderMakeupTips(tips);
  }

  // ─── CTA Paywall principal ────────────────────────────────────
  function renderPaywallCTA() {
    return `
      <div class="paywall-inline-cta">
        <div class="paywall-inline-icon">✦</div>
        <h2>Ta routine complète personnalisée est prête</h2>
        <p>
          Débloque ta routine du soir, tes recommandations maquillage et les
          produits adaptés à ton analyse de peau — sélectionnés sans favoritisme.
        </p>
        <div class="paywall-inline-perks">
          <span>🌙 Routine du soir</span>
          <span>💄 Conseils maquillage</span>
          <span>✦ Produits recommandés</span>
          ${(window.GLOW_FEATURES && window.GLOW_FEATURES.tryOn) ? '<span>◇ Try-on virtuel</span>' : ''}
        </div>
        <button class="btn btn-dark paywall-main-btn" onclick="openPaywallModal()">
          Débloquer mon Beauty Plan
        </button>
        <p class="paywall-inline-note">Paiement annuel · Annulable à tout moment</p>
      </div>`;
  }

  // ─── Bloc conversion complet (remplace l'ancien paywall) ────────
  function renderConversionBlocks(isLocked) {
    const plan          = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
    const routineChoice = AppState.routineChoice || 'skincare';
    const isCoach       = plan === 'glowplus';

    const parts = [];

    // ÉTAPE 1 — Routine complémentaire verrouillée
    if (isLocked) {
      parts.push(renderLockedRoutineTeaser(routineChoice));
    }

    // ÉTAPE 2 — Offre Glow Up (pour free seulement)
    if (isLocked) {
      parts.push(renderGlowUpOffer());
    }

    // ÉTAPE 3 — Coach (pour free ET glow — pas pour glowplus)
    if (!isCoach) {
      parts.push(renderCoachOffer());
    }

    // ÉTAPE 4 — Tableau comparatif (pour free et glow)
    if (!isCoach) {
      parts.push(renderComparisonTable(plan));
    }

    return parts.join('');
  }

  // ─── Étape 1 : Routine complémentaire verrouillée ────────────
  function renderLockedRoutineTeaser(routineChoice) {
    const isSkincare = routineChoice === 'skincare';
    if (typeof Subscription === 'undefined') return '';
    return Subscription.lockCard({
      preset: 'routine',
      icon: '💄',
      title: isSkincare ? 'Débloquez votre routine Make-up' : 'Débloquez votre routine Skincare',
      text: isSkincare
        ? 'Accédez à votre routine maquillage personnalisée : carnation, sous-ton, forme du visage et produits adaptés.'
        : 'Accédez à votre routine skincare idéale : type de peau, problématiques, budget et objectifs.'
    });
  }

  // ─── Étape 2 : Offre Glow Up ─────────────────────────────────
  function renderGlowUpOffer() {
    return `
      <div class="conversion-block conversion-block--glow">
        <div class="cb-badge">✨ Glow Up Premium</div>
        <h3 class="cb-title">Débloque tout le potentiel de Glow Up ✨</h3>
        <p class="cb-lead">Votre peau évolue. Glow Up aussi. Débloquez le suivi photo, l'évolution de votre peau, les produits alternatifs, le comparateur de prix, votre historique beauté et bien plus encore.</p>
        <ul class="cb-list cb-list--2col">
          <li>✓ Skin Journey sur 30 jours</li>
          <li>✓ Photos J1 / J5 / J15 / J30</li>
          <li>✓ Jusqu'à 3 routines / mois</li>
          <li>✓ Skincare + Make-up</li>
          <li>✓ Produits alternatifs</li>
          <li>✓ Alternatives SPF</li>
          <li>✓ Comparateur de prix</li>
          <li>✓ Historique beauté</li>
          <li>✓ Profil beauté enregistré</li>
          <li>✓ Diagnostic IA conservé</li>
          <li>✓ Colorimétrie sauvegardée</li>
          <li>✓ Conseils avancés + gestes d'application</li>
        </ul>
        <div class="cb-price">
          <span class="cb-price-main">29,99 €</span>
          <span class="cb-price-period">/ an</span>
        </div>
        <p class="cb-price-sub">soit 2,49 € / mois · ou 3,99 €/mois</p>
        <button class="btn-orange-cta" onclick="Subscription.openCheckout('premium_yearly')">
          Débloquer Glow Up Premium
        </button>
        <button class="btn-ghost cb-see-all" onclick="showScreen('premium')">
          Voir tous les avantages →
        </button>
        <p class="cb-note">Formule annuelle la plus avantageuse · Annulable à tout moment</p>
      </div>`;
  }

  // ─── Étape 3 : Glow Up Coach ─────────────────────────────────
  function renderCoachOffer() {
    return `
      <div class="conversion-block conversion-block--coach">
        <div class="cb-badge cb-badge--coach">⭐ Glow Up Coach</div>
        <h3 class="cb-title">Teste Glow Up Coach gratuitement</h3>
        <p class="cb-desc">Glow Up Coach va plus loin que les recommandations classiques. Il prend en compte :</p>
        <ul class="cb-list">
          <li>✓ Tes habitudes beauté & ton budget</li>
          <li>✓ Tes objectifs & ton style de vie</li>
          <li>✓ Tes préférences & contraintes personnelles</li>
          <li>✓ La seule vendeuse beauté qui te connaît déjà</li>
        </ul>

        <div class="cb-ambassador">
          <div class="cb-ambassador-head">✨ Deviens Ambassadrice Glow Up</div>
          <p class="cb-ambassador-text">Partage Glow Up avec tes amies et débloque des récompenses beauté exclusives.</p>
          <div class="cb-ambassador-reward">
            <span class="cb-ambassador-gift">🎁</span>
            <div>
              <strong>2 € de Crédit Beauté par filleul validé</strong>
              <span>quand tes amies s'abonnent grâce à ton lien · réservé aux membres Coach</span>
            </div>
          </div>
        </div>

        <div class="cb-price">
          <span class="cb-price-main">149,99 €</span>
          <span class="cb-price-period">/ an</span>
        </div>
        <p class="cb-price-sub">soit 12,50 € par mois · ou 15,99 €/mois</p>
        <button class="btn-orange-cta btn-orange-cta--coach" onclick="Subscription.showPaywall('coach')">
          Accéder à Glow Up Coach
        </button>
        <p class="cb-note">Annulable à tout moment</p>
      </div>`;
  }

  // ─── Étape 4 : Tableau comparatif ────────────────────────────
  function renderComparisonTable(plan) {
    const rows = [
      ['Prix',                                     '29,99 €/an<br><small>ou 3,99 €/mois</small>', '149,99 €/an<br><small>ou 15,99 €/mois</small>'],
      ['Routine skincare personnalisée',            '✅', '✅'],
      ['Routine make-up personnalisée',             '✅', '✅'],
      ['Skin Journey',                              '✅', '✅'],
      ['Recommandations produits personnalisées',   '✅', '✅'],
      ['Conseils avancés beauté',                   '❌', '✅'],
      ['Accompagnement beauté intelligent',         '❌', '✅'],
      ['Suivi prioritaire de tes objectifs',        '❌', '✅'],
      ['✨ Programme Ambassadrice Glow Up',          '❌', '✅'],
    ];
    return `
      <div class="conversion-block conversion-block--table">
        <div class="cb-badge">Comparer les offres</div>
        <h3 class="cb-title">Ce qui est inclus</h3>
        <div class="cb-table-wrap">
          <table class="cb-table">
            <thead>
              <tr>
                <th></th>
                <th class="${plan === 'glow' ? 'cb-th--active' : ''}">Glow Up Premium</th>
                <th class="${plan === 'glowplus' ? 'cb-th--active' : ''}">Glow Up Coach</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(([feat, glow, coach]) => `
                <tr>
                  <td>${feat}</td>
                  <td class="cb-td-center">${glow}</td>
                  <td class="cb-td-center">${coach}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <p class="cb-table-note">✨ <strong>Glow Up Premium</strong> : l'essentiel pour trouver tes routines idéales grâce à l'IA.</p>
        <p class="cb-table-note">⭐ <strong>Glow Up Coach</strong> : l'expérience beauté la plus complète avec accompagnement renforcé et programme de parrainage.</p>
      </div>`;
  }

  // ─── CTA produits (utilisateurs premium) ─────────────────────
  function renderProductsCTA() {
    const products = AppState.products.recommended || [];
    const top = products.slice(0, 6);

    const gridHtml = top.length > 0
      ? `<div class="products-grid results-inline-grid">
          ${top.map(p => ProductCatalog.renderCard(p, { showBuyButton: true })).join('')}
         </div>`
      : '';

    return `
      <div class="results-products-section">
        <div class="results-products-header">
          <span class="section-tag">Sélectionnés pour toi</span>
          <h2>Produits Recommandés</h2>
          <p>Choisis selon ton type de peau et ta routine — liens affiliés Amazon, même commission sur tous.</p>
        </div>
        ${gridHtml}
        <div class="results-cta">
          <button class="btn btn-outline gu2-btn-main" onclick="showScreen('products')">
            <span>Voir tous les produits</span><svg class="gu2-arrow" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13.5 6.5L19 12l-5.5 5.5"/></svg>
          </button>
          ${(window.GLOW_FEATURES && window.GLOW_FEATURES.tryOn) ? `<button class="btn btn-outline" onclick="showScreen('tryon')" style="margin-top:12px">
            Essayer virtuellement ✦
          </button>` : ''}
        </div>
      </div>`;
  }

  // ─── Routine du soir simplifiée pour petit budget ─────────────
  function renderLowBudgetSoir(retStep, hasRetinol) {
    if (retStep) {
      return renderRoutineSection('Routine du soir', [retStep], '🌙', hasRetinol) + `
        <div class="routine-budget-soir-tip"><p>💡 <strong>Le soir avec un petit budget :</strong> nettoie avec ton nettoyant du matin, applique ce sérum, puis ta crème du matin. Un seul produit en plus.</p></div>`;
    }
    return `
      <div class="routine-section">
        <div class="routine-section-header">
          <span class="routine-emoji">🌙</span>
          <h2>Routine du soir</h2>
        </div>
        <div class="routine-budget-soir-tip">
          <p>💡 <strong>Le soir avec un petit budget :</strong> utilise ton nettoyant + ta crème du matin. C'est tout ce dont tu as besoin — la constance prime sur le nombre de produits.</p>
          <p style="margin-top:8px;font-size:0.8rem;color:var(--muted);">Quand tu es prête à investir davantage, une routine du soir dédiée peut inclure un sérum actif ciblé.</p>
        </div>
      </div>`;
  }

  // Sérum rétinol du soir choisi par la routine (petit budget) : l'étape à afficher, sinon null
  function _lowBudgetSoirStep() {
    try {
      const row = (resolveSection('soir') || []).find(r => !r.removed && !r.kept && r.product && _productHasActive(r.product, 'retinoid'));
      return row ? row.step : null;
    } catch (e) { return null; }
  }

  // Économie : produits actuels À REMPLACER dont le prix est vérifié et daté, moins le total de la routine. Jamais sans preuve.
  function _renderSavingsLine(routineTotal) {
    try {
      if (typeof CurrentRoutine === 'undefined' || !CurrentRoutine.list || !(routineTotal > 0)) return '';
      const cat = (AppState.products && AppState.products.catalog) || [];
      let sum = 0, unknown = 0; const counted = [];
      CurrentRoutine.list().forEach(e => {
        let ev = null; try { ev = CurrentRoutine.evaluate(e); } catch (x) {}
        if (!ev || ev.verdict !== 'replace') return;
        const p = e.id ? cat.find(c => c.id === e.id) : null;
        if (p && p.price > 0 && p.priceVerified === true && p.priceRetrievedAt) { sum += p.price; counted.push(((p.brand && !p.name.toLowerCase().startsWith(p.brand.toLowerCase())) ? p.brand + ' ' : '') + p.name + ' : ' + p.price.toFixed(2).replace('.', ',').replace(',00', '') + ' €'); }
        else unknown++;
      });
      const save = sum - routineTotal;
      if (!counted.length || save < 1) return '';
      const eur = v => v.toFixed(2).replace('.', ',').replace(',00', '') + ' €';
      return `<div class="routine-savings">💸 <strong>Tu économises ${unknown ? 'au moins ' : ''}${eur(save)}</strong> par rapport à tes produits actuels à remplacer.<span class="routine-savings-detail">Comptés (prix vérifiés) : ${counted.map(x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join(' ; ')}. Cette routine : ${eur(routineTotal)}.</span></div>`;
    } catch (e) { return ''; }
  }

  // ─── Retinol présent dans la routine ? ───────────────────────
  function _routineHasRetinol(routine) {
    const allSteps = [...(routine.matin || []), ...(routine.soir || [])];
    return allSteps.some(step => {
      const text = ((step.label || '') + ' ' + (step.note || '')).toLowerCase();
      return text.includes('rétinol') || text.includes('retinol');
    });
  }

  // ─── Avertissements ───────────────────────────────────────────
  // ─── Accordéons compacts (fermés par défaut) ─────────────────
  let _accSeq = 0;
  function _accordion(icon, title, subtitle, innerHTML, opts = {}) {
    if (!innerHTML || !innerHTML.trim()) return '';
    const bid = 'acc-body-' + (++_accSeq);
    return `
      <div class="acc-card${opts.warn ? ' acc-card--warn' : ''}">
        <button type="button" class="acc-head" aria-expanded="false" aria-controls="${bid}"
                onclick="RoutineRenderer.toggleAccordion(this)">
          <span class="acc-head-txt">
            <span class="acc-title">${icon} ${title}</span>
            <span class="acc-sub">${subtitle}</span>
          </span>
          <svg class="acc-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="acc-body" id="${bid}" role="region">
          <div class="acc-body-inner">${innerHTML}</div>
        </div>
      </div>`;
  }
  function _accExpand(el) {
    el.style.maxHeight = el.scrollHeight + 'px';
    const done = () => { el.style.maxHeight = 'none'; el.removeEventListener('transitionend', done); };
    el.addEventListener('transitionend', done);
  }
  function _accCollapse(el) {
    el.style.maxHeight = el.scrollHeight + 'px';
    requestAnimationFrame(() => { el.style.maxHeight = '0px'; });
  }
  function toggleAccordion(btn) {
    const card = btn.closest('.acc-card');
    const body = document.getElementById(btn.getAttribute('aria-controls'));
    const isOpen = btn.getAttribute('aria-expanded') === 'true';
    if (!isOpen && card && card.parentElement) {
      // une seule section ouverte à la fois
      card.parentElement.querySelectorAll('.acc-head[aria-expanded="true"]').forEach(b => {
        if (b === btn) return;
        b.setAttribute('aria-expanded', 'false');
        const c = b.closest('.acc-card'); if (c) c.classList.remove('acc-card--open');
        const bb = document.getElementById(b.getAttribute('aria-controls')); if (bb) _accCollapse(bb);
      });
    }
    btn.setAttribute('aria-expanded', String(!isOpen));
    if (card) card.classList.toggle('acc-card--open', !isOpen);
    if (body) { isOpen ? _accCollapse(body) : _accExpand(body); }
  }

  function renderWarnings(warnings, hasRetinol) {
    if (!warnings || warnings.length === 0) return '';
    const filtered = hasRetinol
      ? warnings
      : warnings.filter(w => {
          const lc = w.toLowerCase();
          return !lc.includes('rétinol') && !lc.includes('retinol');
        });
    if (filtered.length === 0) return '';
    const n = filtered.length;
    const inner = `<ul class="routine-warnings-list">${filtered.map(w => `<li>${w}</li>`).join('')}</ul>`;
    return _accordion('⚠️', 'Points importants',
      `${n} conseil${n > 1 ? 's' : ''} essentiel${n > 1 ? 's' : ''} à connaître`,
      inner, { warn: true });
  }

  // ─── Pont discret vers Make-up (depuis les résultats Skincare) ─
  function renderMakeupBridge() {
    const isLocked = typeof Subscription !== 'undefined' ? !Subscription.canAccess('routine_second') : true;
    return `
      <div class="makeup-bridge">
        <div class="makeup-bridge-inner">
          <span class="makeup-bridge-icon">✦</span>
          <div class="makeup-bridge-text">
            <strong>Et pour le maquillage ?</strong>
            <p>Découvre ta routine make-up personnalisée selon ta morphologie de visage.</p>
          </div>
          <button class="btn btn-outline makeup-bridge-btn"
                  onclick="${isLocked ? 'openPaywallModal()' : "showScreen('makeup')"}">
            ${isLocked ? 'Débloquer la routine make-up' : 'Voir ma routine make-up →'}
          </button>
        </div>
      </div>`;
  }
  function renderMakeupTips()    { return ''; }
  function renderLockedMakeup()  { return ''; }

  // ─── Skin Journey teaser (abonnés : actif / non-abonnés : découverte) ──
  function renderSkinJourneyTeaser() {
    const plan         = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
    const isSubscriber = plan === 'glow' || plan === 'glowplus';
    const sj            = (typeof SkinJourney !== 'undefined') ? SkinJourney : null;
    const journeyActive = isSubscriber && sj && sj.isActive();
    const summary       = (isSubscriber && sj && sj.summary) ? sj.summary() : null;
    const g             = summary ? summary._global : null;
    const gTxt          = g != null ? ((g >= 0 ? '+' : '') + g + '%') : null;
    const gColor        = (g != null && g < 0) ? '#c47a68' : 'var(--success)';

    return `
      <div class="journey-teaser">
        <div class="journey-teaser-left">
          <div class="journey-teaser-tag">
            <span class="journey-free-pill">${isSubscriber ? '✦ Suivi de ta peau' : '✨ Fonctionnalité Glow'}</span>
          </div>
          <h2 class="journey-teaser-title">SKIN JOURNEY</h2>
          <p class="journey-teaser-sub">Suis la transformation de ta peau dans le temps</p>

          ${isSubscriber ? `
          ${gTxt
            ? `<p class="journey-teaser-progress-label">Ta peau&nbsp;: <strong style="color:${gColor}">${gTxt} depuis J0</strong></p>`
            : `<p class="journey-teaser-progress-label">${journeyActive ? 'Prête pour ta prochaine photo' : 'Suivi non démarré'}</p>`}
          <button class="btn btn-dark journey-teaser-btn" onclick="goToSkinJourney()">
            ${journeyActive ? '▶ Reprendre mon suivi' : 'Commencer mon suivi ✦'}
          </button>` : `
          <p class="journey-teaser-desc-free">Photo tous les 4 jours · 4 critères suivis · Comparaison avant/après</p>
          <button class="btn-orange-cta journey-teaser-btn" onclick="Subscription.showSkinJourneyDetail()">
            Découvrir Skin Journey →
          </button>`}
          <p class="journey-teaser-note">${isSubscriber ? 'Gratuit · suis l\'évolution de ta peau' : 'Inclus dans Glow Up Premium · dès 2,49 €/mois'}</p>
        </div>

        <div class="journey-teaser-right" aria-hidden="true">
          <div class="journey-teaser-circle">
            <div class="journey-teaser-circle-inner">
              <span class="journey-teaser-pct">${gTxt || '✨'}</span>
              <span class="journey-teaser-pct-label">${gTxt ? 'depuis J0' : 'ta peau'}</span>
            </div>
          </div>
          <div class="journey-teaser-perks">
            <div class="journey-teaser-perk">📷 Photo tous les 4 jours</div>
            <div class="journey-teaser-perk">📈 4 critères suivis</div>
            <div class="journey-teaser-perk">🔀 Comparaison avant/après</div>
          </div>
        </div>
      </div>`;
  }

  // ─── Debug log ────────────────────────────────────────────────
  function renderDebugLog(log) {
    if (!log || log.length === 0) return '';
    if (!window.location.search.includes('debug')) return '';
    return `
      <details class="debug-log">
        <summary>🔍 Log du moteur de règles</summary>
        <pre>${log.map(e => `[${e.type}] ${e.message}`).join('\n')}</pre>
      </details>`;
  }

  // ─── Helpers ──────────────────────────────────────────────────
  function formatStepType(step) {
    const labels = {
      cleanser:    'Nettoyant',
      toner:       'Tonique',
      serum:       'Sérum',
      treatment:   'Traitement',
      eye:         'Contour yeux',
      eyepatch:    'Patchs yeux',
      moisturizer: 'Hydratant',
      oil:         'Huile',
      exfoliant:   'Exfoliant',
      spf:         'Protection solaire'
    };
    return labels[step] || step;
  }

  function renderConversionBlocksMakeup(isLocked) {
    // Même blocs mais routineChoice = 'makeup' (montre le teaser skincare)
    const saved = AppState.routineChoice;
    AppState.routineChoice = 'makeup';
    const html = renderConversionBlocks(isLocked);
    AppState.routineChoice = saved;
    return html;
  }

  // « Photo » de la routine telle que l'utilisatrice la voit (produits choisis, ajoutés par elle ou gardés) : sert à l'historique « Mes routines ».
  function snapshotRoutine() {
    const r = AppState.routine; if (!r || !r.ruleApplied) return null;
    const low = _isLowBudget(), lowSoir = low ? _lowBudgetSoirStep() : null;
    const one = row => {
      if (row.removed) return null;
      const p = row.product || row.kept; if (!p || !p.name) return null;
      return { step: row.step.step, label: String(row.step.label || '').slice(0, 90), brand: p.brand || '', name: String(p.name).slice(0, 120), imageUrl: (row.product && row.product.imageUrl && !/^data:/.test(row.product.imageUrl)) ? row.product.imageUrl : '', price: (row.product && row.product.price) || null, mine: !!(row.overridden || row.kept) };
    };
    const rows = sec => resolveSection(sec).filter(x => !(low && sec === 'soir' && !(lowSoir && x.step.step === lowSoir.step))).map(one).filter(Boolean);
    return { ruleName: r.ruleName || r.ruleApplied || 'Routine', matin: rows('matin'), soir: rows('soir') };
  }

  return { renderResults, renderConversionBlocksMakeup, snapshotRoutine, getScreenSteps: () => _rsCollect.slice(), saveRoutineNow, findBestProductForStep, toggleAccordion,
           resolveSection, stepRequiredActives: _stepRequiredActives, productHasActive: _productHasActive,
           isLowBudget: _isLowBudget, lowBudgetSoirStep: _lowBudgetSoirStep, getAlternatives };

})();
