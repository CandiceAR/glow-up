/* tests/scandoublon.test.js — Scan : une seule décision « doublon oui/non » (cas Augustinus Bader The Cream + Dynasty Cream proposée par Glow Up). */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const rules = JSON.parse(read('data/rules.json'));
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js')), RA = require(path.join(ROOT, 'lib', 'requestedActives.js'));
const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const cloud = {};
let failWrites = false;
const deepMerge = (t, s) => { Object.keys(s).forEach(k => { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]); else t[k] = s[k]; }); return t; };
const undef = (o, p, out) => { if (o === undefined) out.push(p); else if (o && typeof o === 'object') Object.keys(o).forEach(k => undef(o[k], p + '.' + k, out)); return out; };

function makeApp(uid, ls) {
  const holder = { innerHTML: '' }, store = ls || {}, logs = [];
  const db = { collection: () => ({ doc: id => ({
    set: async (d, o) => {
      if (failWrites) { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; }
      const u = undef(d, '', []); if (u.length) throw new Error('Unsupported field value: undefined ' + u[0]);
      cloud[id] = o && o.merge ? deepMerge(cloud[id] || {}, JSON.parse(JSON.stringify(d))) : JSON.parse(JSON.stringify(d));
    },
    get: async () => ({ exists: !!cloud[id], data: () => JSON.parse(JSON.stringify(cloud[id] || {})) }) }) }) };
  const ctx = { console: { log() {}, warn() {}, info() {}, error: (...a) => logs.push(a.join(' ')) },
    location: { search: '', href: '', origin: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, AbortController, setTimeout, clearTimeout, JSON, Promise,
    RequestedActives: RA, RoutineVerdict: RV, AppState: null, logs, toasts: [],
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, store, sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async u => (/rules\.json/.test(String(u)) ? { ok: true, json: async () => rules } : { ok: false, status: 500, json: async () => null }), apiUrl: p => p,
    showToast: (m, t) => { ctx.toasts.push((t || 'info') + ': ' + m); }, firebase: { firestore: { FieldValue: { serverTimestamp: () => 'ts' } } },
    document: { getElementById: id => (id === 'resultsContent' || id === 'scanProductContent' || id === 'profilContent' ? holder : null), querySelectorAll: () => [], addEventListener() {} },
    Subscription: { canAccess: () => true, getPlan: () => 'glowplus', canGenerateRoutine: () => true }, holder, AIConsent: { ensure: async () => true, granted: () => true, revoke() {} },
    Image: class { set src(v) { setTimeout(() => this.onerror && this.onerror(), 0); } } };
  ctx.window = ctx; vm.createContext(ctx);
  ['lib/productName.js', 'lib/sameProduct.js', 'lib/actifs.js', 'js/ageGuard.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineEdit.js', 'js/routineSaver.js', 'js/firestoreProfile.js', 'js/routineRenderer.js', 'js/scanProduct.js', 'js/profil.js']
    .forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
  vm.runInContext('globalThis.RE=RulesEngine;globalThis.RR=RoutineRenderer;globalThis.SP=ScanProduct;globalThis.RS=RoutineSaver;globalThis.REd=RoutineEdit;globalThis.FP=FirestoreProfile;globalThis.PF=Profil;', ctx);
  ctx.FP.init(db);
  ctx.showScreen = name => { ctx.AppState.screen = name; if (name === 'results') { ctx.RR.renderResults(); } };   // comme js/app.js
  return ctx;
}
const ANS = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] };
async function startApp(uid, budget, seed) {
  const c = makeApp(uid); await c.RE.loadRules();
  const answers = Object.assign({}, ANS, { budget: budget || 'medium' });
  const { routine } = c.RE.evaluate(answers); routine.seed = seed || 'sr1';
  c.AppState = { user: { uid, isGuest: !uid }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  return c;
}
async function scanAndAct(c, prod, click) {
  const spec = Object.assign({ keyActives: [], confidence: 'high' }, prod);
  c.fetch = async () => ({ ok: true, status: 200, json: async () => spec });
  c.document.getElementById = id => (id === 'scanConfName' ? { value: require(path.join(ROOT, 'lib', 'productName.js')).display(spec.brand, spec.name) } : id === 'scanConfType' ? { value: spec.category } : c.holder);
  await c.SP.scan('data:image/jpeg;base64,AAAA'); await c.SP.confirmType();
  const html = c.holder.innerHTML;
  const state = { offer: /Remplacer « /.test(html), add: /Ajouter à ma routine/.test(html) };
  if (click !== false && (state.offer || state.add)) await c.SP.addToRoutine();
  return state;
}
async function relaunch(uid, keepLocal, from) {   // autre appareil (stockage vide) ou même appareil
  const c2 = makeApp(uid, keepLocal ? Object.assign({}, from.store) : {}); await c2.RE.loadRules();
  c2.AppState = { user: { uid, isGuest: false }, screen: 'home', questionnaire: { answers: {}, completed: false }, routine: null, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] } };
  c2.store['glow_profile_' + uid] = JSON.stringify(await c2.FP.load(uid)); c2.RS.restoreProfile(); c2.RR.renderResults(); return c2;
}
const pickCream = (c, avoidId) => CAT.find(p => p.category === 'moisturizer' && p.id !== avoidId && p.price > 0 && p.routineEligible !== false && p.inciNormalized && p.inciNormalized.length > 10 && !/SPF ?\d/i.test(p.name) && p.active !== false);
const rowOf = (c, sec, type) => c.RR.resolveSection(sec).find(r => r.step.step === type);


