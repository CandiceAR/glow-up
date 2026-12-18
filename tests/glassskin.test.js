/* ============================================================
   tests/glassskin.test.js — « Scan Glass Skin » (demande de Candice, 11/12/2026)
   • lib/glassSkin.js : 5 actifs comptés + 2 bonus, détection dans la liste d'ingrédients, verdicts, produit proposé
   • lib/aiGuard.js   : 3 scans gratuits par mois et par compte (fausse base en mémoire, aucun réseau)
   • js/glassSkin.js  : l'écran (vrai code, serveur simulé) — compte obligatoire, résultat, limite, offre web seulement
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const { ROOT, check, done } = require('./helpers.js');
const GS = require(path.join(ROOT, 'lib', 'glassSkin.js'));
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products-manual.json'), 'utf8')).products.filter(p => p.active !== false);
const byId = id => CAT.find(p => p.id === id);
const inci = p => (Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5) ? p.inciNormalized : (p.inciRaw || '');
const BASE = 'Aqua, Butylene Glycol, Carbomer, Phenoxyethanol, Xanthan Gum';

// ── fausse base Firestore (même modèle que tests/guard.test.js) ──
const fb = require(path.join(ROOT, 'lib', 'fb.js'));
const store = new Map();
const apply = (t, s) => { Object.keys(s).forEach(k => { t[k] = s[k]; }); return t; };
const snap = k => ({ exists: store.has(k), data: () => JSON.parse(JSON.stringify(store.get(k) || {})) });
const ref = (c, id) => ({ _k: c + '/' + id, get: async () => snap(c + '/' + id), set: async (d, o) => { const k = c + '/' + id; store.set(k, apply(o && o.merge ? (store.get(k) || {}) : {}, d)); } });
fb._set({ db: { collection: c => ({ doc: id => ref(c, id) }), runTransaction: async fn => fn({ get: async r => snap(r._k), set: (r, d, o) => { store.set(r._k, apply(o && o.merge ? (store.get(r._k) || {}) : {}, d)); } }) },
  auth: { verifyIdToken: async t => ({ uid: t }), getUser: async () => null }, FieldValue: { increment: n => n } });
const AI = require(path.join(ROOT, 'lib', 'aiGuard.js'));

(async () => {
  console.log('── La configuration (lib/glassSkin.js) ──');
  check('5 actifs comptés, dans l\'ordre de priorité : acide hyaluronique, glycérine, céramides, niacinamide, vitamine C', GS.CORE.map(c => c.id).join() === 'ha,glycerin,ceramides,niacinamide,vitc');
  check('2 bonus « selon ta peau » : PHA / acide lactique, squalane (jamais comptés)', GS.BONUS.map(c => c.id).join() === 'pha,squalane');
  check('chaque actif a sa phrase très simple', GS.CORE.concat(GS.BONUS).every(c => c.role && c.role.length < 80 && /\.$/.test(c.role)));
  check('3 scans gratuits par mois ; l\'offre payante reste éteinte tant que le tarif n\'existe pas dans Stripe', GS.FREE_PER_MONTH === 3 && GS.OFFER.enabled === false && GS.OFFER.priceKey === 'glass_monthly');

  console.log('\n── Détection dans la liste d\'ingrédients ──');
  const has = (list, id) => GS.evaluate(BASE + ', ' + list).core.concat(GS.evaluate(BASE + ', ' + list).bonus).find(c => c.id === id).ok;
  check('acide hyaluronique : les 5 noms de Candice, majuscules ou non', ['Hyaluronic Acid', 'SODIUM HYALURONATE', 'Hydrolyzed Hyaluronic Acid', 'sodium acetylated hyaluronate', 'Sodium Hyaluronate Crosspolymer'].every(x => has(x, 'ha')));
  check('niacinamide : Niacinamide, Nicotinamide', has('Niacinamide', 'niacinamide') && has('NICOTINAMIDE', 'niacinamide'));
  check('céramides : tout ce qui contient « Ceramide » (NP, AP, EOP, NS, NG…)', ['Ceramide NP', 'ceramide ap', 'Ceramide EOP', 'Ceramide NS', 'Ceramide NG', 'Ceramide 3'].every(x => has(x, 'ceramides')));
  check('glycérine : « Glycerin » oui, mais « Ethylhexylglycerin » et « Caprylyl Glycol » non', has('Glycerin', 'glycerin') && !has('Ethylhexylglycerin, Caprylyl Glycol', 'glycerin'));
  check('vitamine C : acide ascorbique et ses dérivés ; l\'antioxydant « Ascorbyl Palmitate » seul ne compte pas', has('Ascorbic Acid', 'vitc') && has('3-O-Ethyl Ascorbic Acid', 'vitc') && has('Ascorbyl Glucoside', 'vitc') && !has('Ascorbyl Palmitate', 'vitc'));
  check('bonus : Lactic Acid, Gluconolactone, Squalane (et pas « Sodium Lactate » ni « Squalene »)', has('Lactic Acid', 'pha') && has('Gluconolactone', 'pha') && has('Squalane', 'squalane') && !has('Sodium Lactate, Squalene', 'pha') && !has('Sodium Lactate, Squalene', 'squalane'));
  check('« Aqua/Water », « Aqua (Water) », accents et espaces invisibles ne gênent pas', GS.evaluate('Aqua/Water/Eau, Glycérine, Sodium Hyaluronate (Hyaluronic Acid), Niacin​amide, Parfum').score === 3);
  check('moins de 5 ingrédients : ce n\'est pas une vraie liste, aucun score', GS.evaluate('Aqua, Glycerin').readable === false);

  console.log('\n── Score et verdicts ──');
  const all = GS.evaluate(BASE + ', Glycerin, Sodium Hyaluronate, Ceramide NP, Niacinamide, Ascorbic Acid');
  check('5/5 : « Ce produit a tout pour une glass skin. »', all.score === 5 && all.total === 5 && all.verdict === 'Ce produit a tout pour une glass skin.');
  const two = GS.evaluate(BASE + ', Glycerin, Sodium Hyaluronate, Ceramide NP, Niacinamide');
  check('4/5 : « Ton produit est bien, mais il manque la vitamine C. »', two.score === 4 && two.verdict === 'Ton produit est bien, mais il manque la vitamine C.', two.verdict);
  const one = GS.evaluate(BASE + ', Glycerin, Sodium Hyaluronate, Squalane');
  check('2/5 : les actifs manquants sont nommés (« les céramides, la niacinamide et la vitamine C »), le bonus ne change pas le score', one.score === 2 && one.verdict === 'Ton produit est bien, mais il manque les céramides, la niacinamide et la vitamine C.' && one.bonus.find(b => b.id === 'squalane').ok, one.verdict);
  const low = GS.evaluate(BASE + ', Niacinamide, Zinc PCA');
  check('1/5 : phrase courte (2 actifs nommés + « 2 autres actifs »)', low.score === 1 && low.verdict === 'Ton produit est bien, mais il manque l’acide hyaluronique, la glycérine et 2 autres actifs.', low.verdict);
  const zero = GS.evaluate(BASE + ', Salicylic Acid, Squalane');
  check('0/5 : « Ce produit ne contient pas les actifs glass skin. »', zero.score === 0 && zero.verdict === 'Ce produit ne contient pas les actifs glass skin.');
  check('ton positif : jamais « mauvais », « à éviter », « n\'utilise pas »', [all, two, one, low, zero].every(r => !/mauvais|éviter|n’utilise|arrête/i.test(r.verdict)));

  console.log('\n── Le produit proposé quand il manque un actif ──');
  const ctx = extra => Object.assign({ catalog: CAT, answers: {}, category: 'moisturizer' }, extra || {});
  const s = GS.suggest(two, ctx());
  check('il manque la vitamine C : UN produit du catalogue qui en contient, avec photo', s && s.brings.join() === 'Vitamine C' && !!s.product.imageUrl && GS.evaluate(inci(s.product)).core.find(c => c.id === 'vitc').ok, s && s.product.name);
  const s3 = GS.suggest(one, ctx());
  check('plusieurs actifs manquants : le produit qui en apporte le plus', s3 && s3.brings.length === 3, s3 && s3.product.name + ' → ' + s3.brings.join(', '));
  check('le même produit à chaque fois (pas de hasard)', [1, 2, 3].every(() => GS.suggest(one, ctx()).product.id === s3.product.id));
  check('rien n\'est proposé quand le produit a déjà tout', GS.suggest(all, ctx()) === null);
  check('le produit scanné ne se propose pas lui-même', (() => { const p = byId('m652'), r = GS.evaluate(inci(p)); const x = GS.suggest(r, ctx({ excludeId: 'm652' })); return !x || x.product.id !== 'm652'; })());
  check('adapté au profil : type de peau respecté, règles d\'âge et de grossesse appliquées', (() => {
    const x = GS.suggest(one, ctx({ answers: { skinType: 'grasse' }, filter: l => l.filter(p => p.id !== s3.product.id), unsafe: p => /retin/i.test(String(p.inciRaw || '')) }));
    return x && x.product.id !== s3.product.id && !/retin/i.test(String(x.product.inciRaw || '')) && (!Array.isArray(x.product.skinTypeTags) || !x.product.skinTypeTags.length || x.product.skinTypeTags.includes('grasse'));
  })());
  check('aucun produit du catalogue ne convient : pas de proposition', GS.suggest(one, { catalog: [], answers: {} }) === null);

  console.log('\n── 3 produits du catalogue pour tester ──');
  const T5 = byId('m492'), T1 = byId('m139'), T0 = byId('m142');
  check('5/5 : Anua Niacinamide 10% TXA 4% Serum', GS.evaluate(inci(T5)).score === 5);
  check('1/5 : The Ordinary Niacinamide 10% + Zinc 1%', GS.evaluate(inci(T1)).score === 1);
  check('0/5 : Geek & Gorgeous Porefectly Clare', GS.evaluate(inci(T0)).score === 0);

  console.log('\n── 3 scans gratuits par mois et par compte (serveur) ──');
  const cfg = await AI.config();
  check('réglage : gratuit 3 par mois ; abonnées illimité', cfg.quotasGlass.free === 3 && cfg.quotasGlass.glow === null && cfg.quotasGlass.glowplus === null);
  const q0 = await AI.glassStatus('alice', cfg, 'scan0001');
  check('nouveau compte : 3 scans restants', q0.limit === 3 && q0.used === 0 && q0.remaining === 3);
  const c1 = await AI.consumeGlass('alice', 'scan0001', cfg), c1b = await AI.consumeGlass('alice', 'scan0001', cfg);
  check('un scan est compté UNE seule fois (même si le résultat est rechargé)', c1.counted && c1.remaining === 2 && !c1b.counted && c1b.remaining === 2 && !c1b.blocked);
  await AI.consumeGlass('alice', 'scan0002', cfg); const c3 = await AI.consumeGlass('alice', 'scan0003', cfg);
  const c4 = await AI.consumeGlass('alice', 'scan0004', cfg);
  check('3e scan : accepté, il en reste 0 ; 4e scan : refusé', c3.counted && c3.remaining === 0 && c4.blocked && !c4.counted && c4.remaining === 0);
  check('un scan déjà compté reste consultable une fois la limite atteinte', (await AI.glassStatus('alice', cfg, 'scan0003')).alreadyCounted === true && (await AI.glassStatus('alice', cfg, 'scan0009')).alreadyCounted === false);
  check('la limite est par compte : un autre compte a ses 3 scans', (await AI.glassStatus('bob', cfg)).remaining === 3);
  check('compteur à part des dupes : scanner ne consomme aucune recherche de dupe', (await AI.quotaStatus('alice', cfg)).used === 0);
  const u = store.get('usage/alice'); u.glassMonth = '2020-01'; store.set('usage/alice', u);
  check('nouveau mois : les 3 scans reviennent', (await AI.glassStatus('alice', cfg)).remaining === 3 && (await AI.consumeGlass('alice', 'scan0010', cfg)).remaining === 2);
  store.set('users/carla', { subscription: { plan: 'glow' } });
  check('abonnée : illimité', (await AI.glassStatus('carla', cfg)).remaining === null && (await AI.consumeGlass('carla', 'scan0020', cfg)).blocked === false);
  const inciSrc = fs.readFileSync(path.join(ROOT, 'api', 'inci.js'), 'utf8');
  check('le serveur vérifie la limite sur la recherche de composition et sur la photo de la liste (from: glass)', /body\.from === 'glass' && await _glassBlocked/.test(inciSrc) && /if \(body\.from === 'glass'\) \{ if \(await _glassBlocked/.test(inciSrc) && /mode === 'glassQuota' \|\| body\.mode === 'glassCount'/.test(inciSrc));
  check('Stripe : aucun paiement possible tant que le tarif n\'est pas créé', /glass_monthly:\s+'REPLACE_glass_monthly_LIVE'/.test(fs.readFileSync(path.join(ROOT, 'api', 'createCheckout.js'), 'utf8')) && /\/\^REPLACE_\/\.test\(priceId\)/.test(fs.readFileSync(path.join(ROOT, 'api', 'createCheckout.js'), 'utf8')));

  console.log('\n── L\'écran (vrai code, serveur simulé) ──');
  const box = { innerHTML: '' }, calls = [];
  let logged = true, native = false, remaining = 3, identified = { brand: 'Anua', name: T5.name, category: 'serum' }, scanFound = null, wished = [];
  const quota = () => ({ plan: 'free', limit: 3, used: 3 - remaining, remaining });
  const c = { console, setTimeout, clearTimeout, AbortController, JSON, Promise, Date, Math,
    document: { getElementById: id => (id === 'glassSkinContent' ? box : id === 'gsBrand' ? { value: 'Marque' } : id === 'gsName' ? { value: 'Crème Inconnue' } : null) },
    apiUrl: p => p, showToast() {}, showScreen() {}, openAuthModal: (m, cb) => { logged = true; cb(); }, GlassSkin: GS,
    firebase: { auth: () => ({ currentUser: logged ? { getIdToken: async () => 'tok' } : null }) },
    ProductCatalog: { openProductModal() {} }, Wishlist: { MAX: 30, add: async p => { wished.push(p); return { ok: true }; } },
    FileReader: function () { this.readAsDataURL = () => setTimeout(() => this.onload({ target: { result: 'data:image/jpeg;base64,AAAA' } }), 0); },
    ScanProduct: { _capturePhoto: async () => 'data:image/jpeg;base64,AAAA', _compress: async x => x, _thumb: async () => 'data:image/jpeg;base64,BBBB',
      _ownEntry: p => CAT.find(x => x.name === p.name) || null },
    fetch: async (url, opt) => {
      const b = JSON.parse(opt.body); calls.push({ url, b });
      const json = (d, status) => ({ ok: !status || status < 400, status: status || 200, json: async () => d });
      if (url === '/api/identifyProduct') return json(identified || {});
      if (b.mode === 'glassQuota') return json({ quota: quota() });
      if (b.mode === 'glassCount') { if (remaining <= 0) return json({ error: 'glass-quota', quota: quota() }, 429); remaining--; return json({ quota: quota() }); }
      if (b.mode === 'scan') return json(scanFound ? { found: true, inciList: scanFound } : { found: false });
      if (b.mode === 'photo') return json({ found: true, inciList: (BASE + ', Glycerin, Ceramide NP').split(', ') });
      return json({});
    } };
  c.window = c; c.Capacitor = { isNativePlatform: () => native };
  Object.defineProperty(c, 'AppState', { get: () => ({ user: logged ? { uid: 'u1' } : { uid: null }, questionnaire: { answers: {} }, products: { catalog: CAT } }) });
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'lib', 'productName.js'), 'utf8'), c); vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'glassSkin.js'), 'utf8') + '\nglobalThis.__GS = GlassSkinScan;', c);
  const UI = c.__GS, wait = ms => new Promise(r => setTimeout(r, ms)), txt = () => box.innerHTML.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

  logged = false; UI.initScreen();
  check('sans compte : on ne peut pas scanner, seulement « Me connecter pour scanner »', /Me connecter pour scanner/.test(box.innerHTML) && !/GlassSkinScan\.scan\(\)/.test(box.innerHTML));
  await UI.scan();
  check('… et un appel direct au scan ne part pas (aucune photo envoyée)', calls.length === 0);
  UI.login(); await wait(20);
  check('connectée, sur le site : un VRAI champ photo dans la page (fiable sur iPhone), pas un champ créé par le code', /<label class="btn btn-dark scan-cta gs-file">📸 Scanner un produit<input type="file" accept="image\/\*"[^>]*onchange="GlassSkinScan\.onFile\(this\)"/.test(box.innerHTML));
  check('… + « Il te reste 3 scans gratuits ce mois-ci »', /Il te reste 3 scans gratuits ce mois-ci/.test(txt()));
  native = true; UI.render();
  check('dans l\'app iPhone : le bouton ouvre l\'appareil photo natif', /<button class="btn btn-dark scan-cta" onclick="GlassSkinScan\.scan\(\)">📸 Scanner un produit/.test(box.innerHTML) && !/type="file"/.test(box.innerHTML));
  native = false; UI.render();
  UI.onFile({ files: [{}], value: 'x' }); await wait(40);
  check('photo choisie dans le champ de la page : le scan se déroule jusqu\'au résultat (le cas qui échouait sur iPhone)', /actifs glass skin/.test(box.innerHTML) && calls.some(x => x.url === '/api/identifyProduct'));
  remaining = 3; calls.length = 0; UI.reset(); await wait(20);

  await UI.scan(); await wait(20);
  check('produit du catalogue : résultat tout de suite, « 5/5 actifs glass skin », nom et photo du produit', /<strong>5\/5<\/strong> actifs glass skin/.test(box.innerHTML) && txt().includes(T5.name) && box.innerHTML.includes(T5.imageUrl));
  check('les 5 actifs avec ✓ et leur phrase, le verdict en une phrase, pas de produit proposé', (box.innerHTML.match(/gs-row--ok/g) || []).length >= 5 && /Ce produit a tout pour une glass skin\./.test(txt()) && !/gs-sug"/.test(box.innerHTML));
  check('deux boutons : « Scanner un autre produit » et « Ajouter à ma liste d\'envies »', /Scanner un autre produit/.test(txt()) && /Ajouter à ma liste d’envies/.test(txt()));
  check('le scan est compté par le serveur au moment du résultat (il en reste 2)', remaining === 2 && calls.filter(x => x.b.mode === 'glassCount').length === 1);
  await UI.addWish();
  check('« Ajouter à ma liste d\'envies » : même liste d\'envies que le scan existant', wished.length === 1 && wished[0].catId === 'm492' && /5\/5 actifs glass skin/.test(wished[0].why) && /Dans ta liste d’envies/.test(txt()));

  identified = { brand: 'The Ordinary', name: T1.name, category: 'serum' }; UI.reset(); await UI.scan(); await wait(20);
  check('1/5 : ✓ sur la niacinamide, ✗ sur les autres, « Ton produit est bien, mais il manque… »', /<strong>1\/5<\/strong>/.test(box.innerHTML) && (box.innerHTML.match(/gs-row--no/g) || []).length === 4 && /Ton produit est bien, mais il manque/.test(txt()));
  check('… et UN produit du catalogue proposé, avec un seul bouton « Voir le produit »', (box.innerHTML.match(/gs-sug-btn/g) || []).length === 1 && /Pour compléter :/.test(txt()));

  identified = { brand: 'Marque', name: 'Sérum Inconnu', category: 'serum' }; scanFound = (BASE + ', Glycerin, Sodium Hyaluronate, Niacinamide, Zinc PCA').split(', ');
  UI.reset(); await UI.scan(); await wait(20);
  check('produit hors catalogue : composition trouvée en ligne → « 3/5 » (dernier scan gratuit)', /<strong>3\/5<\/strong>/.test(box.innerHTML) && /composition trouvée en ligne/.test(txt()) && remaining === 0 && calls.some(x => x.b.mode === 'scan' && x.b.from === 'glass'));

  UI.reset(); await wait(20); await UI.scan(); await wait(20);
  check('4e scan du mois : « Tu as utilisé tes 3 scans Glass Skin gratuits de ce mois-ci. Ils reviennent le 1er … »', /Tu as utilisé tes 3 scans Glass Skin gratuits de ce mois-ci\. Ils reviennent le 1er /.test(txt()) && calls.filter(x => x.url === '/api/identifyProduct').length === 3);
  check('… aucune offre payante affichée tant que le tarif n\'existe pas', !/4,99/.test(txt()));
  GS.OFFER.enabled = true; UI.render();
  check('tarif créé, sur le SITE WEB : bouton « Scans illimités · 4,99 €/mois »', /Scans illimités · 4,99 €\/mois/.test(txt()));
  native = true; UI.render();
  check('dans l\'app iPhone : jamais de bouton de paiement (règle Apple), seulement le message', !/4,99/.test(txt()) && /Ils reviennent le 1er/.test(txt()));
  GS.OFFER.enabled = false; native = false;

  remaining = 3; identified = {}; scanFound = null; UI.reset(); await wait(20); await UI.scan(); await wait(20);
  check('produit non reconnu : message clair + on peut écrire son nom', /Je n’ai pas reconnu ce produit/.test(txt()) && /gsName/.test(box.innerHTML));
  UI.submitName(); await wait(30);
  check('composition introuvable : message clair + « Photographier la liste d\'ingrédients »', /Je n’ai pas trouvé la composition de Marque Crème Inconnue/.test(txt()) && /Photographier la liste d’ingrédients/.test(txt()) && remaining === 3);
  check('… le bouton de la photo de la liste est aussi un vrai champ dans la page', /gs-file[^>]*>📷 Photographier la liste d’ingrédients<input type="file"[^>]*GlassSkinScan\.onInciFile/.test(box.innerHTML));
  UI.onInciFile({ files: [{}], value: 'x' }); await wait(40);
  check('… après la photo de la liste : résultat « 2/5 · lue sur ta photo », et le scan est compté', /<strong>2\/5<\/strong>/.test(box.innerHTML) && /lue sur ta photo/.test(txt()) && remaining === 2 && calls.some(x => x.b.mode === 'photo' && x.b.from === 'glass'));

  console.log('\n── Rien d\'autre n\'est modifié ──');
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), sp = fs.readFileSync(path.join(ROOT, 'js', 'scanProduct.js'), 'utf8');
  const gl = idx.indexOf('<h3>Scanner ma glass skin</h3>'), mk = idx.indexOf('<h3>Créer ma routine skincare</h3>'), sc = idx.indexOf('<h3>Scanner un produit</h3>');
  check('accueil, liste des actions (habillage v2) : « Scanner ma glass skin » en premier, avant « Scanner un produit » ; la carte « Créer ma routine skincare » est retirée (doublon du bouton orange)', mk === -1 && gl > 0 && gl < sc &&/df-home-cta df-home-cta--main df-home-cta--scan" onclick="showScreen\('glass-skin'\)"/.test(idx));
  check('accueil (habillage v2, décision de Candice du 15/12) : un seul bouton orange « Créer ma routine gratuite » en haut ; Scanner un produit et Scanner ma glass skin restent dans les cartes juste dessous', idx.includes('class="gu2-btn-main" onclick="startGlowUp()"') && idx.includes('onclick="showScreen(\'scan-product\')" role="button"') && idx.includes('onclick="showScreen(\'glass-skin\')" role="button"'));
  check('« Scanner un produit » : seuls trois outils sont rendus réutilisables (caméra, réduction, vignette)', /_ownEntry, _capturePhoto, _compress, _thumb \};/.test(sp));
  done('Scan Glass Skin');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
