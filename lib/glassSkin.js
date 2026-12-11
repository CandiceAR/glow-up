/* ============================================================
   lib/glassSkin.js — « Scan Glass Skin » : TOUTE la configuration est ici (facile à modifier).
   Décisions de Candice (11/12/2026) :
     • 5 actifs COMPTENT dans le score (acide hyaluronique, glycérine, céramides, niacinamide, vitamine C) ;
     • 2 actifs sont des BONUS « selon ta peau » (PHA / acide lactique, squalane) : affichés, jamais comptés ;
     • 3 scans gratuits par mois et par compte ; ensuite une offre payante sur le site web seulement (jamais dans l'app iPhone).
   La détection se fait dans la LISTE D'INGRÉDIENTS (INCI), sans tenir compte des majuscules ni des accents. Jamais à partir du nom du produit.
     exact    : l'ingrédient est exactement ce mot (ex. « glycerin » — pour ne pas confondre avec « ethylhexylglycerin »)
     contains : l'ingrédient contient ce mot (ex. tout ce qui contient « ceramide »)
   Double export : navigateur (window.GlassSkin) + Node (tests).
   ============================================================ */
(function (root) {
  'use strict';

  // ── Les 5 actifs qui comptent (du plus important au moins important) ──
  const CORE = [
    { id: 'ha', label: 'Acide hyaluronique', miss: 'l’acide hyaluronique', role: 'Hydrate et repulpe les ridules de déshydratation.',
      contains: ['hyaluronic acid', 'sodium hyaluronate', 'hydrolyzed hyaluronic acid', 'sodium acetylated hyaluronate', 'sodium hyaluronate crosspolymer', 'hyaluronate'] },
    { id: 'glycerin', label: 'Glycérine', miss: 'la glycérine', role: 'Attire et retient l’eau dans la peau.',
      exact: ['glycerin', 'glycerine', 'vegetable glycerin'] },
    { id: 'ceramides', label: 'Céramides', miss: 'les céramides', role: 'Renforcent la barrière de la peau et limitent la perte en eau.',
      contains: ['ceramide'] },
    { id: 'niacinamide', label: 'Niacinamide', miss: 'la niacinamide', role: 'Améliore l’uniformité du teint et régule l’excès de sébum.',
      exact: ['niacinamide', 'nicotinamide'] },
    { id: 'vitc', label: 'Vitamine C', miss: 'la vitamine C', role: 'Améliore l’éclat et atténue les taches.',
      // « ascorbyl palmitate » seul n'est pas compté : il sert le plus souvent d'antioxydant de la formule, à très petite dose
      contains: ['ascorbic acid', 'ascorbyl glucoside', 'sodium ascorbyl phosphate', 'magnesium ascorbyl phosphate', 'tetrahexyldecyl ascorbate', 'ascorbyl tetraisopalmitate', 'ascorbyl methylsilanol'] }
  ];
  // ── Les 2 bonus « selon ta peau » (jamais comptés dans le score) ──
  const BONUS = [
    { id: 'pha', label: 'PHA ou acide lactique', role: 'Exfolient en douceur et lissent le grain de peau.',
      exact: ['lactic acid'], contains: ['gluconolactone', 'lactobionic acid'] },
    { id: 'squalane', label: 'Squalane', role: 'Assouplit la peau et limite la déshydratation.',
      exact: ['squalane'] }
  ];

  // ── Les verdicts (une phrase) ──
  const VERDICT = {
    all: 'Ce produit a tout pour une glass skin.',
    some: 'Ton produit est bien, mais il manque {actifs}.',
    none: 'Ce produit ne contient pas les actifs glass skin.'
  };
  // ── Scans gratuits et offre ──
  const FREE_PER_MONTH = 3;
  // L'offre payante (site web seulement). « enabled » passe à true quand le tarif existe dans Stripe (voir api/createCheckout.js : glass_monthly).
  const OFFER = { enabled: false, priceKey: 'glass_monthly', label: 'Scans illimités · 4,99 €/mois' };

  // ── Lecture de la liste d'ingrédients ──
  const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim();
  function toList(inci) {
    const arr = Array.isArray(inci) ? inci : String(inci || '').split(/[,;\n•·]+/);
    // « Aqua/Water » ou « Aqua (Water) » : chaque nom compte
    return arr.map(norm).filter(Boolean).reduce((out, x) => out.concat([x], x.split(/\s*[\/(]\s*/).map(y => y.replace(/\)$/, '').trim()).filter(Boolean)), []);
  }
  function found(def, list) {
    const ex = (def.exact || []).map(norm), co = (def.contains || []).map(norm);
    return list.find(i => ex.indexOf(i) >= 0 || co.some(c => i.indexOf(c) >= 0)) || null;
  }
  function joinFr(arr) { return arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' et ' + arr[arr.length - 1]; }

  /**
   * evaluate(inci) — inci : tableau ou texte de la liste d'ingrédients.
   * Retourne { readable, score, total, core:[{id,label,role,ok,ingredient}], bonus:[…], missing:[ids], verdict }
   */
  function evaluate(inci) {
    const list = toList(inci);
    if (list.length < 5) return { readable: false, score: 0, total: CORE.length, core: [], bonus: [], missing: [], verdict: '' };
    const row = d => { const hit = found(d, list); return { id: d.id, label: d.label, role: d.role, ok: !!hit, ingredient: hit || '' }; };
    const core = CORE.map(row), bonus = BONUS.map(row);
    const missing = core.filter(c => !c.ok).map(c => c.id), score = core.length - missing.length;
    let verdict;
    if (!missing.length) verdict = VERDICT.all;
    else if (!score) verdict = VERDICT.none;
    else {
      const names = missing.map(id => CORE.find(c => c.id === id).miss);
      const shown = names.length > 3 ? names.slice(0, 2).concat((names.length - 2) + ' autres actifs') : names;
      verdict = VERDICT.some.replace('{actifs}', joinFr(shown));
    }
    return { readable: true, score, total: CORE.length, core, bonus, missing, verdict };
  }

  const _inciOf = p => (p && Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5) ? p.inciNormalized : ((p && p.inciRaw) || '');
  const _photo = p => { const u = String((p && p.imageUrl) || '').trim(); return !!u && !/^data:image\/svg/i.test(u); };
  const BUCKET = { serum: 'serum', treatment: 'serum', toner: 'serum', essence: 'serum', ampoule: 'serum', moisturizer: 'moisturizer', nightmask: 'moisturizer' };

  /**
   * suggest(result, ctx) — UN produit du catalogue qui contient le plus possible d'actifs manquants, adapté au profil.
   * ctx : { catalog, answers, category (type du produit scanné), excludeId, filter (règles d'âge), unsafe (p => true si déconseillé, ex. grossesse) }
   * Retourne { product, brings:[libellés des actifs manquants qu'il apporte], result } ou null. Déterministe.
   */
  function suggest(result, ctx) {
    const c = ctx || {}, a = c.answers || {};
    if (!result || !result.readable || !result.missing.length) return null;
    let pool = (c.catalog || []).filter(p => p && p.active !== false && p.routineEligible !== false && !p.discontinued && p.id !== c.excludeId
      && BUCKET[p.category] && _photo(p) && toList(_inciOf(p)).length >= 5);
    if (typeof c.filter === 'function') pool = c.filter(pool);
    if (typeof c.unsafe === 'function') pool = pool.filter(p => !c.unsafe(p));
    const st = a.skinType;
    if (st) { const fit = pool.filter(p => !Array.isArray(p.skinTypeTags) || !p.skinTypeTags.length || p.skinTypeTags.indexOf(st) >= 0); if (fit.length) pool = fit; }
    const want = BUCKET[c.category] || null;
    const scored = pool.map(p => {
      const r = evaluate(_inciOf(p));
      const brings = result.missing.filter(id => r.core.some(x => x.id === id && x.ok));
      let s = brings.length * 100 + r.score * 10 + (Number(p.rating) || 0) * 2 + (Number(p.routineBoost) || 0) / 10;
      if (want && BUCKET[p.category] === want) s += 15;
      if (Array.isArray(p.skinTypeTags) && st && p.skinTypeTags.indexOf(st) >= 0) s += 8;
      return { p, r, brings, s };
    }).filter(x => x.brings.length);
    if (!scored.length) return null;
    scored.sort((x, y) => y.s - x.s || String(x.p.id).localeCompare(String(y.p.id)));
    const best = scored[0];
    return { product: best.p, result: best.r, brings: best.brings.map(id => CORE.find(k => k.id === id).label) };
  }

  const api = { CORE, BONUS, VERDICT, FREE_PER_MONTH, OFFER, evaluate, suggest, toList, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GlassSkin = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
