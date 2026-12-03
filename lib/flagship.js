/* ============================================================
   lib/flagship.js — « Mon actif phare » + règle « cernes » : règles DURES de génération de routine (fonctions pures, sans écran, sans réseau).
   • ACTIFS : les 6 actifs phares (acide hyaluronique, rétinol, vitamine C, niacinamide, céramides, SPF) avec leurs synonymes INCI.
   • has(produit, actif) : le produit contient-il l'actif ? Décidé par la LISTE D'INGRÉDIENTS (vérifiée), sinon par les champs « actifs » / étiquettes de la fiche —
     JAMAIS par le nom ni le marketing.
   • blockedReason(actif, réponses) : la sécurité passe avant tout (rétinol : pas pendant la grossesse ni avant 20 ans) → on le dit, on ne l'impose pas.
   • adapt(routine, réponses) : l'actif choisi a une étape qui l'EXIGE (step.mustHave + step.flagship) ; le moteur de produits doit y mettre un produit qui le contient.
   • eyeAdapt(routine, réponses) : cernes (légères ou marquées) → un contour des yeux à l'ACIDE HYALURONIQUE matin ET soir, après le sérum, avant la crème.
   • singleSerum(routine) : 1 seul sérum visage (sérum ou soin ciblé) le matin, 1 seul le soir. Le contour des yeux est une étape à part.
   • dailyFlagship(routine) : au moins 1 des 6 actifs phares le matin ET le soir.
   Double export : global navigateur (window.Flagship) + module Node (tests).
   ============================================================ */
