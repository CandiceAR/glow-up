/* ============================================================
   campaign.js — D'où viennent les inscriptions (Reels, posts…) — demande de Candice (14/12/2026).
   1) À l'arrivée : si l'adresse contient des paramètres UTM (ex. ?utm_source=instagram&utm_medium=reel&utm_campaign=sephorakids),
      on les garde LE TEMPS DE LA VISITE (sessionStorage, effacé à la fermeture de l'onglet). Rien d'autre n'est lu.
   2) À la création d'un compte : on enregistre sur SA fiche (users/{uid}.signupSource) la source, le support et le nom de campagne,
      avec la date. Seulement ces trois mots : ni adresse IP, ni appareil. Sans lien de campagne : rien n'est ajouté.
   3) Google Analytics (seulement si les cookies sont acceptés, via js/analytics.js) : événements
        sign_up                    — un compte est créé (méthode : email / google / apple)
        analyse_routine_terminee   — le résultat d'« Analyser ma routine » s'affiche (matin / soir)
        routine_generee            — une routine est créée
      Jamais de donnée de peau ni de santé dans ces événements.
   ============================================================ */
const Campaign = (() => {
  'use strict';
  const KEY = 'glow_utm_v1';
  const clean = v => String(v == null ? '' : v).toLowerCase().trim().replace(/[^a-z0-9_\-.]/g, '').slice(0, 40);

  // ── 1) Paramètres de campagne de la visite ──
  function capture() {
    try {
      const p = new URLSearchParams(window.location.search);
      const source = clean(p.get('utm_source')), medium = clean(p.get('utm_medium')), campaign = clean(p.get('utm_campaign'));
      if (!source && !campaign) return;
      if (sessionStorage.getItem(KEY)) return;   // la PREMIÈRE campagne de la visite compte
      sessionStorage.setItem(KEY, JSON.stringify({ source, medium, campaign }));
    } catch (e) { /* stockage indisponible : on n'enregistre rien */ }
  }
  function current() {
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return c && (c.source || c.campaign) ? c : null; } catch (e) { return null; }
  }

  // ── 3) Événements Google Analytics (js/analytics.js n'envoie rien sans accord cookies) ──
  function event(name, params) {
    try {
      const c = current(), p = Object.assign({}, params || {});
      if (c && c.campaign) p.campagne = c.campaign;
      if (window.Track && typeof window.Track.ga === 'function') window.Track.ga(name, p);
    } catch (e) { /* jamais bloquant */ }
  }

  // ── 2) Nouveau compte : événement « sign_up » + campagne enregistrée sur la fiche (une seule fois par compte) ──
  // Appelée à chaque connexion (js/auth.js) : on ne réagit qu'à un compte créé il y a moins de 3 minutes.
  function onSignIn(user) {
    try {
      if (!user || !user.uid || !user.metadata) return;
      const created = Date.parse(user.metadata.creationTime || '');
      if (!created || Date.now() - created > 3 * 60 * 1000) return;
      const flag = 'glow_signup_seen_' + user.uid;
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, '1');
      const pid = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || 'password';
      const method = pid === 'google.com' ? 'google' : pid === 'apple.com' ? 'apple' : 'email';
      event('sign_up', { method });
      const c = current();
      if (c && typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        firebase.firestore().collection('users').doc(user.uid).set(
          { signupSource: { source: c.source || '', medium: c.medium || '', campaign: c.campaign || '', at: new Date().toISOString() } },
          { merge: true }
        ).catch(() => {});
      }
    } catch (e) { /* jamais bloquant */ }
  }

  capture();
  return { capture, current, event, onSignIn };
})();
if (typeof window !== 'undefined') window.Campaign = Campaign;
