/* ============================================================
   app.js — AppState global + routeur SPA + initialisation
   GLOW UP Phase 0
   ============================================================ */

'use strict';

// ─── AppState ────────────────────────────────────────────────
const AppState = {
  screen: 'home',

  face: {
    photo: null,        // DataURL de la photo uploadée/capturée
    landmarks: null,    // Résultat MediaPipe (tableau 478 points)
    canvasEl: null,     // Référence au <canvas> du try-on
    imageEl: null       // Référence à l'<img> source
  },

  questionnaire: {
    answers: {},        // { q1: 'grasse', q2: ['acne','pores'], ... }
    completed: false,
    currentQ: 0
  },

  routine: {
    ruleApplied: null,  // ex: 'R1'
    ruleName: null,     // ex: 'Peau grasse acnéique'
    matin: [],          // Tableau d'étapes matin
    soir: [],           // Tableau d'étapes soir
    warnings: [],       // Avertissements issus de la règle
    makeupTips: [],     // Conseils maquillage de la règle
    log: []             // Log des décisions du moteur de règles
  },

  products: {
    catalog: [],        // Tous les produits actifs
    spfCatalog: [],     // Base SPF dédiée (visage + corps) — voir spfEngine.js
    recommended: [],    // Produits recommandés (après questionnaire)
    selected: null,     // Produit ouvert en modal
    tryOnActive: [],    // Produits actuellement appliqués sur le try-on
    filters: { category: 'all', brand: 'all' }
  },

  user: {
    uid: null,
    email: null,
    displayName: null,
    photoURL: null,
    isGuest: true
  },

  routineChoice: null,  // 'skincare' | 'makeup' | null
  pendingRoute:  null,  // Route à ouvrir après l'écran d'intention
  intention:     null,  // { key, label, emoji, tone, skincareIntro, makeupIntro, color }

  makeupQuiz: {}        // Réponses au questionnaire makeup (mkSkinType, mkLook, mkFocus, mkTime, mkBudget)
};

// ─── Navigation ───────────────────────────────────────────────
// ─── Base API : forcer www (l'apex glowupskin.app redirige en 307,
//     ce qui casse le préflight CORS des POST → appels IA/Stripe bloqués) ──
function apiUrl(path) {
  try {
    if (location.hostname === 'glowupskin.app') return 'https://www.glowupskin.app' + path;
  } catch (e) {}
  return path;
}
if (typeof window !== 'undefined') window.apiUrl = apiUrl;

// ─── Flag : routine MAQUILLAGE désactivée temporairement ───────
//     Pour RÉACTIVER le make-up : repasser cette seule ligne à true.
//     (masque la nav/drawer/carte make-up + redirige les routes vers le skincare)
const MAKEUP_ENABLED = false;
if (typeof window !== 'undefined') window.MAKEUP_ENABLED = MAKEUP_ENABLED;

// Masque les points d'entrée make-up quand le flag est off (appelé à l'init)
function applyMakeupFlag() {
  if (MAKEUP_ENABLED) return;
  try {
    document.querySelectorAll('[data-screen="makeup"]').forEach(el => { el.style.display = 'none'; });
    ['drawerMakeupLink', 'choiceCardMakeup'].forEach(id => {
      const el = document.getElementById(id); if (el) el.style.display = 'none';
    });
  } catch (e) {}
}

// ─── Nav « Routine » : la routine générée, sinon on la crée ───
function goToRoutine() {
  // Ne pas redemander le questionnaire si une routine a déjà été générée → la restaurer
  if (!(AppState.routine && AppState.routine.ruleApplied)
      && typeof RoutineSaver !== 'undefined' && RoutineSaver.restoreProfile) {
    try { RoutineSaver.restoreProfile(); } catch (e) {}
  }
  if (AppState.routine && AppState.routine.ruleApplied) { showScreen('results'); return; }
  if (MAKEUP_ENABLED && AppState.routineChoice === 'makeup' && AppState.makeupQuiz) { showScreen('makeup'); return; }
  goToSkincare();
}

// ─── Menu « Plus » (nav du bas) : tout le reste ───────────────
function openMoreMenu() {
  const item = (label, emoji, action) => `<button class="more-item" onclick="closeModal(); ${action}"><span class="more-emoji">${emoji}</span> <span>${label}</span></button>`;
  const html = `
    <button class="modal-close" onclick="closeModal()">×</button>
    <div class="more-menu">
      <h2 class="more-title">Plus</h2>
      ${item('Coach IA', '⭐', "showScreen('coach')")}
      ${item('Trouver son dupe', '🔍', "showScreen('dupe-finder')")}
      ${item('Analyser ma routine', '🔬', "showScreen('routine-analyzer')")}
      ${item('Boutique', '🛍️', "showScreen('shop')")}
      ${item('Skinpedia', '📚', "showScreen('skinpedia')")}
      ${item('Conseils', '📝', "window.location.href='/blog/'")}
      ${item('Mon compte', '👤', "if(typeof Auth!=='undefined'&&Auth.openProfileMenu)Auth.openProfileMenu()")}
    </div>`;
  if (typeof openModal === 'function') openModal(html);
}

// ─── FAB scan (menu 2 choix : dupe / analyse routine) ─────────
function toggleFabMenu(e) {
  if (e) e.stopPropagation();
  document.getElementById('fabWrap')?.classList.toggle('open');
}
function openScan(name) {
  document.getElementById('fabWrap')?.classList.remove('open');
  showScreen(name);
}
// Fermer le menu si on clique ailleurs
document.addEventListener('click', (ev) => {
  const wrap = document.getElementById('fabWrap');
  if (wrap && wrap.classList.contains('open') && !wrap.contains(ev.target)) wrap.classList.remove('open');
});