(function (root) {
  'use strict';

  const UV_FILTERS = /zinc oxide|titanium dioxide|butyl methoxydibenzoylmethane|avobenzone|octocrylene|homosalate|ethylhexyl salicylate|ethylhexyl methoxycinnamate|octinoxate|bis-ethylhexyloxyphenol methoxyphenyl triazine|methylene bis-benzotriazolyl tetramethylbutylphenol|diethylamino hydroxybenzoyl hexyl benzoate|ethylhexyl triazone|drometrizole trisiloxane|terephthalylidene dicamphor sulfonic acid|benzophenone-3|oxybenzone|ensulizole|phenylbenzimidazole sulfonic acid|isoamyl p-methoxycinnamate|polysilicone-15|tris-biphenyl triazine|bemotrizinol|bisoctrizole|tinosorb|uvinul|mexoryl/;

  // id : mêmes identifiants que lib/requestedActives.js / RoutineRenderer (hyaluronic, retinoid, vitaminec, niacinamide, ceramide) + « spf »
  const ACTIFS = [
    { id: 'hyaluronic', fr: 'Acide hyaluronique', pill: 'Retient l’eau : une peau hydratée et repulpée.',
      synonyms: ['Hyaluronic Acid', 'Sodium Hyaluronate', 'Hydrolyzed Hyaluronic Acid', 'Sodium Acetylated Hyaluronate', 'Hydroxypropyltrimonium Hyaluronate', 'Potassium Hyaluronate', 'Sodium Hyaluronate Crosspolymer', 'Hyaluronic Acid Crosspolymer', 'Hydrolyzed Sodium Hyaluronate'],
      re: /hyaluron/, tagRe: /hyaluron/, labelRe: /hyaluron/i, host: ['serum', 'moisturizer'], prefer: 'matin' },
    { id: 'retinoid', fr: 'Rétinol', pill: 'Lisse les rides et affine le grain de peau, le soir.',
      synonyms: ['Retinol', 'Retinal', 'Retinaldehyde', 'Retinyl Palmitate', 'Retinyl Acetate', 'Retinyl Propionate', 'Retinyl Retinoate', 'Hydroxypinacolone Retinoate'],
      re: /retinol|retinal|retinaldehyde|retinyl|retinoate/, tagRe: /retinol|retinal|retinoid/, labelRe: /r[ée]tin|bakuchiol/i, host: ['treatment', 'serum'], prefer: 'soir' },
    { id: 'vitaminec', fr: 'Vitamine C', pill: 'Illumine le teint et protège des agressions, le matin.',
      synonyms: ['Ascorbic Acid', 'L-Ascorbic Acid', 'Sodium Ascorbyl Phosphate', 'Magnesium Ascorbyl Phosphate', 'Ascorbyl Glucoside', 'Ethyl Ascorbic Acid', '3-O-Ethyl Ascorbic Acid', 'Tetrahexyldecyl Ascorbate', 'Ascorbyl Palmitate', 'Ascorbyl Tetraisopalmitate', 'Calcium Ascorbate', 'Sodium Ascorbate'],
      re: /ascorb/, tagRe: /vitaminec|vitamine c|vit_c|ascorb/, labelRe: /vitamine?s*c|vit.?s*c|ascorb/i, host: ['serum'], prefer: 'matin' },
    { id: 'niacinamide', fr: 'Niacinamide', pill: 'Unifie le teint et resserre les pores.',
      synonyms: ['Niacinamide', 'Nicotinamide'], re: /niacinamide|nicotinamide/, tagRe: /niacinamide|nicotinamide|vitamine b3/, labelRe: /niacinamide/i, host: ['serum', 'moisturizer'], prefer: 'matin' },
    { id: 'ceramide', fr: 'Céramides', pill: 'Renforcent la barrière de la peau : moins de tiraillements.',
      synonyms: ['Ceramide NP', 'Ceramide AP', 'Ceramide EOP', 'Ceramide NG', 'Ceramide NS', 'Ceramide EOS', 'Ceramide AS', 'Ceramide 1', 'Ceramide 3', 'Ceramide 6 II', 'Hydroxypalmitoyl Sphinganine'],
      re: /ceramide|hydroxypalmitoyl sphinganine/, tagRe: /ceramide/, labelRe: /c[ée]ramide/i, host: ['moisturizer', 'serum'], prefer: 'soir' },
    { id: 'spf', fr: 'SPF', pill: 'Protège du soleil : le geste n°1 contre le vieillissement.',
      synonyms: ['Zinc Oxide', 'Titanium Dioxide', 'Butyl Methoxydibenzoylmethane', 'Octocrylene', 'Homosalate', 'Ethylhexyl Salicylate', 'Ethylhexyl Methoxycinnamate', 'Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine', 'Diethylamino Hydroxybenzoyl Hexyl Benzoate'],
      re: UV_FILTERS, tagRe: /\bspf\b|solaire|uv/, labelRe: /spf|solaire|protection/i, host: ['spf', 'moisturizer'], prefer: 'matin' }
  ];
  const BY_ID = {}; ACTIFS.forEach(a => { BY_ID[a.id] = a; });
  const known = id => !!BY_ID[id];

  const _inciVerified = p => Array.isArray(p && p.inciNormalized) && p.inciNormalized.length >= 5 && (!p.inciVerificationStatus || p.inciVerificationStatus === 'verified');

  /** Le produit contient-il l'actif ? Liste d'ingrédients vérifiée d'abord ; sinon champs « actifs » et étiquettes de la fiche. JAMAIS le nom. */
  function has(p, id) {
    const a = BY_ID[id]; if (!p || !a) return false;
    if (_inciVerified(p)) return a.re.test(p.inciNormalized.join(' | ').toLowerCase());
    const fields = ((p.actives || []).join(' ') + ' ' + (p.ingredientTags || []).join(' ')).toLowerCase();
    if (a.tagRe.test(fields)) return true;
    if (id === 'spf') return Number(p.spfValue) > 0 || p.includesSPF === true || /^(spf|sunscreen)$/.test(p.category || '');
    return false;
  }
  const isPatch = p => !!p && (Number(p.patchCount) > 0 || /\bpatch(e?s)?\b/i.test(p.name || ''));
  const isEyeContour = p => !!p && (p.category === 'eye' || p.category === 'eye_cream') && !isPatch(p);

  const _young = a => ['moins-15', 'moins-20'].indexOf(a && a.ageGroup) >= 0;
  const _pregnant = a => Array.isArray(a && a.labels) && a.labels.indexOf('grossesse') >= 0;
  /** Raison simple si l'actif ne peut PAS être imposé (sécurité), sinon null. */
  function blockedReason(id, answers) {
    if (id === 'retinoid') {
      if (_pregnant(answers)) return 'Pas recommandé pendant la grossesse.';
      if (_young(answers)) return 'Pas recommandé avant 20 ans.';
    }
    return null;
  }

  // ── Cernes : niveau = aucune | legeres | marquees (une photo / une analyse qui voit des cernes → « légères » par défaut) ──
  function cernesLevel(answers) {
    const a = answers || {}, lv = a.cernesLevel;
    if (lv === 'legeres' || lv === 'marquees') return lv;
    if (lv === 'aucune') return 'aucune';
    return (Array.isArray(a.complexes) && a.complexes.indexOf('cernes') >= 0) ? 'legeres' : 'aucune';
  }
  const EYE_NOTE = {
    legeres:  'L’acide hyaluronique hydrate et repulpe la zone des yeux. Tapote doucement, matin et soir.',
    marquees: 'L’acide hyaluronique hydrate et repulpe la zone ; la caféine aide en plus à décongestionner. Tapote doucement, matin et soir.'
  };

  const _clone = r => Object.assign({}, r, { matin: (r.matin || []).map(s => Object.assign({}, s)), soir: (r.soir || []).map(s => Object.assign({}, s)), warnings: (r.warnings || []).slice() });
  const _renumber = list => { list.sort((x, y) => (x.order || 0) - (y.order || 0)); list.forEach((s, i) => { s.order = i + 1; }); };
  const _isFaceSerum = s => s.step === 'serum' || s.step === 'treatment';

  /** Contour des yeux « cernes » : matin ET soir, après le sérum visage et avant la crème. */
  function eyeAdapt(routine, answers) {
    const level = cernesLevel(answers);
    if (!routine || level === 'aucune') return routine;
    const out = _clone(routine);
    ['matin', 'soir'].forEach(sec => {
      const list = out[sec].filter(s => s.step !== 'eye');          // l'ancien contour (matin seulement, sans règle) est remplacé
      if (!list.length && sec === 'soir') { out[sec] = list; return; }  // routine sans soir (petit budget) : pas d'étape inventée
      list.sort((x, y) => (x.order || 0) - (y.order || 0));
      let at = list.findIndex(s => s.step === 'moisturizer');
      const lastSerum = list.map(_isFaceSerum).lastIndexOf(true);
      if (lastSerum >= 0) at = lastSerum + 1; else if (at < 0) at = list.length;
      list.splice(at, 0, { order: 0, step: 'eye', label: 'Contour des yeux — acide hyaluronique', note: EYE_NOTE[level], eyeHA: true, eyeLevel: level, priorityNote: true, mustHave: ['hyaluronic'] });
      list.forEach((s, i) => { s.order = i + 1; }); out[sec] = list;      // l'ordre du tableau fait foi (le contour est déjà bien placé)
    });
    return out;
  }

  // Titre de l'étape : il annonce l'actif sans mentir (jamais deux fois, jamais à la place d'un autre actif déjà annoncé)
  function _label(a, st) {
    const base = String(st.label || '').trim();
    if (a.id === 'spf' || a.labelRe.test(base + ' ' + (st.note || ''))) return base || st.label;
    if (!base || /^s[ée]rums*$/i.test(base)) return 'Sérum ' + a.fr.toLowerCase();
    return base + ' — ' + a.fr;
  }

  /** L'actif phare choisi a une étape qui l'EXIGE. Retourne { routine, blocked, note }. */
  function adapt(routine, answers) {
    const id = answers && answers.flagshipActive;
    if (!routine || !id || id === 'none' || !BY_ID[id]) return routine;
    const why = blockedReason(id, answers);
    if (why) return Object.assign(_clone(routine), { flagshipBlocked: { id, fr: BY_ID[id].fr, reason: why } });
    const a = BY_ID[id], out = _clone(routine);
    const secs = a.prefer === 'soir' ? ['soir', 'matin'] : ['matin', 'soir'];
    const mark = (s) => { s.flagship = id; s.mustHave = Array.from(new Set((s.mustHave || []).concat(id === 'spf' ? [] : [id]))); };
    // 1) une étape existante peut la porter (dans l'ordre de préférence des hôtes)
    for (const h of a.host) for (const sec of secs) {
      const st = out[sec].find(s => s.step === h && !s.eyeHA);
      if (st) { mark(st); st.label = _label(a, st); return out; }
    }
    // 2) sinon on ajoute l'étape adaptée
    if (id === 'spf') {                                              // pas d'étape SPF dans cette routine : on l'ajoute le matin, en dernier
      out.matin.push({ order: out.matin.length + 1, step: 'spf', label: 'Protection solaire SPF', note: 'Ton actif phare : à appliquer chaque matin', flagship: 'spf' });
      _renumber(out.matin);
      return out;
    }
    const sec = out[a.prefer] && out[a.prefer].length ? a.prefer : 'matin';
    const stepType = id === 'retinoid' ? 'treatment' : (a.host[0] === 'moisturizer' ? 'moisturizer' : 'serum');
    const ref = out[sec].find(s => s.step === 'moisturizer');
    out[sec].push({ order: ref ? ref.order - 0.5 : out[sec].length + 1, step: stepType, label: (stepType === 'moisturizer' ? 'Crème — ' : 'Sérum ') + a.fr.toLowerCase(), note: 'Ton actif phare', flagship: id, mustHave: [id] });
    _renumber(out[sec]);
    return out;
  }

  /** 1 seul sérum visage (sérum ou soin ciblé) par moment de la journée : on garde celui qui porte l'actif phare, sinon une demande, sinon le soin ciblé, sinon le premier. */
  function singleSerum(routine) {
    if (!routine) return routine;
    const out = _clone(routine), prio = s => (s.flagship ? 4 : 0) + (s.requested ? 3 : 0) + (s.priorityNote ? 2 : 0) + ((s.mustHave || []).length ? 1 : 0);
    ['matin', 'soir'].forEach(sec => {
      const faces = out[sec].filter(_isFaceSerum);
      if (faces.length <= 1) return;
      faces.sort((x, y) => (prio(y) - prio(x)) || ((x.order || 0) - (y.order || 0)));
      const keep = faces[0];
      out[sec] = out[sec].filter(s => !_isFaceSerum(s) || s === keep);
      _renumber(out[sec]);
    });
    return out;
  }

  /** Au moins 1 des 6 actifs phares le matin ET le soir : le matin, le SPF le garantit ; le soir, on exige des céramides dans la crème si rien d'autre ne le garantit. */
  function dailyFlagship(routine) {
    if (!routine || !(routine.soir || []).length) return routine;
    const out = _clone(routine);
    const covered = out.soir.some(s => s.flagship || (s.mustHave || []).some(m => BY_ID[m] && !s.eyeHA));
    if (!covered) { const m = out.soir.find(s => s.step === 'moisturizer'); if (m) { m.mustHave = Array.from(new Set((m.mustHave || []).concat('ceramide'))); m.dailyFlagship = 'ceramide'; } }
    return out;
  }

  /** Tout-en-un, dans l'ordre : cernes, actif phare, 1 seul sérum, actifs du matin et du soir. */
  function applyAll(routine, answers) {
    let r = eyeAdapt(routine, answers);
    r = adapt(r, answers);
    r = singleSerum(r);
    return dailyFlagship(r);
  }

  const api = { ACTIFS, BY_ID, known, has, isPatch, isEyeContour, blockedReason, cernesLevel, EYE_NOTE, eyeAdapt, adapt, singleSerum, dailyFlagship, applyAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Flagship = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
