/* ============================================================
   lib/missingActive.js — « Analyser ma routine » : la règle de L'ACTIF MANQUANT (demande de Candice, 7/12/2026).
   Pour chaque produit de l'utilisatrice : on compare les actifs de sa LISTE D'INGRÉDIENTS avec les actifs recommandés pour son profil
   (que ce type de produit peut porter, au bon moment de la journée).
     • il en a une partie  → « Ton produit est bien, mais il lui manque … » + à quoi sert l'actif pour SA peau + une alternative du catalogue
                             qui garde les actifs déjà présents ET ajoute l'actif manquant (si le produit apportait un SPF et pas l'alternative : on le dit)
     • il les a tous       → « Ton produit contient tout ce qu'il faut pour ta peau. » (aucune alternative)
     • aucun / pas de liste d'ingrédients → rien (on ne devine jamais à partir du nom)
   Règle GÉNÉRALE : aucun produit n'est codé en dur. Ton toujours positif. Le produit d'origine reste dans la routine.
   Dépend de SkinConcern (table problématique → actifs + détection). Double export : navigateur (window.MissingActive) + Node (tests).
   ============================================================ */
(function (root) {
  'use strict';

  let _scNode = null;
  const SC = () => {
    if (typeof SkinConcern !== 'undefined') return SkinConcern;
    if (root && root.SkinConcern) return root.SkinConcern;
    if (!_scNode && typeof require === 'function') { try { _scNode = require('../js/skinConcern.js'); } catch (e) { _scNode = null; } }   // tests Node
    return _scNode;
  };

  // Actifs qu'on peut dire « manquants » (la glycérine, le cholestérol, les acides gras sont presque partout : jamais cités comme manquants)
  const MISSABLE = ['spf', 'retinoid', 'vitamin_c', 'niacinamide', 'ceramides', 'hyaluronic_acid', 'peptides', 'azelaic_acid', 'tranexamic_acid',
    'salicylic_acid', 'glycolic_acid', 'lactic_acid', 'panthenol', 'centella', 'squalane'];

  // Ce que chaque type de produit peut porter (le moment compte : rétinol et acides le soir, SPF le matin)
  const HOST = {
    serum:       ['retinoid', 'vitamin_c', 'niacinamide', 'hyaluronic_acid', 'peptides', 'azelaic_acid', 'tranexamic_acid', 'salicylic_acid', 'glycolic_acid', 'lactic_acid', 'panthenol', 'centella'],
    moisturizer: ['spf', 'hyaluronic_acid', 'ceramides', 'niacinamide', 'peptides', 'panthenol', 'centella', 'squalane', 'retinoid'],
    eye:         ['hyaluronic_acid', 'peptides', 'retinoid', 'niacinamide', 'ceramides'],
    cleanser: [], spf: [], other: []
  };
  const NIGHT_ONLY = ['retinoid', 'glycolic_acid', 'lactic_acid'];
  const BUCKET = { serum: 'serum', treatment: 'serum', toner: 'serum', essence: 'serum', ampoule: 'serum', moisturizer: 'moisturizer', nightmask: 'moisturizer',
    eye: 'eye', eye_cream: 'eye', cleanser: 'cleanser', spf: 'spf', sunscreen: 'spf' };
  const bucketOf = c => BUCKET[c] || 'other';

  // « il lui manque … »
  const MISS = {
    spf: 'un SPF', retinoid: 'du rétinol', vitamin_c: 'de la vitamine C', niacinamide: 'de la niacinamide', ceramides: 'des céramides',
    hyaluronic_acid: 'de l’acide hyaluronique', peptides: 'des peptides', azelaic_acid: 'de l’acide azélaïque', tranexamic_acid: 'de l’acide tranexamique',
    salicylic_acid: 'de l’acide salicylique', glycolic_acid: 'de l’acide glycolique', lactic_acid: 'de l’acide lactique', panthenol: 'du panthénol',
    centella: 'de la centella', squalane: 'du squalane'
  };
  // À quoi sert l'actif pour SA peau (une phrase simple)
  const WHY = {
    spf: 'Il protège ta peau du soleil, première cause des taches et des rides.',
    retinoid: 'Il lisse les rides et relance le renouvellement de ta peau.',
    vitamin_c: 'Elle donne de l’éclat et atténue les taches.',
    niacinamide: 'Elle resserre les pores, unifie le teint et renforce ta peau.',
    ceramides: 'Ils retiennent l’eau dans ta peau.',
    hyaluronic_acid: 'Il attire l’eau et repulpe ta peau.',
    peptides: 'Ils soutiennent la fermeté de ta peau.',
    azelaic_acid: 'Il calme les rougeurs et estompe les marques.',
    tranexamic_acid: 'Il estompe les taches.',
    salicylic_acid: 'Il désobstrue les pores et limite les boutons.',
    glycolic_acid: 'Il lisse le grain de peau et ravive l’éclat.',
    lactic_acid: 'Il lisse le grain de peau en douceur.',
    panthenol: 'Il apaise et répare ta peau.',
    centella: 'Elle calme les rougeurs et apaise ta peau.',
    squalane: 'Il nourrit ta peau sans la graisser.'
  };
  // Points forts affichés sous l'alternative (dans cet ordre)
  const SHOW = [['hyaluronic_acid', 'Acide hyaluronique'], ['ceramides', 'Céramides'], ['niacinamide', 'Niacinamide'], ['retinoid', 'Rétinol'], ['vitamin_c', 'Vitamine C'],
    ['peptides', 'Peptides'], ['panthenol', 'Panthénol'], ['centella', 'Centella'], ['azelaic_acid', 'Acide azélaïque'], ['tranexamic_acid', 'Acide tranexamique'],
    ['salicylic_acid', 'Acide salicylique'], ['squalane', 'Squalane']];

  // ── Lecture de la liste d'ingrédients (jamais le nom ni les tags) ──
  function inciText(p) {
    if (!p) return '';
    const list = Array.isArray(p.inciNormalized) ? p.inciNormalized.join(', ') : '';
    return (list + ', ' + (p.inciRaw || '')).toLowerCase();
  }
  function hasInci(p) { return !!p && ((Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5) || String(p.inciRaw || '').split(',').length >= 5); }
  function spfValue(p) { return Number(p && p.spfValue) || parseInt((/SPF\s*(\d{2})/i.exec((p && p.name) || '') || [])[1], 10) || 0; }
  function hasSpf(p) { return !!p && (['spf', 'sunscreen'].includes(p.category) || !!p.includesSPF || spfValue(p) > 0); }
  // Détection STRICTE pour les actifs dont le nom ressemble à un autre ingrédient : un filtre solaire « Ethylhexyl Salicylate » n'est pas de l'acide salicylique,
  // le bakuchiol n'est pas du rétinol, la phytosphingosine seule n'est pas un céramide.
  const STRICT = {
    salicylic_acid: /salicylic acid|betaine salicylate|salix [a-z]+ bark|willow bark/,
    retinoid: /retin(ol|al|aldehyde|yl|oate)|hydroxypinacolone/,
    ceramides: /ceramide/,
    lactic_acid: /(^|[ ,])lactic acid/,
    glycolic_acid: /(^|[ ,])glycolic acid/
  };
  function has(p, key) {
    if (key === 'spf') return hasSpf(p);
    const s = SC(), re = STRICT[key] || (s && s.ACTIVE_RE && s.ACTIVE_RE[key]);
    return !!re && re.test(inciText(p));
  }
  function ceramideCount(p) {
    const t = inciText(p), m = t.match(/ceramide [a-z0-9]+/g) || [];
    return new Set(m).size;
  }

  // ── Actifs recommandés pour le profil, du plus important au moins important ──
  function recommended(answers) {
    const s = SC(); if (!s) return [];
    const a = answers || {};
    const tags = [].concat(a.concerns || [], a.complexes || []).filter((t, i, arr) => arr.indexOf(t) === i);
    const keys = [];
    tags.forEach(t => s.CONCERNS.filter(c => c.concernTags.indexOf(t) >= 0).forEach(c => { if (keys.indexOf(c.key) < 0) keys.push(c.key); }));
    const st = a.skinType;
    if ((st === 'seche') && keys.indexOf('dryness') < 0) keys.push('dryness');
    if ((st === 'deshydratee') && keys.indexOf('dehydration') < 0) keys.push('dehydration');
    if ((st === 'sensible') && keys.indexOf('redness') < 0) keys.push('redness');
    const out = [];
    keys.forEach(k => ((s.RULES[k] && s.RULES[k].primary) || []).forEach(x => { if (MISSABLE.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); }));
    return out;
  }

  // Les actifs recommandés que CE produit peut porter, à CE moment
  function relevantFor(product, answers, moment, routineHasSpf) {
    const b = bucketOf(product && product.category), host = HOST[b] || [];
    let rec = recommended(answers);
    if (b === 'moisturizer' && moment !== 'soir' && !routineHasSpf && rec.indexOf('spf') < 0) rec = ['spf'].concat(rec);   // le matin, sans autre SPF dans la routine : le SPF passe en premier
    return rec.filter(k => host.indexOf(k) >= 0 && !(k === 'spf' && moment === 'soir') && !(moment === 'matin' && NIGHT_ONLY.indexOf(k) >= 0));
  }

  function highlights(p) {
    const out = [];
    SHOW.forEach(([k, label]) => {
      if (!has(p, k)) return;
      if (k === 'ceramides') { const n = ceramideCount(p); out.push(n >= 3 ? n + ' céramides essentiels' : label); return; }
      out.push(label);
    });
    const t = inciText(p);
    if (hasSpf(p) && spfValue(p)) out.push('SPF ' + spfValue(p));
    if (!/(^|[ ,])(parfum|fragrance|aroma)([ ,]|$)/.test(t)) out.push('Sans parfum');
    if (!/alcohol denat|alcool d[ée]natur/.test(t)) out.push('Sans alcool dénaturé');
    return out;
  }

  // Nom simple de chaque actif (tableau « Les actifs de ta routine », pastilles sous un produit scanné)
  const LABEL = { spf: 'SPF', retinoid: 'Rétinol', vitamin_c: 'Vitamine C', niacinamide: 'Niacinamide', ceramides: 'Céramides', hyaluronic_acid: 'Acide hyaluronique',
    peptides: 'Peptides', azelaic_acid: 'Acide azélaïque', tranexamic_acid: 'Acide tranexamique', salicylic_acid: 'Acide salicylique', glycolic_acid: 'Acide glycolique',
    lactic_acid: 'Acide lactique', panthenol: 'Panthénol', centella: 'Centella', squalane: 'Squalane' };
  // Actifs lus dans la liste d'ingrédients d'un produit : [{ id, label }]
  function activesOf(p) {
    const out = [];
    if (hasSpf(p)) out.push({ id: 'spf', label: 'SPF' + (spfValue(p) ? ' ' + spfValue(p) : '') });
    if (hasInci(p)) MISSABLE.forEach(k => { if (k !== 'spf' && has(p, k)) out.push({ id: k, label: LABEL[k] }); });
    return out;
  }
  // Nombre d'ingrédients de la liste
  function inciCount(p) {
    if (!p) return 0;
    if (Array.isArray(p.inciNormalized) && p.inciNormalized.length) return p.inciNormalized.length;
    return String(p.inciRaw || '').split(',').map(s => s.trim()).filter(Boolean).length;
  }
  // Les actifs que la ROUTINE entière devrait contenir pour ce profil, à ce moment (le SPF en tête le matin ; pas de rétinol ni d'acides le matin ; pas de SPF le soir)
  function routineTargets(answers, moment) {
    let rec = recommended(answers).filter(k => k !== 'spf');
    if (moment === 'matin') rec = rec.filter(k => NIGHT_ONLY.indexOf(k) < 0);
    return (moment !== 'soir' ? ['spf'] : []).concat(rec);
  }
  /**
   * Tableau « Les actifs de ta routine » : pour chaque actif recommandé, les produits (dont on a lu la composition) qui le contiennent.
   * products : fiches avec liste d'ingrédients (ou SPF connu). Retourne { rows:[{ id, label, in:[produits] }], have, total, unread:[produits sans composition] }
   */
  function routineTable(products, answers, moment) {
    const list = (products || []).filter(Boolean);
    const readable = list.filter(p => hasInci(p) || hasSpf(p));
    const rows = routineTargets(answers, moment).map(k => ({ id: k, label: LABEL[k], in: readable.filter(p => (k === 'spf' || hasInci(p)) && has(p, k)) }));
    return { rows, have: rows.filter(r => r.in.length).length, total: rows.length, unread: list.filter(p => !hasInci(p)) };
  }

  // ── Alternative : même type de produit, garde les actifs présents + ajoute l'actif manquant ──
  function findAlternative(product, required, ctx) {
    const c = ctx || {}, a = c.answers || {}, b = bucketOf(product.category);
    const pregnant = (a.labels || []).indexOf('grossesse') >= 0;
    const photo = p => { const u = String(p.imageUrl || '').trim(); return !!u && !/^data:image\/svg/i.test(u); };
    let pool = (c.catalog || []).filter(p => p && p.id !== product.id && p.active !== false && p.routineEligible !== false && !p.discontinued
      && bucketOf(p.category) === b && hasInci(p) && photo(p) && required.every(k => has(p, k)));
    if (pregnant) pool = pool.filter(p => !['retinoid', 'salicylic_acid', 'glycolic_acid', 'lactic_acid'].some(k => has(p, k)));
    if (c.moment === 'matin') pool = pool.filter(p => !NIGHT_ONLY.some(k => has(p, k)));
    if (typeof c.ageFilter === 'function') pool = c.ageFilter(pool);
    const st = a.skinType;
    if (st) { const fit = pool.filter(p => !Array.isArray(p.skinTypeTags) || !p.skinTypeTags.length || p.skinTypeTags.indexOf(st) >= 0); if (fit.length) pool = fit; }
    if (!pool.length) return null;
    const rec = recommended(a), tags = [].concat(a.concerns || [], a.complexes || []);
    const score = p => {
      let s = rec.filter(k => has(p, k)).length * 20 + (Number(p.rating) || 0) * 10 + (Number(p.routineBoost) || 0);
      const f = p.favorProfiles;
      if (f) {
        if (st && Array.isArray(f.skinTypes) && f.skinTypes.indexOf(st) >= 0) s += 20;
        if (Array.isArray(f.concerns)) s += Math.min(2, tags.filter((t, i) => tags.indexOf(t) === i && f.concerns.indexOf(t) >= 0).length) * 15;
      }
      if (Array.isArray(p.skinTypeTags) && st && p.skinTypeTags.indexOf(st) >= 0) s += 10;
      return s;
    };
    pool.sort((x, y) => score(y) - score(x) || String(x.id).localeCompare(String(y.id)));   // déterministe : le même résultat à chaque fois
    return pool[0];
  }

  /**
   * analyze(product, ctx) — ctx : { answers, moment ('matin'|'soir'|null), catalog, routineHasSpf, ageFilter }
   * Retourne { status: 'partial'|'complete'|'none'|'unknown'|'n/a', present, missing, top, message, why, alternative, highlights, spfNote }
   */
  function analyze(product, ctx) {
    const c = ctx || {};
    if (!product || !hasInci(product)) return { status: 'unknown' };
    const rel = relevantFor(product, c.answers, c.moment, !!c.routineHasSpf);
    if (!rel.length) return { status: 'n/a' };
    const present = rel.filter(k => has(product, k)), missing = rel.filter(k => !has(product, k));
    if (!present.length) return { status: 'none', present, missing };
    if (!missing.length) return { status: 'complete', present, missing, message: 'Ton produit contient tout ce qu’il faut pour ta peau.' };
    const top = missing[0];
    const required = present.filter(k => k !== 'spf').concat(top);
    const alt = findAlternative(product, required, c);
    let spfNote = '';
    if (alt && hasSpf(product) && !hasSpf(alt)) {
      const v = spfValue(product);
      spfNote = 'Garde ton étape SPF : ton ' + (product.brand || 'produit') + ' t’apportait le SPF' + (v ? ' ' + v : '') + '.';
    }
    return {
      status: 'partial', present, missing, top,
      message: 'Ton produit est bien, mais il lui manque ' + MISS[top] + '.',
      why: WHY[top] || '',
      alternative: alt || null,
      highlights: alt ? highlights(alt) : [],
      spfNote
    };
  }

  const api = { analyze, recommended, relevantFor, highlights, findAlternative, has, hasInci, hasSpf, spfValue, activesOf, inciCount, routineTargets, routineTable, LABEL, MISS, WHY, HOST, MISSABLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MissingActive = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
