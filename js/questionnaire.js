/* ============================================================
   questionnaire.js — Questionnaire premium GLOW UP
   • 15 étapes dynamiques (skipIf + prefill depuis analyse photo)
   • Types : single, multiple, slider, face-map, photo-step, textarea
   • Transitions slide entre questions
   ============================================================ */

'use strict';

const Questionnaire = (() => {

  // ─── Définition des questions ─────────────────────────────────

  const QUESTIONS = [

    // Q0 — Complexes (toujours affichée, multiple max 2)
    {
      id: 'q0', key: 'complexes', type: 'multiple', max: 3,
      question: 'Qu\'est-ce qui te complexe le plus ?',
      subtitle: 'Choisis jusqu\'à 3 réponses — on en déduit ton objectif',
      required: true,
      skipIf: () => !!AppState.questionnaire?.reused?.complexes,
      options: [
        { value: 'rides',         emoji: '🕰', label: 'Rides & ridules',        desc: 'Premières rides, sillons' },
        { value: 'fermete',       emoji: '🪷', label: 'Perte de fermeté',       desc: 'Ovale du visage, tonus' },
        { value: 'taches',        emoji: '🫥', label: 'Taches & teint inégal',  desc: 'Hyperpigmentation, marques' },
        { value: 'eclat',         emoji: '✨', label: 'Teint terne',            desc: 'Manque d\'éclat, mine grise' },
        { value: 'deshydratation',emoji: '💧', label: 'Déshydratation',         desc: 'Peau qui tiraille, ridules de déshydratation' },
        { value: 'secheresse',    emoji: '🏜', label: 'Sécheresse & inconfort', desc: 'Tiraillements, squames, barrière fragilisée' },
        { value: 'rougeurs',      emoji: '🌹', label: 'Rougeurs & sensibilité', desc: 'Réactivité, couperose' },
        { value: 'pores',         emoji: '🔬', label: 'Pores & texture',        desc: 'Pores visibles, grain irrégulier' },
        { value: 'acne',          emoji: '😓', label: 'Imperfections',          desc: 'Boutons, points noirs, comédons' },
        { value: 'cernes',        emoji: '😴', label: 'Cernes & poches',        desc: 'Regard fatigué, cercles sombres' },
        { value: 'anti_age',      emoji: '🛡️', label: 'Prévention anti-âge',    desc: 'Préserver ta peau après 35 ans' }
      ]
    },

    // Q0b — Couleur des cernes (conditionnel : complexes contient cernes)
    {
      id: 'q0b', key: 'cernesColor', type: 'single', required: false,
      question: 'De quelle couleur sont tes cernes ?',
      subtitle: 'Pour te proposer le bon correcteur coloré dans ta routine maquillage',
      // La couleur ne sert qu'au correcteur du MAQUILLAGE (le parcours maquillage la redemande : mq_cernes_color) : on ne l'impose plus au parcours soin,
      // pour que « Cernes » n'ajoute pas de question (la routine soin se règle sur « légères / marquées »).
      skipIf: (answers) => true || !answers.complexes?.includes('cernes'),
      options: [
        { value: 'bleu_violet', emoji: '💜', label: 'Bleus / Violets', desc: 'Circulation sanguine visible, fatigue, peau fine' },
        { value: 'marron',      emoji: '🟤', label: 'Marrons / Bruns',  desc: 'Hyperpigmentation, soleil, hérédité' },
        { value: 'rouge_rose',  emoji: '🔴', label: 'Rouges / Rosés',   desc: 'Irritation, sensibilité, inflammation' },
        { value: 'gris',        emoji: '⚫', label: 'Gris / Ternes',    desc: 'Manque d\'éclat, fatigue chronique' }
      ]
    },

    // Q0d — Cernes : question OBLIGATOIRE, posée à CHAQUE génération de routine (décision de Candice, 10/12/2026), même si le profil est réutilisé.
    // La réponse précédente est présélectionnée. Elle met à jour « Cernes » dans les préoccupations (voir selectOption) : règle dure « contour des yeux à l'acide hyaluronique ».
    // Placée AVANT la question des poches (q0c), qui dépend de cette réponse.
    {
      id: 'q0d', key: 'cernesLevel', type: 'single', required: true,
      question: 'As-tu des cernes ?',
      subtitle: 'Pour choisir le bon contour des yeux',
      skipIf: () => false,
      options: [
        { value: 'aucune',   emoji: '✨', label: 'Pas de cernes', desc: 'Ou trop peu pour que ça me gêne' },
        { value: 'legeres',  emoji: '🌤', label: 'Légères',  desc: 'Un peu de fatigue, ça va et vient' },
        { value: 'marquees', emoji: '🌑', label: 'Marquées', desc: 'Visibles tous les jours, même après une bonne nuit' }
      ]
    },

    // Q0c — Poches gonflées ou cernes ? (conditionnel : complexes contient cernes) — sert à choisir le bon patch pour les yeux
    {
      id: 'q0c', key: 'eyeConcern', type: 'single', required: false,
      question: 'Qu\'est-ce qui te gêne le plus sous les yeux ?',
      subtitle: 'Pour te conseiller le bon patch pour les yeux',
      skipIf: (answers) => !answers.complexes?.includes('cernes') || !!AppState.questionnaire?.reused?.eyeConcern,
      options: [
        { value: 'poches',  emoji: '🫧', label: 'Des poches gonflées',  desc: 'Yeux gonflés, surtout le matin' },
        { value: 'cernes',  emoji: '🌑', label: 'Des cernes foncés',    desc: 'Cercles bleutés, bruns ou gris' },
        { value: 'les_deux', emoji: '😴', label: 'Les deux',            desc: 'Poches et cernes' }
      ]
    },

    // Q-PHOTO — Étape analyse photo (sautée si le visage a déjà été analysé)
    {
      id: 'q-photo', key: null, type: 'photo-step',
      question: 'Analyse ta peau en temps réel',
      subtitle: 'Pour des recommandations ultra-personnalisées',
      required: false,
      skipIf: () => !!AppState.questionnaire?.reused?.face
    },

    // Q-rides — Localisation ridules/rides (juste après la photo) : fiable car déclaré
    {
      id: 'q-rides', key: 'wrinkleZones', type: 'multiple', max: 4,
      question: 'Remarques-tu des ridules ou des rides ?',
      subtitle: 'Sélectionne les zones concernées (ou « Non »)',
      required: false,
      skipIf: () => !!AppState.questionnaire?.reused?.wrinkleZones,
      options: [
        { value: 'yeux',    emoji: '👁️', label: 'Coin des yeux',      desc: "Pattes d'oie" },
        { value: 'lion',    emoji: '😠', label: 'Entre les sourcils', desc: 'Ride du lion' },
        { value: 'front',   emoji: '〰️', label: 'Front',              desc: 'Lignes horizontales' },
        { value: 'sillons', emoji: '💬', label: 'Autour de la bouche', desc: 'Sillons / plis' },
        { value: 'aucune',  emoji: '✨', label: 'Non, pas vraiment',  desc: 'Peau lisse' }
      ]
    },

    // Q1 — Type de peau (toujours affiché — photo pré-sélectionne mais user peut corriger)
    {
      id: 'q1', key: 'skinType', type: 'single',
      question: 'Quel est ton type de peau ?',
      required: true,
      skipIf: () => !!AppState.questionnaire?.reused?.skinType,
      prefill: (photo) => photo?.skinType?.type,
      options: [
        { value: 'normale',  emoji: '◇', label: 'Normale',  desc: 'Équilibrée, confortable' },
        { value: 'grasse',   emoji: '◎', label: 'Grasse',   desc: 'Brillances, pores dilatés' },
        { value: 'seche',    emoji: '○', label: 'Sèche',    desc: 'Tiraillements, inconfort' },
        { value: 'mixte',    emoji: '⟡', label: 'Mixte',    desc: 'Zone T grasse, joues sèches' },
        { value: 'sensible', emoji: '△', label: 'Sensible', desc: 'Rougeurs, réactivité fréquente' }
      ]
    },

    // Q-FLAGSHIP — « Ton actif phare » (choix unique, EN OPTION) : si choisi, la routine DOIT contenir un produit qui le contient (lib/flagship.js)
    {
      id: 'q-flagship', key: 'flagshipActive', type: 'flagship', required: false,
      question: 'Ton actif phare',
      subtitle: 'Facultatif — la routine contiendra au moins un produit avec cet actif',
      skipIf: () => !!AppState.questionnaire?.reused?.flagshipActive,
      options: []
    },

    // Q3 — Visage interactif (skip si photo faite)
    {
      id: 'q3', key: 'problemZones', type: 'face-map',
      question: 'Où se concentrent tes problèmes ?',
      subtitle: 'Touche les zones concernées',
      required: false,
      skipIf: (answers, photo) => _hasPhotoZones(photo)
    },

    // Q5 — Localisation rougeurs (conditionnel : sensitivity ≥ 7)
    {
      id: 'q5', key: 'rednessZones', type: 'multiple', max: 4,
      question: 'Où apparaissent tes rougeurs ?',
      required: false,
      skipIf: (answers) => !answers.complexes?.includes('rougeurs'),
      options: [
        { value: 'joues',   emoji: '🌹', label: 'Joues',   desc: '' },
        { value: 'nez',     emoji: '🔴', label: 'Nez',     desc: '' },
        { value: 'menton',  emoji: '🫦', label: 'Menton',  desc: '' },
        { value: 'partout', emoji: '😮', label: 'Partout', desc: 'Le visage entier réagit' }
      ]
    },

    // Q6 — Imperfections détail (conditionnel : complexes contient acne)
    {
      id: 'q6', key: 'acneType', type: 'multiple', max: 2,
      question: 'Quel type d\'imperfections as-tu surtout ?',
      required: false,
      skipIf: (answers) => !answers.complexes?.includes('acne'),
      options: [
        { value: 'points_noirs',  emoji: '⚫', label: 'Points noirs',     desc: 'Comédons ouverts' },
        { value: 'points_blancs', emoji: '⚪', label: 'Points blancs',    desc: 'Comédons fermés' },
        { value: 'kystes',        emoji: '🔴', label: 'Kystes / Nodules', desc: 'Profonds, douloureux' },
        { value: 'cicatrices',    emoji: '🩹', label: 'Cicatrices',       desc: 'Post-acnéiques' }
      ]
    },

    // Q7 — Fermeté (conditionnel : complexes contient rides)
    {
      id: 'q7', key: 'firmness', type: 'slider',
      question: 'Comment est la fermeté de ta peau ?',
      required: false,
      min: 0, maxVal: 10,
      labels: ['Très ferme', 'Très relâchée'],
      skipIf: (answers) => !answers.complexes?.includes('rides')
    },

    // Q9 — Tranche d'âge
    {
      id: 'q9', key: 'ageGroup', type: 'single',
      question: 'Dans quelle tranche d\'âge te situes-tu ?',
      required: true, skipIf: null,
      options: [
        { value: 'moins-15', emoji: '🧸', label: 'Moins de 15 ans', desc: 'Peau jeune — routine douce et simple' },
        { value: 'moins-20', emoji: '🌸', label: '15 – 20 ans',      desc: 'Peau jeune, éclat naturel' },
        { value: '20-25',    emoji: '🌺', label: '20 – 25 ans',     desc: 'Prévention & légèreté' },
        { value: '25-30',    emoji: '🌻', label: '25 – 30 ans',     desc: 'Premiers soins ciblés' },
        { value: '30-40',    emoji: '🌹', label: '30 – 40 ans',     desc: 'Soin actif & hydratation' },
        { value: '40+',      emoji: '🌷', label: '40 ans et plus',  desc: 'Confort, éclat & fermeté' }
      ]
    },

    // Q10 — Texture préférée
    {
      id: 'q10', key: 'texture', type: 'single',
      question: 'Quelle texture préfères-tu sur ta peau ?',
      required: true, skipIf: null,
      options: [
        { value: 'gel',    emoji: '💎', label: 'Gel',     desc: 'Frais, non-gras, absorbe vite' },
        { value: 'fluide', emoji: '💧', label: 'Fluide',  desc: 'Léger, pénétration rapide' },
        { value: 'creme',  emoji: '🍦', label: 'Crème',   desc: 'Nourrissante, enveloppante' },
        { value: 'baume',  emoji: '🧴', label: 'Baume',   desc: 'Très riche, cocon protecteur' },
        { value: 'huile',  emoji: '🫙', label: 'Huile',   desc: 'Éclat, nourrit en profondeur' }
      ]
    },

    // Q10b — Lèvres sèches/gercées (additif ; sert à proposer un baume à lèvres)
    {
      id: 'q10b', key: 'lipsDry', type: 'single', required: false, skipIf: null,
      question: 'Tes lèvres sont-elles souvent sèches ou gercées ?',
      options: [
        { value: 'oui',     emoji: '💋', label: 'Oui, souvent', desc: 'Tiraillements, gerçures, peau qui pèle' },
        { value: 'parfois', emoji: '🍃', label: 'Parfois',      desc: 'Surtout en hiver ou au froid' },
        { value: 'non',     emoji: '✨', label: 'Non, ça va',   desc: 'Mes lèvres sont confortables' }
      ]
    },

    // Q11 — Budget
    {
      id: 'q11', key: 'budget', type: 'single',
      question: 'Quel est ton budget mensuel skincare ?',
      required: true, skipIf: null,
      options: [
        { value: 'low',     emoji: '🌱', label: 'Moins de 20 €', desc: 'Budget serré, maxi efficacité' },
        { value: 'medium',  emoji: '🌿', label: '20 – 50 €',     desc: 'Le juste milieu qualité/prix' },
        { value: 'high',    emoji: '🌳', label: '50 – 100 €',    desc: 'Je mise sur ma peau' },
        { value: 'premium', emoji: '✦',  label: 'Plus de 100 €', desc: 'Premium et sélectif' }
      ]
    },

    // Q12+Q13 — Préférences & exclusions (écran groupé : labels + ingrédients à éviter)
    {
      id: 'qprefs', key: 'prefs', type: 'prefs-group', required: false, skipIf: null,
      question: 'Tes préférences & exclusions',
      subtitle: 'Optionnel — on filtre tes recommandations en conséquence',
      groups: [
        {
          key: 'labels', title: '✅ Labels importants pour toi', max: 3,
          options: [
            { value: 'vegan',              emoji: '🌱', label: 'Vegan',            desc: '' },
            { value: 'bio',                emoji: '🌿', label: 'Bio / Certifié',   desc: '' },
            { value: 'grossesse',          emoji: '🤰', label: 'Grossesse safe',   desc: '' },
            { value: 'dermo',              emoji: '🏥', label: 'Dermato-testé',    desc: '' },
            { value: 'non_comedogenique',  emoji: '◇',  label: 'Non-comédogène',  desc: '' }
          ]
        },
        {
          key: 'avoidIngredients', title: '🚫 Ingrédients à éviter', max: 5,
          options: [
            { value: 'alcool',      emoji: '🚫', label: 'Alcool dénaturé',    desc: '' },
            { value: 'parfum',      emoji: '🚫', label: 'Parfum / Fragrance', desc: '' },
            { value: 'silicones',   emoji: '🚫', label: 'Silicones',          desc: '' },
            { value: 'parabens',    emoji: '🚫', label: 'Parabènes',          desc: '' },
            { value: 'retinol',     emoji: '⚠️', label: 'Rétinol',            desc: '' },
            { value: 'aha_bha',     emoji: '⚠️', label: 'AHA / BHA',          desc: '' },
            { value: 'niacinamide', emoji: '⚠️', label: 'Niacinamide',        desc: '' }
          ]
        }
      ]
    },

    // Q14 — Style skincare préféré
    {
      id: 'q14', key: 'skincareStyle', type: 'single',
      question: 'Quel est ton style de skincare préféré ?',
      subtitle: 'Pour des recommandations encore plus ciblées',
      required: false, skipIf: null,
      options: [
        { value: 'minimaliste',  emoji: '◇',  label: 'Minimaliste',        desc: 'Le moins de produits possible, maxi efficacité' },
        { value: 'dermo',        emoji: '🏥', label: 'Dermocosmétique',    desc: 'Formules cliniques, validées dermato' },
        { value: 'naturel',      emoji: '🌿', label: 'Naturel',            desc: 'Ingrédients d\'origine naturelle, clean' },
        { value: 'luxe',         emoji: '✦',  label: 'Luxe',               desc: 'Textures premium, expérience sensorielle' },
        { value: 'korean',       emoji: '🇰🇷', label: 'Produits coréens',   desc: 'K-Beauty, rituel multi-étapes, innovations' }
      ]
    },

    // (Question « fini SPF » retirée — le SPF est déduit du profil de peau)

    // Q-ROUTINE — Ma routine actuelle (produits déjà utilisés)
    // Sautée si l'utilisatrice a déjà fait « Analyser ma routine » (redondant).
    {
      id: 'qcurrent', key: 'currentRoutine', type: 'current-routine', required: false,
      skipIf: () => {
        const ra = _loadAnalysisLS();
        return !!(ra && ((ra.products && ra.products.length) || (ra.keepProducts && ra.keepProducts.length)));
      },
      question: '🧴 Quels produits utilises-tu déjà ?',
      subtitle: 'On part de ta routine actuelle. On garde ce qui te va, on remplace seulement ce qui ne convient pas. (Facultatif)'
    },

    // Q-ville — Ville (facultatif) : météo du jour pour « Ma peau aujourd'hui ». On ne garde que le nom de la ville.
    {
      id: 'q-city', key: 'city', type: 'city',
      question: '📍 Dans quelle ville vis-tu ?',
      subtitle: 'Facultatif — Glow Up adapte tes conseils à la météo du jour (UV, froid, chaleur, pollution).',
      required: false, skipIf: null
    },

    // Q-cycle — UNIQUEMENT si elle a activé « Suivi de mon cycle » (dans Mon profil) : réponses gardées à part (données de santé), jamais dans les réponses du questionnaire
    {
      id: 'q-cycle', key: 'cycleSkin', type: 'cycle-skin',
      question: 'Ta peau change-t-elle avant ou pendant tes règles ?',
      subtitle: 'Facultatif — plusieurs choix possibles.',
      required: false,
      skipIf: () => (typeof Cycle === 'undefined' || !Cycle.isActive())
    },

    // Q15 — Champ libre
    {
      id: 'q15', key: 'freeText', type: 'textarea',
      question: 'Autre chose à me dire sur ta peau ?',
      subtitle: 'Optionnel — allergies, contexte, ou les molécules que tu veux dans ta routine (acide hyaluronique, céramides, niacinamide…)',
      required: false, skipIf: null,
      placeholder: 'Ex : je veux de l\'acide hyaluronique et des céramides, je suis enceinte…'
    }
  ];

  // ─── Helpers photo ────────────────────────────────────────────

  function _hasPhotoZones(photo) {
    return !!(photo?.zones && Object.keys(photo.zones).length > 0);
  }

  function _oilinessFromPhoto(photo) {
    if (!_hasPhotoZones(photo)) return 5;
    const avg = Object.values(photo.zones).reduce((s, z) => s + (z.pores || 0), 0) / 5;
    return Math.min(10, Math.round(avg / 10));
  }

  function _sensitivityFromPhoto(photo) {
    if (!_hasPhotoZones(photo)) return 3;
    const avg = Object.values(photo.zones).reduce((s, z) => s + (z.redness || 0), 0) / 5;
    return Math.min(10, Math.round(avg / 10));
  }

  function _numVal(v) {
    return typeof v === 'number' ? v : 0;
  }

  // ─── State ────────────────────────────────────────────────────

  let currentIndex = 0;   // index direct dans QUESTIONS[]
  let mode = 'skincare';  // 'skincare' | 'makeup'
  let sliding = false;

  // ─── Navigation dans QUESTIONS[] en tenant compte des skipIf ─

  function _shouldSkip(q) {
    if (!q.skipIf) return false;
    const answers   = AppState.questionnaire.answers;
    const photo     = AppState.face?.skinAnalysis;
    const skip      = !!q.skipIf(answers, photo);
    if (skip) console.log('[Q] SKIP', q.id, '| photo skinType:', photo?.skinType?.type);
    return skip;
  }

  function _firstActive() {
    for (let i = 0; i < QUESTIONS.length; i++) {
      if (!_shouldSkip(QUESTIONS[i])) return i;
    }
    return 0;
  }

  function _nextActive(from) {
    for (let i = from + 1; i < QUESTIONS.length; i++) {
      if (!_shouldSkip(QUESTIONS[i])) return i;
    }
    return -1; // fin
  }

  function _prevActive(from) {
    for (let i = from - 1; i >= 0; i--) {
      if (!_shouldSkip(QUESTIONS[i])) return i;
    }
    return -1;
  }

  function _visibleCount() {
    return QUESTIONS.filter((q, i) => !_shouldSkip(q)).length;
  }

  function _visiblePosition() {
    let pos = 0;
    for (let i = 0; i <= currentIndex; i++) {
      if (!_shouldSkip(QUESTIONS[i])) pos++;
    }
    return pos;
  }

  // ─── Init ─────────────────────────────────────────────────────

  function reset() {
    AppState.questionnaire = { answers: {}, completed: false, currentQ: 0, photoPreFill: {}, reused: {} };
    currentIndex = 0;
  }

  function startSkincare(keepAnalysis = false) {
    // Compte OBLIGATOIRE pour générer une routine (quel que soit le chemin d'accès)
    if (!(AppState.user && AppState.user.uid) && typeof Auth !== 'undefined' && Auth.openRequiredAuthModal) {
      Auth.openRequiredAuthModal(() => startSkincare(keepAnalysis));
      return;
    }
    // Limite gratuite : 4 routines générées. Au-delà → abonnement.
    if (typeof Subscription !== 'undefined' && !Subscription.canGenerateRoutine()) {
      Subscription.showRoutineLimit();
      return;
    }
    mode = 'skincare';

    // Réutiliser « Analyser ma routine » (photo + quiz déjà collectés)
    const ra0   = _loadAnalysisLS();
    const ra    = _analysisIsFresh(ra0) ? ra0 : null;      // analyse plus ancienne que la routine en cours : on ne la ressert pas
    const reuse = !keepAnalysis && !!(ra && (ra.faceAnalysis || ra.quiz));
    if (reuse && ra.faceAnalysis) {
      AppState.face = AppState.face || {};
      AppState.face.skinAnalysis = ra.faceAnalysis;   // on reprend l'analyse photo
      if (ra.photo) AppState.face.photo = ra.photo;
    }

    // Effacer l'analyse photo précédente — sauf si on met à jour les besoins ou qu'on la réutilise
    if (!keepAnalysis && !reuse && AppState.face) {
      AppState.face.skinAnalysis = null;
      AppState.face.photo        = null;
    }
    reset();
    // Analyse visage déjà faite (analyse de routine OU création précédente) → on la réutilise
    if ((reuse || keepAnalysis) && AppState.face?.skinAnalysis) {
      AppState.questionnaire.reused.face = true;   // → l'étape photo sera sautée
    }
    if (keepAnalysis && AppState.face?.skinAnalysis) {
      _prefillFromPhoto();
    } else {
      if (reuse && AppState.face?.skinAnalysis) _prefillFromPhoto();
    }
    // Profil partagé : si un quiz maquillage a déjà été rempli, pré-remplir le skincare
    _seedSkincareFromMakeup();
    // Réutiliser les réponses du quiz « Analyser ma routine » (type de peau, préoccupations)
    _seedSkincareFromAnalysis(ra);
    // Réutiliser un profil déjà rempli (routine créée précédemment) → sauter les questions identiques
    _seedSkincareFromSavedProfile();
    // Démarrer sur la première question NON sautée
    currentIndex = _firstActive();
    AppState.questionnaire.currentQ = currentIndex;
    showScreen('questionnaire');
  }

  // Photo renvoie 'light'/'dark', les options MQ utilisent 'clair'/'fonce'
  const CARN_PHOTO_MAP = { light: 'clair', medium: 'medium', dark: 'fonce', clair: 'clair', fonce: 'fonce' };

  function startMakeup(keepAnalysis = true) {
    // Compte OBLIGATOIRE pour générer une routine (quel que soit le chemin d'accès)
    if (!(AppState.user && AppState.user.uid) && typeof Auth !== 'undefined' && Auth.openRequiredAuthModal) {
      Auth.openRequiredAuthModal(() => startMakeup(keepAnalysis));
      return;
    }
    // Limite gratuite : 4 routines générées. Au-delà → abonnement.
    if (typeof Subscription !== 'undefined' && !Subscription.canGenerateRoutine()) {
      Subscription.showRoutineLimit();
      return;
    }
    mode = 'makeup';
    // Refaire l'analyse → on efface la photo pour réafficher l'étape photo
    if (!keepAnalysis && AppState.face) {
      AppState.face.skinAnalysis = null;
      AppState.face.photo        = null;
    }
    const analysis = AppState?.face?.skinAnalysis;
    makeupIndex = analysis ? 1 : 0;
    AppState.makeupQuiz = {
      mkCarnation: CARN_PHOTO_MAP[analysis?.carnation?.type] || null,
      mkUndertone: analysis?.undertone?.type || null
    };
    // Profil partagé : réutiliser le skincare déjà répondu (type de peau, budget, cernes, préoccupations)
    _seedMakeupFromShared();
    showScreen('questionnaire');
    render();
  }

  function _prefillFromPhoto() {
    const photo = AppState.face?.skinAnalysis;
    if (!photo) return;
    QUESTIONS.forEach(q => {
      if (q.prefill && q.key) {
        const val = q.prefill(photo);
        if (val !== undefined && val !== null) {
          AppState.questionnaire.answers[q.key] = val;
          AppState.questionnaire.photoPreFill[q.key] = val;
        }
      }
    });
  }

  // ─── Réutilisation de « Analyser ma routine » (photo + quiz) ──
  function _loadAnalysisLS() {
    if (AppState.routineAnalysis) return AppState.routineAnalysis;
    try {
      const r = JSON.parse(localStorage.getItem('glow_routine_analysis') || 'null');
      if (r) AppState.routineAnalysis = r;
      return r;
    } catch (e) { return null; }
  }

  const _ST_MAP = { grasse: 'grasse', mixte: 'mixte', seche: 'seche', sensible: 'sensible', normale: 'normale', deshydratee: 'seche', reactive: 'sensible' };
  const _ST_PRIORITY = ['grasse', 'mixte', 'seche', 'sensible', 'normale'];
  function _skinTypeFromDesc(desc) {
    if (!Array.isArray(desc)) return null;
    const mapped = desc.map(d => _ST_MAP[d]).filter(Boolean);
    for (const t of _ST_PRIORITY) if (mapped.includes(t)) return t;
    return null;
  }
  const _CX_FROM_ANALYSIS = {
    acne: 'acne', boutons: 'acne', points_noirs: 'acne',
    rides: 'rides', ridules: 'rides',
    taches: 'taches',
    rougeurs: 'rougeurs', sensibilite: 'rougeurs',
    hydratation: 'secheresse', tiraillements: 'secheresse',
    eclat: 'eclat', manque_eclat: 'eclat',
    pores: 'pores', sebum: 'pores', brillance: 'pores', texture: 'pores'
  };
  function _complexesFromAnalysis(ra) {
    const out = [];
    const add = v => { const m = _CX_FROM_ANALYSIS[v]; if (m && !out.includes(m)) out.push(m); };
    (ra.quiz?.objectives || []).forEach(add);
    (ra.quiz?.bother || []).forEach(add);
    if (ra.faceAnalysis?.cernes?.detected && !out.includes('cernes')) out.push('cernes');
    return out.slice(0, 3);
  }

  // Pré-remplit le questionnaire skincare depuis l'analyse de routine (type de peau + préoccupations)
  // et MARQUE ces réponses comme réutilisées → les questions identiques ne sont pas reposées.
  function _seedSkincareFromAnalysis(ra) {
    if (!ra || !ra.quiz) return;
    const a  = AppState.questionnaire.answers;
    const pf = AppState.questionnaire.photoPreFill = AppState.questionnaire.photoPreFill || {};
    const r  = AppState.questionnaire.reused = AppState.questionnaire.reused || {};
    const st = _skinTypeFromDesc(ra.quiz.skinDesc);
    if (st) { a.skinType = st; pf.skinType = st; r.skinType = true; }
    const cx = _complexesFromAnalysis(ra);
    if (cx.length) { a.complexes = cx; pf.complexes = cx; r.complexes = true; }
  }

  // Réutilise un profil déjà rempli lors d'une PRÉCÉDENTE création de routine
  // → marque type de peau / préoccupations comme réutilisés (questions non reposées).
  function _seedSkincareFromSavedProfile() {
    let prof = null;
    try { prof = (typeof RoutineSaver !== 'undefined' && RoutineSaver.loadProfile) ? RoutineSaver.loadProfile() : null; } catch (e) {}
    const src = prof?.answers;
    if (!src) return;
    const a  = AppState.questionnaire.answers;
    const pf = AppState.questionnaire.photoPreFill = AppState.questionnaire.photoPreFill || {};
    const r  = AppState.questionnaire.reused = AppState.questionnaire.reused || {};
    const _has = v => v !== undefined && v !== null && !(Array.isArray(v) && !v.length);
    const _empty = v => v === undefined || v === null || (Array.isArray(v) && !v.length);
    ['skinType', 'complexes', 'cernesColor', 'eyeConcern', 'cernesLevel', 'flagshipActive'].forEach(k => {
      if (_empty(a[k]) && _has(src[k])) { a[k] = src[k]; pf[k] = src[k]; r[k] = true; }
    });
    if (prof.skinAnalysis && AppState.face?.skinAnalysis) r.face = true;
  }

  // ─── Profil partagé skincare ⇆ maquillage (pas de questions posées 2×) ─
  const _BUDGET_S2M = { low: 'petits-prix', medium: 'bon-rapport', high: 'premium', premium: 'premium' };
  const _BUDGET_M2S = { 'petits-prix': 'low', 'bon-rapport': 'medium', premium: 'premium' };
  const _COMPLEXE_2_MK = { rougeurs: 'rougeurs', cernes: 'cernes', pores: 'pores', eclat: 'eclat', acne: 'imperfections', rides: 'ridules', taches: 'uniformite' };
  const _MK_2_COMPLEXE = { rougeurs: 'rougeurs', cernes: 'cernes', pores: 'pores', eclat: 'eclat', imperfections: 'acne', ridules: 'rides', uniformite: 'taches' };

  function _syncSharedProfileFromSkincare() {
    const a = AppState.questionnaire?.answers || {};
    AppState.profile = AppState.profile || {};
    if (a.skinType)    AppState.profile.skinType    = a.skinType;
    if (a.complexes)   AppState.profile.concerns    = a.complexes;
    if (a.cernesColor) AppState.profile.cernesColor = a.cernesColor;
    if (a.eyeConcern)  AppState.profile.eyeConcern  = a.eyeConcern;
    if (a.budget)      AppState.profile.budget      = a.budget;
  }

  // Pré-remplit le quiz maquillage depuis le skincare déjà répondu (dans la session)
  function _seedMakeupFromShared() {
    const sk = AppState.questionnaire?.answers || {};
    const mq = AppState.makeupQuiz = AppState.makeupQuiz || {};
    mq._shared = mq._shared || {};
    if (!mq.mkSkinType && sk.skinType)       { mq.mkSkinType = sk.skinType; mq._shared.skinType = true; }
    if (!mq.mkCernesColor && sk.cernesColor) { mq.mkCernesColor = sk.cernesColor; mq._shared.cernesColor = true; }
    if (!mq.mkBudget && sk.budget)           { mq.mkBudget = _BUDGET_S2M[sk.budget] || null; mq._shared.budget = true; }
    if (!mq.mkConcerns && Array.isArray(sk.complexes) && sk.complexes.length) {
      const mapped = sk.complexes.map(c => _COMPLEXE_2_MK[c]).filter(Boolean);
      if (mapped.length) mq.mkConcerns = mapped.slice(0, 3);
    }
  }

  // Sens inverse : pré-remplit le skincare depuis un quiz maquillage déjà répondu
  function _seedSkincareFromMakeup() {
    const mq = AppState.makeupQuiz || {};
    const a  = AppState.questionnaire.answers;
    const pf = AppState.questionnaire.photoPreFill = AppState.questionnaire.photoPreFill || {};
    if (!a.skinType && mq.mkSkinType)       { a.skinType = mq.mkSkinType; pf.skinType = mq.mkSkinType; }
    if (!a.cernesColor && mq.mkCernesColor) { a.cernesColor = mq.mkCernesColor; }
    if (!a.budget && mq.mkBudget)           { a.budget = _BUDGET_M2S[mq.mkBudget] || null; if (a.budget) pf.budget = a.budget; }
    if ((!a.complexes || !a.complexes.length) && Array.isArray(mq.mkConcerns) && mq.mkConcerns.length) {
      const mapped = mq.mkConcerns.map(c => _MK_2_COMPLEXE[c]).filter(Boolean);
      if (mapped.length) a.complexes = mapped.slice(0, 3);
    }
  }

  // ─── Render ───────────────────────────────────────────────────

  function render() {
    if (mode === 'makeup') { _renderMakeupLegacy(); return; }

    // Guard : s'assurer que l'état est initialisé
    if (!AppState.questionnaire?.answers) {
      AppState.questionnaire = { answers: {}, completed: false, currentQ: 0, photoPreFill: {} };
    }

    const container = document.getElementById('questionnaireContent');
    if (!container) return;

    const q          = QUESTIONS[currentIndex];
    if (!q) return;
    console.log('[Q] Affichage question', currentIndex, q.id, q.type, '| skipIf?', !!q.skipIf);

    const total      = _visibleCount();
    const pos        = _visiblePosition();
    const pct        = Math.round((pos / total) * 100);
    const photo      = AppState.face?.skinAnalysis;
    const isPhotoQ   = q.type === 'photo-step';
    const hasPhoto   = !!photo;
    const isPrefilled = q.key && AppState.questionnaire.photoPreFill?.[q.key] !== undefined;

    const prevIdx  = _prevActive(currentIndex);
    const nextIdx  = _nextActive(currentIndex);
    const isLast   = nextIdx === -1;
    const ctaLabel = isLast ? 'Voir mes résultats' : 'Continuer';

    container.innerHTML = `
      <div class="q-progress-header">
        <span class="q-progress-counter">${pos} / ${total}</span>
        ${hasPhoto ? '<span class="q-progress-photo-badge">✦ Analyse photo active</span>' : ''}
      </div>
      <div class="q-progress-bar">
        <div class="q-progress-fill" style="width:${pct}%"></div>
      </div>

      <div class="q-card" id="qCard">
        ${isPrefilled ? '<div class="q-prefill-badge">✦ Pré-rempli depuis ton analyse photo</div>' : ''}
        <h2 class="q-question">${q.question}</h2>
        ${q.subtitle ? `<p class="q-subtitle">${q.subtitle}</p>` : ''}
        <div id="qOptionsWrap">
          ${_renderOptions(q)}
        </div>
      </div>

      <div class="q-navigation">
        ${prevIdx >= 0
          ? '<button class="btn btn-outline q-back" onclick="Questionnaire.prev()">← Retour</button>'
          : '<div></div>'}
        ${(q.type !== 'photo-step' || AppState.face?.skinAnalysis)
          ? `<button class="btn btn-dark q-next gu2-btn-main" id="qNextBtn" onclick="Questionnaire.next()"><span>${ctaLabel}</span><svg class="gu2-arrow" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13.5 6.5L19 12l-5.5 5.5"/></svg></button>`
          : ''}
      </div>`;

    _restoreAnswer(q);
    _updateNextBtn();
  }

  // ─── Renderers par type ───────────────────────────────────────

  function _renderOptions(q) {
    switch (q.type) {
      case 'single':
      case 'multiple':  return _renderChoices(q);
      case 'slider':    return _renderSlider(q);
      case 'face-map':  return _renderFaceMap(q);
      case 'photo-step':return _renderPhotoStep(q);
      case 'textarea':  return _renderTextarea(q);
      case 'city':      return (typeof DailySkin !== 'undefined') ? DailySkin.cityFieldHtml('dsQCity', true) : '';
      case 'cycle-skin': return (typeof Cycle !== 'undefined') ? Cycle.questionHtml() : '';
      case 'flagship':   return _renderFlagship(q);
      case 'current-routine': return _renderCurrentRoutine(q);
      case 'prefs-group':     return _renderPrefsGroup(q);
      default:          return '';
    }
  }

  // ─── « Ton actif phare » : choix unique, en option, une ligne simple par actif (lib/flagship.js). La sécurité grise le rétinol quand il n'est pas recommandé. ─
  function _renderFlagship(q) {
    const answers = AppState.questionnaire.answers;
    const F = (typeof Flagship !== 'undefined') ? Flagship : null;
    if (!F) return '';
    const items = F.ACTIFS.map(a => ({ value: a.id, label: a.fr, desc: a.pill, blocked: F.blockedReason(a.id, answers) }))
      .concat([{ value: 'none', label: 'Pas de préférence', desc: 'Glow Up choisit pour toi.', blocked: null }]);
    return items.map(o => {
      const sel = answers[q.key] === o.value;
      return o.blocked
        ? `<div class="q-option-premium q-option-disabled" aria-disabled="true"><div class="q-option-body"><div class="q-option-label">${o.label}</div><div class="q-option-desc">${o.blocked}</div></div></div>`
        : `<div class="q-option-premium${sel ? ' selected' : ''}" data-value="${o.value}" onclick="Questionnaire.selectOption('${q.key}','${o.value}','single')">
            <div class="q-option-body"><div class="q-option-label">${o.label}</div><div class="q-option-desc">${o.desc}</div></div>
            <div class="q-option-check">✓</div></div>`;
    }).join('');
  }

  // ─── Écran groupé « Préférences & exclusions » (2 multi-sélecteurs) ─
  function _renderPrefsGroup(q) {
    const answers = AppState.questionnaire.answers;
    return (q.groups || []).map(group => {
      const sel = Array.isArray(answers[group.key]) ? answers[group.key] : [];
      const opts = group.options.map(opt => {
        const checked = sel.includes(opt.value);
        return `<div class="q-option-premium${checked ? ' selected' : ''}"
                     data-value="${opt.value}"
                     onclick="Questionnaire.selectOption('${group.key}','${opt.value}','multiple',${group.max || 99})">
          <span class="q-option-emoji gu2-q-ico">${typeof Gu2Icons !== 'undefined' ? Gu2Icons.option(opt.value) : (opt.emoji || '')}</span>
          <div class="q-option-body">
            <div class="q-option-label">${opt.label}</div>
            ${opt.desc ? `<div class="q-option-desc">${opt.desc}</div>` : ''}
          </div>
          <div class="q-option-check">✓</div>
        </div>`;
      }).join('');
      return `<div class="q-prefs-group">
        <p class="q-prefs-group-title">${group.title}</p>
        ${opts}
      </div>`;
    }).join('');
  }

  // ─── Étape « Ma routine actuelle » ────────────────────────────
  function _renderCurrentRoutine() {
    return `
      <div class="cr-step">
        <button type="button" class="btn btn-dark cr-photo-add" onclick="Questionnaire.crPickPhoto()">📷 Prendre un produit en photo</button>
        <div id="crPhotoMsg" class="cr-photo-msg"></div>
        <div class="cr-or"><span>ou</span></div>
        <div class="cr-search-wrap">
          <input type="text" id="crSearchInput" class="cr-search-input" autocomplete="off"
                 placeholder="🔍 Rechercher un produit (ex : Effaclar, CeraVe…)"
                 oninput="Questionnaire.crSearch(this.value)">
          <div id="crSearchResults" class="cr-search-results"></div>
        </div>
        <div id="crManualZone" class="cr-manual-zone"></div>
        <button type="button" class="cr-manual-toggle" onclick="Questionnaire.crToggleManual()">
          ⌨️ Saisir à la main (marque, nom)
        </button>
        <div id="crList" class="cr-list">${_renderCrList()}</div>
        <input type="file" id="crProdPhoto" accept="image/*" style="display:none" onchange="Questionnaire.crPhoto(this)">
      </div>`;
  }

  function crPickPhoto() { document.getElementById('crProdPhoto')?.click(); }

  function _crCompress(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1100 / Math.max(img.naturalWidth, img.naturalHeight), 1);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * scale); cv.height = Math.round(img.naturalHeight * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // Petite vignette (~220px) conservée pour l'afficher dans la routine
  function _crThumb(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(220 / Math.max(img.naturalWidth, img.naturalHeight), 1);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * scale); cv.height = Math.round(img.naturalHeight * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function crPhoto(input) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const msg = document.getElementById('crPhotoMsg');
    if (msg) msg.innerHTML = '<div class="cr-photo-loading">🔍 Identification du produit…</div>';
    const reader = new FileReader();
    reader.onload = async (e) => {
      const photo = await _crCompress(e.target.result);
      const thumb = await _crThumb(e.target.result);
      if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) {
        if (msg) msg.innerHTML = '';
        showToast("Photo non envoyée — ajoute le produit à la main", 'info', 3500);
        crToggleManual();
        return;
      }
      try {
        const resp = await fetch(apiUrl('/api/identifyProduct'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo })
        });
        const data = await resp.json().catch(() => null);
        if (msg) msg.innerHTML = '';
        if (!resp.ok || !data || (!data.brand && !data.name)) {
          showToast('Produit non reconnu — ajoute-le à la main', 'info', 3000);
          crToggleManual();
          return;
        }
        if (typeof CurrentRoutine !== 'undefined') {
          const _cat = CurrentRoutine.inferCategory(data.name, data.category);
          CurrentRoutine.addManual(data.brand || '', data.name || '', _cat, thumb);
        }
        showToast(`✓ ${ProductName.display(data.brand, data.name)} ajouté`, 'success', 2500);
        _refreshCrList();
      } catch (err) {
        if (msg) msg.innerHTML = '';
        showToast('Identification impossible — ajoute-le à la main', 'error');
        crToggleManual();
      }
    };
    reader.readAsDataURL(file);
  }

  function _renderCrList() {
    const l = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.list() : [];
    if (!l.length) {
      return '<p class="cr-empty">Aucun produit pour l\'instant — tu peux aussi partir de zéro et passer cette étape.</p>';
    }
    return l.map(e => `
      <div class="cr-item${e.loved ? ' loved' : ''}">
        <div class="cr-item-main">
          <span class="cr-item-cat">${CurrentRoutine.catLabel(e.category)}</span>
          <span class="cr-item-name">${ProductName.display(e.brand, e.name)}</span>
        </div>
        <button type="button" class="cr-love-btn${e.loved ? ' on' : ''}" title="J'adore, à garder"
                onclick="Questionnaire.crToggleLove('${e._key}')">${e.loved ? '❤️' : '🤍'}</button>
        <button type="button" class="cr-remove-btn" title="Retirer"
                onclick="Questionnaire.crRemove('${e._key}')">×</button>
      </div>`).join('');
  }

  function crSearch(query) {
    const box = document.getElementById('crSearchResults');
    if (!box) return;
    const res = (typeof CurrentRoutine !== 'undefined') ? CurrentRoutine.searchCatalog(query) : [];
    if (!query || query.trim().length < 2) { box.innerHTML = ''; return; }
    if (!res.length) {
      box.innerHTML = '<div class="cr-noresult">Aucun résultat — ajoute-le à la main ci-dessous 👇</div>';
      return;
    }
    box.innerHTML = res.map(p => `
      <div class="cr-result" onclick="Questionnaire.crAdd('${p.id}')">
        <span class="cr-result-brand">${p.brand || ''}</span>
        <span class="cr-result-name">${ProductName.withoutBrand(p.brand, p.name)}</span>
        <span class="cr-result-add">+ Ajouter</span>
      </div>`).join('');
  }

  function crAdd(id) {
    CurrentRoutine.addFromCatalog(id);
    const input = document.getElementById('crSearchInput');
    if (input) input.value = '';
    const box = document.getElementById('crSearchResults');
    if (box) box.innerHTML = '';
    _refreshCrList();
  }

  function crToggleManual() {
    const zone = document.getElementById('crManualZone');
    if (!zone) return;
    if (zone.dataset.open === '1') { zone.dataset.open = '0'; zone.innerHTML = ''; return; }
    zone.dataset.open = '1';
    const opts = CurrentRoutine.CATEGORIES.map(c => `<option value="${c.value}">${c.label}</option>`).join('');
    zone.innerHTML = `
      <div class="cr-manual-form">
        <input type="text" id="crManualBrand" class="cr-manual-input" placeholder="Marque (ex : CeraVe)">
        <input type="text" id="crManualName"  class="cr-manual-input" placeholder="Nom du produit *">
        <select id="crManualCat" class="cr-manual-input">${opts}</select>
        <button type="button" class="cr-manual-add" onclick="Questionnaire.crAddManual()">Ajouter à ma routine</button>
      </div>`;
  }

  function crAddManual() {
    const brand = document.getElementById('crManualBrand')?.value;
    const name  = document.getElementById('crManualName')?.value;
    const cat   = document.getElementById('crManualCat')?.value;
    if (!name || !name.trim()) { showToast('Indique au moins le nom du produit', 'warning'); return; }
    CurrentRoutine.addManual(brand, name, cat);
    const zone = document.getElementById('crManualZone');
    if (zone) { zone.dataset.open = '0'; zone.innerHTML = ''; }
    showToast('Produit ajouté à ta routine ✦', 'success', 1800);
    _refreshCrList();
  }

  function crToggleLove(key) { CurrentRoutine.toggleLove(key); _refreshCrList(); }
  function crRemove(key)     { CurrentRoutine.remove(key);     _refreshCrList(); }

  function _refreshCrList() {
    const el = document.getElementById('crList');
    if (el) el.innerHTML = _renderCrList();
  }

  function _renderChoices(q) {
    const answers = AppState.questionnaire.answers;
    const sel     = answers[q.key];
    const selArr  = Array.isArray(sel) ? sel : (sel ? [sel] : []);

    return q.options.map(opt => {
      const checked = selArr.includes(opt.value);
      return `<div class="q-option-premium${checked ? ' selected' : ''}"
                   data-value="${opt.value}"
                   onclick="Questionnaire.selectOption('${q.key}','${opt.value}','${q.type}',${q.max || 1})">
        <span class="q-option-emoji gu2-q-ico">${typeof Gu2Icons !== 'undefined' ? Gu2Icons.option(opt.value) : (opt.emoji || '')}</span>
        <div class="q-option-body">
          <div class="q-option-label">${opt.label}</div>
          ${opt.desc ? `<div class="q-option-desc">${opt.desc}</div>` : ''}
        </div>
        <div class="q-option-check">✓</div>
      </div>`;
    }).join('');
  }

  function _renderSlider(q) {
    const answers = AppState.questionnaire.answers;
    const val     = answers[q.key] !== undefined ? answers[q.key] : 5;
    const label   = _sliderLabel(val, q);
    const bgStyle = `background: linear-gradient(to right, var(--nude) 0%, var(--nude) ${val*10}%, var(--sand) ${val*10}%, var(--sand) 100%)`;

    return `<div class="q-slider-wrap">
      <div class="q-slider-value-display" id="sliderVal">${val}</div>
      <div class="q-slider-value-label"  id="sliderLbl">${label}</div>
      <input type="range" class="q-slider" id="qSlider"
             min="${q.min}" max="${q.maxVal}" step="1" value="${val}"
             style="${bgStyle}"
             oninput="Questionnaire.onSlider('${q.key}', this.value)">
      <div class="q-slider-extremes">
        <span>${q.labels[0]}</span>
        <span>${q.labels[1]}</span>
      </div>
    </div>`;
  }

  function _sliderLabel(val, q) {
    val = parseInt(val);
    if (q.key === 'oiliness') {
      if (val <= 2) return 'Peau très mate';
      if (val <= 4) return 'Légères brillances';
      if (val <= 6) return 'Brillances modérées';
      if (val <= 8) return 'Peau grasse';
      return 'Très grasse, brille toute la journée';
    }
    if (q.key === 'sensitivity') {
      if (val <= 2) return 'Peau solide, réagit rarement';
      if (val <= 4) return 'Quelques réactions occasionnelles';
      if (val <= 6) return 'Assez réactive';
      if (val <= 8) return 'Peau sensible, réagit souvent';
      return 'Hyper-sensible, réagit à presque tout';
    }
    if (q.key === 'firmness') {
      if (val <= 2) return 'Peau très ferme et tonique';
      if (val <= 4) return 'Légère perte de tonus';
      if (val <= 6) return 'Tonus modérément diminué';
      if (val <= 8) return 'Peau relâchée';
      return 'Peau très relâchée';
    }
    return '';
  }

  function _renderFaceMap(q) {
    const answers  = AppState.questionnaire.answers;
    const photo    = AppState.face?.skinAnalysis;
    const selected = answers[q.key] || [];

    // Zones problématiques détectées par la photo (score > 60 = rouge)
    const photoHot = {};
    if (photo?.zones) {
      for (const [zone, data] of Object.entries(photo.zones)) {
        if ((data.redness || 0) > 45 || (data.pores || 0) > 55) photoHot[zone] = true;
      }
    }

    const zone = (id, d) => {
      const isSel      = selected.includes(id);
      const isFromPhoto = photoHot[id];
      let cls = 'face-zone';
      if (isSel)        cls += ' selected';
      if (isFromPhoto)  cls += ' from-photo';
      return `<path class="${cls}" d="${d}" data-zone="${id}"
                    onclick="Questionnaire.toggleZone('${id}')" />`;
    };

    const chips = selected.length
      ? selected.map(z => `<span class="q-face-chip">${_zoneLabel(z)}</span>`).join('')
      : '<span style="font-size:0.8rem;color:var(--muted);">Touche les zones concernées</span>';

    return `<div class="q-face-map-wrap">
      <svg class="q-face-map-svg" viewBox="0 0 200 260" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Front -->
        ${zone('forehead', 'M 60 30 Q 100 5 140 30 L 145 75 Q 100 65 55 75 Z')}
        <!-- Nez -->
        ${zone('nose', 'M 85 100 L 90 145 Q 100 155 110 145 L 115 100 Q 100 90 85 100 Z')}
        <!-- Joue gauche -->
        ${zone('leftCheek', 'M 30 105 Q 55 95 80 110 L 78 160 Q 55 168 35 155 Z')}
        <!-- Joue droite -->
        ${zone('rightCheek', 'M 170 105 Q 145 95 120 110 L 122 160 Q 145 168 165 155 Z')}
        <!-- Menton -->
        ${zone('chin', 'M 75 175 Q 100 192 125 175 L 128 210 Q 100 225 72 210 Z')}
        <!-- Contour yeux (gauche) -->
        ${zone('leftEye', 'M 48 88 Q 68 80 88 88 Q 68 100 48 88 Z')}
        <!-- Contour yeux (droite) -->
        ${zone('rightEye', 'M 152 88 Q 132 80 112 88 Q 132 100 152 88 Z')}
        <!-- Séparateur front/yeux -->
        <line x1="55" y1="80" x2="145" y2="80" stroke="rgba(201,169,138,0.2)" stroke-width="1"/>
      </svg>
      <div class="q-face-map-chips" id="faceChips">${chips}</div>
    </div>`;
  }

  function _zoneLabel(z) {
    return { forehead: 'Front', nose: 'Nez', leftCheek: 'Joue gauche',
             rightCheek: 'Joue droite', chin: 'Menton',
             leftEye: 'Contour œil G', rightEye: 'Contour œil D' }[z] || z;
  }

  function _renderPhotoStep(q) {
    const photo = AppState.face?.skinAnalysis;
    if (photo) {
      // Photo déjà faite — afficher résumé
      return _renderPhotoMiniResult(photo);
    }
    const existingPhoto = AppState.face?.photo;
    if (existingPhoto) {
      // Photo capturée mais pas encore analysée
      return `<div class="q-photo-step">
        <img src="${existingPhoto}" class="q-photo-step-preview" alt="Ta photo">
        <div class="q-photo-analyzing">
          <div class="q-photo-scan-ring"></div>
          <p style="font-size:0.85rem;color:var(--muted);">Analyse en cours…</p>
        </div>
      </div>`;
    }

    // Dans le navigateur intégré d'Instagram, la caméra live est bloquée :
    // on met l'upload en avant (qui, lui, fonctionne parfaitement).
    const inApp = (typeof InAppBrowser !== 'undefined' && InAppBrowser.isInApp());
    // App native (Capacitor WKWebView) : getUserMedia (caméra live) y est bloqué par iOS.
    // → « Prendre une photo » passe par l'input fichier NATIF (capture), qui ouvre la caméra de façon fiable.
    const nativeApp = !!(window.Capacitor && (typeof window.Capacitor.isNativePlatform === 'function'
      ? window.Capacitor.isNativePlatform()
      : (window.Capacitor.platform && window.Capacitor.platform !== 'web')));
    const isMobileUA = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '')
      || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));   // iPad récent se fait passer pour Mac
    const camBlocked = inApp || nativeApp || isMobileUA;   // app/mobile : caméra web peu fiable → sélecteur natif

    const uploadBtn = `
      <label class="btn btn-outline" style="cursor:pointer;text-align:center;">
        📂 Choisir une photo
        <input type="file" accept="image/*" style="display:none"
               onchange="Questionnaire.uploadPhoto(this)">
      </label>`;
    let cameraBtn;
    if (nativeApp) {
      // App native (Capacitor) : vrai bouton → takePhoto() ouvre le plugin caméra NATIF.
      // (Un <input type=file capture> plante la WKWebView iOS → c'était la cause du « ça saute ».)
      cameraBtn = `<button class="btn btn-dark" onclick="Questionnaire.takePhoto()">📸 Prendre une photo</button>`;
    } else if (inApp || isMobileUA) {
      // Navigateur mobile (Safari/Chrome) ou in-app : input fichier natif avec capture caméra.
      cameraBtn = `<label class="btn btn-dark" style="cursor:pointer;text-align:center;">
           📸 Prendre une photo
           <input type="file" accept="image/*" capture="user" style="display:none"
                  onchange="Questionnaire.uploadPhoto(this)">
         </label>`;
    } else {
      // Desktop : écran caméra live (getUserMedia).
      cameraBtn = `<button class="btn btn-dark" onclick="Questionnaire.takePhoto()">📸 Prendre une photo</button>`;
    }

    return `<div class="q-photo-step">
      <p style="font-size:0.9rem;color:var(--muted);margin-bottom:20px;">
        En 5 secondes, l'IA analyse ta peau et pré-remplit les questions suivantes.
      </p>
      <p class="q-photo-tip" style="font-size:0.8rem;color:var(--muted);background:rgba(0,0,0,0.03);border-radius:10px;padding:8px 12px;margin-bottom:18px;line-height:1.4;">
        📸 Pour une analyse précise : photo <strong>bien nette</strong> et <strong>bien éclairée</strong> (lumière du jour), visage de face, <strong>sans lunettes</strong> ni cheveux sur le visage.
      </p>
      <div class="q-photo-buttons">
        ${cameraBtn + uploadBtn}
      </div>
      ${inApp && !nativeApp ? `<p class="q-inapp-note">📷 Pour prendre une photo en direct, ouvre Glow Up dans Safari ou Chrome — l'upload fonctionne ici sans souci ✦</p>` : ''}
      <button class="q-textarea-skip" onclick="Questionnaire.skipPhoto()">
        Passer cette étape →
      </button>
    </div>`;
  }

  let _skinDiagView = false;   // false = analyse compacte · true = diagnostic détaillé

  function _renderPhotoMiniResult(photo) {
    return _skinDiagView ? _renderSkinDiagnostic(photo) : _renderSkinMain(photo);
  }

  // 5 caractéristiques MAX, personnalisées (les plus marquantes pour CE visage)
  function _buildCharacteristics(photo) {
    const z = photo.zones || {};
    const lvl = s => s >= 0.6 ? 'Marqué' : s >= 0.33 ? 'Modéré' : 'Léger';
    const stLabel = { normale: 'Normale', grasse: 'Grasse', seche: 'Sèche', mixte: 'Mixte', sensible: 'Sensible' };
    const list = [];
    // Type de peau : toujours en tête
    if (photo.skinType?.type) list.push({ emoji: '🧴', label: 'Type de peau', value: stLabel[photo.skinType.type] || photo.skinType.type, score: 2, fixed: true });
    const push = (emoji, label, score) => list.push({ emoji, label, value: lvl(score), score });
    const deshy = Math.min(1, (photo.skinType?.type === 'seche' ? 0.65 : 0.15) + (z.glow != null ? (1 - z.glow) * 0.35 : 0));
    push('💧', 'Déshydratation', deshy);
    const red = z.redness != null ? z.redness : (photo.rougeurs?.niveau === 'prononcées' ? 0.8 : photo.rougeurs?.niveau === 'légères' ? 0.4 : 0.1);
    push('🌿', 'Rougeurs', red);
    const pores = z.pores != null ? z.pores : (photo.skinType?.type === 'grasse' ? 0.7 : photo.skinType?.type === 'mixte' ? 0.5 : 0.25);
    push('🔬', 'Pores visibles', pores);
    const dull = z.glow != null ? (1 - z.glow) : (photo.eclat === 'très_terne' ? 0.9 : photo.eclat === 'terne' ? 0.65 : 0.3);
    push('✨', 'Éclat à booster', dull);
    const cernes = photo.cernes?.detected ? (photo.cernes.intensite === 'marqués' ? 0.8 : 0.5) : 0.1;
    push('🌙', 'Cernes', cernes);
    const taches = photo.taches === 'nombreuses' ? 0.9 : photo.taches === 'visibles' ? 0.6 : photo.taches === 'légères' ? 0.35 : 0.1;
    push('☀️', 'Taches', taches);
    const texture = photo.texture === 'irrégulière' ? 0.7 : photo.texture === 'légèrement_irrégulière' ? 0.4 : 0.15;
    push('🫧', 'Grain de peau', texture);
    // Ridules de déshydratation : combinaison déshydratation + texture irrégulière.
    // Signe ciblé par l'acide hyaluronique (repulpe, lisse les ridules de déshydratation).
    const ridules = Math.min(1, deshy * 0.55 + texture * 0.45);
    push('〰️', 'Ridules de déshydratation', ridules);
    const sebum = photo.skinType?.type === 'grasse' ? 0.75 : photo.skinType?.type === 'mixte' ? 0.45 : 0.2;
    push('💫', 'Brillance / sébum', sebum);
    // Type de peau en 1er, puis les 4 plus marquantes → 5 max, personnalisées
    const fixed = list.filter(x => x.fixed);
    const rest  = list.filter(x => !x.fixed).sort((a, b) => b.score - a.score);
    return [...fixed, ...rest].slice(0, 5);
  }

  // ── Vue 1 : analyse compacte (photo réduite + 5 caractéristiques + 3 priorités + valorisation) ──
  function _renderSkinMain(photo) {
    const photoSrc = AppState.face?.photo;
    const overlayDiv = photoSrc ? `<div id="q-face-overlay-target"></div>` : `<div style="font-size:2.2rem;margin-bottom:6px;">📸</div>`;

    const chars = _buildCharacteristics(photo);
    const charsHtml = `<div class="ap-chars">${chars.map(c => `
      <div class="ap-char">
        <span class="ap-char-emoji">${c.emoji}</span>
        <span class="ap-char-label">${c.label}</span>
        <span class="ap-char-value">${c.value}</span>
      </div>`).join('')}</div>`;

    const priorities = (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.buildPriorities)
      ? SkinAnalysis.buildPriorities(photo, AppState.questionnaire?.answers || {}).slice(0, 3) : [];
    const prioritiesHtml = priorities.length ? `
      <section class="ap-section ap-section--tight">
        <h2 class="ap-section-title">Tes ${priorities.length} priorités</h2>
        <div class="ap-priority-cards">
          ${priorities.map(p => `
            <div class="ap-priority-card">
              <span class="ap-priority-emoji">${p.emoji}</span>
              <div class="ap-priority-text"><span class="ap-priority-label">${p.label}</span></div>
            </div>`).join('')}
        </div>
      </section>` : '';

    const portrait = (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.buildBeautyPortrait)
      ? SkinAnalysis.buildBeautyPortrait(photo, AppState.questionnaire?.answers || {}).slice(0, 3) : [];
    const portraitHtml = portrait.length ? `
      <section class="ap-section ap-strengths ap-section--tight">
        <h2 class="ap-section-title">✨ Ce qui te met en valeur</h2>
        <ul class="ap-strengths-list">${portrait.map(l => `<li>🤍 ${l}</li>`).join('')}</ul>
      </section>` : '';

    return `<div class="q-photo-step analysis-premium ap-compact">
      <div class="ap-photo ap-photo--sm">${overlayDiv}</div>
      ${charsHtml}
      ${prioritiesHtml}
      ${portraitHtml}
      <div class="ap-actions">
        <button class="btn-orange-cta ap-continue" onclick="Questionnaire.showSkinDiagnostic()">Voir mon diagnostic de peau →</button>
        <button class="ap-continue-sub" onclick="Questionnaire.next()">Continuer vers ma routine →</button>
      </div>
      ${_MED_NOTE}
    </div>`;
  }

  // Mention « pas un avis médical » (règle 1.4.1 d'Apple) — affichée sous chaque résultat d'analyse
  const _MED_NOTE = `<p class="diag-disclaimer"><strong>Indicateurs cosmétiques, à titre informatif.</strong> Glow Up n'est pas un dispositif médical : il ne pose aucun diagnostic et ne remplace pas l'avis d'un médecin ou d'un dermatologue. Si une marque, un grain de beauté ou une irritation te préoccupe ou change, parles-en à un professionnel de santé.</p>`;

  // ── Vue 2 : diagnostic de peau détaillé ──
  function _renderSkinDiagnostic(photo) {
    const INSIGHT_EMOJI = { redness: '🌿', sebum: '✨', taches: '☀️', terne: '💫', texture: '🫧', cernes: '🌙', positive: '🌸' };
    const insights = (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.getTopInsights) ? SkinAnalysis.getTopInsights(photo) : [];
    const insightsHtml = insights.length
      ? insights.map(({ key, pillLabel, sentence, advice, rank }) => {
          const emoji = INSIGHT_EMOJI[key] || '◆';
          return `<div class="q-insight-item${rank === 0 ? ' q-insight-primary' : ''}" data-insight-key="${key}">
            <span class="q-insight-emoji">${emoji}</span>
            <div class="q-insight-body">
              <div class="q-insight-name">${pillLabel || key}</div>
              <div class="q-insight-sentence">${sentence || ''}</div>
              <div class="q-insight-advice">${advice || ''}</div>
            </div></div>`;
        }).join('') + `<div class="q-insight-synthese" style="display:none"></div>`
      : `<p class="ap-section-sub">Diagnostic en cours…</p>`;

    return `<div class="q-photo-step analysis-premium">
      <div class="ap-header ap-header--diag">
        <button class="ap-back" onclick="Questionnaire.hideSkinDiagnostic()">← Retour</button>
        <h2 class="ap-section-title">✦ Ton diagnostic de peau détaillé</h2>
      </div>
      <section class="ap-section q-insights">${insightsHtml}</section>
      <div class="ap-actions">
        <button class="btn-orange-cta ap-continue" onclick="Questionnaire.next()">Continuer vers ma routine →</button>
        <button class="ap-continue-sub" onclick="Questionnaire.retakePhoto()">Refaire l'analyse photo</button>
      </div>
      ${_MED_NOTE}
    </div>`;
  }

  function showSkinDiagnostic() { _skinDiagView = true; _showPhotoResult(); }
  function hideSkinDiagnostic() { _skinDiagView = false; _showPhotoResult(); }

  function _renderTextarea(q) {
    const val = AppState.questionnaire.answers[q.key] || '';
    return `<div>
      <textarea class="q-textarea" id="qTextarea" placeholder="${q.placeholder || ''}"
                oninput="Questionnaire.onTextarea('${q.key}', this.value)"
                rows="4">${val}</textarea>
      <span class="q-textarea-skip" onclick="Questionnaire.next()">Passer →</span>
    </div>`;
  }

  // ─── Interactions ─────────────────────────────────────────────

  // La réponse « As-tu des cernes ? » tient « Cernes » à jour dans les préoccupations (même règle que dans Mon profil) : le reste du parcours et la routine s'y fient.
  function _syncCernes(a, level) {
    const has = (a.complexes || []).indexOf('cernes') >= 0;
    if (level === 'aucune') {
      a.complexes = (a.complexes || []).filter(x => x !== 'cernes');
      if (Array.isArray(a.concerns)) a.concerns = a.concerns.filter(x => x !== 'cernes');
      delete a.eyeConcern;
    } else if (!has) {
      a.complexes = (a.complexes || []).concat('cernes');
      if (Array.isArray(a.concerns) && a.concerns.indexOf('cernes') < 0) a.concerns = a.concerns.concat('cernes');
    }
  }

  function selectOption(key, value, type, max) {
    if (!AppState.questionnaire) AppState.questionnaire = { answers: {}, completed: false, currentQ: 0, photoPreFill: {} };
    const answers = AppState.questionnaire.answers;
    const maxInt  = parseInt(max, 10) || 99;
    console.log('[Q selectOption]', key, value, 'type:', type, 'max reçu:', max, '→ maxInt:', maxInt, '| déjà sélectionné:', answers[key]);

    if (type === 'single') {
      document.querySelectorAll('.q-option-premium').forEach(el => el.classList.remove('selected'));
      document.querySelector(`[data-value="${value}"]`)?.classList.add('selected');
      answers[key] = value;
      if (key === 'cernesLevel') _syncCernes(answers, value);
      _updateNextBtn();
      // Auto-avance sur mobile après 220ms
      setTimeout(() => { if (!_isLastQuestion()) next(); }, 220);

    } else {
      const el      = document.querySelector(`[data-value="${value}"]`);
      const current = Array.isArray(answers[key]) ? [...answers[key]] : [];
      if (el?.classList.contains('selected')) {
        el.classList.remove('selected');
        answers[key] = current.filter(v => v !== value);
      } else {
        if (current.length >= maxInt) {
          showToast(`Maximum ${maxInt} réponse${maxInt > 1 ? 's' : ''}`, 'warning'); return;
        }
        el?.classList.add('selected');
        answers[key] = [...current, value];
      }
      _updateNextBtn();
    }
  }

  function onSlider(key, value) {
    const val  = parseInt(value);
    const q    = QUESTIONS[currentIndex];
    AppState.questionnaire.answers[key] = val;

    const display = document.getElementById('sliderVal');
    const lbl     = document.getElementById('sliderLbl');
    if (display) display.textContent = val;
    if (lbl)     lbl.textContent     = _sliderLabel(val, q);

    // Update gradient
    const slider = document.getElementById('qSlider');
    if (slider) {
      slider.style.background = `linear-gradient(to right, var(--nude) 0%, var(--nude) ${val*10}%, var(--sand) ${val*10}%, var(--sand) 100%)`;
    }
    _updateNextBtn();
  }

  function toggleZone(zoneId) {
    const answers = AppState.questionnaire.answers;
    const zones   = answers.problemZones || [];
    const idx     = zones.indexOf(zoneId);

    if (idx >= 0) {
      answers.problemZones = zones.filter(z => z !== zoneId);
      document.querySelector(`[data-zone="${zoneId}"]`)?.classList.remove('selected');
    } else {
      answers.problemZones = [...zones, zoneId];
      document.querySelector(`[data-zone="${zoneId}"]`)?.classList.add('selected');
    }

    const chips = answers.problemZones.length
      ? answers.problemZones.map(z => `<span class="q-face-chip">${_zoneLabel(z)}</span>`).join('')
      : '<span style="font-size:0.8rem;color:var(--muted);">Touche les zones concernées</span>';
    const el = document.getElementById('faceChips');
    if (el) el.innerHTML = chips;
    _updateNextBtn();
  }

  function onTextarea(key, value) {
    AppState.questionnaire.answers[key] = value;
  }

  // ─── Photo step ───────────────────────────────────────────────

  async function takePhoto() {
    // App native (Capacitor) : la caméra web (getUserMedia) est bloquée dans la
    // WKWebView iOS → on utilise le plugin caméra NATIF (menu : photo ou galerie).
    const C = window.Capacitor;
    const isNative = !!(C && (typeof C.isNativePlatform === 'function'
      ? C.isNativePlatform() : (C.platform && C.platform !== 'web')));

    if (isNative) {
      // On tente d'obtenir le plugin Camera par TOUTES les méthodes possibles,
      // car selon la version du pont natif injecté, l'API diffère.
      let Camera = null;
      try {
        if (typeof C.registerPlugin === 'function')      Camera = C.registerPlugin('Camera');
        else if (C.Plugins && C.Plugins.Camera)          Camera = C.Plugins.Camera;
      } catch (e) { /* ignore, on diagnostique plus bas */ }

      if (Camera && typeof Camera.getPhoto === 'function') {
        try {
          const photo = await Camera.getPhoto({
            quality: 80, allowEditing: false, resultType: 'dataUrl',
            source: 'PROMPT', direction: 'FRONT', saveToGallery: false,
            promptLabelHeader: 'Analyse ta peau',
            promptLabelPicture: 'Prendre une photo',
            promptLabelPhoto:   'Choisir dans la galerie',
            promptLabelCancel:  'Annuler'
          });
          const dataUrl = photo && (photo.dataUrl ||
            (photo.base64String ? 'data:image/jpeg;base64,' + photo.base64String : null));
          if (dataUrl) { await _processPhoto(dataUrl); return; }
        } catch (e) {
          // annulation volontaire ? on ne dérange pas. Vraie erreur → on l'affiche.
          const msg = (e && (e.message || e.errorMessage)) ? (e.message || e.errorMessage) : String(e);
          if (!/cancel|annul/i.test(msg)) {
            try { alert('Caméra — erreur :\n' + msg); } catch (_) {}
          }
        }
        return;   // en app : NE JAMAIS basculer sur l'écran caméra web (il plante)
      }

      // Plugin introuvable → diagnostic visible (Candice m'envoie la capture).
      const diag = {
        Capacitor: typeof C,
        isNativePlatform: (C && typeof C.isNativePlatform === 'function') ? C.isNativePlatform() : 'absent',
        getPlatform: (C && typeof C.getPlatform === 'function') ? C.getPlatform() : (C && C.platform) || 'absent',
        registerPlugin: C ? typeof C.registerPlugin : 'absent',
        Plugins: C ? typeof C.Plugins : 'absent',
        'Plugins.Camera': (C && C.Plugins) ? typeof C.Plugins.Camera : 'absent'
      };
      try { alert('DIAG caméra (envoie cette capture à Claude) :\n' + JSON.stringify(diag, null, 2)); } catch (_) {}
      return;
    }
    // Navigateur classique : écran de capture live (getUserMedia)
    sessionStorage.removeItem('glow_retake');   // ce parcours-ci reprend le questionnaire, pas « Refaire mon analyse de peau »
    sessionStorage.setItem('glow_resume_questionnaire', '1');
    showScreen('capture');
  }

  function retakePhoto() {
    _skinDiagView = false;   // revenir à la vue analyse pour la prochaine photo
    // Efface l'analyse existante et relance la capture
    if (AppState.face) {
      AppState.face.photo        = null;
      AppState.face.skinAnalysis = null;
    }
    AppState.questionnaire.photoPreFill = {};
    takePhoto();
  }

  // Traitement commun d'une photo (dataURL) : analyse + navigation.
  // Utilisé par l'upload fichier ET par la caméra native (Capacitor).
  async function _processPhoto(dataUrl) {
    _skinDiagView = false;   // nouvelle photo → vue analyse
    AppState.face = AppState.face || {};
    AppState.face.photo        = dataUrl;
    AppState.face.skinAnalysis = null;
    AppState.face.landmarks    = null;   // nouvelle photo → le visage est repéré à nouveau (sinon l'ancien repérage serait réutilisé)

    _showPhotoAnalyzing();
    try {
      if (typeof SkinAnalysis !== 'undefined') {
        const result = await SkinAnalysis.analyzeFromPhoto(dataUrl);
        if (result) {
          AppState.face.skinAnalysis = result;
          // Le score entre dans l'historique (Skin Journey)
          try { if (typeof SkinJourney !== 'undefined') SkinJourney.captureAnalysis({ silent: true, hasMakeup: !!AppState.face.hasMakeup }); } catch (e) { /* l'historique est un confort */ }
        }
      }
    } catch {}

    // ── Filet de sécurité : analyse impossible → ne JAMAIS bloquer ──
    if (!AppState.face.skinAnalysis) {
      if (typeof showToast === 'function') {
        showToast("L'analyse auto n'est pas dispo sur ce navigateur — continue, on personnalise avec tes réponses ✦", 'info', 5500);
      }
      if (mode === 'makeup') {
        const nxt = _mkNextActive(makeupIndex);
        if (nxt >= 0) { makeupIndex = nxt; _renderMakeupLegacy(); }
        else { showScreen('makeup'); }
      } else {
        const nxt = _nextActive(currentIndex);
        if (nxt >= 0) _slideTo(nxt, 'forward'); else submit();
      }
      return;
    }

    if (mode === 'makeup') {
      const an = AppState.face.skinAnalysis;
      AppState.makeupQuiz = AppState.makeupQuiz || {};
      AppState.makeupQuiz.mkCarnation = CARN_PHOTO_MAP[an?.carnation?.type] || AppState.makeupQuiz.mkCarnation || null;
      AppState.makeupQuiz.mkUndertone = an?.undertone?.type || AppState.makeupQuiz.mkUndertone || null;
      makeupIndex = 0; // rester sur l'étape photo pour afficher l'analyse
    } else {
      _prefillFromPhoto();
    }

    _showPhotoResult();
  }

  function uploadPhoto(input) {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => { _processPhoto(e.target.result); };
    reader.readAsDataURL(file);
  }

  function skipPhoto() {
    _slideTo(_nextActive(currentIndex), 'forward');
  }

  function resumeFromPhoto() {
    // Appelé depuis app.js quand la photo est capturée et l'analyse terminée
    // Filet de sécurité : si l'analyse a échoué, ne pas rester bloqué sur le spinner
    if (!AppState.face?.skinAnalysis) {
      if (typeof showToast === 'function') {
        showToast("L'analyse auto n'est pas dispo sur ce navigateur — continue, on personnalise avec tes réponses ✦", 'info', 5500);
      }
      const nxt = _nextActive(currentIndex >= 0 ? currentIndex : 0);
      if (nxt >= 0) { _slideTo(nxt, 'forward'); } else { submit(); }
      return;
    }
    _prefillFromPhoto();
    _showPhotoResult();
  }

  function continueFromAnalysis() {
    sessionStorage.removeItem('glow_from_questionnaire');
    _prefillFromPhoto();
    const photoIdx = QUESTIONS.findIndex(q => q.type === 'photo-step');
    const startIdx = photoIdx >= 0 ? photoIdx : 0;
    currentIndex = _nextActive(startIdx);
    if (currentIndex < 0) currentIndex = startIdx;
    AppState.questionnaire.currentQ = currentIndex;
    showScreen('questionnaire');
  }

  function _showPhotoAnalyzing() {
    const wrap = document.getElementById('qOptionsWrap');
    if (!wrap) return;
    wrap.innerHTML = `<div class="q-photo-analyzing">
      <div class="q-photo-scan-ring"></div>
      <p style="font-size:0.85rem;color:var(--muted);">Analyse de ta peau…</p>
    </div>`;
  }

  function _showPhotoResult() {
    showScreen('questionnaire');
    render();
    const overlayTarget = document.getElementById('q-face-overlay-target');
    if (overlayTarget && typeof SkinAnalysis !== 'undefined') {
      SkinAnalysis.renderFaceOverlay(
        overlayTarget,
        AppState.face?.photo,
        AppState.face?.landmarks,
        AppState.face?.skinAnalysis
      );
    }
    // Enrichissement IA async — une seule fois par analyse (pas à chaque bascule de vue)
    if (!AppState.face?.skinAnalysis?._enrichTried) {
      if (AppState.face?.skinAnalysis) AppState.face.skinAnalysis._enrichTried = true;
      _enrichWithAI();
    }
  }

  // ─── IA enrichissement — génère des insights personnalisés via Haiku ──

  function _canUseSkinAI() {
    const plan = AppState.user?.plan;
    if (plan === 'glow' || plan === 'glowplus') return true;
    // Si déjà enrichi dans cette session → ne rappelle pas
    if (AppState.face?.skinAnalysis?.aiInsights) return false;
    // Free : une seule fois à vie
    if (localStorage.getItem('glow_skin_ai_used')) return false;
    return true;
  }

  function _markSkinAIUsed() {
    const plan = AppState.user?.plan;
    if (plan === 'glow' || plan === 'glowplus') return;
    localStorage.setItem('glow_skin_ai_used', '1');
  }

  async function _enrichWithAI() {
    const result = AppState.face?.skinAnalysis;
    if (!result) return;
    if (!_canUseSkinAI()) {
      // Si déjà en cache dans AppState (même session), réappliquer directement
      const cached = result.aiInsights;
      if (cached) {
        _swapInsightTexts(cached.insights || cached);
        if (cached.synthese) _showSynthese(cached.synthese);
      }
      return;
    }

    const insights = (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.getTopInsights)
      ? SkinAnalysis.getTopInsights(result) : [];
    if (!insights.length) return;

    // Indicateur discret pendant le chargement
    _setInsightsLoading(true);

    const analysisData = {
      score:     result.globalScore ?? 65,
      skinType:  result.skinType?.type  || 'normale',
      undertone: result.undertone?.type || 'neutral',
      carnation: result.carnation?.type || 'medium',
      cernes:    result.cernes?.detected
        ? { detected: true, type: result.cernes.type, intensity: result.cernes.intensity }
        : null,
      insights: insights.map(({ key, severity, zones, zoneKey }) => {
        const pm = result.zones?.[zoneKey] || {};
        return {
          key,
          severity,
          zonesDetail: (zones || []).map(z => ({
            zone: z.zoneKey,
            severity: Math.round(z.severity)
          })),
          primaryMetrics: {
            redness: Math.round(pm.redness ?? 0),
            pores:   Math.round(pm.pores   ?? 0),
            eclat:   Math.round(pm.eclat   ?? 0),
            taches:  Math.round(pm.taches  ?? 0),
            texture: Math.round(pm.texture ?? 0)
          }
        };
      }),
      precision: (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.buildPrecisionContext)
        ? SkinAnalysis.buildPrecisionContext(result)
        : null
    };

    try {
      const resp = await fetch(apiUrl('/api/skinInsights'), {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ analysisData })
      });
      _setInsightsLoading(false);
      if (!resp.ok) return;
      const { insights: aiInsights } = await resp.json();
      if (!Array.isArray(aiInsights) || !aiInsights.length) return;

      _swapInsightTexts(aiInsights.insights || aiInsights);
      if (aiInsights.synthese) _showSynthese(aiInsights.synthese);
      _markSkinAIUsed();
      result.aiInsights = aiInsights;

    } catch (err) {
      _setInsightsLoading(false);
      console.warn('[GlowAI] enrichissement échoué, templates conservés :', err.message);
    }
  }

  function _setInsightsLoading(on) {
    const wrap = document.querySelector('.q-insights');
    if (!wrap) return;
    if (on) wrap.classList.add('q-insights--loading');
    else    wrap.classList.remove('q-insights--loading');
  }

  function _swapInsightTexts(aiInsights) {
    aiInsights.forEach(({ key, phrase, conseil }) => {
      const item = document.querySelector(`[data-insight-key="${key}"]`);
      if (!item) return;
      const sentenceEl = item.querySelector('.q-insight-sentence');
      const adviceEl   = item.querySelector('.q-insight-advice');

      // Fondu doux pour le remplacement
      [sentenceEl, adviceEl].forEach(el => {
        if (el) { el.style.transition = 'opacity 0.35s'; el.style.opacity = '0'; }
      });
      setTimeout(() => {
        if (sentenceEl && phrase)  { sentenceEl.textContent = phrase;  sentenceEl.style.opacity = '1'; }
        if (adviceEl   && conseil) { adviceEl.textContent   = conseil; adviceEl.style.opacity   = '1'; }
      }, 380);
    });
  }

  function _showSynthese(text) {
    if (!text) return;
    const el = document.querySelector('.q-insight-synthese');
    if (!el) return;
    el.style.opacity = '0';
    el.style.display = 'block';
    el.style.transition = 'opacity 0.5s';
    setTimeout(() => {
      el.textContent = text;
      el.style.opacity = '1';
    }, 600);
  }

  // ─── Navigation ───────────────────────────────────────────────

  function next() {
    if (mode === 'makeup') {
      const q = MAKEUP_QUESTIONS[makeupIndex];

      // Quitter l'étape photo → pré-remplir carnation + undertone depuis l'analyse
      if (q.type === 'photo-step') {
        const analysis = AppState?.face?.skinAnalysis;
        if (analysis) {
          AppState.makeupQuiz = AppState.makeupQuiz || {};
          if (analysis.carnation?.type) AppState.makeupQuiz.mkCarnation = CARN_PHOTO_MAP[analysis.carnation.type] || analysis.carnation.type;
          if (analysis.undertone?.type) AppState.makeupQuiz.mkUndertone = analysis.undertone.type;
        }
        makeupIndex++;
        _renderMakeupLegacy();
        return;
      }

      const answers = AppState.makeupQuiz || {};
      if (q.required && !answers[q.key]) return;
      const nextMkIdx = _mkNextActive(makeupIndex);
      if (nextMkIdx >= 0) { makeupIndex = nextMkIdx; _renderMakeupLegacy(); }
      else { showScreen('makeup'); }
      return;
    }
    const q       = QUESTIONS[currentIndex];
    const answers = AppState.questionnaire.answers;

    // Validation
    if (q.required && q.type !== 'photo-step') {
      const answer = answers[q.key];
      const valid  = Array.isArray(answer) ? answer.length > 0 : (answer !== undefined && answer !== null && answer !== '');
      if (!valid) {
        showToast('Merci de faire une sélection', 'warning');
        return;
      }
    }

    const nextIdx = _nextActive(currentIndex);
    if (nextIdx >= 0) {
      _slideTo(nextIdx, 'forward');
    } else {
      submit();
    }
  }

  function prev() {
    if (mode === 'makeup') {
      const prevMkIdx = _mkPrevActive(makeupIndex);
      if (prevMkIdx >= 0) { makeupIndex = prevMkIdx; _renderMakeupLegacy(); }
      return;
    }
    const prevIdx = _prevActive(currentIndex);
    if (prevIdx >= 0) _slideTo(prevIdx, 'backward');
  }

  function _isLastQuestion() {
    return _nextActive(currentIndex) === -1;
  }

  function _slideTo(targetIndex, direction) {
    if (sliding) return;
    sliding = true;

    const card = document.getElementById('qCard');
    if (!card) {
      currentIndex = targetIndex;
      AppState.questionnaire.currentQ = currentIndex;
      render();
      sliding = false;
      return;
    }

    const outClass = direction === 'forward' ? 'slide-out-left'  : 'slide-out-right';
    const inClass  = direction === 'forward' ? 'slide-in-right'  : 'slide-in-left';

    card.classList.add(outClass);
    setTimeout(() => {
      currentIndex = targetIndex;
      AppState.questionnaire.currentQ = currentIndex;
      render();
      const newCard = document.getElementById('qCard');
      if (newCard) {
        newCard.classList.add(inClass);
        setTimeout(() => { newCard.classList.remove(inClass); sliding = false; }, 230);
      } else {
        sliding = false;
      }
    }, 220);
  }

  // ─── Validation bouton suivant ────────────────────────────────

  function _updateNextBtn() {
    const q   = QUESTIONS[currentIndex];
    const btn = document.getElementById('qNextBtn');
    if (!btn || !q || q.type === 'photo-step') return;

    const answers = AppState.questionnaire.answers;
    const answer  = answers[q.key];
    const valid   = !q.required
      || q.type === 'slider'     // slider toujours valide
      || q.type === 'face-map'   // face-map optionnel
      || q.type === 'textarea'   // textarea optionnel
      || (Array.isArray(answer) ? answer.length > 0 : (answer !== undefined && answer !== null && answer !== ''));

    btn.disabled      = !valid;
    btn.style.opacity = valid ? '1' : '0.5';
  }

  function _restoreAnswer(q) {
    // Les choix sont déjà restaurés dans le HTML — rien à faire pour single/multiple
    // Pour slider, la valeur est déjà injectée dans le value= de l'input
    // Pour textarea, la valeur est déjà dans le contenu
    _updateNextBtn();
  }

  // ─── Dérivations : champs déduits pour éviter les questions redondantes ─
  // objectif ← préoccupations · brillance/sensibilité ← type de peau/photo
  const _OBJ_FROM_COMPLEXE = {
    rides: 'anti-age', taches: 'uniformisation', eclat: 'eclat',
    secheresse: 'hydratation', pores: 'purification', acne: 'purification',
    rougeurs: 'apaisement', cernes: 'eclat'
  };
  function _deriveObjective(complexes) {
    for (const c of (complexes || [])) if (_OBJ_FROM_COMPLEXE[c]) return _OBJ_FROM_COMPLEXE[c];
    return 'hydratation';
  }
  function _deriveOiliness(a, photo) {
    if (_hasPhotoZones(photo)) return _oilinessFromPhoto(photo);
    return ({ grasse: 8, mixte: 6, normale: 4, seche: 2, sensible: 3 })[a.skinType] ?? 5;
  }
  function _deriveSensitivity(a, photo) {
    if (_hasPhotoZones(photo)) return _sensitivityFromPhoto(photo);
    if (a.skinType === 'sensible') return 8;
    if (Array.isArray(a.complexes) && a.complexes.includes('rougeurs')) return 7;
    return 3;
  }
  function _deriveSkincareFields() {
    const a = AppState.questionnaire.answers;
    const photo = AppState.face?.skinAnalysis;
    if (!a.objectives)              a.objectives  = _deriveObjective(a.complexes);
    if (a.oiliness == null)         a.oiliness    = _deriveOiliness(a, photo);
    if (a.sensitivity == null)      a.sensitivity = _deriveSensitivity(a, photo);
  }

  // Réintègre les bons produits de « Analyser ma routine » dans la routine générée.
  // Si l'utilisatrice n'a pas fait l'analyse → rien n'est ajouté (routine 100% nouveaux produits).
  // L'analyse de « Ma routine actuelle » ne sert qu'à la routine qui la SUIT : une analyse plus ancienne que la routine en cours ne ramène plus ses produits « à garder »
  // (sinon, à chaque nouvelle routine, les mêmes produits gardés revenaient et la routine ne changeait pas). Première routine : l'analyse compte toujours.
  function _analysisIsFresh(ra) {
    if (!ra) return false;
    const r = AppState.routine;
    if (!r || !r.ruleApplied) return true;
    let cur = NaN;
    try { cur = (typeof RoutineHistory !== 'undefined' && RoutineHistory._generatedAt) ? Date.parse(RoutineHistory._generatedAt()) : NaN; } catch (e) {}
    if (!(cur > 0)) return false;
    return Number(ra.savedAt) > cur;
  }
  function _integrateRoutineAnalysisProducts() {
    let ra = AppState.routineAnalysis;
    if (!ra) {
      try { ra = JSON.parse(localStorage.getItem('glow_routine_analysis') || 'null'); AppState.routineAnalysis = ra; } catch (e) {}
    }
    if (!ra || !ra.result || !_analysisIsFresh(ra)) return;
    if (typeof CurrentRoutine === 'undefined' || typeof RoutineVerdict === 'undefined') return;
    // Seuls les produits « Adapté » d'après le verdict de l'analyse sont gardés. On ne se fie PAS à la liste « keepProducts »
    // enregistrée (d'anciennes analyses y avaient mis des produits « Peu adapté ») : on la recalcule depuis les verdicts,
    // et on retire le marquage « gardé » des produits qui ne sont plus adaptés.
    RoutineVerdict.syncKeep(CurrentRoutine.list(), ra, () => 'ra_' + Math.random().toString(36).slice(2, 9));
  }

  // ─── Submit ───────────────────────────────────────────────────

  function submit() {
    AppState.questionnaire.completed = true;

    // Déduire les champs qu'on ne demande plus explicitement (objectif, brillance, sensibilité)
    _deriveSkincareFields();
    // Alimenter le profil partagé (réutilisé par le questionnaire maquillage)
    _syncSharedProfileFromSkincare();

    // Construire l'objet final avec données photo
    const answers = {
      ...AppState.questionnaire.answers,
      photoData: AppState.face?.skinAnalysis || null
    };

    // Compatibilité rulesEngine (ancien champ concerns → nouveau complexes)
    if (answers.complexes && !answers.concerns) {
      answers.concerns = answers.complexes;
    }
    // Compatibilité ageGroup
    if (!answers.ageGroup && answers.age) answers.ageGroup = answers.age;

    // Intégrer les bons produits de l'analyse "Ma routine actuelle" (si faite)
    _integrateRoutineAnalysisProducts();
    // Enregistrer les produits saisis manuellement (enrichissement catalogue)
    if (typeof CurrentRoutine !== 'undefined') CurrentRoutine.saveManual();

    // Nouvelle routine : l'ancienne est rangée dans « Mes routines » (avec sa date, toutes gardées), et TOUS les choix précédents sont effacés : tout change, y compris les produits enregistrés.
    try { if (typeof RoutineHistory !== 'undefined') RoutineHistory.beginNewRoutine(); } catch (e) { console.error('[Questionnaire] historique des routines :', e && e.message); }
    const { routine, log } = RulesEngine.evaluate(answers);
    AppState.routine = { ...routine, log, generatedAt: new Date().toISOString() };
    // Seed STABLE : fige les produits de CETTE routine (mêmes produits au
    // re-rendu / retour sur la page / reprise). Persisté avec la routine.
    AppState.routine.seed = Math.random().toString(36).slice(2) + Date.now().toString(36);
    ProductCatalog.getRecommended(answers);
    if (typeof RoutineSaver !== 'undefined') RoutineSaver.saveProfile();
    // Compter la génération : free (1 au total) · Premium (+1 ce mois) · Coach (illimité).
    // Free : on enregistre aussi la routine pour qu'elle reste toujours reprenable.
    // La NOUVELLE routine remplace l'ancienne dès sa génération, pour tous les comptes. Avant, seul le plan « free » l'enregistrait tout de suite : avec l'appli gratuite
    // (tout le monde « Coach »), l'ancienne routine restait enregistrée et revenait à la réouverture de l'appli, comme si « Générer une nouvelle routine » n'avait rien fait.
    if (typeof RoutineSaver !== 'undefined') RoutineSaver.save();
    try { if (typeof Campaign !== 'undefined') Campaign.event('routine_generee'); } catch (e) {}   // Google Analytics (si cookies acceptés)
    if (typeof Subscription !== 'undefined') Subscription.markRoutineGenerated();
    // Tracking GA4 : routine réellement générée = fin du tunnel (avant l'achat).
    if (window.Track && Track.ga) {
      Track.ga('routine_generee', {
        type:  AppState.routineChoice || 'skincare',
        regle: (AppState.routine && (AppState.routine.ruleName || AppState.routine.ruleApplied)) || '',
        ecran: 'results'
      });
    }
    showScreen('results');
  }

  // ─── Legacy makeup (questionnaire maquillage inchangé) ────────

  const MAKEUP_QUESTIONS = [
    {
      id: 'mq_photo', key: null, type: 'photo-step', required: false,
      question: 'Analyse ton visage pour personnaliser ta routine make-up',
      subtitle: 'Carnation, sous-ton et forme du visage détectés automatiquement'
    },
    {
      id: 'mq_carn', key: 'mkCarnation', type: 'single', required: true,
      photoKey: 'carnation',
      question: 'Ma teinte de peau naturelle est :',
      hint: 'Compare ton intérieur de poignet à la lumière naturelle.',
      options: [
        { value: 'clair',  emoji: '🌸', label: 'Claire',  desc: 'Fair, ivoire, beige pâle — je rougis facilement' },
        { value: 'medium', emoji: '🌻', label: 'Medium',  desc: 'Dorée, caramel, olive — je bronze facilement' },
        { value: 'fonce',  emoji: '🌙', label: 'Foncée',  desc: 'Chocolat, acajou, ébène — teinte profonde naturelle' }
      ]
    },
    {
      id: 'mq_tone', key: 'mkUndertone', type: 'single', required: true,
      photoKey: 'undertone',
      question: 'Mon sous-ton naturel est :',
      hint: 'Regarde tes veines à l\'intérieur du poignet : vertes/jaunes → chaud · bleues/violettes → froid · entre les deux → neutre',
      options: [
        { value: 'warm',    emoji: '☀️', label: 'Chaud',   desc: 'Teintes dorées, pêche, abricot — veines vert/jaune' },
        { value: 'cool',    emoji: '❄️', label: 'Froid',   desc: 'Teintes roses, mauves, rouges — veines bleues/violettes' },
        { value: 'neutral', emoji: '✦',  label: 'Neutre',  desc: 'L\'or et l\'argent me conviennent — veines bleu-vert' }
      ]
    },
    {
      id: 'mq1', key: 'mkSkinType', type: 'single', required: true,
      skipIfMk: (a) => !!(a._shared && a._shared.skinType),
      question: 'Ma peau au réveil est plutôt :',
      options: [
        { value: 'normale',  emoji: '◇', label: 'Normale',  desc: 'Équilibrée, sans excès' },
        { value: 'grasse',   emoji: '◎', label: 'Grasse',   desc: 'Brillances, pores visibles' },
        { value: 'seche',    emoji: '○', label: 'Sèche',    desc: 'Tiraillements, desquamations' },
        { value: 'mixte',    emoji: '⟡', label: 'Mixte',    desc: 'Zone T grasse, joues sèches' },
        { value: 'sensible', emoji: '△', label: 'Sensible', desc: 'Réactive, rougeurs possibles' }
      ]
    },
    {
      id: 'mq_concerns', key: 'mkConcerns', type: 'mk-multiple', max: 3, required: false,
      question: 'Qu\'est-ce que tu veux camoufler ou améliorer ?',
      subtitle: 'Choisis jusqu\'à 3 besoins — ta routine sera adaptée',
      options: [
        { value: 'rougeurs',      emoji: '🌸', label: 'Rougeurs',                  desc: 'Zones réactives à neutraliser' },
        { value: 'cernes',        emoji: '👁',  label: 'Cernes',                    desc: 'Regard fatigué, cercles sombres' },
        { value: 'pores',         emoji: '🔬', label: 'Pores dilatés',              desc: 'Texture à affiner, brillances' },
        { value: 'eclat',         emoji: '✨', label: 'Teint terne',                desc: 'Besoin de luminosité et bonne mine' },
        { value: 'matifiant',     emoji: '✦',  label: 'Brillances',                 desc: 'Zone T, peau grasse à matifier' },
        { value: 'imperfections', emoji: '⚬',  label: 'Imperfections',              desc: 'Boutons, cicatrices à camoufler' },
        { value: 'ridules',       emoji: '〰', label: 'Ridules',                    desc: 'Marquer moins les plis' },
        { value: 'uniformite',    emoji: '🎨', label: 'Taches / Teint irrégulier',  desc: 'Uniformiser le teint' }
      ]
    },
    {
      id: 'mq_cernes_color', key: 'mkCernesColor', type: 'single', required: false,
      skipIfMk: (a) => !a.mkConcerns?.includes('cernes') || !!(a._shared && a._shared.cernesColor),
      question: 'De quelle couleur sont tes cernes ?',
      subtitle: 'Pour te proposer le bon correcteur coloré',
      options: [
        { value: 'bleu_violet', emoji: '💜', label: 'Bleus / Violets', desc: 'Circulation sanguine visible, fatigue, peau fine' },
        { value: 'marron',      emoji: '🟤', label: 'Marrons / Bruns',  desc: 'Hyperpigmentation, soleil, hérédité' },
        { value: 'rouge_rose',  emoji: '🔴', label: 'Rouges / Rosés',   desc: 'Irritation, sensibilité, inflammation' },
        { value: 'gris',        emoji: '⚫', label: 'Gris / Ternes',    desc: 'Manque d\'éclat, fatigue chronique' }
      ]
    },
    {
      id: 'mq2', key: 'mkLook', type: 'single', required: true,
      question: 'Aujourd\'hui, je veux un maquillage :',
      options: [
        { value: 'naturel', emoji: '🌸', label: 'Naturel', desc: 'No-makeup makeup, peau nue améliorée' },
        { value: 'soigne',  emoji: '✨', label: 'Soigné',  desc: 'Everyday chic, bien fini' },
        { value: 'glam',    emoji: '💫', label: 'Glam',    desc: 'Full glam, impact maximal' }
      ]
    },
    {
      id: 'mq3', key: 'mkFocus', type: 'single', required: true,
      question: 'La zone que je veux le plus améliorer est :',
      options: [
        { value: 'yeux',   emoji: '👁', label: 'Les yeux',   desc: 'Regard, mascara, liner' },
        { value: 'levres', emoji: '💋', label: 'Les lèvres', desc: 'Couleur, volume, brillance' },
        { value: 'teint',  emoji: '🌟', label: 'Le teint',   desc: 'Peau nette et lumineuse' },
        { value: 'joues',  emoji: '🌹', label: 'Les joues',  desc: 'Bonne mine, structure' }
      ]
    },
    {
      id: 'mq4', key: 'mkTime', type: 'single', required: true,
      question: 'Le matin, j\'ai plutôt :',
      options: [
        { value: 'rapide',  emoji: '⚡', label: 'Moins de 5 min', desc: 'Routine express, l\'essentiel' },
        { value: 'moyen',   emoji: '☕', label: '5 – 10 min',     desc: 'Un peu de temps pour moi' },
        { value: 'complet', emoji: '🌅', label: 'Plus de 10 min', desc: 'Je prends le temps de me sublimer' }
      ]
    },
    {
      id: 'mq5', key: 'mkBudget', type: 'single', required: true,
      skipIfMk: (a) => !!(a._shared && a._shared.budget),
      question: 'Je préfère :',
      options: [
        { value: 'petits-prix', emoji: '🌱', label: 'Petits prix',     desc: 'Maxi effet, mini budget' },
        { value: 'bon-rapport', emoji: '🌿', label: 'Bon rapport Q/P', desc: 'Qualité accessible' },
        { value: 'premium',     emoji: '✦',  label: 'Premium',         desc: 'Je choisis les meilleurs' }
      ]
    }
  ];

  // ─── Makeup navigation helpers (skip logic pour questions conditionnelles) ──
  function _mkShouldSkip(q) {
    if (!q.skipIfMk) return false;
    return q.skipIfMk(AppState.makeupQuiz || {});
  }
  function _mkNextActive(from) {
    for (let i = from + 1; i < MAKEUP_QUESTIONS.length; i++) {
      if (!_mkShouldSkip(MAKEUP_QUESTIONS[i])) return i;
    }
    return -1;
  }
  function _mkPrevActive(from) {
    for (let i = from - 1; i >= 0; i--) {
      if (!_mkShouldSkip(MAKEUP_QUESTIONS[i])) return i;
    }
    return -1;
  }
  function _mkVisibleCount() {
    return MAKEUP_QUESTIONS.filter(q => !_mkShouldSkip(q)).length;
  }
  function _mkVisiblePosition(idx) {
    let pos = 0;
    for (let i = 0; i <= idx; i++) {
      if (!_mkShouldSkip(MAKEUP_QUESTIONS[i])) pos++;
    }
    return pos;
  }

  let makeupIndex = 0;

  function _renderMakeupLegacy() {
    const container = document.getElementById('questionnaireContent');
    if (!container) return;

    const q        = MAKEUP_QUESTIONS[makeupIndex];
    if (!q) return;

    // ── Étape photo ────────────────────────────────────────────────
    if (q.type === 'photo-step') {
      const photoHtml = _renderPhotoStep(q);
      const hasAnalysis = !!AppState?.face?.skinAnalysis;
      container.innerHTML = `
        <div class="q-progress-header">
          <span class="q-progress-counter">Analyse photo</span>
        </div>
        <div class="q-progress-bar">
          <div class="q-progress-fill" style="width:0%"></div>
        </div>
        ${photoHtml}
        <div class="q-navigation" style="margin-top:24px;">
          <div></div>
          <button class="btn btn-dark q-next" onclick="Questionnaire.next()">
            ${hasAnalysis ? 'Utiliser cette analyse →' : 'Passer cette étape →'}
          </button>
        </div>`;
      return;
    }

    const answers    = AppState.makeupQuiz || {};
    const visiblePos = _mkVisiblePosition(makeupIndex);
    const visibleCnt = _mkVisibleCount();
    const progress   = Math.round((visiblePos / visibleCnt) * 100);
    const isLast     = _mkNextActive(makeupIndex) === -1;

    // Badge "Détecté depuis ta photo" si la valeur vient de l'analyse photo
    const analysis    = AppState?.face?.skinAnalysis;
    const photoVal    = q.photoKey ? analysis?.[q.photoKey]?.type : null;
    const photoDetect = photoVal && answers[q.key] === photoVal;
    const photoConf  = photoVal ? (analysis?.[q.photoKey]?.confidence || 'medium') : null;
    const photoBadge = photoDetect
      ? photoConf === 'low'
        ? `<div class="mk-photo-badge mk-photo-badge--uncertain">📷 Résultat incertain — confirme ou modifie ci-dessous</div>`
        : `<div class="mk-photo-badge">📸 Détecté depuis ton analyse photo · tu peux modifier si besoin</div>`
      : (analysis && q.photoKey && !photoVal
          ? `<div class="mk-photo-badge mk-photo-badge--miss">📷 Non détecté par la photo — choisis ci-dessous</div>`
          : '');

    container.innerHTML = `
      <div class="q-progress-header">
        <span class="q-progress-counter">${visiblePos} / ${visibleCnt}</span>
      </div>
      <div class="q-progress-bar">
        <div class="q-progress-fill" style="width:${progress}%"></div>
      </div>
      <div class="q-card" id="qCard">
        ${photoBadge}
        <h2 class="q-question">${q.question}</h2>
        ${q.subtitle ? `<p class="mk-question-hint">${q.subtitle}</p>` : ''}
        ${q.hint     ? `<p class="mk-question-hint">${q.hint}</p>`     : ''}
        ${q.type === 'mk-multiple' ? `<p class="mk-multi-count" id="mkMultiBadge">${answers[q.key]?.length || 0}/${q.max || 3} sélectionnée${(answers[q.key]?.length || 0) > 1 ? 's' : ''}</p>` : ''}
        <div id="qOptionsWrap">${_renderMkChoices(q, answers)}</div>
      </div>
      <div class="q-navigation">
        ${_mkPrevActive(makeupIndex) >= 0
          ? '<button class="btn btn-outline q-back" onclick="Questionnaire.prev()">← Retour</button>'
          : '<div></div>'}
        <button class="btn btn-dark q-next" id="qNextBtn" onclick="Questionnaire.next()">
          ${isLast ? 'Voir ma routine ✦' : 'Continuer →'}
        </button>
      </div>`;
    _updateMkBtn(q, answers);
  }

  function _renderMkChoices(q, answers) {
    const sel     = answers[q.key];
    const selArr  = Array.isArray(sel) ? sel : (sel ? [sel] : []);
    const isMulti = q.type === 'mk-multiple';
    return q.options.map(opt => {
      const onclick = isMulti
        ? `Questionnaire.selectMkMulti('${q.key}','${opt.value}',${q.max || 99})`
        : `Questionnaire.selectMkOption('${q.key}','${opt.value}')`;
      return `
      <div class="q-option-premium${selArr.includes(opt.value) ? ' selected' : ''}"
           data-value="${opt.value}"
           onclick="${onclick}">
        <span class="q-option-emoji gu2-q-ico">${typeof Gu2Icons !== 'undefined' ? Gu2Icons.option(opt.value) : (opt.emoji || '')}</span>
        <div class="q-option-body">
          <div class="q-option-label">${opt.label}</div>
          ${opt.desc ? `<div class="q-option-desc">${opt.desc}</div>` : ''}
        </div>
        <div class="q-option-check">✓</div>
      </div>`;
    }).join('');
  }

  function selectMkOption(key, value) {
    AppState.makeupQuiz = AppState.makeupQuiz || {};
    document.querySelectorAll('.q-option-premium').forEach(el => el.classList.remove('selected'));
    document.querySelector(`[data-value="${value}"]`)?.classList.add('selected');
    AppState.makeupQuiz[key] = value;
    // Auto-activer le filtre luxe quand premium est sélectionné
    if (key === 'mkBudget') {
      AppState.makeupQuiz.mkLuxe = value === 'premium';
    }
    const q = MAKEUP_QUESTIONS[makeupIndex];
    _updateMkBtn(q, AppState.makeupQuiz);
    setTimeout(() => {
      const nextMkIdx = _mkNextActive(makeupIndex);
      if (nextMkIdx >= 0) { makeupIndex = nextMkIdx; _renderMakeupLegacy(); }
      else { showScreen('makeup'); }
    }, 220);
  }

  function selectMkMulti(key, value, max) {
    AppState.makeupQuiz = AppState.makeupQuiz || {};
    const current = Array.isArray(AppState.makeupQuiz[key]) ? [...AppState.makeupQuiz[key]] : [];
    const idx = current.indexOf(value);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      if (current.length >= max) { showToast(`Maximum ${max} choix`, 'warning'); return; }
      current.push(value);
    }
    AppState.makeupQuiz[key] = current;
    const q = MAKEUP_QUESTIONS[makeupIndex];
    const wrap = document.getElementById('qOptionsWrap');
    if (wrap) wrap.innerHTML = _renderMkChoices(q, AppState.makeupQuiz);
    const badge = document.getElementById('mkMultiBadge');
    if (badge) badge.textContent = `${current.length}/${max} sélectionnée${current.length > 1 ? 's' : ''}`;
    _updateMkBtn(q, AppState.makeupQuiz);
  }

  function _updateMkBtn(q, answers) {
    const btn = document.getElementById('qNextBtn');
    if (!btn) return;
    const valid = !q.required || !!answers[q.key];
    btn.disabled = !valid;
    btn.style.opacity = valid ? '1' : '0.5';
  }

  // ─── API publique ─────────────────────────────────────────────

  window.addEventListener('DOMContentLoaded', () => {
    // Si retour depuis la capture photo
    if (sessionStorage.getItem('glow_resume_questionnaire') === '1') {
      sessionStorage.removeItem('glow_resume_questionnaire');
      const screen = document.getElementById('screen-questionnaire');
      if (screen && AppState.face?.photo) {
        showScreen('questionnaire');
        render();
      }
    }
  });

  // ─── Génère une image "Ta saison" partageable (story Instagram) ──
  async function shareColorimetry() {
    const photo = AppState.face?.skinAnalysis;
    const colo = (typeof SkinAnalysis !== 'undefined' && SkinAnalysis.buildColorimetry)
      ? SkinAnalysis.buildColorimetry(photo) : null;
    if (!colo) { if (typeof showToast === 'function') showToast('Analyse indisponible', 'error'); return; }

    const W = 1080, H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Fond nude dégradé + halo orange
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FBF7F2'); g.addColorStop(1, '#F2E4D8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const halo = ctx.createRadialGradient(W/2, 360, 60, W/2, 360, 520);
    halo.addColorStop(0, 'rgba(240,145,63,0.20)'); halo.addColorStop(1, 'rgba(240,145,63,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, 760);

    ctx.textAlign = 'center';

    // Logo G
    try {
      const logo = new Image(); logo.crossOrigin = 'anonymous'; logo.src = 'assets/logo-g.png';
      await new Promise((r) => { logo.onload = r; logo.onerror = r; });
      if (logo.complete && logo.naturalWidth) {
        const lw = 190, lh = lw * (logo.naturalHeight / logo.naturalWidth);
        ctx.drawImage(logo, W/2 - lw/2, 150, lw, lh);
      }
    } catch (e) {}

    // Eyebrow
    ctx.fillStyle = '#C9A98A';
    ctx.font = '600 30px DM Sans, sans-serif';
    ctx.fillText('T O N   A N A L Y S E   C O L O R I M É T R I Q U E', W/2, 430);

    // Emoji saison
    ctx.font = '150px serif';
    ctx.fillText(colo.emoji, W/2, 620);

    // Saison
    ctx.fillStyle = '#2C2A27';
    ctx.font = '400 96px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(colo.label, W/2, 740);

    // Description (wrap)
    ctx.fillStyle = '#8a8276';
    ctx.font = '300 36px DM Sans, sans-serif';
    _wrapText(ctx, colo.desc, W/2, 820, 820, 48);

    // Palette — 8 pastilles, 2 rangées de 4
    const cols = 4, r = 78, gapX = 230, startX = W/2 - gapX*1.5, rowY = [1120, 1420];
    colo.palette.slice(0, 8).forEach(([name, hex], i) => {
      const cx = startX + (i % cols) * gapX;
      const cy = rowY[Math.floor(i / cols)];
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2);
      ctx.fillStyle = hex; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
      ctx.fillStyle = '#2C2A27'; ctx.font = '500 28px DM Sans, sans-serif';
      ctx.fillText(name, cx, cy + r + 46);
    });

    // Footer
    ctx.fillStyle = '#F0913F';
    ctx.font = '600 40px DM Sans, sans-serif';
    ctx.fillText('✨ Découvre ta saison gratuitement', W/2, 1700);
    ctx.fillStyle = '#2C2A27';
    ctx.font = '600 44px DM Sans, sans-serif';
    ctx.fillText('glowupskin.app', W/2, 1770);

    // Export : partage natif si dispo, sinon téléchargement
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'ma-saison-glowup.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Ma saison colorimétrique Glow Up',
            text: `Je suis ${colo.label} ${colo.emoji} ! Découvre ta saison sur glowupskin.app` });
          return;
        } catch (e) {}
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'ma-saison-glowup.png';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      if (typeof showToast === 'function') showToast('Image enregistrée ✨ partage-la en story !', 'success', 3500);
    }, 'image/png');
  }

  function _wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = (text || '').split(' ');
    let line = '', yy = y;
    for (const w of words) {
      const test = line + w + ' ';
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line.trim(), x, yy); line = w + ' '; yy += lineHeight;
      } else line = test;
    }
    ctx.fillText(line.trim(), x, yy);
  }

  return {
    startSkincare, startMakeup, _analysisIsFresh, _syncCernes,
    reset, render,
    selectOption, selectMkOption, selectMkMulti,
    onSlider, toggleZone, onTextarea,
    takePhoto, retakePhoto, uploadPhoto, skipPhoto, resumeFromPhoto,
    continueFromAnalysis,
    next, prev, submit,
    shareColorimetry, showSkinDiagnostic, hideSkinDiagnostic,
    crSearch, crAdd, crToggleManual, crAddManual, crToggleLove, crRemove, crPickPhoto, crPhoto,
    QUESTIONS, MAKEUP_QUESTIONS
  };

})();