// Catalogue où la SEULE crème hydratante est la Dynasty Cream : Glow Up la propose donc à l'étape crème
const onlyDynasty = () => CAT.filter(p => p.category !== 'moisturizer' || /Dynasty Cream/.test(p.name)).map(p => Object.assign({}, p));
const BADER = { brand: 'Augustinus Bader', name: 'The Cream', category: 'moisturizer', keyActives: ['retinol', 'peptides', 'vitamin C'] };
async function scanOnly(c, prod) { await scanAndAct(c, prod, false); return { html: c.holder.innerHTML, text: strip(c.holder.innerHTML) }; }


// Réponse de l'IA comme dans la capture de Candice (texte rédigé ; l'app décide seule du doublon)
const AI = { title: 'Fait pour toi', reasons: ['Ses actifs (rétinoïdes, peptides, vitamine C) ciblent directement les rides et ridules, ton besoin principal.', 'Aucun conflit avec ta routine actuelle et aucune alerte sécurité détectée.'],
  note: 'Ce produit fait doublon avec le Beauty of Joseon Dynasty Cream déjà dans ta routine — l’app te propose de le remplacer, mais c’est toi qui choisis.', timing: 'matin et soir', step: '' };
const blockOf = html => { const m = html.match(/<div class="scan-dup[^"]*">[\s\S]*?<\/div>/g) || []; return m.map(strip).map(x => x.trim()); };
const show = (title, html) => { console.log('   ' + title); blockOf(html).forEach(b => console.log('      │ ' + b)); };
async function scanWithAI(c, prod) {
  await scanAndAct(c, Object.assign({}, prod, AI), false);
  return { html: c.holder.innerHTML, text: strip(c.holder.innerHTML) };
}
const NO = /rien d'équivalent/;

(async () => {
  console.log('── 1. Cas de Candice : Augustinus Bader The Cream, Dynasty Cream PROPOSÉE par Glow Up ──');
  let c = await startApp('u_dyn');
  c.AppState.products.catalog = onlyDynasty();
  const row = rowOf(c, 'matin', 'moisturizer');
  check('départ : la crème du matin est la Dynasty Cream, proposée par Glow Up (pas un produit à elle)', row && row.product && /Dynasty Cream/.test(row.product.name) && !row.overridden && !row.kept, row && row.product && row.product.name);
  let f = c.SP.computeFacts({ brand: BADER.brand, name: BADER.name, category: 'moisturizer' });
  check('une seule décision : doublon = OUI, avec la Dynasty Cream proposée par Glow Up', f.duplicate && /Dynasty Cream/.test(f.duplicate.label) && f.duplicate.mine === false && f.replaceOffer === true);
  let r = await scanWithAI(c, BADER);
  check('écran : le bloc 🔁 s’affiche', /scan-dup--yes/.test(r.html) && /Tu as déjà/.test(r.text));
  check('écran : « Tu n’as rien d’équivalent » ne s’affiche PLUS', !NO.test(r.text));
  check('écran : le bloc orange de l’IA qui répète le doublon est masqué', !/fait doublon avec le Beauty/.test(r.text));
  check('écran : la phrase « Aucun conflit avec ta routine actuelle… » est retirée (elle contredisait le doublon)', !/Aucun conflit avec ta routine/.test(r.text));
  check('écran : la phrase utile sur les actifs reste', /ciblent directement les rides/.test(r.text));
  check('le bouton « Remplacer » reste proposé', /Remplacer « /.test(r.text));
  show('Rendu du bloc — doublon avec un produit PROPOSÉ par Glow Up :', r.html);
  check('nom du produit : marque non répétée dans le bouton et le bloc (« Remplacer « Beauty of Joseon Dynasty Cream » dans ma routine »)', r.text.includes('Remplacer « Beauty of Joseon Dynasty Cream » dans ma routine') && r.text.includes('Tu as déjà « Beauty of Joseon Dynasty Cream »') && !/Beauty of Joseon Beauty of Joseon/.test(r.text));

  console.log('\n── 2. Doublon avec un produit qu’elle POSSÈDE (Dynasty Cream mise dans sa routine par elle) ──');
  c = await startApp('u_own');
  const dyn = CAT.find(p => /Dynasty Cream/.test(p.name));
  await scanAndAct(c, { brand: dyn.brand, name: dyn.name, category: 'moisturizer' });
  const row2 = rowOf(c, 'matin', 'moisturizer');
  check('départ : la Dynasty Cream est SON produit (choisi par elle)', row2.product && row2.product.id === dyn.id && row2.overridden === true);
  f = c.SP.computeFacts({ brand: BADER.brand, name: BADER.name, category: 'moisturizer' });
  check('une seule décision : doublon = OUI, avec son produit', f.duplicate && /Dynasty Cream/.test(f.duplicate.label) && f.duplicate.mine === true);
  r = await scanWithAI(c, BADER);
  check('écran : bloc 🔁 seul, sans « rien d’équivalent », sans bloc orange répété', /scan-dup--yes/.test(r.html) && !NO.test(r.text) && !/fait doublon avec le Beauty/.test(r.text));
  show('Rendu du bloc — doublon avec un produit qu’elle POSSÈDE :', r.html);

  console.log('\n── 3. Produit SANS doublon ──');
  c = await startApp('u_none');
  const SERUM = { brand: 'Marque Essai', name: 'Sérum Essai Sans Équivalent', category: 'serum', keyActives: ['peptides'] };
  f = c.SP.computeFacts(SERUM);
  check('une seule décision : doublon = NON', !f.duplicate && !f.replaceOffer);
  r = await scanWithAI(c, SERUM);
  check('écran : seulement « Tu n’as rien d’équivalent dans ta routine »', NO.test(r.text) && !/scan-dup--yes/.test(r.html) && !/Remplacer « /.test(r.text));
  check('écran : sans doublon, la phrase « Aucun conflit… » reste (elle est vraie)', /Aucun conflit avec ta routine/.test(r.text));
  show('Rendu du bloc — sans doublon :', r.html);

  console.log('\n── 4. Même produit exact déjà dans sa routine ──');
  c = await startApp('u_same');
  await scanAndAct(c, { brand: dyn.brand, name: dyn.name, category: 'moisturizer' });
  r = await scanWithAI(c, { brand: dyn.brand, name: dyn.name, category: 'moisturizer' });
  check('écran : « déjà dans ta routine », sans « rien d’équivalent »', /déjà dans ta routine/.test(r.text) && !NO.test(r.text));
  const head = (r.html.match(/<span class="scan-prod-brand">([^<]*)<\/span>\s*<span class="scan-prod-name">([^<]*)<\/span>/) || []).slice(1);
  console.log('   en-tête de l’écran : marque « ' + head[0] + ' » / nom « ' + head[1] + ' »');
  check('en-tête : « Beauty of Joseon » en petit au-dessus, « Dynasty Cream » en dessous (pas de répétition)', head[0] === 'Beauty of Joseon' && head[1] === 'Dynasty Cream');

  done('Scan : une seule décision doublon oui/non');
})().catch(e => { console.error(e); process.exit(1); });