function showScreen(name) {
  // Essayer virtuellement : mis de côté (réactivable via GLOW_FEATURES.tryOn dans index.html)
  if ((name === 'tryon' || name === 'final') && !(window.GLOW_FEATURES && window.GLOW_FEATURES.tryOn)) name = 'home';
  // Compte OBLIGATOIRE pour le dupe et l'analyse de routine (comme la génération de routine)
  if ((name === 'dupe-finder' || name === 'routine-analyzer') && !(AppState.user && AppState.user.uid)) {
    if (typeof Auth !== 'undefined' && Auth.openRequiredAuthModal) {
      Auth.openRequiredAuthModal(() => showScreen(name));
      return;
    }
  }

  // Lancement 100% gratuit : aucun écran tarifaire n'est accessible
  if ((name === 'premium' || name === 'plans') && typeof Subscription !== 'undefined' && Subscription.MONETIZATION_ENABLED === false) {
    name = 'home';
  }

  // Routine maquillage désactivée temporairement (filet de sécurité) → renvoi accueil
  if (name === 'makeup' && !MAKEUP_ENABLED) { name = 'home'; }

  // Stopper l'analyse live caméra si on quitte la capture
  if (AppState.screen === 'capture' && name !== 'capture') {
    if (typeof SkinAnalysis !== 'undefined') SkinAnalysis.stopLiveAnalysis();
  }

  // « Refaire mon analyse de peau » : le repère n'est valable que tant qu'on reste sur l'écran photo
  if (name !== 'capture' && name !== 'skin-retake') { try { sessionStorage.removeItem('glow_retake'); } catch (e) { /* stockage indisponible */ } }

  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById('screen-' + name);
  if (!target) { console.warn('Screen not found:', name); return; }
  target.classList.add('active');
  AppState.screen = name;
  window.scrollTo(0, 0);
  if (typeof Tracker !== 'undefined') Tracker.trackScreen(name);
  if (window.Track && Track.screen) Track.screen(name);

  // Le FAB scan ne s'affiche que sur les écrans de navigation (accueil, boutique).
  // Ailleurs il se superposait aux boutons "Continuer" en bas à droite (questionnaire, scans…).
  const _fab = document.getElementById('fabWrap');
  if (_fab) {
    _fab.classList.remove('open');
    const FAB_SHOW = ['home', 'shop'];
    _fab.classList.toggle('fab-hidden', !FAB_SHOW.includes(name));
  }

  // Mettre à jour les liens actifs de la nav (desktop + mobile)
  document.querySelectorAll('.nav-link').forEach(l => {
    l.classList.toggle('active', l.dataset.screen === name);
  });
  document.querySelectorAll('.mobile-nav-item').forEach(l => {
    l.classList.toggle('active', l.dataset.screen === name);
  });

  // Actions spécifiques à chaque écran
  if (name === 'capture') {
    if (typeof TryOn !== 'undefined' && TryOn.setupCapture) TryOn.setupCapture(); // ré-attache les listeners (garde anti-doublon)
    const overlay = document.getElementById('prephotoOverlay');
    if (overlay && !sessionStorage.getItem('prephoto_seen')) {
      overlay.style.display = 'flex';
    }
  }
  if (name === 'shop')          { renderNeedChips(); renderShopBrandSelect(); renderShop(); }
  if (name === 'tryon')         TryOn.initTryOnScreen();
  if (name === 'results') {
    // Afficher la routine n'enregistre RIEN (partie 2 des routines perdues) : un appareil ou un onglet resté ouvert
    // ne réécrit plus le compte en la regardant. Chaque action qui crée ou modifie la routine l'enregistre elle-même
    // (questionnaire, produit scanné ajouté, « Modifier ma routine », Mon profil, « Refaire mon analyse »).
    RoutineRenderer.renderResults();
  }
  if (name === 'products')      renderRecommendedProducts();
  if (name === 'questionnaire') Questionnaire.render();
  if (name === 'skin-analysis')   SkinAnalysis.initScreen();
  if (name === 'journey')         SkinJourney.initScreen();
  if (name === 'skinpedia')       Skinpedia.initScreen();
  if (name === 'plans')           { if (typeof Subscription !== 'undefined') Subscription.renderPlansPage(); }
  if (name === 'premium')         { if (typeof Subscription !== 'undefined') Subscription.renderPremiumPage(); }
  if (name === 'dupe-finder')     { if (typeof DupeFinder !== 'undefined') DupeFinder.initScreen(); }
  if (name === 'routine-analyzer'){ if (typeof RoutineAnalyzer !== 'undefined') RoutineAnalyzer.initScreen(); }
  if (name === 'scan-product')    { if (typeof ScanProduct !== 'undefined') ScanProduct.initScreen(); }
  if (name === 'glass-skin')      { if (typeof GlassSkinScan !== 'undefined') GlassSkinScan.initScreen(); }
  if (name === 'wishlist')        { if (typeof Wishlist !== 'undefined') Wishlist.initScreen(); }
  if (name === 'profil')          { if (typeof Profil !== 'undefined') Profil.initScreen(); }

  // ─── Écrans avec gating ───────────────────────────────────────
  if (name === 'makeup') {
    const firstChoice = AppState.routineChoice || null;
    if (firstChoice === 'skincare' && typeof Subscription !== 'undefined' && !Subscription.canAccess('routine_second')) {
      Subscription.showPaywall('routine_second');
      return;
    }
    MakeupRoutine.initScreen();
    // Sauvegarder la routine make-up (quiz) pour pouvoir la retrouver
    AppState.routineChoice = 'makeup';
    if (typeof RoutineSaver !== 'undefined') RoutineSaver.save();
  }

  if (name === 'coach') {
    if (typeof Subscription !== 'undefined' && !Subscription.canAccess('coach')) {
      Subscription.showPaywall('coach');
      return;
    }
    GlowCoach.initScreen();
  }

  if (name === 'routine-choice')  initRoutineChoiceScreen();
}

