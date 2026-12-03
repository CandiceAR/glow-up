/* ============================================================
   firestoreProfile.js — Sauvegarde du profil utilisateur sur Firestore
   Permet la synchronisation cross-device (téléphone ↔ ordi)
   ============================================================ */

'use strict';

const FirestoreProfile = (() => {

  let db = null;

  function init(firestoreInstance) {
    db = firestoreInstance;
    console.log('[FirestoreProfile] Firestore initialisé ✓');
  }

  // ─── Sauvegarder le profil sur Firestore ─────────────────────
  // Retourne { ok, signedIn, error } : l'appelant peut prévenir l'utilisatrice si l'écriture échoue (jamais d'échec silencieux).
  async function save(uid, profileData) {
    if (!db || !uid) return { ok: true, signedIn: false };      // pas connectée : sauvegarde locale seulement
    try {
      // Firestore refuse les valeurs « undefined » : on nettoie (même résultat que la copie locale)
      const clean = JSON.parse(JSON.stringify(profileData));
      const size = JSON.stringify(clean).length;
      if (size > 900000) console.error('[FirestoreProfile] profil très volumineux (' + Math.round(size / 1024) + ' Ko) : la limite Firestore est de 1 Mo');
      await db.collection('users').doc(uid).set({
        profile:   clean,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      console.log('[FirestoreProfile] Profil sauvegardé sur Firestore ✓');
      return { ok: true, signedIn: true };
    } catch (e) {
      console.error('[FirestoreProfile] Écriture Firestore ÉCHOUÉE :', e && e.message, e && e.code);
      return { ok: false, signedIn: true, error: (e && (e.code || e.message)) || 'erreur' };
    }
  }

  // ─── Suivi du cycle (données de santé) : champ SÉPARÉ users/{uid}.cycle, jamais dans « profile » ──
  // Retournent { ok, error } : l'écran prévient l'utilisatrice en cas d'échec. Seule l'utilisatrice peut lire et écrire son document (règles Firestore).
  async function saveCycle(uid, cycle) {
    if (!db || !uid) return { ok: true, signedIn: false };
    try {
      await db.collection('users').doc(uid).set({ cycle: JSON.parse(JSON.stringify(cycle)) }, { merge: true });
      return { ok: true };
    } catch (e) { console.error('[FirestoreProfile] saveCycle ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: (e && (e.code || e.message)) || 'erreur' }; }
  }
  async function loadCycle(uid) {
    if (!db || !uid) return null;
    try { const doc = await db.collection('users').doc(uid).get(); return (doc.exists && doc.data().cycle) ? doc.data().cycle : null; }
    catch (e) { console.error('[FirestoreProfile] loadCycle ÉCHOUÉ :', e && e.message); return null; }
  }
  async function deleteCycle(uid) {
    if (!db || !uid) return { ok: true, signedIn: false };
    try {
      await db.collection('users').doc(uid).set({ cycle: firebase.firestore.FieldValue.delete() }, { merge: true });
      return { ok: true };
    } catch (e) { console.error('[FirestoreProfile] deleteCycle ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: (e && (e.code || e.message)) || 'erreur' }; }
  }

  // ─── Historique « Mes routines » : champ users/{uid}.routineHistory (un TABLEAU : remplacé en entier à chaque écriture, jamais de reste d'une routine effacée) ───
  async function saveRoutineHistory(uid, list) {
    if (!db || !uid) return { ok: true, signedIn: false };
    try { await db.collection('users').doc(uid).set({ routineHistory: JSON.parse(JSON.stringify(list || [])) }, { merge: true }); return { ok: true }; }
    catch (e) { console.error('[FirestoreProfile] saveRoutineHistory ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: (e && (e.code || e.message)) || 'erreur' }; }
  }
  // tableau ([] si rien) ; null si la lecture a échoué (on n'écrase alors rien)
  async function loadRoutineHistory(uid) {
    if (!db || !uid) return null;
    try { const doc = await db.collection('users').doc(uid).get(); return (doc.exists && Array.isArray(doc.data().routineHistory)) ? doc.data().routineHistory : []; }
    catch (e) { console.error('[FirestoreProfile] loadRoutineHistory ÉCHOUÉ :', e && e.message); return null; }
  }

  // ─── Liste d'envies : champ users/{uid}.wishlist, UNE entrée par produit (écrite / supprimée seule : jamais d'écrasement des autres) ───
  async function saveWish(uid, item) {
    if (!db || !uid) return { ok: true, signedIn: false };
    try { await db.collection('users').doc(uid).set({ wishlist: { [item.id]: JSON.parse(JSON.stringify(item)) } }, { merge: true }); return { ok: true }; }
    catch (e) { console.error('[FirestoreProfile] saveWish ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: (e && (e.code || e.message)) || 'erreur' }; }
  }
  async function deleteWish(uid, id) {
    if (!db || !uid) return { ok: true, signedIn: false };
    try { await db.collection('users').doc(uid).set({ wishlist: { [id]: firebase.firestore.FieldValue.delete() } }, { merge: true }); return { ok: true }; }
    catch (e) { console.error('[FirestoreProfile] deleteWish ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: (e && (e.code || e.message)) || 'erreur' }; }
  }
  // { id: item } (vide si rien) ; null si la lecture a échoué (on n'écrase alors rien)
  async function loadWish(uid) {
    if (!db || !uid) return null;
    try { const doc = await db.collection('users').doc(uid).get(); return (doc.exists && doc.data().wishlist) ? doc.data().wishlist : {}; }
    catch (e) { console.error('[FirestoreProfile] loadWish ÉCHOUÉ :', e && e.message); return null; }
  }

  // ─── Charger le profil depuis Firestore ──────────────────────
  async function load(uid) {
    if (!db || !uid) return null;
    try {
      const doc = await db.collection('users').doc(uid).get();
      if (doc.exists && doc.data().profile) {
        console.log('[FirestoreProfile] Profil chargé depuis Firestore ✓');
        return doc.data().profile;
      }
      return null;
    } catch (e) {
      console.warn('[FirestoreProfile] Erreur load:', e.message);
      return null;
    }
  }

  // ─── Skin Journey (suivi d'évolution) ────────────────────────
  async function saveJourney(uid, journey) {
    if (!db || !uid) return;
    try {
      await db.collection('users').doc(uid).set({
        skinJourney: journey,
        updatedAt:   firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } catch (e) {
      console.warn('[FirestoreProfile] Erreur saveJourney:', e.message);
    }
  }

  async function loadJourney(uid) {
    if (!db || !uid) return null;
    try {
      const doc = await db.collection('users').doc(uid).get();
      return (doc.exists && doc.data().skinJourney) ? doc.data().skinJourney : null;
    } catch (e) {
      console.warn('[FirestoreProfile] Erreur loadJourney:', e.message);
      return null;
    }
  }

  return { init, save, load, saveJourney, loadJourney, saveCycle, loadCycle, deleteCycle, saveWish, deleteWish, loadWish, saveRoutineHistory, loadRoutineHistory };

})();
