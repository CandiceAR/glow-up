/* ============================================================
   lib/stepActive.js — « On vend un ACTIF, pas un produit » : l'actif affiché pour une étape de routine.
   L'actif affiché est TOUJOURS celui que contient le produit, d'après sa LISTE D'INGRÉDIENTS (puis les champs « actifs » / étiquettes de la fiche, jamais le nom
   ni le marketing). Il ne dépend plus du titre de l'étape : un SPF affiche « SPF », un contour des yeux à l'acide hyaluronique affiche « Acide hyaluronique ».
   • mainActive(produit, étape, réponses) → { id, fr, benefit, others:[fr…], real } (real = un vrai actif ; sinon repli « fonction » : Nettoyage, Hydratation…)
   • forYou(id, réponses) → « Pour toi : … » relié au diagnostic
   Fonctions pures. Double export : global navigateur (window.StepActive) + module Node.
   ============================================================ */
(function (root) {
  'use strict';
  const A = (typeof require === 'function' && typeof module !== 'undefined') ? require('./actifs.js') : root.Actifs;
  const F = (typeof require === 'function' && typeof module !== 'undefined') ? require('./flagship.js') : root.Flagship;

  // Mêmes textes que le scan produit (js/scanProduct.js, ACT_INFO) : à quoi ça sert, en une phrase simple
  const BENEFIT = {
    txa: 'Atténue les taches brunes et unifie le teint.', niacinamide: 'Resserre l’aspect des pores, régule le sébum et unifie le teint.',
    vitc: 'Illumine, unifie le teint et protège des agressions.', retinoid: 'Lisse les rides et affine le grain de peau.', bakuchiol: 'Alternative végétale au rétinol : lisse les ridules en douceur.',
    kojic: 'Atténue les taches pigmentaires.', arbutin: 'Atténue les taches brunes.', ha: 'Retient l’eau dans la peau : elle est hydratée et repulpée.',
    glycolic: 'Exfolie en surface : peau plus lisse et plus lumineuse.', lactic: 'Exfolie en douceur et hydrate.', mandelic: 'Exfoliant doux qui aide à unifier le teint.',
    salicylic: 'Nettoie l’intérieur des pores : agit sur boutons et points noirs.', pha: 'Exfoliant très doux et hydratant.', azelaic: 'Calme les rougeurs et atténue taches et boutons.',
    ferulic: 'Antioxydant qui renforce l’effet de la vitamine C.', vite: 'Antioxydant qui protège la peau et la nourrit.', glutathione: 'Antioxydant qui aide à unifier le teint.',
    peptide: 'Aident la peau à paraître plus ferme et plus lisse.', pdrn: 'Aide la peau à se réparer et l’apaise.', collagen: 'Hydrate et donne un effet repulpant en surface.',
    adenosine: 'Aide à lisser les ridules.', panthenol: 'Apaise et aide la peau à se réparer.', allantoin: 'Apaise et adoucit.', bisabolol: 'Apaisant d’origine végétale.',
    centella: 'Apaise les rougeurs et aide la peau à se réparer.', ceramide: 'Renforcent la barrière de la peau : elle perd moins d’eau et se protège mieux.',
    phytosphingosine: 'Renforce la barrière de la peau et la calme.', cholesterol: 'Aide la barrière de la peau à retenir l’eau.', snail: 'Hydrate et apaise.', urea: 'Hydrate en profondeur et adoucit.',
    caffeine: 'Aide à dégonfler et à réveiller les traits fatigués.', resveratrol: 'Antioxydant qui protège la peau.', q10: 'Antioxydant qui aide à protéger et à lisser.',
    zincpca: 'Aide à réguler l’excès de sébum.', licorice: 'Apaise et aide à unifier le teint.', bifida: 'Aide la peau à se réparer pendant la nuit et à mieux résister aux agressions.',
    baobab: 'Extrait de plante qui nourrit et protège.', squalane: 'Huile légère qui nourrit sans graisser et adoucit.', squalene: 'Huile légère qui nourrit et assouplit.',
    padina: 'Algue qui aide à lisser et à hydrater.', avocado: 'Nourrissent et assouplissent la peau.',
    spf: 'Protège du soleil : le geste n°1 contre les taches et le vieillissement.'
  };
  // Nom court affiché en grand (sans parenthèse)
  const NAME = { retinoid: 'Rétinol', niacinamide: 'Niacinamide', vitc: 'Vitamine C', ha: 'Acide hyaluronique', ceramide: 'Céramides', spf: 'SPF', peptide: 'Peptides', salicylic: 'Acide salicylique',
    glycolic: 'Acide glycolique', lactic: 'Acide lactique', mandelic: 'Acide mandélique', azelaic: 'Acide azélaïque', panthenol: 'Panthénol', caffeine: 'Caféine', pdrn: 'PDRN', txa: 'Acide tranexamique',
    bakuchiol: 'Bakuchiol', centella: 'Centella asiatica', arbutin: 'Arbutine', kojic: 'Acide kojique', collagen: 'Collagène', snail: 'Mucine d’escargot', urea: 'Urée', squalane: 'Squalane', pha: 'Gluconolactone (PHA)' };
  // Actifs « héros », du plus à l'avant au moins : sert à choisir l'actif principal quand un produit en contient plusieurs
  const HERO = ['retinoid', 'vitc', 'niacinamide', 'ha', 'peptide', 'ceramide', 'azelaic', 'glycolic', 'lactic', 'mandelic', 'salicylic', 'txa', 'arbutin', 'kojic', 'bakuchiol', 'pdrn', 'caffeine', 'centella', 'collagen', 'snail', 'urea', 'squalane', 'pha'];
  // Ids de lib/flagship.js → ids de lib/actifs.js
  const F2A = { hyaluronic: 'ha', retinoid: 'retinoid', vitaminec: 'vitc', niacinamide: 'niacinamide', ceramide: 'ceramide', spf: 'spf', peptide: 'peptide', caffeine: 'caffeine', azelaic: 'azelaic', centella: 'centella', panthenol: 'panthenol' };
  // Repli quand le produit n'a pas de vrai actif (nettoyant, crème simple…)
  const FUNCTION_BY_STEP = {
    cleanser: ['Nettoyage', 'Nettoie sans agresser la barrière de la peau.'], toner: ['Lotion', 'Prépare la peau à recevoir la suite de la routine.'],
    moisturizer: ['Hydratation', 'Hydrate et confort la peau toute la journée.'], eye: ['Contour des yeux', 'Hydrate et réveille la zone des yeux.'], oil: ['Nutrition', 'Nourrit la peau.'],
    exfoliant: ['Exfoliation', 'Affine le grain de peau.'], mask: ['Masque', 'Un soin intense, de temps en temps.'], nightmask: ['Soin de nuit', 'Répare la peau pendant la nuit.'], serum: ['Soin ciblé', 'Un soin concentré pour ta peau.'],
    treatment: ['Soin ciblé', 'Un soin concentré pour ta peau.'], spf: ['SPF', BENEFIT.spf], eyepatch: ['Patchs yeux', 'Un coup d’éclat pour le regard.'], lipbalm: ['Lèvres', 'Nourrit et protège les lèvres.']
  };
  const HERO_EYE = ['ha', 'caffeine', 'peptide', 'retinoid', 'vitc', 'niacinamide', 'ceramide'];   // contour des yeux : l'acide hyaluronique d'abord (règle cernes)
  const COMFORT = new Set(['panthenol', 'allantoin', 'bisabolol', 'vite', 'adenosine']);   // présents partout : pas l'actif « vedette »

  // Actifs trouvés dans le produit (id lib/actifs.js), dans l'ordre de la liste : seulement la LISTE vérifiée, sinon les champs « actifs » / étiquettes de la fiche
  function detected(p) {
    if (!p) return [];
    const list = Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5 && (!p.inciVerificationStatus || p.inciVerificationStatus === 'verified') ? p.inciNormalized : null;
    const out = [];
    if (list && A && A.detect) A.detect(list).forEach(x => { if (x.pos == null || x.pos <= 30) out.push({ id: x.id, pos: x.pos || 99 }); });
    else {
      const f = ((p.actives || []).join(' ') + ' ' + (p.ingredientTags || []).join(' ')).toLowerCase();
      Object.keys(F2A).forEach(fid => { if (F && F.known(fid) && F.has(p, fid)) out.push({ id: F2A[fid], pos: 50 }); });
      if (/cafeine|caffeine/.test(f)) out.push({ id: 'caffeine', pos: 50 });
      if (/peptide/.test(f)) out.push({ id: 'peptide', pos: 50 });
      if (/salicyl|bha/.test(f)) out.push({ id: 'salicylic', pos: 50 });
    }
    const seen = new Set(); return out.filter(x => !seen.has(x.id) && seen.add(x.id));
  }
  const _isSpf = (p, step) => !!(step && step.step === 'spf') || /^(spf|sunscreen)$/.test((p && p.category) || '') || (F && F.has(p, 'spf') && !!(p && (Number(p.spfValue) > 0 || p.includesSPF)));

  /** L'actif principal à afficher + les autres, en petit. */
  function mainActive(p, step, answers) {
    const st = (step && step.step) || '';
    const all = detected(p).map(x => x.id);
    const others = ids => ids.filter(i => i !== 'spf').map(i => NAME[i] || (A && A.ACTIFS.find(a => a.id === i) || {}).fr).filter(Boolean);
    if (_isSpf(p, step)) return { id: 'spf', fr: NAME.spf, benefit: BENEFIT.spf, others: [], real: true };
    // 1) l'actif phare / l'actif exigé par l'étape, SI le produit le contient (liste d'ingrédients)
    const wanted = [];                                   // [id flagship, id actifs] : l'actif exigé par l'étape, vérifié par la même liste d'ingrédients que la règle dure
    if (step && step.flagship && F2A[step.flagship]) wanted.push([step.flagship, F2A[step.flagship]]);
    ((step && step.mustHave) || []).forEach(m => { if (F2A[m]) wanted.push([m, F2A[m]]); });
    const hit = wanted.find(w => all.includes(w[1]) || (F && F.known(w[0]) && F.has(p, w[0])));
    let id = hit ? hit[1] : null;
    // 2) sinon l'actif « héros » du produit (hors actifs de confort)
    if (!id) id = ((st === 'eye' || /^eye/.test((p && p.category) || '')) ? HERO_EYE.find(h => all.includes(h)) : null) || HERO.find(h => all.includes(h)) || null;
    if (!id) { const c = all.find(a => !COMFORT.has(a)); id = c || null; }
    if (id) return { id, fr: NAME[id] || (A.ACTIFS.find(a => a.id === id) || {}).fr || id, benefit: BENEFIT[id] || '', others: others(all.filter(a => a !== id && !COMFORT.has(a)).slice(0, 3)), real: true };
    const fb = FUNCTION_BY_STEP[st] || ['Soin', 'Un soin pensé pour ta peau.'];
    return { id: null, fr: fb[0], benefit: fb[1], others: [], real: false };
  }

  // « Pour toi : … » relié au diagnostic : préoccupations de l'utilisatrice que l'actif traite, sinon le type de peau
  const CONCERN_LABEL = { rides: 'tes rides et ridules', fermete: 'ta peau qui se relâche', taches: 'tes taches', eclat: 'ton teint terne', deshydratation: 'ta peau déshydratée', secheresse: 'ta peau sèche',
    rougeurs: 'tes rougeurs', pores: 'tes pores visibles', acne: 'tes imperfections', cernes: 'tes cernes', anti_age: 'la prévention anti-âge' };
  const TREATS = { retinoid: ['rides', 'fermete', 'anti_age', 'pores'], vitc: ['taches', 'eclat', 'anti_age'], niacinamide: ['pores', 'taches', 'acne', 'eclat'], ha: ['deshydratation', 'rides', 'cernes', 'secheresse'],
    ceramide: ['secheresse', 'rougeurs', 'deshydratation'], spf: ['taches', 'anti_age', 'rides'], peptide: ['rides', 'fermete', 'anti_age'], salicylic: ['acne', 'pores'], azelaic: ['acne', 'rougeurs', 'taches'],
    glycolic: ['eclat', 'pores', 'taches'], lactic: ['eclat', 'secheresse'], mandelic: ['taches', 'eclat'], txa: ['taches'], arbutin: ['taches'], kojic: ['taches'], bakuchiol: ['rides', 'rougeurs'], panthenol: ['rougeurs', 'secheresse'],
    centella: ['rougeurs', 'acne'], caffeine: ['cernes'], pdrn: ['rides', 'rougeurs'], collagen: ['fermete', 'deshydratation'], snail: ['deshydratation', 'rougeurs'], urea: ['secheresse'], squalane: ['secheresse'] };
  const SKIN = { normale: 'peau normale', grasse: 'peau grasse', seche: 'peau sèche', mixte: 'peau mixte', sensible: 'peau sensible' };
  function forYou(id, answers, step) {
    const a = answers || {}, tags = [].concat(a.complexes || [], a.concerns || []).filter((x, i, s) => s.indexOf(x) === i);
    if (step && step.step === 'eye' && (tags.includes('cernes') || a.cernesLevel === 'legeres' || a.cernesLevel === 'marquees')) return 'Pour toi : tes cernes' + (a.cernesLevel === 'marquees' ? ' marqués' : '') + '.';
    const hit = (TREATS[id] || []).filter(t => tags.includes(t)).map(t => CONCERN_LABEL[t]).filter(Boolean);
    if (hit.length) return 'Pour toi : ' + hit.slice(0, 2).join(' et ') + '.';
    const sk = SKIN[a.skinType];
    return sk ? 'Pour toi : adapté à ta ' + sk + '.' : 'Pour toi : un geste simple, adapté à ton profil.';
  }

  const api = { mainActive, detected, forYou, BENEFIT, NAME, HERO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.StepActive = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