// ─── Pre-photo overlay ────────────────────────────────────────
window.dismissPrephoto = function(hasMakeup) {
  const overlay = document.getElementById('prephotoOverlay');
  if (overlay) overlay.style.display = 'none';
  if (hasMakeup) AppState.face = AppState.face || {};
  if (hasMakeup) AppState.face.hasMakeup = true;
  sessionStorage.setItem('prephoto_seen', '1');
};

// ─── Toast ────────────────────────────────────────────────────
function showToast(msg, type = 'info', duration = 3000) {
  const existing = document.getElementById('toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'toast';
  toast.className = `toast toast-${type}`;
  toast.textContent = msg;
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('visible'));
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ─── Modal générique ──────────────────────────────────────────
function openModal(html) {
  const overlay = document.getElementById('modalOverlay');
  const modal   = document.getElementById('modalBox');
  modal.innerHTML = html;
  overlay.classList.add('active');
  modal.classList.add('active');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('active');
  document.getElementById('modalBox').classList.remove('active');
}

// ─── Auth state dans la UI ────────────────────────────────────
const _iconProfil = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`;

function updateAuthUI() {
  const el   = document.getElementById('navUser');
  const hint = document.getElementById('heroLoginHint');
  if (!el) return;
  if (AppState.user.isGuest) {
    el.innerHTML = `<button class="nav-account-btn" onclick="openAuthModal()" aria-label="Se connecter" title="Se connecter">${_iconProfil}</button>`;
    if (hint) hint.style.display = '';
  } else {
    const prenom = AppState.user.displayName ? AppState.user.displayName.split(' ')[0] : 'Mon compte';
    el.innerHTML = `<button class="nav-account-btn nav-account-btn--connected" onclick="openProfileMenu()" aria-label="Mon compte" title="Bonjour ${prenom}">${_iconProfil}</button>`;
    if (hint) hint.style.display = 'none';
  }
}

// ─── Menu hamburger ───────────────────────────────────────────
function toggleMobileMenu() {
  document.getElementById('navLinks').classList.toggle('open');
  document.getElementById('hamburger').classList.toggle('open');
}

// ─── Tiroir hamburger (Phase 1) ───────────────────────────────
function openDrawer() {
  const d = document.getElementById('appDrawer');
  const o = document.getElementById('drawerOverlay');
  const h = document.getElementById('hamburger');
  if (!d || !o) return;
  d.removeAttribute('inert');
  o.hidden = false;
  requestAnimationFrame(() => { o.classList.add('open'); d.classList.add('open'); });
  d.setAttribute('aria-hidden', 'false');
  if (h) h.setAttribute('aria-expanded', 'true');
  document.body.classList.add('drawer-open');
  // Lien connexion/déconnexion selon l'état
  const authLink = document.getElementById('drawerAuthLink');
  if (authLink) authLink.textContent = (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid) ? 'Se déconnecter' : 'Se connecter';
  setTimeout(() => { document.getElementById('drawerClose')?.focus(); }, 60);
}
function closeDrawer() {
  const d = document.getElementById('appDrawer');
  const o = document.getElementById('drawerOverlay');
  const h = document.getElementById('hamburger');
  if (!d || !o) return;
  d.classList.remove('open'); o.classList.remove('open');
  d.setAttribute('inert', '');
  d.setAttribute('aria-hidden', 'true');
  if (h) h.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('drawer-open');
  setTimeout(() => { o.hidden = true; }, 300);
  if (h) h.focus();
}
// Accordéons du menu : une seule rubrique ouverte à la fois
function toggleDrawerSection(btn) {
  const acc = btn.closest('.drawer-acc');
  const body = document.getElementById(btn.getAttribute('aria-controls'));
  const isOpen = btn.getAttribute('aria-expanded') === 'true';
  const list = acc && acc.parentElement;
  if (!isOpen && list) {
    list.querySelectorAll('.drawer-acc.open').forEach(a => {
      if (a === acc) return;
      const hb = a.querySelector('.drawer-acc-head');
      const bd = a.querySelector('.drawer-acc-body');
      if (hb) hb.setAttribute('aria-expanded', 'false');
      a.classList.remove('open');
      if (bd) { bd.style.maxHeight = bd.scrollHeight + 'px'; requestAnimationFrame(() => { bd.style.maxHeight = '0px'; }); }
    });
  }
  btn.setAttribute('aria-expanded', String(!isOpen));
  if (acc) acc.classList.toggle('open', !isOpen);
  if (!body) return;
  if (isOpen) {
    body.style.maxHeight = body.scrollHeight + 'px';
    requestAnimationFrame(() => { body.style.maxHeight = '0px'; });
  } else {
    body.style.maxHeight = body.scrollHeight + 'px';
    body.addEventListener('transitionend', function te() { body.style.maxHeight = 'none'; body.removeEventListener('transitionend', te); });
  }
}
// Connexion / déconnexion depuis le menu
function drawerAuthAction() {
  const loggedIn = (typeof AppState !== 'undefined' && AppState.user && AppState.user.uid);
  closeDrawer();
  if (loggedIn) { if (typeof Auth !== 'undefined' && Auth.signOut) Auth.signOut(); }
  else { if (typeof openAuthModal === 'function') openAuthModal(); }
}

// ─── Initialisation principale ────────────────────────────────
// ─── Capture du code parrainage dans l'URL (?ref=GU-XXXXX) ───
function _captureReferralCode() {
  const params = new URLSearchParams(window.location.search);
  const ref    = params.get('ref');
  if (ref && /^GU-[A-Z0-9]{5}$/.test(ref)) {
    sessionStorage.setItem('glow_pending_ref', ref);
    // Nettoyer l'URL sans recharger la page
    const clean = new URL(window.location.href);
    clean.searchParams.delete('ref');
    window.history.replaceState({}, '', clean.toString());
    console.log('[Referral] Code capturé:', ref);
  }
}

async function initApp() {
  _captureReferralCode();
  console.log('[GLOW UP] Initialisation Phase 0…');

  // Purge du cache localStorage produits (catalogue remis à zéro)
  localStorage.removeItem('glow_products_manual');

  // 0. Listeners UI en premier — indépendants du chargement des données
  setupGlobalListeners();
  TryOn.setupCapture();
  applyMakeupFlag();   // masque les entrées make-up si le flag est off

  // 1. Chargement du catalogue produits + règles (en parallèle)
  await Promise.all([
    ProductCatalog.load(),
    RulesEngine.loadRules(),
    (typeof SpfEngine !== 'undefined' ? SpfEngine.load() : Promise.resolve()),
    (typeof AgeGuard !== 'undefined' ? AgeGuard.load() : Promise.resolve())
  ]);

  console.log(`[GLOW UP] Catalogue chargé : ${AppState.products.catalog.length} produits actifs`);

  // 2. Auth Firebase
  if (typeof Auth !== 'undefined') Auth.init();
  updateAuthUI(); // Afficher le bouton immédiatement, même sans Firebase

  // 3. Profil — restaurer si existant, sinon reset questionnaire
  const _profileRestored = typeof RoutineSaver !== 'undefined' && RoutineSaver.restoreProfile();
  if (!_profileRestored) {
    Questionnaire.reset(); // Nouveau visiteur : questionnaire vierge
  } else {
    RoutineSaver.showResumeBanner(); // Visiteur connu : bannière de reprise
  }

  // 4. (listeners déjà attachés en step 0)

  // 5. Affichage écran home (sauf si la personne a déjà ouvert un autre écran pendant le chargement)
  const _cur = document.querySelector('.screen.active');
  if (!_cur || _cur.id === 'screen-home') showScreen('home');

  // 6. Rendu grille featured sur home
  renderFeaturedHome();

  // 7. Bannière de reprise si une routine est sauvegardée
  if (typeof RoutineSaver !== 'undefined') RoutineSaver.showResumeBanner();

  // 8. Retour depuis Stripe Checkout
  if (typeof Subscription !== 'undefined') Subscription.handleCheckoutReturn();
}

function setupGlobalListeners() {
  // Fermer modal au clic overlay
  document.getElementById('modalOverlay')?.addEventListener('click', closeModal);

  // Tiroir hamburger : fermeture avec la touche Échap (l'ouverture est gérée en onclick)
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) closeDrawer();
  });
  // Piège de focus clavier : Tab reste dans le tiroir tant qu'il est ouvert
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !document.body.classList.contains('drawer-open')) return;
    const d = document.getElementById('appDrawer'); if (!d) return;
    const foc = [...d.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.disabled && el.offsetParent !== null);
    if (!foc.length) return;
    const first = foc[0], last = foc[foc.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // Fermer menu mobile au clic lien
  document.querySelectorAll('.nav-link').forEach(l => {
    l.addEventListener('click', () => {
      document.getElementById('navLinks').classList.remove('open');
      document.getElementById('hamburger').classList.remove('open');
    });
  });
}

// ─── Home — produits vedettes ─────────────────────────────────
function renderFeaturedHome() {
  const grid = document.getElementById('featuredGrid');
  if (!grid) return;
  const cat = AppState.products.catalog || [];

  // Pool éligible : bien notés (4,5+) ou tagués vedette, actifs. On privilégie ceux avec image.
  const eligible = cat.filter(p => (p.active !== false) && (((p.rating || 0) >= 4.5) || p.isFeatured));
  const withImg  = eligible.filter(p => p.imageUrl);
  let pool = withImg.length >= 4 ? withImg : (eligible.length ? eligible : cat.filter(p => p.isFeatured));

  if (!pool.length) {
    grid.innerHTML = '<p class="empty-state">Aucun produit vedette pour le moment.</p>';
    return;
  }

  // Rotation automatique chaque semaine (déterministe pour tous, variée & multi-marques)
  const week = Math.floor(Date.now() / (7 * 24 * 3600 * 1000)); // n° de semaine depuis 1970
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h; };
  const mix  = x => { x = (x ^ (x >>> 16)) >>> 0; x = Math.imul(x, 2246822507) >>> 0; x = (x ^ (x >>> 13)) >>> 0; x = Math.imul(x, 3266489909) >>> 0; return (x ^ (x >>> 16)) >>> 0; };
  const wmask = mix(week);
  const scored = pool.map(p => ({ p, h: mix(hash(String(p.id)) ^ wmask) })).sort((a, b) => a.h - b.h);

  const featured = [], brands = new Set();
  for (const { p } of scored) {                       // 1er passage : max 1 produit par marque
    const b = (p.brand || '').toLowerCase();
    if (b && brands.has(b)) continue;
    featured.push(p); brands.add(b);
    if (featured.length >= 4) break;
  }
  if (featured.length < 4) {                           // complète si peu de marques
    for (const { p } of scored) { if (!featured.includes(p)) { featured.push(p); if (featured.length >= 4) break; } }
  }

  grid.innerHTML = featured.map(p => ProductCatalog.renderCard(p)).join('');
}

// ─── Catalogue — filtres (besoin · marque · budget · tri) + rendu ──────────
function _shopFilters() {
  const f = AppState.products.filters;
  if (!f.concern) f.concern = 'all';
  if (!f.budget)  f.budget  = 'all';
  if (!f.sort)    f.sort    = 'relevance';
  return f;
}
// Marque canonique : fusionne les doublons (ANUA/Anua, KIKO MILANO/Kiko Milano,
// Médicube/Medicube, e.l.f./E.L.F.…) et retire la partie « produit » après un tiret.
function _canonBrand(b) {
  return (b || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[-–—].*$/, '')
    .replace(/\b(cosmetics?|professional makeup|beauty)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}
function _brandGroups() {
  const map = new Map();
  (AppState.products.catalog || []).forEach(p => {
    const key = _canonBrand(p.brand);
    if (!key) return;
    const disp = (p.brand || '').trim();
    const nice = s => s && s !== s.toUpperCase() && s !== s.toLowerCase();
    const cur = map.get(key);
    if (!cur) map.set(key, { display: disp, count: 1 });
    else { cur.count++; if (nice(disp) && !nice(cur.display)) cur.display = disp; }
  });
  return [...map.entries()].map(([key, v]) => ({ key, display: v.display, count: v.count }))
    .sort((a, b) => a.display.localeCompare(b.display, 'fr'));
}
function renderShopBrandSelect() {
  const sel = document.getElementById('shopBrandSel');
  if (!sel) return;
  const cur = _shopFilters().brand || 'all';
  sel.innerHTML = '<option value="all">Toutes les marques</option>' +
    _brandGroups().map(g => `<option value="${g.key}"${g.key === cur ? ' selected' : ''}>${g.display}</option>`).join('');
}
function renderNeedChips() {
  const box = document.getElementById('shopNeedChips');
  if (!box || typeof SkinConcern === 'undefined') return;
  const cur = _shopFilters().concern || 'all';
  box.innerHTML =
    `<button class="need-chip${cur === 'all' ? ' active' : ''}" onclick="filterShopConcern('all')">Tous</button>` +
    SkinConcern.CONCERNS.map(c =>
      `<button class="need-chip${cur === c.key ? ' active' : ''}" onclick="filterShopConcern('${c.key}')">${c.label}</button>`
    ).join('');
}

function renderShop() {
  const grid = document.getElementById('shopGrid');
  if (!grid) return;
  const f = _shopFilters();
  let list;
  if (f.category === 'all')           list = AppState.products.catalog;
  else if (f.category === 'featured') list = AppState.products.catalog.filter(p => p.isFeatured);
  else if (f.category === 'h2o')      list = AppState.products.catalog.filter(p => p.badge === 'h2o');
  else if (f.category === 'vitc')     list = AppState.products.catalog.filter(p => p.badge === 'vitc' || p.badge === 'vitc-spf');
  else                                list = AppState.products.catalog.filter(p => p.category === f.category);
  if (f.brand && f.brand !== 'all')   list = list.filter(p => _canonBrand(p.brand) === f.brand);
  if (f.budget && f.budget !== 'all') {
    const [lo, hi] = f.budget.split('-').map(Number);
    list = list.filter(p => p.price != null && p.price >= lo && p.price <= hi);
  }
  // « Quel est ton besoin ? » → classement par actifs pertinents (table centrale)
  if (f.concern && f.concern !== 'all' && typeof SkinConcern !== 'undefined') {
    list = SkinConcern.rankForConcern(list, f.concern);
  }
  if (f.sort === 'new') {
    list = [...list].sort((a, b) => String(b.curatedAt || '').localeCompare(String(a.curatedAt || '')) ||
      ((parseInt(String(b.id).replace(/\D/g, '')) || 0) - (parseInt(String(a.id).replace(/\D/g, '')) || 0)));
  } else if (f.sort === 'rating') {
    list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  }
  grid.innerHTML = list.length
    ? list.map(p => ProductCatalog.renderCard(p)).join('')
    : '<p class="empty-state">Aucun produit pour ces filtres. Essaie d\'en retirer un.</p>';
}

function filterShopConcern(key) { _shopFilters().concern = key; renderNeedChips(); renderShop(); }
function filterShopBudget(v)    { _shopFilters().budget  = v;   renderShop(); }
function filterShopSort(v)      { _shopFilters().sort    = v;   renderShop(); }

function filterShop(cat) {
  AppState.products.filters.category = cat;
  document.querySelectorAll('[data-cat]').forEach(t =>
    t.classList.toggle('active', t.dataset.cat === cat));
  renderCatExplainer(cat);
  renderShop();
}

function filterShopBrand(brand) { _shopFilters().brand = brand; renderShop(); }

function toggleSidebarGroup(id) {
  document.getElementById(id)?.classList.toggle('collapsed');
}

function toggleShopSidebar() {
  document.getElementById('shopSidebarBody')?.classList.toggle('open');
}

// ─── Bannière explicative par catégorie ───────────────────────
const CAT_EXPLAINERS = {
  serum: `
    <div class="cat-explainer serum-explainer">
      <div class="cat-explainer-header">
        <span class="cat-explainer-title">⚡ Sérum Vitamine C — Comprends l'essentiel</span>
      </div>
      <div class="radical-flow">
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float">☀️</span>
          <span class="radical-label">Soleil</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float" style="animation-delay:.3s">🏙️</span>
          <span class="radical-label">Pollution</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float" style="animation-delay:.6s">😤</span>
          <span class="radical-label">Stress</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-molecule">
          <span class="radical-emoji anim-pulse">💥</span>
          <span class="radical-label">Radicaux libres</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-damage">
          <span class="radical-emoji anim-shake">🧬</span>
          <span class="radical-label">Vieillissement</span>
        </div>
      </div>
      <div class="radical-solution">
        <span class="radical-emoji anim-glow">🛡️</span>
        <div>
          <strong>La Vitamine C neutralise !</strong>
          <p>Elle capture les radicaux libres avant qu'ils n'endommagent tes cellules et illumine le teint ✨</p>
        </div>
      </div>
      <p class="radical-detail">Les <strong>radicaux libres</strong> sont des molécules instables générées par le soleil, la pollution et le stress. Elles volent des électrons aux cellules de ta peau, accélèrent le vieillissement et ternissent le teint. La Vitamine C les neutralise en les stabilisant — ta peau reste protégée, lumineuse et jeune.</p>
    </div>`,

  cleanser: `
    <div class="cat-explainer cleanser-explainer">
      <div class="cat-explainer-header">
        <span class="cat-explainer-title">🫧 Démaquillant — Le conseil des dermatologues</span>
      </div>
      <div class="radical-flow">
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float">💄</span>
          <span class="radical-label">Maquillage</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float" style="animation-delay:.3s">🌫️</span>
          <span class="radical-label">Sébum & pollution</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float" style="animation-delay:.6s">🦠</span>
          <span class="radical-label">Impuretés</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-molecule">
          <span class="radical-emoji anim-pulse">🫧</span>
          <span class="radical-label">Démaquillage doux</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-damage">
          <span class="radical-emoji anim-glow">✨</span>
          <span class="radical-label">Barrière intacte</span>
        </div>
      </div>
      <p class="radical-detail">
        Les dermatologues recommandent d'utiliser un <strong>démaquillant doux</strong>, <strong>non comédogène</strong> et <strong>sans alcool ni parfum</strong>, afin de respecter la <strong>barrière cutanée</strong>, surtout pour les <strong>peaux sensibles</strong>.
        Les <strong>eaux micellaires</strong>, <strong>huiles nettoyantes légères</strong> ou <strong>baumes démaquillants</strong> sont souvent conseillés car ils éliminent efficacement <strong>maquillage, sébum et pollution</strong> sans agresser la peau.
        Un <strong>démaquillage quotidien</strong>, suivi d'un <strong>nettoyant doux</strong>, est essentiel pour maintenir une <strong>bonne hygiène de la peau</strong> et prévenir les <strong>irritations ou les imperfections</strong>.
      </p>
    </div>`,

  spf: `
    <div class="cat-explainer spf-explainer">
      <div class="cat-explainer-header">
        <span class="cat-explainer-title">☀️ Protection Solaire — Le soin anti-âge n°1</span>
      </div>
      <div class="radical-flow">
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float">☀️</span>
          <span class="radical-label">UVA (rides)</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float" style="animation-delay:.4s">🔆</span>
          <span class="radical-label">UVB (coups de soleil)</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-molecule">
          <span class="radical-emoji anim-pulse">🛡️</span>
          <span class="radical-label">SPF 30 / 50</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-damage">
          <span class="radical-emoji anim-glow">💆‍♀️</span>
          <span class="radical-label">Peau protégée</span>
        </div>
      </div>
      <p class="radical-detail">Le SPF est l'investissement beauté le plus rentable : il prévient 80% du vieillissement cutané lié au soleil. UVA = rides & taches, UVB = coups de soleil. SPF30 bloque 97% des UVB, SPF50 bloque 98%. À appliquer <strong>chaque matin</strong>, par tous les temps.</p>
    </div>`,

  lipbalm: `
    <div class="cat-explainer lipbalm-explainer">
      <div class="cat-explainer-header">
        <span class="cat-explainer-icon">💋</span>
        <div>
          <h3>Baume à Lèvres</h3>
          <p>La zone la plus vulnérable de ton visage — et la plus négligée</p>
        </div>
      </div>
      <div class="radical-flow">
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float">🌬️</span>
          <span class="radical-label">Froid & vent</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-pulse">☀️</span>
          <span class="radical-label">UV (sans mélanine)</span>
        </div>
        <div class="radical-aggressor">
          <span class="radical-emoji anim-shake">💧</span>
          <span class="radical-label">Déshydratation</span>
        </div>
        <div class="radical-solution">
          <span class="radical-emoji anim-glow">🫧</span>
          <span class="radical-label">Baume réparateur</span>
        </div>
      </div>
      <p class="radical-detail">Les lèvres n'ont <strong>ni mélanine protectrice, ni glandes sébacées</strong> — elles sont 4× plus exposées au dessèchement que le reste du visage. Un baume à la Cire d'Abeille (Cera Alba) ou au Karité (Butyrospermum Parkii) appliqué matin et soir répare et prévient les gerçures. Bonus : certains avec SPF 15 protègent aussi des UV.</p>
    </div>`,

  nightmask: `
    <div class="cat-explainer nightmask-explainer">
      <div class="cat-explainer-header">
        <span class="cat-explainer-title">🌙 Masque de Nuit — Répare pendant que tu dors</span>
      </div>
      <div class="radical-flow">
        <div class="radical-aggressor">
          <span class="radical-emoji anim-float">🌙</span>
          <span class="radical-label">Nuit</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-molecule">
          <span class="radical-emoji anim-pulse">✨</span>
          <span class="radical-label">Actifs nocturnes</span>
        </div>
        <div class="radical-arrow">→</div>
        <div class="radical-damage">
          <span class="radical-emoji anim-glow">💎</span>
          <span class="radical-label">Glass Skin au réveil</span>
        </div>
      </div>
      <p class="radical-detail">La nuit, la peau entre en <strong>mode régénération</strong> : le renouvellement cellulaire est multiplié par 3, le flux sanguin augmente et la barrière cutanée se répare. Le masque de nuit forme un <strong>film occlusif léger</strong> qui amplifie la pénétration des actifs (Collagène, Acide Hyaluronique, Peptides) et prévient la <strong>perte insensible en eau (TEWL)</strong>. Résultat au réveil : peau repulpée, élastique et lumineuse — l'effet <em>Glass Skin</em> coréen.</p>
    </div>`
};

function renderCatExplainer(cat) {
  const el = document.getElementById('catExplainer');
  if (!el) return;
  el.innerHTML = CAT_EXPLAINERS[cat] || '';
}

// ─── Produits recommandés ─────────────────────────────────────
function renderRecommendedProducts() {
  const grid = document.getElementById('recommendedGrid');
  if (!grid) return;
  const list = AppState.products.recommended;
  if (!list || list.length === 0) {
    grid.innerHTML = '<p class="empty-state">Complète le questionnaire pour voir tes recommandations.</p>';
    return;
  }
  grid.innerHTML = list.map(p => ProductCatalog.renderCard(p, { showTryOn: !!(window.GLOW_FEATURES && window.GLOW_FEATURES.tryOn) })).join('');
}

// ─── Navigation capture → analyse ou questionnaire ────────────
async function handleCaptureNext() {
  if (!AppState.face.photo) {
    showToast('Une photo est nécessaire pour personnaliser ta routine ✦', 'info', 3500);
    return;
  }

  if (sessionStorage.getItem('glow_resume_questionnaire') === '1') {
    sessionStorage.removeItem('glow_resume_questionnaire');
    // Mode questionnaire skincare → analyse silencieuse, pas d'écran intermédiaire
    AppState.face.skinAnalysis = null;
    AppState.face.landmarks = null;   // nouvelle photo → le visage est repéré à nouveau (sinon l'ancien repérage serait réutilisé)
    try {
      if (typeof SkinAnalysis !== 'undefined') {
        const result = await SkinAnalysis.analyzeFromPhoto(AppState.face.photo);
        if (result) AppState.face.skinAnalysis = result;
      }
    } catch {}
    // Le score entre dans l'historique (Skin Journey)
    try { if (AppState.face.skinAnalysis && typeof SkinJourney !== 'undefined') SkinJourney.captureAnalysis({ silent: true, hasMakeup: !!AppState.face.hasMakeup }); } catch {}
    showScreen('questionnaire');
    if (typeof Questionnaire !== 'undefined') Questionnaire.resumeFromPhoto();
    return;
  }

  // « Refaire mon analyse de peau » (photo seulement, sans le questionnaire)
  if (sessionStorage.getItem('glow_retake') === '1' && typeof SkinRetake !== 'undefined') {
    SkinRetake.onCaptured();
    return;
  }

  AppState.face.skinAnalysis = null;
  AppState.face.landmarks = null;
  showScreen('skin-analysis');
}

// ─── Passer la photo depuis la capture (bouton skip) ──────────
function _captureSkip() {
  if (sessionStorage.getItem('glow_retake') === '1' && typeof SkinRetake !== 'undefined') { SkinRetake.cancel(); return; }
  if (sessionStorage.getItem('glow_resume_questionnaire') === '1') {
    sessionStorage.removeItem('glow_resume_questionnaire');
    showScreen('questionnaire');
    setTimeout(() => Questionnaire.skipPhoto(), 50);
  } else {
    Questionnaire.startSkincare();
  }
}

// ─── Lancer le flow principal ─────────────────────────────────
// Bouton home "Faire mon analyse" → écran de choix skincare/makeup
function startGlowUp() {
  // Make-up désactivé : plus de choix, on va droit au skincare
  if (!MAKEUP_ENABLED) { goToSkincare(); return; }
  if (AppState.user?.isGuest) {
    Auth.openRequiredAuthModal(() => showScreen('routine-choice'));
    return;
  }
  showScreen('routine-choice');
}

// Navbar "Skincare" → questionnaire skincare directement
function goToSkincare() {
  if (AppState.user?.isGuest) {
    Auth.openRequiredAuthModal(() => _proceedToSkincare());
    return;
  }
  _proceedToSkincare();
}

function _proceedToSkincare() {
  const plan        = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
  const freeChoice  = AppState.user?.freeRoutineChoice;

  // Choix gratuit persisté = makeup → skincare verrouillée
  if (plan === 'free' && freeChoice === 'makeup') {
    Subscription.showPaywall('routine_second');
    return;
  }
  // Compat ancien comportement (session courante sans Firestore)
  if (plan === 'free' && !freeChoice && AppState.routineChoice === 'makeup') {
    Subscription.showPaywall('routine_second');
    return;
  }
  AppState.routineChoice = 'skincare';
  // Routine déjà enregistrée → proposer de la reprendre ou d'en générer une nouvelle
  if (typeof RoutineSaver !== 'undefined' && RoutineSaver.hasSavedRoutine('skincare')) {
    _routineResumeModal('skincare');
    return;
  }
  Questionnaire.startSkincare();
}

// Modal : reprendre la routine enregistrée ou en générer une nouvelle
function _routineResumeModal(type) {
  const label = type === 'skincare' ? 'skincare' : 'make-up';
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <div class="routine-resume-modal">
      <div class="rr-icon">✨</div>
      <h2 class="rr-title">Votre routine ${label}<br>est déjà enregistrée</h2>
      <p class="rr-sub">Que souhaitez-vous faire ?</p>
      <button class="btn-orange-cta rr-btn" onclick="closeModal(); RoutineSaver.resumeSaved('${type}')">
        🧡 Reprendre ma routine actuelle
      </button>
      <button class="btn btn-outline rr-btn" onclick="_newRoutineModal('${type}')">
        ✨ Générer une nouvelle routine
      </button>
    </div>`);
}

