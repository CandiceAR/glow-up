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

  // ─── Analyse photo : allégée et rangée À PART ─────────────────
  // Avant, l'analyse photo (avec les pixels de peau de chaque zone, jusqu'à 830 Ko) était rangée DANS la fiche du compte :
  // la fiche dépassait la limite de Firestore (1 Mo) et la routine n'était jamais enregistrée sur le compte.
  // Maintenant : pixels retirés, et l'analyse est rangée dans users/{uid}/private/skinAnalysis (seule la propriétaire peut la lire : règles Firestore).
  function light(sa) {
    if (!sa || typeof sa !== 'object') return sa || null;
    const c = JSON.parse(JSON.stringify(sa));
    if (c.zones && typeof c.zones === 'object') Object.values(c.zones).forEach(z => { if (z && typeof z === 'object') delete z.pixels; });
    return c;
  }
  const _privateRef = uid => db.collection('users').doc(uid).collection('private').doc('skinAnalysis');
  const _err = e => (e && (e.code || e.message)) || 'erreur';
  // Lecture de la fiche du compte, sans le piège de Firebase vu à l'essai du 18/12/2026 :
  // juste après la connexion, l'appli écrit l'e-mail sur la fiche ; une lecture faite PENDANT cette écriture
  // (même « sur le serveur ») renvoie seulement l'e-mail et le nom, sans la routine → le compte paraissait vide
  // → questionnaire relancé. Donc : lecture sur le serveur ; si une écriture de cet appareil est en cours,
  // on attend qu'elle soit finie puis on relit. Sans réseau : échec franc (→ « on réessaie »), jamais un compte vide par erreur.
  const SERVER = { source: 'server' };
  async function _readUser(uid) {
    const ref = db.collection('users').doc(uid);
    let doc = await ref.get(SERVER);
    if (doc && doc.metadata && doc.metadata.hasPendingWrites) {
      let t; const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('écriture en attente'), { code: 'unavailable' })), 10000); });
      try { await Promise.race([db.waitForPendingWrites ? db.waitForPendingWrites() : new Promise(r => setTimeout(r, 1500)), timeout]); }
      finally { clearTimeout(t); }
      doc = await ref.get(SERVER);
      if (doc && doc.metadata && doc.metadata.hasPendingWrites) throw Object.assign(new Error('écriture en attente'), { code: 'unavailable' });
    }
    return doc;
  }
  // Date de création de la routine (posée quand le questionnaire la génère ; gardée quand on la modifie)
  const generatedAt = p => String((p && ((p.skincare && p.skincare.routine && p.skincare.routine.generatedAt) || (p.routine && p.routine.generatedAt))) || '');

  // ─── Chaque routine a SON PROPRE document : users/{uid}/routines/{id} (id tiré de sa date de création) ───
  // Une nouvelle routine ne remplace jamais une ancienne : chacune garde sa fiche, sans limite de nombre.
  // La fiche du compte (users/{uid}.profile) indique seulement laquelle est l'« actuelle ».
  // Seule la propriétaire peut les lire et les écrire (règles Firestore) ; l'appli ne les supprime jamais (seule la suppression du compte le fait).
  const routineId = gen => 'r_' + String(gen || '').replace(/[^0-9A-Za-z]/g, '');
  const _routinesCol = uid => db.collection('users').doc(uid).collection('routines');
  function _routineDoc(p) {
    const r = JSON.parse(JSON.stringify((p.skincare && p.skincare.routine) || p.routine || {}));
    delete r.log;                                                             // journal de calcul : inutile pour la retrouver
    const answers = JSON.parse(JSON.stringify((p.skincare && p.skincare.answers) || p.answers || {}));
    delete answers.photoData;
    return { generatedAt: generatedAt(p), ruleName: r.ruleName || '', routine: r, answers, routineEdits: p.routineEdits || {},
             routineChoice: p.routineChoice || 'skincare', savedAt: p.savedAt || new Date().toISOString(),
             updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
  }
  /** Range la routine dans sa propre fiche. onlyIfMissing : seulement si elle n'y est pas encore (copie des routines existantes). */
  async function archiveRoutine(uid, profileData, opts) {
    const gen = generatedAt(profileData);
    if (!db || !uid || !gen) return { ok: true, skipped: true };
    try {
      const ref = _routinesCol(uid).doc(routineId(gen));
      if (opts && opts.onlyIfMissing) { const s = await ref.get(SERVER); if (s.exists) return { ok: true, exists: true }; }
      await ref.set(_routineDoc(profileData), { merge: true });
      return { ok: true };
    } catch (e) { console.error('[FirestoreProfile] Routine NON rangée dans sa fiche :', e && e.message, e && e.code); return { ok: false, error: _err(e) }; }
  }
  /** « Photo » d'une routine telle qu'elle était affichée (produits vus), ajoutée à sa fiche quand elle devient ancienne. */
  async function saveRoutineSnapshot(uid, entry) {
    if (!db || !uid || !entry || !entry.generatedAt) return { ok: true, signedIn: false };
    try {
      await _routinesCol(uid).doc(routineId(entry.generatedAt)).set(JSON.parse(JSON.stringify({ generatedAt: entry.generatedAt, ruleName: entry.ruleName || '',
        steps: entry.steps || null, archivedAt: entry.archivedAt || new Date().toISOString() })), { merge: true });
      return { ok: true };
    } catch (e) { console.error('[FirestoreProfile] saveRoutineSnapshot ÉCHOUÉ :', e && e.message, e && e.code); return { ok: false, error: _err(e) }; }
  }
  /** Toutes les routines du compte ([] si aucune) ; null si la lecture a échoué (on n'écrase alors rien). */
  async function listRoutines(uid) {
    if (!db || !uid) return null;
    try { const s = await _routinesCol(uid).get(SERVER); return s.docs.map(d => d.data()); }
    catch (e) { console.error('[FirestoreProfile] listRoutines ÉCHOUÉ :', e && e.message); return null; }
  }

  // ─── Sauvegarder le profil sur Firestore ─────────────────────
  // Retourne { ok, signedIn, error } : l'appelant prévient l'utilisatrice et réessaie si l'écriture échoue (jamais d'échec silencieux).
  // La routine part en premier (c'est le plus important), l'analyse photo ensuite, à part.
  async function save(uid, profileData, opts) {
    if (!db || !uid) return { ok: true, signedIn: false };      // pas connectée : sauvegarde locale seulement
    // Firestore refuse les valeurs « undefined » : on nettoie (même résultat que la copie locale)
    const clean = JSON.parse(JSON.stringify(profileData || {}));
    const sa = light(clean.skinAnalysis);
    delete clean.skinAnalysis;
    if (clean.answers) delete clean.answers.photoData;
    if (clean.skincare && clean.skincare.answers) delete clean.skincare.answers.photoData;
    // Une routine PLUS ANCIENNE ne remplace jamais une routine plus récente du compte
    // (ex. ancien téléphone, onglet resté ouvert, envoi en attente qui repart après coup) : rien n'est écrit.
    const inGen = generatedAt(clean) || String((opts && opts.baseGen) || '');   // profil seul : routine affichée sur l'appareil
    if (inGen) {
      let cur;
      try { cur = await _readUser(uid); }
      catch (e) { console.error('[FirestoreProfile] Lecture avant écriture ÉCHOUÉE :', e && e.message); return { ok: false, signedIn: true, error: _err(e) }; }
      const cloudGen = generatedAt(cur.exists && cur.data().profile);
      if (cloudGen && inGen < cloudGen) {
        console.warn('[FirestoreProfile] Routine plus ancienne que celle du compte : non envoyée (' + inGen + ' < ' + cloudGen + ')');
        // Elle ne devient pas l'« actuelle », mais elle n'est pas perdue : rangée dans sa fiche si elle n'y est pas déjà
        if (generatedAt(clean)) await archiveRoutine(uid, clean, { onlyIfMissing: true });
        return { ok: true, signedIn: true, stale: true };
      }
    }
    // La routine est rangée dans SA fiche (jamais écrasée par une autre routine), puis la fiche du compte la marque « actuelle »
    if (generatedAt(clean)) await archiveRoutine(uid, clean);
    let privOk = true, error = null;
    if (sa) {
      try { await _privateRef(uid).set({ data: sa, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }); }
      catch (e) { privOk = false; error = _err(e); console.error('[FirestoreProfile] Analyse photo NON enregistrée :', e && e.message); }
    }
    try {
      // Une fois l'analyse rangée à part, l'ancienne copie lourde est retirée de la fiche (sinon la fiche reste trop lourde)
      if (sa && privOk) clean.skinAnalysis = firebase.firestore.FieldValue.delete();
      const size = JSON.stringify(clean).length;
      if (size > 900000) console.error('[FirestoreProfile] profil très volumineux (' + Math.round(size / 1024) + ' Ko) : la limite Firestore est de 1 Mo');
      await db.collection('users').doc(uid).set({
        profile:   clean,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      console.log('[FirestoreProfile] Profil sauvegardé sur Firestore ✓');
    } catch (e) {
      console.error('[FirestoreProfile] Écriture Firestore ÉCHOUÉE :', e && e.message, e && e.code);
      return { ok: false, signedIn: true, error: _err(e) };
    }
    return privOk ? { ok: true, signedIn: true } : { ok: false, signedIn: true, error, routineSaved: true };
  }

  // ─── Charger le profil, en distinguant « lecture ratée » et « rien sur le compte » ───
  // { ok:true, profile } (profile = null si le compte n'a pas encore de profil) ; { ok:false, error } si la lecture a échoué.
  async function loadStatus(uid) {
    if (!db || !uid) return { ok: false, error: 'non-connectee' };
    let doc;
    try { doc = await _readUser(uid); }
    catch (e) { console.warn('[FirestoreProfile] Erreur load:', e && e.message); return { ok: false, error: _err(e) }; }
    const profile = (doc.exists && doc.data().profile) ? doc.data().profile : null;
    if (profile) {
      // L'analyse photo rangée à part est remise avec le profil (une ancienne analyse restée dans la fiche est allégée)
      try { const p = await _privateRef(uid).get(SERVER); if (p.exists && p.data().data) profile.skinAnalysis = p.data().data; }
      catch (e) { console.warn('[FirestoreProfile] analyse photo non relue :', e && e.message); }
      if (profile.skinAnalysis) profile.skinAnalysis = light(profile.skinAnalysis);
      console.log('[FirestoreProfile] Profil chargé depuis Firestore ✓');
    }
    return { ok: true, profile };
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
    try { const doc = await _readUser(uid); return (doc.exists && doc.data().cycle) ? doc.data().cycle : null; }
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
    try { const doc = await _readUser(uid); return (doc.exists && Array.isArray(doc.data().routineHistory)) ? doc.data().routineHistory : []; }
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
    try { const doc = await _readUser(uid); return (doc.exists && doc.data().wishlist) ? doc.data().wishlist : {}; }
    catch (e) { console.error('[FirestoreProfile] loadWish ÉCHOUÉ :', e && e.message); return null; }
  }

  // ─── Charger le profil depuis Firestore ──────────────────────
  // (ancienne forme, gardée pour compatibilité : null si rien OU si la lecture a échoué — préférer loadStatus)
  async function load(uid) {
    const st = await loadStatus(uid);
    return st.ok ? st.profile : null;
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
      const doc = await _readUser(uid);
      return (doc.exists && doc.data().skinJourney) ? doc.data().skinJourney : null;
    } catch (e) {
      console.warn('[FirestoreProfile] Erreur loadJourney:', e.message);
      return null;
    }
  }

  return { init, save, load, loadStatus, light, generatedAt, routineId, archiveRoutine, saveRoutineSnapshot, listRoutines, saveJourney, loadJourney, saveCycle, loadCycle, deleteCycle, saveWish, deleteWish, loadWish, saveRoutineHistory, loadRoutineHistory };

})();
