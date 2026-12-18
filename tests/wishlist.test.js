/* ============================================================
   tests/wishlist.test.js — « Ce produit est-il fait pour moi ? » + « Ma liste d'envies » :
   verdict en 3 mentions, ligne doublon, 3 actions, recherche par nom, liste limitée à 10, sauvegarde sur le compte (Firestore simulé,
   vraie fusion set + merge), reconnexion, rappel « doublon » recalculé. Vrai code du navigateur, aucun réseau.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const rules = JSON.parse(read('data/rules.json'));
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js')), RA = require(path.join(ROOT, 'lib', 'requestedActives.js'));
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const cloud = {}; let failWrites = false;
const DEL = { __del: true };
const deepMerge = (t, s) => { Object.keys(s).forEach(k => { if (s[k] && s[k].__del) delete t[k]; else if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]); else t[k] = s[k]; }); return t; };
const clone = o => JSON.parse(JSON.stringify(o, (k, v) => (v === DEL ? { __del: true } : v)));

function makeApp(uid, ls) {
  const holder = { innerHTML: '' }, store = ls || {}, logs = [], counts = [];
  const db = { collection: () => ({ doc: id => ({
    set: async (d, o) => { if (failWrites) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; } cloud[id] = o && o.merge ? deepMerge(cloud[id] || {}, clone(d)) : clone(d); },
    get: async () => ({ exists: !!cloud[id], data: () => JSON.parse(JSON.stringify(cloud[id] || {})) }) }) }) };
  const ctx = { console: { log() {}, warn() {}, info() {}, error: (...a) => logs.push(a.join(' ')) },
    location: { search: '', href: '', origin: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, AbortController, setTimeout, clearTimeout, JSON, Promise, Intl,
    RequestedActives: RA, RoutineVerdict: RV, AppState: null, logs, toasts: [], screens: [],
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, store, sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async u => (/rules\.json/.test(String(u)) ? { ok: true, json: async () => rules } : { ok: false, status: 500, json: async () => null }), apiUrl: p => p,
    showToast: (m, t) => { ctx.toasts.push((t || 'info') + ': ' + m); }, firebase: { firestore: { FieldValue: { serverTimestamp: () => 'ts', delete: () => DEL } } },
    document: { getElementById: id => (id === 'resultsContent' || id === 'scanProductContent' || id === 'wishlistContent' || id === 'profilContent' ? holder : null),
      querySelectorAll: () => [{ set textContent(v) { counts.push(v); } }], addEventListener() {}, createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,THUMB' }) },
    Subscription: { canAccess: () => true, getPlan: () => 'glowplus', canGenerateRoutine: () => true }, holder, counts, AIConsent: { ensure: async () => true, granted: () => true, revoke() {} },
    Image: class { set src(v) { this.width = 200; this.height = 100; setTimeout(() => this.onload && this.onload(), 0); } },
    DupeFinder: { startFromScan(p) { ctx.dupeFor = p; } } };
  ctx.window = ctx; vm.createContext(ctx);
  ['lib/productName.js', 'lib/sameProduct.js', 'lib/actifs.js', 'js/ageGuard.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineEdit.js', 'js/routineSaver.js', 'js/firestoreProfile.js', 'js/routineRenderer.js', 'js/scanProduct.js', 'js/wishlist.js', 'js/profil.js']
    .forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  vm.runInContext('globalThis.RE=RulesEngine;globalThis.RR=RoutineRenderer;globalThis.SP=ScanProduct;globalThis.RS=RoutineSaver;globalThis.FP=FirestoreProfile;globalThis.WL=Wishlist;globalThis.PF=Profil;', ctx);
  ctx.FP.init(db);
  ctx.showScreen = name => { ctx.AppState.screen = name; ctx.screens.push(name); if (name === 'results') { ctx.RR.renderResults(); } };
  return ctx;
}
const ANS = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] };
async function startApp(uid, extra) {
  const c = makeApp(uid); await c.RE.loadRules();
  const answers = Object.assign({}, ANS, extra || {});
  const { routine } = c.RE.evaluate(answers); routine.seed = 'wl1';
  c.AppState = { user: { uid, isGuest: !uid }, screen: 'scan-product', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
async function scan(c, prod) {
  const spec = Object.assign({ keyActives: [], confidence: 'high' }, prod);
  c.fetch = async () => ({ ok: true, status: 200, json: async () => spec });
  c.document.getElementById = id => (id === 'scanConfName' ? { value: (spec.brand ? spec.brand + ' ' : '') + spec.name } : id === 'scanConfType' ? { value: spec.category } : c.holder);
  await c.SP.scan('data:image/jpeg;base64,AAAA'); await c.SP.confirmType();
  return c.holder.innerHTML;
}
const cat = (type, skip) => CAT.find(p => p.category === type && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10 && !/SPF ?\d/i.test(p.name) && p.id !== skip);
const own = (p) => ({ _key: 'k' + p.id, id: p.id, brand: p.brand, name: p.name, category: p.category, fromCatalog: true, loved: false });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log('── Un seul écran de résultat : verdict, 1-2 phrases, doublon, 3 actions ──');
  let c = await startApp('u1');
  const cr = cat('moisturizer');
  let html = await scan(c, { brand: cr.brand, name: cr.name, category: 'moisturizer' });
  let pg = strip(html);
  check('verdict simple en 3 mentions (ici « Fait pour toi » ou « Pas idéal », jamais l’ancien jargon)', /(Fait pour toi|Pas idéal|Pas adapté)/.test(pg) && !/Oui, ce produit peut te convenir/.test(pg), pg.slice(0, 160));
  // 18/12/2026 : une crème alors que Glow Up propose déjà une crème = même rôle → bloc 🔁 + « Remplacer » (avant : « rien d'équivalent » ET « Remplacer », contradictoires)
  check('ligne doublon cohérente avec le bouton : 🔁 + « Remplacer », ou « rien d’équivalent » sans « Remplacer » — jamais les deux', /Remplacer « /.test(pg) ? (/Tu as déjà « /.test(pg) && !/rien d'équivalent/.test(pg)) : /Tu n'as rien d'équivalent dans ta routine\./.test(pg), pg.slice(0, 260));
  check('les 3 actions en bas : « Ajouter à ma routine » (ou « Remplacer »), « Ajouter à ma liste d’envies », « Voir un dupe »', /(Ajouter à ma routine|Remplacer «)/.test(pg) && /Ajouter à ma liste d'envies/.test(pg) && /Voir un dupe/.test(pg));
  check('le détail (actifs clés, comment l’utiliser…) est conservé, replié sous « Voir le détail »', /<details class="scan-more">/.test(html) && /Voir le détail/.test(pg) && /Comment l'utiliser/.test(pg));
  check('1 à 2 phrases d’explication maximum au-dessus du détail', (html.split('<details')[0].match(/class="scan-why"/g) || []).length <= 1);

  console.log('\n── Doublon avec un produit qu’elle possède ──');
  c = await startApp('u2');
  const mine = cat('moisturizer'), other = cat('moisturizer', mine.id);
  c.AppState.questionnaire.answers.currentRoutine = [own(mine)];
  html = await scan(c, { brand: other.brand, name: other.name, category: 'moisturizer' }); pg = strip(html);
  check('« Tu as déjà « [produit] » dans ta routine, qui fait la même chose. »', pg.includes('Tu as déjà « ' + mine.name.slice(0, 20)) && /dans ta routine, qui fait la même chose/.test(pg), pg.slice(0, 260));
  if (process.env.WL_SHOT_A) fs.writeFileSync(process.env.WL_SHOT_A, html);   // aperçu visuel (usage manuel)
  html = await scan(c, { brand: mine.brand, name: mine.name, category: 'moisturizer' }); pg = strip(html);
  check('le produit scanné est déjà dans sa routine : « Ce produit est déjà dans ta routine. »', /déjà dans ta routine/.test(pg));
  const ser = CAT.find(p => p.category === 'serum' && p.price > 0 && p.routineEligible !== false && (p.inciNormalized || []).slice(0, 10).some(x => /niacinamide/.test(x)));
  const ser2 = CAT.find(p => p.category === 'serum' && p.id !== ser.id && p.price > 0 && p.routineEligible !== false && (p.inciNormalized || []).slice(0, 10).some(x => /niacinamide/.test(x)));
  c.AppState.questionnaire.answers.currentRoutine = [own(ser)];
  html = await scan(c, { brand: ser2.brand, name: ser2.name, category: 'serum' }); pg = strip(html);
  check('sérums : « même actif » cité (niacinamide en tête de liste des deux)', /qui fait la même chose \(même actif : Niacinamide/.test(pg), pg.slice(0, 240));
  c.AppState.questionnaire.answers.currentRoutine = [own(CAT.find(p => p.category === 'serum' && !(p.inciNormalized || []).slice(0, 10).some(x => /niacinamide/.test(x)) && p.inciNormalized && p.inciNormalized.length > 10))];
  html = await scan(c, { brand: ser2.brand, name: ser2.name, category: 'serum' });
  check('sérums sans actif commun : pas de doublon', /Tu n'as rien d'équivalent/.test(strip(html)));

  console.log('\n── Produit « pas adapté » (enceinte + rétinol) ──');
  c = await startApp('u3', { labels: ['grossesse'] });
  html = await scan(c, { brand: 'Typology', name: 'Typology Sérum Rides et Ridules Rétinol 0,3 % + Huile de ricin', category: 'serum' }); pg = strip(html);
  check('« ❌ Pas adapté », pas d’« Ajouter à ma routine » (sécurité), mais la liste d’envies et le dupe restent possibles', /Pas adapté/.test(pg) && !/Ajouter à ma routine/.test(pg) && /Ajouter à ma liste d'envies/.test(pg) && /Voir un dupe/.test(pg), pg.slice(0, 200));

  console.log('\n── Produit hors catalogue : même écran, même logique ──');
  c = await startApp('u4');
  html = await scan(c, { brand: 'Marque Inconnue', name: 'Sérum Éclat Vitamine C 30 ml', category: 'serum', keyActives: ['vitamine C'] }); pg = strip(html);
  check('produit inconnu : mêmes éléments (verdict, ligne doublon, 3 actions), aucune différence visible avec le catalogue', /(Fait pour toi|Pas idéal|Pas adapté)/.test(pg) && /(rien d'équivalent|Tu as déjà)/.test(pg) && /Ajouter à ma liste d'envies/.test(pg) && /Voir un dupe/.test(pg), pg.slice(0, 200));
  await c.SP.addWish(); await sleep(5);
  const w = c.WL.list()[0];
  check('ajouté à la liste d’envies : nom, marque, verdict, date, vignette de la photo (produit hors catalogue)', w && w.name === 'Sérum Éclat Vitamine C 30 ml' && w.brand === 'Marque Inconnue' && ['green', 'orange', 'red'].includes(w.verdict) && /^data:image\/jpeg/.test(w.thumb) && /^\d{4}-\d{2}-\d{2}T/.test(w.addedAt), JSON.stringify(w && Object.keys(w)));
  check('le cœur est déjà rempli ensuite (« Dans ma liste d’envies »)', /Dans ma liste d'envies/.test(strip(c.holder.innerHTML)) && c.toasts.some(t => /^success: Ajouté à ta liste d'envies/.test(t)));
  await c.SP.addWish();
  check('pas de doublon dans la liste : toujours 1 produit', c.WL.count() === 1);
  check('la liste est enregistrée sur le compte, dans un champ à part, une entrée par produit', cloud.u4 && cloud.u4.wishlist && Object.keys(cloud.u4.wishlist).length === 1 && cloud.u4.wishlist[w.id].name === w.name);
  check('le compteur de l’accueil et du profil se met à jour', c.counts.includes(1));

  console.log('\n── Recherche par nom et produit non reconnu ──');
  c = await startApp('u5'); c.SP.initScreen(); c.SP.byName();
  pg = strip(c.holder.innerHTML);
  check('« Cherche le produit par son nom » : écran de saisie du nom + du type', /Quel produit veux-tu analyser/.test(pg) && /Nom du produit/.test(pg) && /Quel type de produit/.test(pg));
  c.document.getElementById = id => (id === 'scanConfName' ? { value: '' } : id === 'scanConfType' ? { value: 'moisturizer' } : c.holder);
  await c.SP.confirmType();
  check('nom vide : on demande de l’écrire, rien ne part', c.toasts.some(t => /Écris d’abord le nom/.test(t)));
  c.document.getElementById = id => (id === 'scanConfName' ? { value: 'CeraVe Crème Hydratante' } : id === 'scanConfType' ? { value: 'moisturizer' } : c.holder);
  await c.SP.confirmType();
  check('avec un nom : même analyse et même écran de résultat', /(Fait pour toi|Pas idéal|Pas adapté|Je ne peux pas encore te le dire)/.test(strip(c.holder.innerHTML)) && /Ajouter à ma liste d'envies/.test(strip(c.holder.innerHTML)));
  c = await startApp('u5b'); c.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
  await c.SP.scan('data:image/jpeg;base64,AAAA');
  check('photo non reconnue : pas d’impasse, on propose d’écrire le nom du produit', /Je n'ai pas reconnu ce produit/.test(strip(c.holder.innerHTML)) && /Nom du produit/.test(strip(c.holder.innerHTML)));

  console.log('\n── Pas encore de routine ──');
  c = await startApp('u6'); c.AppState.routine = null;
  html = await scan(c, { brand: cr.brand, name: cr.name, category: 'moisturizer' }); pg = strip(html);
  check('sans routine : la compatibilité s’affiche et « Créer ma routine » est proposé', /(Fait pour toi|Pas idéal|Pas adapté)/.test(pg) && /Créer ma routine/.test(pg) && /rien d'équivalent/.test(pg));

  console.log('\n── Liste limitée à 10 produits ──');
  c = await startApp('u7');
  for (let i = 0; i < 10; i++) { const r = await c.WL.add({ brand: 'Marque', name: 'Produit numéro ' + i, category: 'serum', verdict: 'green', actifs: [] }); if (!r.ok) throw new Error('refus ' + i); }
  check('10 produits dans la liste', c.WL.count() === 10);
  html = await scan(c, { brand: 'Marque X', name: 'Onzième produit', category: 'serum', keyActives: ['niacinamide'] });
  await c.SP.addWish();
  check('le 11e est refusé avec un message clair, la liste reste à 10', c.WL.count() === 10 && c.toasts.some(t => /Ta liste d'envies est pleine \(10 produits\) : retires-en un pour en ajouter un autre/.test(t)));

  console.log('\n── Retrouvée sur le compte : déconnexion / reconnexion / autre appareil ──');
  c = await startApp('u8');
  const rA = await c.WL.add({ brand: 'Marque A', name: 'Sérum A', category: 'serum', verdict: 'green', actifs: [{ id: 'niacinamide', fr: 'Niacinamide', pos: 2 }], thumb: 'data:image/jpeg;base64,AAA' });
  const rB = await c.WL.add({ brand: 'Marque B', name: 'Crème B', category: 'moisturizer', verdict: 'orange', actifs: [] });
  let c2 = makeApp('u8', {}); c2.AppState = { user: { uid: 'u8' }, questionnaire: { answers: {}, completed: false }, routine: null, products: { catalog: CAT } };
  await c2.WL.syncFromCloud('u8');
  check('autre appareil (stockage vide), reconnexion : les 2 produits sont là, avec leurs données', c2.WL.count() === 2 && c2.WL.list().some(i => i.name === 'Sérum A' && i.verdict === 'green' && i.thumb) && c2.WL.list().some(i => i.name === 'Crème B' && i.verdict === 'orange'));
  await c2.WL.remove(rA.id);
  check('retirer un produit ne touche pas les autres, ni sur l’appareil ni sur le compte', c2.WL.count() === 1 && Object.keys(cloud.u8.wishlist).join() === rB.id);
  const c3 = makeApp('u8', {}); c3.AppState = { user: { uid: 'u8' }, questionnaire: { answers: {}, completed: false }, routine: null, products: { catalog: CAT } };
  await c3.WL.syncFromCloud('u8');
  check('après une nouvelle connexion : la liste est à jour (1 produit)', c3.WL.count() === 1 && c3.WL.list()[0].name === 'Crème B');
  const g = makeApp(null, {}); g.AppState = { user: { uid: null, isGuest: true }, questionnaire: { answers: {}, completed: false }, routine: null, products: { catalog: CAT } };
  await g.WL.add({ brand: 'Marque G', name: 'Produit invitée', category: 'toner', verdict: 'green', actifs: [] });
  check('invitée : la liste reste sur l’appareil, aucune écriture sur un compte', g.WL.count() === 1 && !Object.keys(cloud).some(k => /null|undefined/.test(k)));
  g.AppState.user = { uid: 'u8' }; g.WL.refreshBadges();
  await g.WL.syncFromCloud('u8');
  check('à la connexion, la liste d’invitée rejoint celle du compte (2 produits) sans rien perdre', g.WL.count() === 2 && Object.keys(cloud.u8.wishlist).length === 2);
  c = await startApp('u9'); failWrites = true; html = await scan(c, { brand: 'Marque X', name: 'Produit Z', category: 'serum', keyActives: ['niacinamide'] }); await c.SP.addWish(); failWrites = false;
  check('écriture refusée par le compte : message d’erreur clair, erreur journalisée, produit gardé sur l’appareil', c.toasts.some(t => /^error: Ajouté sur cet appareil, mais pas encore enregistré sur ton compte/.test(t)) && c.logs.some(l => /enregistrement sur le compte échoué/.test(l)) && c.WL.count() === 1);

  console.log('\n── Écran « Ma liste d’envies » : doublon recalculé, actions ──');
  c = await startApp('u10');
  const s1 = CAT.find(p => p.category === 'serum' && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10 && (p.inciNormalized || []).slice(0, 10).some(x => /niacinamide/.test(x)));
  const act = c.AppState.products.catalog.find(p => p.id === s1.id);
  await c.WL.add({ brand: s1.brand, name: s1.name, category: 'serum', catId: s1.id, imageUrl: s1.imageUrl || null, verdict: 'green', actifs: c.SP._findCompo ? (await c.SP._findCompo({ brand: s1.brand, name: s1.name, category: 'serum' })).actifs : [] });
  c.WL.render(); pg = strip(c.holder.innerHTML);
  check('la liste affiche nom, marque, verdict, date d’ajout et les 3 actions', pg.includes(s1.name.slice(0, 20)) && /Fait pour toi/.test(pg) && /Ajouté le/.test(pg) && /Passer dans ma routine/.test(pg) && /Voir un dupe/.test(pg) && /Retirer/.test(pg) && /\(1\/10\)/.test(pg));
  check('aucun doublon tant qu’elle n’a rien d’équivalent', !/Doublon avec/.test(pg));
  const s2 = CAT.find(p => p.category === 'serum' && p.id !== s1.id && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10 && (p.inciNormalized || []).slice(0, 10).some(x => /niacinamide/.test(x)));
  c.AppState.questionnaire.answers.currentRoutine = [own(s2)];
  c.WL.render(); pg = strip(c.holder.innerHTML);
  check('plus tard, elle ajoute un produit équivalent à sa routine : le rappel « Doublon avec … » apparaît tout seul', pg.includes('Doublon avec « ' + s2.name.slice(0, 15)), pg.slice(0, 300));
  if (process.env.WL_SHOT_B) fs.writeFileSync(process.env.WL_SHOT_B, c.holder.innerHTML);   // aperçu visuel (usage manuel)
  c.AppState.questionnaire.answers.currentRoutine = [];
  c.WL.render();
  check('et il disparaît si elle le retire de sa routine', !/Doublon avec/.test(strip(c.holder.innerHTML)));
  c.WL.dupe(c.WL.list()[0].id);
  check('« Voir un dupe » ouvre le Dupe Finder existant avec ce produit', c.dupeFor && c.dupeFor.name === s1.name);
  c.PF.render ? (c.holder.innerHTML = '', c.PF.render()) : 0;
  check('« Mon profil » donne accès à la liste, avec le nombre', /Ma liste d'envies/.test(strip(c.holder.innerHTML)) && /1\/10/.test(strip(c.holder.innerHTML)));

  console.log('\n── Passer dans ma routine ──');
  c = await startApp('u11'); const nw = cat('moisturizer');
  const added = await c.WL.add({ brand: nw.brand, name: nw.name, category: 'moisturizer', catId: nw.id, verdict: 'green', actifs: [] });
  c.WL.toRoutine(added.id); await sleep(30);
  check('« Passer dans ma routine » ouvre l’écran de résultat à jour (aucune photo à reprendre)', /(Remplacer «|Ajouter à ma routine)/.test(strip(c.holder.innerHTML)), strip(c.holder.innerHTML).slice(0, 120));
  await c.SP.addToRoutine(); await sleep(20);
  check('le produit est dans la routine et quitte la liste d’envies', c.WL.count() === 0 && !cloud.u11.wishlist[added.id] && c.RR.resolveSection('matin').some(r => r.product && r.product.id === nw.id));

  console.log('\n── Ce qui existe déjà reste intact ──');
  c = await startApp('u12'); c.AppState.questionnaire.answers.currentRoutine = [Object.assign(own(cr), { loved: true })];
  await c.WL.add({ brand: 'M', name: 'P', category: 'serum', verdict: 'green', actifs: [] });
  check('le cœur « J’adore, à garder » de « Ma routine actuelle » n’est pas modifié par la liste d’envies', c.AppState.questionnaire.answers.currentRoutine[0].loved === true);
  check('le scan ne consomme aucun quota de dupes (aucun appel de comptage)', (() => { const cc = makeApp('qq'); return !/mode: 'dupe|quotaUse|consume/i.test(read('js/scanProduct.js')); })());
  done('Liste d’envies et « Ce produit est-il fait pour moi ? »');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
