/* ============================================================
   auth.js — Firebase Auth (Google + Email) Phase 0
   ============================================================ */

'use strict';

const Auth = (() => {

  const FIREBASE_CONFIG = {
    apiKey:            "AIzaSyDrpKPZf8qA_M86pOlChzBbOddGjGQoYiM",
    authDomain:        "glow-up-9f0d2.firebaseapp.com",
    projectId:         "glow-up-9f0d2",
    storageBucket:     "glow-up-9f0d2.firebasestorage.app",
    messagingSenderId: "808394116548",
    appId:             "1:808394116548:web:6075126d3d7a41edff6891",
    measurementId:     "G-HLB50Z689S"
  };

  let auth = null;
  let _authFlowCallback = null; // callback à déclencher après auth ou "continuer sans compte"

  // ─── « Chargement du compte en cours » ───
  // Après une connexion, rien ne choisit « afficher la routine » ou « lancer le questionnaire » AVANT d'avoir lu le compte.
  // Sinon, sur un appareil neuf, l'appli ne voyait pas encore la routine du compte et relançait le questionnaire
  // (la nouvelle routine remplaçait alors celle du compte).
  const _ready = {};   // uid → { p, done, settled, ok }
  function _readyFor(uid) {
    if (!_ready[uid]) { let done; const p = new Promise(r => { done = r; }); _ready[uid] = { p, done, settled: false, ok: false }; }
    return _ready[uid];
  }
  function _settleReady(uid, ok) {
    const r = _readyFor(uid);
    if (r.settled) return;
    r.settled = true; r.ok = !!ok; r.done(r.ok);
  }

  function _runAuthFlowCallback() {
    if (typeof _authFlowCallback !== 'function') return;
    const cb = _authFlowCallback;
    _authFlowCallback = null;
    const u = auth && auth.currentUser;
    if (!u) { cb(); return; }                                   // « continuer sans compte » : rien à attendre
    const r = _readyFor(u.uid);
    if (r.settled) { if (r.ok) cb(); return; }
    const msg = setTimeout(() => showToast('Chargement de ton compte…', 'info', 2500), 700);
    // Lecture ratée : on ne lance rien (le message « on réessaie » est déjà affiché, la routine du compte n'est pas écrasée)
    r.p.then(ok => { clearTimeout(msg); if (ok) cb(); });
  }

  function init() {
    if (typeof firebase === 'undefined') {
      console.warn('[Auth] Firebase SDK non trouvé — mode guest seulement');
      return;
    }

    try {
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      auth = firebase.auth();

      // Google Analytics (GA4) — UNIQUEMENT si la visiteuse a accepté les
      // cookies (conformité RGPD/CNIL). Pas de cookie avant consentement.
      _maybeEnableAnalytics();

      // Maintenir la session active indéfiniment sur le même appareil
      auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

      // Initialiser Firestore pour la sauvegarde cross-device
      if (typeof firebase.firestore === 'function') {
        const db = firebase.firestore();
        if (typeof FirestoreProfile !== 'undefined') FirestoreProfile.init(db);
      }

      auth.onAuthStateChanged(user => {
        if (user) {
          // Migrer les données guest vers le compte connecté
          if (typeof RoutineSaver !== 'undefined') RoutineSaver.migrateGuestToUser(user.uid);

          AppState.user = {
            uid:         user.uid,
            email:       user.email,
            displayName: user.displayName,
            photoURL:    user.photoURL,
            isGuest:     false,
            plan:        'free'
          };
          console.log('[Auth] Connecté:', user.email);
          // Nouveau compte : événement « sign_up » + campagne d'arrivée enregistrée sur la fiche (js/campaign.js)
          try { if (typeof Campaign !== 'undefined') Campaign.onSignIn(user); } catch (e) {}

          // Prénom : displayName ou première partie de l'email
          const prenom = user.displayName
            ? user.displayName.split(' ')[0]
            : (user.email ? user.email.split('@')[0] : '');

          // Toast de bienvenue — une seule fois par session
          const sessionKey = `glow_greeted_${user.uid}`;
          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, '1');
            setTimeout(() => showToast(`Bonjour ${prenom} ✦`, 'success', 3000), 600);
          }

          // Sauvegarder email + nom dans le doc Firestore (pour le webhook récompenses)
          if (typeof firebase !== 'undefined' && firebase.apps.length) {
            try {
              firebase.firestore().collection('users').doc(user.uid).set(
                { email: user.email || '', displayName: user.displayName || '' },
                { merge: true }
              ).catch(e => console.warn('[Auth] fiche compte (e-mail) non mise à jour :', e && e.message));
            } catch {}
          }

          // Charger le plan d'abonnement
          if (typeof Subscription !== 'undefined') Subscription.loadPlan(user.uid);

          // Charger le profil Firestore (cross-device), puis restaurer
          // Suivi du cycle (facultatif) : relire la copie du compte, séparée du profil
          try { if (typeof Cycle !== 'undefined' && Cycle.syncFromCloud) Cycle.syncFromCloud(user.uid); } catch (e) {}
          // Mes routines : l'historique des anciennes routines est retrouvé sur le compte
          try { if (typeof RoutineHistory !== 'undefined' && RoutineHistory.syncFromCloud) RoutineHistory.syncFromCloud(user.uid); } catch (e) {}
          // Ma liste d'envies : retrouvée sur le compte (celle d'invitée la rejoint)
          try { if (typeof Wishlist !== 'undefined' && Wishlist.syncFromCloud) Wishlist.syncFromCloud(user.uid).then(() => { try { if (AppState.screen === 'wishlist') Wishlist.render(); } catch (e) {} }); } catch (e) {}
          if (typeof FirestoreProfile !== 'undefined' && typeof RoutineSaver !== 'undefined') {
            if (_ready[user.uid] && _ready[user.uid].settled) delete _ready[user.uid];   // nouvelle connexion : on relit le compte
            const entry = _readyFor(user.uid);
            // Si la lecture ne répond pas au bout de 20 s : on n'enchaîne sur rien (jamais de questionnaire à l'aveugle)
            setTimeout(() => { if (_ready[user.uid] === entry) _settleReady(user.uid, false); }, 20000);
            _loadCloudProfile(user, 0);
          } else {
            _settleReady(user.uid, true);
          }
        } else {
          Object.keys(_ready).forEach(k => { if (_ready[k].settled) delete _ready[k]; });
          const wasSignedIn = !!(AppState.user && AppState.user.uid);
          AppState.user = { uid: null, email: null, displayName: null, photoURL: null, isGuest: true };
          if (wasSignedIn) _forgetAccountInMemory();
          console.log('[Auth] Mode guest');
          // Tenter de restaurer un profil guest
          if (typeof RoutineSaver !== 'undefined') RoutineSaver.restoreProfile();
        }
        updateAuthUI();
      });
    } catch (err) {
      console.error('[Auth] Erreur init Firebase:', err);
    }
  }

  // ─── Après la connexion : retrouver le profil du compte, sans jamais perdre la copie du téléphone ───
  // • Lecture ratée (réseau, serveur) : on garde la copie du téléphone, message clair, nouvel essai. JAMAIS de questionnaire automatique.
  // • Compte sans routine mais routine sur ce téléphone : la copie du téléphone est gardée ET envoyée sur le compte.
  // • Compte vraiment neuf (lecture réussie, rien nulle part) : questionnaire, comme avant.
  const _hasRoutine = p => !!(p && ((p.skincare && p.skincare.routine && p.skincare.routine.ruleApplied) || (p.routine && p.routine.ruleApplied) || (p.makeup && p.makeup.makeupQuiz)));
  function _loadCloudProfile(user, attempt) {
    const loader = FirestoreProfile.loadStatus ? FirestoreProfile.loadStatus(user.uid)
      : FirestoreProfile.load(user.uid).then(p => ({ ok: true, profile: p }));
    return loader.then(st => {
      if (!AppState.user || AppState.user.uid !== user.uid) return;        // déconnectée entre-temps
      if (!st || !st.ok) {
        RoutineSaver.restoreProfile();                                        // la copie du téléphone reste affichée
        if (attempt === 0) _settleReady(user.uid, false);                     // rien ne s'enchaîne (pas de questionnaire)
        if (attempt === 0) showToast('On n’arrive pas à charger ton compte pour l’instant. Rien n’est perdu : on réessaie…', 'warning', 6000);
        if (attempt < 4) setTimeout(() => _loadCloudProfile(user, attempt + 1), [5000, 15000, 45000, 120000][attempt]);
        else _showRetryBox();                                                 // essais automatiques finis : elle peut relancer elle-même
        return;
      }
      const cloudProfile = st.profile;
      const localHas = RoutineSaver.hasSavedRoutine('skincare') || RoutineSaver.hasSavedRoutine('makeup');
      const cloudHas = _hasRoutine(cloudProfile);
      const profKey = `glow_profile_${user.uid}`;
      // La routine de CET appareil est-elle plus récente que celle du compte ? (ex. faite ici sans réseau)
      const gen = FirestoreProfile.generatedAt || (() => '');
      const loc = RoutineSaver.load() || {};
      let pending = false; try { pending = !!localStorage.getItem(`glow_cloud_pending_${user.uid}`); } catch (e) {}
      const localNewer = cloudHas && localHas && (gen(loc) > gen(cloudProfile)
        // même routine, mais des changements faits ici n'ont pas encore pu partir sur le compte (ex. produits modifiés sans réseau)
        || (pending && gen(loc) === gen(cloudProfile) && String(loc.savedAt || '') > String(cloudProfile.savedAt || '')));
      // Routine plus ANCIENNE restée sur cet appareil (jamais arrivée sur le compte) : elle ne redevient pas l'actuelle,
      // mais elle est GARDÉE dans sa propre fiche du compte (rien ne se perd)
      if (cloudHas && localHas && !localNewer && gen(loc) && gen(loc) !== gen(cloudProfile) && FirestoreProfile.archiveRoutine) {
        FirestoreProfile.archiveRoutine(user.uid, loc, { onlyIfMissing: true });
      }
      if (cloudHas && !localNewer && RoutineSaver.adoptCloud) {
        // Le compte a la routine la plus récente : elle devient celle de cet appareil (profil ET routine),
        // pour que « Ma routine » la trouve tout de suite. L'ancienne copie locale est mise de côté, pas effacée.
        RoutineSaver.adoptCloud(user.uid, cloudProfile);
      } else if (cloudProfile && !localHas) {
        try { const prev = localStorage.getItem(profKey); if (prev) localStorage.setItem(`glow_profile_prev_${user.uid}`, prev); } catch (e) {}
        localStorage.setItem(profKey, JSON.stringify(cloudProfile));
      }
      // Routine actuelle du compte enregistrée avant le 18/12/2026 : COPIÉE dans sa propre fiche (users/{uid}/routines/…), rien n'est effacé
      if (cloudHas && FirestoreProfile.archiveRoutine) FirestoreProfile.archiveRoutine(user.uid, cloudProfile, { onlyIfMissing: true });
      // Routine sur cet appareil mais pas sur le compte (cas des fiches trop lourdes), ou plus récente : on l'envoie sur le compte
      if (localHas && (!cloudHas || localNewer)) RoutineSaver.uploadLocal(user.uid);
      else if (RoutineSaver.retryPending) RoutineSaver.retryPending();
      if (attempt > 0) showToast('Ton compte est chargé ✓', 'success', 2500);
      let profileRestored = RoutineSaver.restoreProfile();
      // Routine de cet appareil plus récente (ou profil absent) : c'est elle qui s'affiche
      if (localNewer || !profileRestored) profileRestored = RoutineSaver.restore() || profileRestored;
      _settleReady(user.uid, true);                                          // compte lu : la suite peut s'enchaîner
      if (profileRestored) {
        RoutineSaver.showResumeBanner();
      } else if (attempt === 0) {
        // Compte VRAIMENT neuf (lecture réussie, rien sur le compte ni sur le téléphone) → parrain + questionnaire automatique
        _associateReferral(user.uid);
        setTimeout(() => {
          if (AppState.screen === 'home' || AppState.screen === 'intention') {
            setTimeout(() => {
              if (typeof showScreen === 'function') showScreen('questionnaire');
            }, 2000);
          }
        }, 800);
      }
    });
  }

  async function signInWithGoogle() {
    if (!auth) { closeModal(); _runAuthFlowCallback(); return; }
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      await auth.signInWithPopup(provider);
      closeModal();
      showToast('Connexion réussie !', 'success');
      _runAuthFlowCallback();
    } catch (err) {
      console.error('[Auth] Google sign-in error:', err);
      showToast('Erreur de connexion Google', 'error');
    }
  }

  // ─── Se connecter avec Apple (exigé par Apple si Google est proposé) ──
  async function signInWithApple() {
    if (!auth) { closeModal(); _runAuthFlowCallback(); return; }
    try {
      const provider = new firebase.auth.OAuthProvider('apple.com');
      provider.addScope('email'); provider.addScope('name');
      await auth.signInWithPopup(provider);
      closeModal();
      showToast('Connexion réussie !', 'success');
      _runAuthFlowCallback();
    } catch (err) {
      console.error('[Auth] Apple sign-in error:', err);
      showToast('Erreur de connexion Apple', 'error');
    }
  }

  // ─── Suppression définitive du compte + données (exigé par Apple) ────
  async function deleteAccount() {
    const user = auth && auth.currentUser;
    if (!user) { showToast('Tu dois être connectée pour supprimer ton compte', 'warning'); return; }
    if (!confirm('Supprimer définitivement ton compte et toutes tes données ? Cette action est irréversible.')) return;
    const uid = user.uid;
    try {
      // 1) Serveur : détache les scans et produits ajoutés (le lien avec toi est retiré).
      //    Si ça échoue, on s'arrête : on ne supprime rien à moitié.
      try {
        const idToken = await user.getIdToken(true);
        const r = await fetch(apiUrl('/api/createCheckout'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'deleteAccount', idToken })
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
      } catch (e) {
        console.error('[Auth] détachement des données:', e.message);
        showToast('La suppression n\'a pas pu aboutir. Vérifie ta connexion et réessaie.', 'error', 5000);
        return;
      }
      // 2) Profil et suivi (users/{uid}), puis le compte de connexion
      try {
        if (typeof firebase !== 'undefined' && firebase.firestore) {
          await firebase.firestore().collection('users').doc(uid).delete();
        }
      } catch (e) { console.warn('[Auth] suppression Firestore:', e.message); }
      await user.delete();
      try { localStorage.clear(); } catch (e) {}
      closeModal();
      showToast('Ton compte et tes données ont été supprimés. À bientôt 🤍', 'info', 4000);
      if (typeof showScreen === 'function') showScreen('home');
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      if (err && err.code === 'auth/requires-recent-login') {
        showToast('Pour ta sécurité, reconnecte-toi puis relance la suppression.', 'warning', 5000);
        try { await auth.signOut(); } catch (e) {}
        openAuthModal('login', () => deleteAccount());
      } else {
        console.error('[Auth] suppression compte:', err);
        showToast('Erreur lors de la suppression du compte', 'error');
      }
    }
  }

  async function signInWithEmail(email, password) {
    if (!auth) { closeModal(); _runAuthFlowCallback(); return; }
    try {
      await auth.signInWithEmailAndPassword(email, password);
      closeModal();
      showToast('Connexion réussie !', 'success');
      _runAuthFlowCallback();
    } catch (err) {
      if (err.code === 'auth/user-not-found') {
        await signUpWithEmail(email, password);
      } else {
        showToast('Email ou mot de passe incorrect', 'error');
      }
    }
  }

  async function signUpWithEmail(email, password) {
    if (!auth) { closeModal(); _runAuthFlowCallback(); return; }
    try {
      await auth.createUserWithEmailAndPassword(email, password);
      closeModal();
      showToast('Compte créé ! Bienvenue sur Glow Up ✦', 'success');
      _runAuthFlowCallback();
    } catch (err) {
      showToast('Erreur lors de la création du compte', 'error');
    }
  }

  // ─── Compte qui ne se charge pas : message clair + bouton « Réessayer » (jamais de questionnaire à la place) ───
  function _showRetryBox() {
    if (typeof openModal !== 'function') return;
    openModal(`
      <button class="modal-close" onclick="closeModal()">×</button>
      <div class="routine-resume-modal">
        <div class="rr-icon">☁️</div>
        <h2 class="rr-title">On n’arrive pas à charger ton compte</h2>
        <p class="rr-sub">Rien n’est perdu : ta routine est gardée. Vérifie ta connexion internet, puis réessaie.</p>
        <button class="btn-orange-cta rr-btn" onclick="Auth.retryAccountLoad()">Réessayer</button>
      </div>`);
  }
  function retryAccountLoad() {
    try { if (typeof closeModal === 'function') closeModal(); } catch (e) {}
    const u = auth && auth.currentUser;
    if (!u) return;
    showToast('Chargement de ton compte…', 'info', 2500);
    _loadCloudProfile(u, 4);                                                  // un essai tout de suite ; si raté, la boîte revient
  }

  // ─── Déconnexion : la mémoire de l'appli est vidée ───
  // Avant : la routine, les réponses, l'analyse photo et les produits choisis restaient en mémoire. Si une autre personne
  // se connectait ensuite sur le même appareil, ils pouvaient passer sur SON compte (vu à l'essai du 18/12/2026).
  // Les copies rangées sur l'appareil restent au nom de chaque compte (glow_…_{uid}) : rien n'est effacé, rien n'est mélangé.
  function _forgetAccountInMemory() {
    try {
      AppState.routine = {};
      AppState.questionnaire = { answers: {}, completed: false, currentQ: 0, photoPreFill: {}, reused: {} };
      AppState.face = {};
      AppState.makeupQuiz = null;
      AppState.routineChoice = null;
      if (typeof RoutineEdit !== 'undefined' && RoutineEdit.forgetMemory) RoutineEdit.forgetMemory();
      if (AppState.screen && AppState.screen !== 'home' && typeof showScreen === 'function') showScreen('home');
    } catch (e) { console.error('[Auth] mémoire non vidée :', e && e.message); }
  }

  async function signOut() {
    if (!auth) return;
    // On ne se déconnecte qu'après avoir essayé d'envoyer ce qui attend encore d'arriver sur le compte
    const uid = AppState.user && AppState.user.uid;
    let pending = false;
    try { pending = !!(uid && localStorage.getItem(`glow_cloud_pending_${uid}`)); } catch (e) {}
    if (pending && typeof RoutineSaver !== 'undefined' && RoutineSaver.retryPending) {
      try { await RoutineSaver.retryPending(); } catch (e) {}
      try { pending = !!localStorage.getItem(`glow_cloud_pending_${uid}`); } catch (e) {}
      if (pending && !confirm('Ta dernière routine n’est pas encore arrivée sur ton compte (connexion internet ?).\n\nElle reste gardée sur cet appareil et partira sur ton compte à ta prochaine connexion ici.\n\nTe déconnecter quand même ?')) return;
    }
    try {
      await auth.signOut();
      showToast('Déconnectée', 'info');
    } catch (err) {
      console.error('[Auth] Sign-out error:', err);
    }
  }

  // Continuer sans compte — déclenche le callback de flow si défini
  function continueFlow() {
    closeModal();
    _runAuthFlowCallback();
  }

  function openAuthModal(mode = 'login', onContinue = null) {
    if (onContinue) _authFlowCallback = onContinue;
    const googleSVG = `<svg width="18" height="18" viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>`;

    const appleSVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.05 12.04c-.03-2.9 2.37-4.29 2.48-4.36-1.35-1.98-3.45-2.25-4.2-2.28-1.79-.18-3.49 1.05-4.4 1.05-.9 0-2.3-1.03-3.79-1-1.95.03-3.75 1.13-4.75 2.88-2.02 3.51-.52 8.7 1.45 11.55.96 1.4 2.11 2.96 3.61 2.9 1.45-.06 2-.94 3.75-.94 1.74 0 2.24.94 3.77.91 1.56-.03 2.54-1.42 3.5-2.82 1.1-1.62 1.56-3.19 1.58-3.27-.03-.02-3.03-1.17-3.06-4.62zM14.2 4.38c.8-.97 1.34-2.31 1.19-3.65-1.15.05-2.55.77-3.38 1.73-.74.85-1.39 2.22-1.22 3.53 1.29.1 2.6-.65 3.41-1.61z"/></svg>`;

    // Navigateur intégré (Instagram…) : la connexion Google est bloquée par
    // Google (disallowed_useragent). On masque le bouton et on guide vers l'email.
    const inApp = (typeof InAppBrowser !== 'undefined' && InAppBrowser.isInApp());
    const googleBlock = inApp
      ? `<p class="auth-inapp-note">✉️ Crée ton compte par email ci-dessous.<br>La connexion Google fonctionne en ouvrant Glow Up dans Safari ou Chrome.</p>`
      : `<button class="btn btn-apple" onclick="Auth.signInWithApple()">${appleSVG} Continuer avec Apple</button>
         <button class="btn btn-google" onclick="Auth.signInWithGoogle()">${googleSVG} Continuer avec Google</button>
         <div class="auth-divider"><span>ou par email</span></div>`;

    // On récupère l'email déjà saisi pour le reporter (pas de re-saisie)
    const prefillEmail = document.getElementById('authEmail')?.value?.trim() || '';

    const html = `
      <button class="modal-close" onclick="closeModal()">×</button>
      <div class="auth-modal">
        <div class="auth-tabs">
          <button class="auth-tab ${mode === 'login' ? 'active' : ''}" onclick="Auth.openAuthModal('login')">Connexion</button>
          <button class="auth-tab ${mode === 'register' ? 'active' : ''}" onclick="Auth.openAuthModal('register')">Créer un compte</button>
        </div>

        ${mode === 'reset' ? `
          <h2>Mot de passe oublié</h2>
          <p>Entre ton email, on t'envoie un lien pour en créer un nouveau.</p>
          <input type="email" id="authEmail" value="${prefillEmail}" placeholder="Ton adresse email" class="auth-input">
          <button class="btn btn-dark full-width" onclick="Auth.submitReset()">Envoyer le lien 💌</button>
          <button class="btn-ghost auth-guest" onclick="Auth.openAuthModal('login')">← Retour</button>
        ` : `
          ${googleBlock}
          <input type="email" id="authEmail" value="${prefillEmail}" placeholder="Ton adresse email" class="auth-input">
          <input type="password" id="authPassword" placeholder="${mode === 'register' ? 'Choisis un mot de passe (6 car. min)' : 'Ton mot de passe'}" class="auth-input">
          ${mode === 'register'
            ? `<button class="btn btn-dark full-width" onclick="Auth.submitRegister()">Créer mon compte ✦</button>`
            : `<button class="btn btn-dark full-width" onclick="Auth.submitLogin()">Se connecter</button>
               <button class="btn-ghost auth-forgot" onclick="Auth.submitReset()">Mot de passe oublié ? Recevoir un lien</button>`
          }
          <button class="btn-ghost auth-guest" onclick="Auth.continueFlow()">Continuer sans compte →</button>
        `}
      </div>`;
    openModal(html);
  }

  function submitEmail() {
    const email    = document.getElementById('authEmail')?.value?.trim();
    const password = document.getElementById('authPassword')?.value;
    if (!email || !password) { showToast('Merci de remplir email et mot de passe', 'warning'); return; }
    signInWithEmail(email, password);
  }

  function submitLogin() {
    const email    = document.getElementById('authEmail')?.value?.trim();
    const password = document.getElementById('authPassword')?.value;
    if (!email || !password) { showToast('Merci de remplir email et mot de passe', 'warning'); return; }
    signInWithEmail(email, password);
  }

  async function submitRegister() {
    const email    = document.getElementById('authEmail')?.value?.trim();
    const password = document.getElementById('authPassword')?.value;
    if (!email || !password) { showToast('Merci de remplir email et mot de passe', 'warning'); return; }
    if (password.length < 6) { showToast('Mot de passe : 6 caractères minimum', 'warning'); return; }
    await signUpWithEmail(email, password);
  }

  async function submitReset() {
    const email = document.getElementById('authEmail')?.value?.trim();
    if (!email) { showToast('Entre ton adresse email', 'warning'); return; }
    if (!auth) { showToast('Service non disponible', 'error'); return; }
    try {
      await auth.sendPasswordResetEmail(email);
      closeModal();
      showToast('Lien envoyé ! Pense à vérifier tes spams / courrier indésirable ✦', 'success', 6000);
    } catch (err) {
      const msgs = { 'auth/user-not-found': 'Aucun compte avec cet email', 'auth/invalid-email': 'Email invalide' };
      showToast(msgs[err.code] || 'Erreur lors de l\'envoi', 'error');
    }
  }

  // ─── Associer un parrain au nouveau compte ───────────────────
  async function _associateReferral(uid) {
    const refCode = sessionStorage.getItem('glow_pending_ref');
    if (!refCode || !uid) return;
    if (typeof firebase === 'undefined' || !firebase.apps.length) return;

    try {
      const db      = firebase.firestore();
      const userRef = db.collection('users').doc(uid);
      const userDoc = await userRef.get();

      // Ne pas écraser si déjà un parrain ou si c'est son propre code
      if (userDoc.data()?.referral?.referredBy) return;

      // Trouver le parrain via son code
      const q = await db.collection('users')
        .where('referral.code', '==', refCode)
        .limit(1)
        .get();
      if (q.empty) return;

      const referrerUid = q.docs[0].id;
      if (referrerUid === uid) return; // auto-parrainage interdit

      // Sauvegarder le lien parrain → filleule
      await userRef.set({ referral: { referredBy: refCode } }, { merge: true });

      // Créer le document de parrainage en attente
      await db.collection('referrals').add({
        referrerCode:  refCode,
        referrerUid,
        refereeUid:    uid,
        refereeEmail:  AppState.user?.email || '',
        status:        'pending',
        createdAt:     new Date().toISOString(),
        validatedAt:   null
      });

      sessionStorage.removeItem('glow_pending_ref');
      console.log('[Referral] Lien créé: filleule', uid, '← parrain', referrerUid);
    } catch (e) {
      console.warn('[Referral] Erreur association:', e.message);
    }
  }

  // Accès caché aux pages de test (7 appuis rapides sur « Mon profil ») — pas de lien visible
  let _labTaps = 0, _labTimer = null;
  function _labTap() {
    _labTaps++;
    clearTimeout(_labTimer);
    _labTimer = setTimeout(() => { _labTaps = 0; }, 2000);
    if (_labTaps >= 7) { _labTaps = 0; window.location.href = '/lab/camera.html'; }
  }

  function openProfileMenu() {
    const { displayName, email } = AppState.user;
    const profile = typeof RoutineSaver !== 'undefined' ? RoutineSaver.loadProfile() : null;
    const sa      = profile?.skinAnalysis || AppState.face?.skinAnalysis || null;

    const skinTypeLabels    = { normale: 'Normale', grasse: 'Grasse', seche: 'Sèche', mixte: 'Mixte', sensible: 'Sensible' };
    const undertoneLabels   = { warm: 'Chaud ☀️', cool: 'Froid 🌙', neutral: 'Neutre' };
    const carnationLabels   = { light: 'Claire', medium: 'Medium', dark: 'Foncée' };
    const faceShapeLabels   = { oval: 'Ovale', round: 'Rond', square: 'Carré', heart: 'Cœur', long: 'Allongé' };

    const recapHtml = sa ? `
      <div class="profile-recap">
        <div class="profile-recap-title">✦ Mon analyse de peau</div>
        <div class="profile-recap-grid">
          ${sa.skinType?.type    ? `<div class="profile-recap-item"><span class="recap-label">Type de peau</span><span class="recap-val">${skinTypeLabels[sa.skinType.type] || sa.skinType.type}</span></div>` : ''}
          ${sa.undertone?.type   ? `<div class="profile-recap-item"><span class="recap-label">Sous-ton</span><span class="recap-val">${undertoneLabels[sa.undertone.type] || sa.undertone.type}</span></div>` : ''}
          ${sa.carnation?.type   ? `<div class="profile-recap-item"><span class="recap-label">Carnation</span><span class="recap-val">${carnationLabels[sa.carnation.type] || sa.carnation.type}</span></div>` : ''}
          ${sa.faceShape?.shape  ? `<div class="profile-recap-item"><span class="recap-label">Forme du visage</span><span class="recap-val">${faceShapeLabels[sa.faceShape.shape] || sa.faceShape.shape}</span></div>` : ''}
          ${sa.eyeShape          ? `<div class="profile-recap-item"><span class="recap-label">Yeux</span><span class="recap-val">${sa.eyeShape}</span></div>` : ''}
        </div>
        ${profile?.savedAt ? `<p class="profile-recap-date">Analysée le ${new Date(profile.savedAt).toLocaleDateString('fr-FR', { day:'numeric', month:'long', year:'numeric' })}</p>` : ''}
      </div>` : `
      <div class="profile-recap profile-recap--empty">
        <p>Aucune analyse de peau enregistrée.</p>
        <button class="btn btn-outline" onclick="closeModal(); startGlowUp();">Commencer mon analyse ✦</button>
      </div>`;

    const isCoach = typeof Subscription !== 'undefined' && Subscription.getPlan() === 'glowplus';
    const ambassadorHtml = isCoach ? `
      <button class="btn-orange-cta full-width" style="margin-top:16px" onclick="closeModal(); Subscription.showReferralDashboard();">
        🎁 Programme Ambassadrice Glow Up
      </button>` : '';

    const html = `
      <button class="modal-close" onclick="closeModal()">×</button>
      <div class="auth-modal">
        <h2 onclick="Auth._labTap()">Mon profil</h2>
        <p class="profile-email">${displayName || email}</p>
        ${recapHtml}
        ${ambassadorHtml}
        <button class="btn btn-outline full-width" style="margin-top:16px" onclick="Auth.signOut(); closeModal();">
          Se déconnecter
        </button>
        <button class="btn-ghost full-width auth-delete-account" onclick="Auth.deleteAccount();">
          Supprimer mon compte et mes données
        </button>
      </div>`;
    openModal(html);
  }

  // ─── Modal spécifique Skin Journey ───────────────────────────
  function openJourneyAuthModal(onSuccess) {
    const html = `
      <button class="modal-close" onclick="closeModal()">×</button>
      <div class="auth-modal auth-modal-journey">
        <div class="auth-journey-badge">✦ Skin Journey · 100% Gratuit</div>
        <h2>Crée ton compte<br><em>pour commencer</em></h2>
        <p class="auth-journey-desc">
          Crée ton compte gratuit pour enregistrer ta progression et suivre l'évolution de ta peau jour après jour.
        </p>

        <button class="btn btn-apple" onclick="Auth.journeyApple()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.05 12.04c-.03-2.9 2.37-4.29 2.48-4.36-1.35-1.98-3.45-2.25-4.2-2.28-1.79-.18-3.49 1.05-4.4 1.05-.9 0-2.3-1.03-3.79-1-1.95.03-3.75 1.13-4.75 2.88-2.02 3.51-.52 8.7 1.45 11.55.96 1.4 2.11 2.96 3.61 2.9 1.45-.06 2-.94 3.75-.94 1.74 0 2.24.94 3.77.91 1.56-.03 2.54-1.42 3.5-2.82 1.1-1.62 1.56-3.19 1.58-3.27-.03-.02-3.03-1.17-3.06-4.62zM14.2 4.38c.8-.97 1.34-2.31 1.19-3.65-1.15.05-2.55.77-3.38 1.73-.74.85-1.39 2.22-1.22 3.53 1.29.1 2.6-.65 3.41-1.61z"/></svg>
          Continuer avec Apple
        </button>
        <button class="btn btn-google" onclick="Auth.journeyGoogle()">
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          Continuer avec Google
        </button>

        <div class="auth-divider"><span>ou par email</span></div>

        <input type="email"    id="journeyEmail"    placeholder="Ton adresse email"  class="auth-input">
        <input type="password" id="journeyPassword" placeholder="Choisis un mot de passe" class="auth-input">

        <div class="auth-reminder-prefs">
          <p class="auth-reminder-title">🔔 Rappels de routine</p>
          <div class="auth-reminder-row">
            <label class="auth-reminder-opt">
              <input type="radio" name="reminderFreq" value="daily" checked> Chaque jour
            </label>
            <label class="auth-reminder-opt">
              <input type="radio" name="reminderFreq" value="3days"> Tous les 3 jours
            </label>
            <label class="auth-reminder-opt">
              <input type="radio" name="reminderFreq" value="weekly"> Hebdomadaire
            </label>
          </div>
        </div>

        <button class="btn btn-dark full-width journey-auth-submit" onclick="Auth.submitJourney()">
          Créer mon compte & commencer ✦
        </button>

        <button class="btn-ghost auth-guest" onclick="Auth.startJourneyGuest()">
          Continuer sans compte →
        </button>
        <p class="auth-journey-note">Données sécurisées · Jamais revendues</p>
      </div>`;

    _journeyCallback = onSuccess || null;
    openModal(html);
  }

  let _journeyCallback = null;

  async function journeyGoogle() {
    if (!auth) { _runJourneyCallback(); return; }
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      await auth.signInWithPopup(provider);
      closeModal();
      _saveReminderPrefs();
      showToast('Compte créé ! Bienvenue sur Glow Up ✦', 'success');
      _runJourneyCallback();
    } catch (err) {
      console.error('[Auth] Google sign-in error:', err);
      showToast('Erreur de connexion Google', 'error');
    }
  }

  async function journeyApple() {
    if (!auth) { _runJourneyCallback(); return; }
    try {
      const provider = new firebase.auth.OAuthProvider('apple.com');
      provider.addScope('email'); provider.addScope('name');
      await auth.signInWithPopup(provider);
      closeModal();
      _saveReminderPrefs();
      showToast('Compte créé ! Bienvenue sur Glow Up ✦', 'success');
      _runJourneyCallback();
    } catch (err) {
      console.error('[Auth] Apple sign-in error:', err);
      showToast('Erreur de connexion Apple', 'error');
    }
  }

  async function submitJourney() {
    const email    = document.getElementById('journeyEmail')?.value?.trim();
    const password = document.getElementById('journeyPassword')?.value;
    if (!email || !password) {
      showToast('Merci de remplir email et mot de passe', 'warning');
      return;
    }
    if (password.length < 6) {
      showToast('Le mot de passe doit contenir au moins 6 caractères', 'warning');
      return;
    }
    _saveReminderPrefs();
    if (!auth) { closeModal(); _runJourneyCallback(); return; }
    try {
      try {
        await auth.createUserWithEmailAndPassword(email, password);
      } catch (e) {
        if (e.code === 'auth/email-already-in-use') {
          await auth.signInWithEmailAndPassword(email, password);
        } else throw e;
      }
      closeModal();
      showToast('Compte créé ! Bienvenue sur Glow Up ✦', 'success');
      _runJourneyCallback();
    } catch (err) {
      const msgs = {
        'auth/invalid-email':     'Adresse email invalide',
        'auth/wrong-password':    'Mot de passe incorrect',
        'auth/weak-password':     'Mot de passe trop faible (6 caractères min)'
      };
      showToast(msgs[err.code] || 'Erreur lors de la création du compte', 'error');
    }
  }

  function startJourneyGuest() {
    _saveReminderPrefs();
    closeModal();
    _runJourneyCallback();
  }

  function _saveReminderPrefs() {
    const checked = document.querySelector('input[name="reminderFreq"]:checked');
    if (checked) {
      localStorage.setItem('glowup_reminder_freq', checked.value);
    }
  }

  function _runJourneyCallback() {
    if (typeof _journeyCallback === 'function') {
      _journeyCallback();
      _journeyCallback = null;
    }
  }

  // ─── Modal auth obligatoire (analyse + routine) ─────────────
  // Sans "Continuer sans compte" — gate des points de conversion
  function openRequiredAuthModal(onSuccess) {
    if (onSuccess) _authFlowCallback = onSuccess;

    const googleSVG = `<svg width="18" height="18" viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>`;

    const html = `
      <button class="modal-close" onclick="closeModal()">×</button>
      <div class="auth-modal auth-modal-gate">

        <div class="auth-gate-visual">
          <span class="auth-gate-glow">✦</span>
        </div>

        <div class="auth-gate-badge">Analyse beauté IA · Gratuit</div>
        <h2 class="auth-gate-title">Découvre ta routine<br><em>sur-mesure</em></h2>
        <p class="auth-gate-desc">
          Ton analyse de peau personnalisée t'attend.<br>
          Crée ton compte gratuit pour la découvrir.
        </p>

        ${(typeof InAppBrowser !== 'undefined' && InAppBrowser.isInApp())
          ? `<p class="auth-inapp-note">✉️ Crée ton compte par email ci-dessous.<br>La connexion Google fonctionne en ouvrant Glow Up dans Safari ou Chrome.</p>`
          : `<button class="btn btn-google" onclick="Auth.signInWithGoogle()">${googleSVG} Continuer avec Google</button>
             <div class="auth-divider"><span>ou par email</span></div>`}
        <input type="email"    id="authEmail"    placeholder="Ton adresse email"        class="auth-input">
        <input type="password" id="authPassword" placeholder="Choisis un mot de passe"  class="auth-input">

        <button class="btn btn-dark full-width" onclick="Auth.submitRegister()">
          Créer mon compte ✦
        </button>

        <button class="btn-ghost auth-gate-login" onclick="Auth.openAuthModal('login', Auth._getFlowCallback())">
          Déjà un compte ? Se connecter →
        </button>

        <p class="auth-gate-note">Gratuit · Données sécurisées · Jamais revendues</p>
      </div>`;
    openModal(html);
  }

  // Exposer le callback pour la modal de login en chaîne
  function _getFlowCallback() { return _authFlowCallback; }

  // ─── Google Analytics — activé seulement après consentement cookies ──
  let _analyticsOn = false;
  function _maybeEnableAnalytics() {
    try {
      if (localStorage.getItem('glow_cookie_consent') === 'accepted') enableAnalytics();
    } catch {}
  }
  function enableAnalytics() {
    if (_analyticsOn) return;
    try {
      if (typeof firebase !== 'undefined' && typeof firebase.analytics === 'function') {
        firebase.analytics();
        _analyticsOn = true;
        window._glowAnalyticsOn = true;   // signal pour js/analytics.js (envoi des events clics/écrans)
        console.log('[Auth] Google Analytics activé (consentement OK)');
      }
    } catch (e) { console.warn('[Auth] Analytics non initialisé:', e.message); }
  }

  return { _labTap, retryAccountLoad, init, signInWithGoogle, signInWithApple, deleteAccount, signInWithEmail, signOut, openAuthModal, continueFlow, submitEmail, submitLogin, submitRegister, submitReset, openProfileMenu, openJourneyAuthModal, journeyGoogle, journeyApple, submitJourney, startJourneyGuest, openRequiredAuthModal, _getFlowCallback, enableAnalytics };

})();

// Alias globaux
function openAuthModal()   { Auth.openAuthModal(); }
function openProfileMenu() { Auth.openProfileMenu(); }