// Modal : nouvelle routine → refaire l'analyse ou mettre à jour les besoins
function _newRoutineModal(type) {
  // Compte gratuit ayant déjà généré sa routine → paywall (routines illimitées)
  if (typeof Subscription !== 'undefined' && !Subscription.canGenerateRoutine()) {
    closeModal();
    Subscription.showRoutineLimit();
    return;
  }
  AppState.routineChoice = type;
  const redoFn   = type === 'skincare' ? 'Questionnaire.startSkincare(false)' : 'Questionnaire.startMakeup(false)';
  const updateFn = type === 'skincare' ? 'Questionnaire.startSkincare(true)'  : 'Questionnaire.startMakeup(true)';
  const hasAnalysis = !!AppState?.face?.skinAnalysis;
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <div class="routine-resume-modal">
      <div class="rr-icon">✨</div>
      <h2 class="rr-title">Générer une nouvelle<br>routine ${type === 'skincare' ? 'skincare' : 'make-up'}</h2>
      <p class="rr-sub">Comment veux-tu repartir ?</p>
      <button class="btn-orange-cta rr-btn" onclick="closeModal(); ${redoFn}">
        📸 Refaire mon analyse photo
      </button>
      ${hasAnalysis ? `
      <button class="btn btn-outline rr-btn" onclick="closeModal(); ${updateFn}">
        ✏️ Mettre à jour mes besoins
      </button>` : ''}
    </div>`);
}

// Navbar "Make-up" → questionnaire makeup directement
function goToMakeup() {
  // Make-up désactivé temporairement → on bascule sur le skincare
  if (!MAKEUP_ENABLED) { goToSkincare(); return; }
  if (AppState.user?.isGuest) {
    Auth.openRequiredAuthModal(() => _proceedToMakeup());
    return;
  }
  _proceedToMakeup();
}

function _proceedToMakeup() {
  const plan        = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
  const freeChoice  = AppState.user?.freeRoutineChoice;

  // Choix gratuit persisté = skincare → makeup verrouillée
  if (plan === 'free' && freeChoice === 'skincare') {
    Subscription.showPaywall('routine_second');
    return;
  }
  if (plan === 'free' && !freeChoice && AppState.routineChoice === 'skincare') {
    Subscription.showPaywall('routine_second');
    return;
  }
  AppState.routineChoice = 'makeup';
  // Routine make-up déjà enregistrée → proposer reprise ou nouvelle
  if (typeof RoutineSaver !== 'undefined' && RoutineSaver.hasSavedRoutine('makeup')) {
    _routineResumeModal('makeup');
    return;
  }
  Questionnaire.startMakeup();
}

// ─── Écran de choix de routine ────────────────────────────────
function initRoutineChoiceScreen() {
  const choice   = AppState.routineChoice;
  const isLocked = typeof Subscription !== 'undefined' ? !Subscription.isPlan('glow') : true;

  const lockSkincare = document.getElementById('lockSkincare');
  const lockMakeup   = document.getElementById('lockMakeup');
  const note         = document.getElementById('routineChoiceNote');
  const cardSkincare = document.getElementById('choiceCardSkincare');
  const cardMakeup   = document.getElementById('choiceCardMakeup');

  if (!lockSkincare) return;

  // Réinitialiser l'état visuel
  [lockSkincare, lockMakeup].forEach(el => el.style.display = 'none');
  [cardSkincare, cardMakeup].forEach(el => el.classList.remove('choice-card--locked', 'choice-card--selected'));
  if (note) note.style.display = 'none';

  // Si un choix a déjà été fait et que premium est verrouillé
  if (choice && isLocked) {
    const lockEl  = choice === 'skincare' ? lockMakeup   : lockSkincare;
    const lockCard= choice === 'skincare' ? cardMakeup   : cardSkincare;
    const freeCard= choice === 'skincare' ? cardSkincare : cardMakeup;
    lockEl.style.display = 'flex';
    lockCard.classList.add('choice-card--locked');
    freeCard.classList.add('choice-card--selected');
    if (note) note.style.display = 'block';
  }
}

async function _saveFreeRoutineChoice(choice) {
  if (!AppState.user?.uid || typeof firebase === 'undefined') return;
  try {
    AppState.user.freeRoutineChoice = choice;
    const db = firebase.firestore();
    await db.collection('users').doc(AppState.user.uid).set(
      { subscription: { freeRoutineChoice: choice } },
      { merge: true }
    );
    console.log('[RoutineChoice] Choix sauvegardé:', choice);
  } catch (e) {
    console.warn('[RoutineChoice] Erreur save:', e.message);
  }
}

function pickRoutine(type) {
  if (type === 'makeup' && !MAKEUP_ENABLED) { goToSkincare(); return; }
  const plan     = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
  const isLocked = !Subscription.isPlan('glow');
  const freeChoice = AppState.user?.freeRoutineChoice;

  // Choix persisté différent → paywall
  if (plan === 'free' && freeChoice && freeChoice !== type) {
    Subscription.showPaywall('routine_second');
    return;
  }
  // Session courante — autre choix déjà fait
  if (AppState.routineChoice && AppState.routineChoice !== type && isLocked) {
    Subscription.showPaywall('routine_second');
    return;
  }

  AppState.routineChoice = type;

  // Sauvegarder le choix gratuit dans Firestore (une seule fois)
  if (plan === 'free' && !freeChoice && AppState.user?.uid) {
    _saveFreeRoutineChoice(type);
  }

  if (type === 'skincare') {
    Questionnaire.startSkincare();
  } else {
    Questionnaire.startMakeup();
  }
}

// ─── Skin Journey — accès abonnés ─────────────────────────────
function goToSkinJourney() {
  if (!AppState.user || AppState.user.isGuest) {
    Auth.openRequiredAuthModal(() => goToSkinJourney());
    return;
  }
  const plan = typeof Subscription !== 'undefined' ? Subscription.getPlan() : 'free';
  if (plan !== 'glow' && plan !== 'glowplus') {
    Subscription.showPaywall('routine_second');
    return;
  }
  showScreen('journey');
}

// ─── Paywall ──────────────────────────────────────────────────
function openPaywallModal() {
  if (typeof Subscription !== 'undefined') Subscription.showPaywall('routine_second');
}

document.addEventListener('DOMContentLoaded', initApp);
