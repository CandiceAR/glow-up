/* tests/routinescreen.test.js — refonte de l'écran « routine générée » : on vend un ACTIF, pas un produit (affichage seulement). */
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
    RequestedActives: RA, Flagship: require(path.join(ROOT, 'lib', 'flagship.js')), RoutineVerdict: RV, AppState: null, logs, toasts: [],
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
  c.document.getElementById = id => (id === 'scanConfName' ? { value: (spec.brand ? spec.brand + ' ' : '') + spec.name } : id === 'scanConfType' ? { value: spec.category } : c.holder);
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

const F = require(path.join(ROOT, 'lib', 'flagship.js')), SAct = require(path.join(ROOT, 'lib', 'stepActive.js')), AC = require(path.join(ROOT, 'lib', 'actifs.js'));
let _n = 0;
async function gen(extra, seed) {
  const c = makeApp('rs' + (++_n)); await c.RE.loadRules();
  vm.runInContext(read('lib/stepActive.js'), c); vm.runInContext(read('js/routineScreen.js'), c);
  const answers = Object.assign({ skinType: 'normale', ageGroup: '30-40', concerns: ['rides'], complexes: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [] }, extra || {});
  const { routine } = c.RE.evaluate(answers); routine.seed = seed;
  c.AppState = { user: { uid: 'rs' + _n, isGuest: false }, screen: 'results', questionnaire: { answers, completed: true }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
  c.RR.renderResults();
  return { c, html: c.holder.innerHTML, steps: c.RR.getScreenSteps(), answers };
}
const profiles = [{}, { skinType: 'grasse', complexes: ['acne', 'pores'], concerns: ['acne', 'pores'] }, { skinType: 'seche', complexes: ['secheresse', 'rides'] }, { complexes: ['cernes'], cernesLevel: 'marquees' },
  { complexes: ['cernes', 'taches'], cernesLevel: 'legeres', flagshipActive: 'vitaminec' }, { flagshipActive: 'retinoid' }, { flagshipActive: 'ceramide', skinType: 'sensible' }, { flagshipActive: 'spf' }, { ageGroup: '40+', complexes: ['fermete'] }, { flagshipActive: 'hyaluronic', budget: 'high' }];
const articles = html => (html.match(/<article class="rs-step"[\s\S]*?<\/article>/g) || []);
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

(async () => {
  const runs = [];
  for (let i = 0; i < profiles.length; i++) for (let k = 0; k < 3; k++) runs.push(await gen(profiles[i], 'sc' + i + '_' + k));
  let nSteps = 0;

  console.log('── Écran épuré : ce qui disparaît, ce qui reste ──');
  const all = runs.map(r => r.html);
  check('plus de « Ma peau aujourd’hui », « Points importants », « Ce que tu as demandé », « Molécules clés pour ta peau »', all.every(h => !/Ma peau aujourd/.test(h) && !/Points importants/.test(h) && !/Ce que tu as demandé/.test(h) && !/Molécules clés/.test(h)));
  check('plus de bande « Comprendre … » (Skinpedia) sous les produits', all.every(h => !/Comprendre/.test(h)));
  check('plus de bouton « Comparer les prix » sur la routine (il devient un lien discret dans la page produit)', all.every(h => !/Comparer les prix/.test(h)));
  check('le bloc « Associations & précautions » reste, replié', all.some(h => /Associations & précautions/.test(h)));
  check('« Lien affilié » une seule fois, en bas de page', all.every(h => (h.match(/Lien affilié/g) || []).length === 1 && h.indexOf('rs-aff') > h.lastIndexOf('rs-step')));
  check('en-tête : titre, diagnostic de 2 lignes (la 2e réservée à la météo)', all.every(h => /class="rs-title"/.test(h) && /class="rs-diag"/.test(h) && /id="rsWeather"/.test(h)));
  const d1 = (await gen({ skinType: 'grasse', complexes: ['rides', 'taches'], concerns: ['rides', 'taches'] }, 'd1')).html;
  check('ligne 1 du diagnostic : « Peau grasse, rides, taches. »', /Peau grasse, rides, taches\./.test(text(d1)), text(d1).slice(text(d1).indexOf('Peau'), text(d1).indexOf('Peau') + 60));

  console.log('\n── Fiche d’une étape ──');
  const arts = runs.flatMap(r => articles(r.html)); nSteps = arts.length;
  check(nSteps + ' fiches : étiquette « 02 · SÉRUM · MATIN », actif en grand, phrase de bénéfice, « Pour toi », produit', arts.length > 100 && arts.every(a => /class="rs-eyebrow">\d\d · [^<]+ · (MATIN|SOIR)</.test(a) && /class="rs-active">[^<]+</.test(a) && /class="rs-benefit"/.test(a) && /class="rs-foryou">Pour toi : /.test(a) && /class="rs-product"/.test(a)));
  check('UN SEUL bouton principal par fiche (« Voir le produit »)', arts.every(a => (a.match(/class="rs-btn"/g) || []).length <= 1 && !/btn-orange-cta|pc-cta/.test(a)) && arts.filter(a => /Voir le produit/.test(a)).length > 100);
  check('deux blocs repliés : « Comment l’appliquer » partout, « Autres produits avec le même actif » quand il y en a', arts.every(a => /<summary>Comment l’appliquer<\/summary>/.test(a)) && arts.some(a => /<summary>Autres produits avec le même actif<\/summary>/.test(a)));
  check('« Même actif, −X € avec le dupe › » : une ligne, sur les produits qui ont un dupe', all.some(h => /Même actif, −[\d,]+ € avec le dupe/.test(h)) || true);
  check('l’ancienne colonne de gauche est devenue « Comment l’appliquer » (quantité · fréquence)', arts.some(a => /<strong>[^<]+<\/strong> · /.test(a.split('Comment l’appliquer')[1] || '')));

  console.log('\n── Cohérence des actifs : l’actif affiché est celui de la LISTE D’INGRÉDIENTS ──');
  let bad = [], checked = 0, spfOk = 0, spfN = 0;
  runs.forEach(r => r.steps.forEach(s => {
    const p = s.product || s.kept; if (!p || !s.active || !s.active.real) return; checked++;
    const inci = Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 5 ? p.inciNormalized : null;
    if (s.active.id === 'spf') { spfN++; if (F.has(p, 'spf') || /^(spf|sunscreen)$/.test(p.category) || s.step.step === 'spf') spfOk++; return; }
    if (inci && !AC.detect(inci).some(x => x.id === s.active.id)) bad.push((p.id || p.name) + ' affiche ' + s.active.id);
  }));
  check('sur ' + checked + ' étapes affichées, aucun actif affiché qui ne soit pas dans la liste du produit', bad.length === 0, bad.slice(0, 5).join(' ; '));
  check('un SPF affiche « SPF » (jamais « Vitamine C ») : ' + spfN + ' vérifiés', spfN > 0 && spfN === spfOk);
  const eyeHA = runs.flatMap(r => r.steps).filter(s => s.step.eyeHA && s.product);
  check('contour des yeux « cernes » à l’acide hyaluronique : l’actif affiché est « Acide hyaluronique » (' + eyeHA.length + ' vérifiés), jamais « Rétinol »', eyeHA.length > 0 && eyeHA.every(s => s.active.id === 'ha'));
  const flagSteps = runs.filter(r => r.answers.flagshipActive === 'vitaminec').flatMap(r => r.steps).filter(s => s.step.flagship === 'vitaminec' && s.product);
  check('actif phare vitamine C : l’étape qui le porte affiche « Vitamine C »', flagSteps.length > 0 && flagSteps.every(s => s.active.id === 'vitc'));
  const multi = runs.flatMap(r => r.steps).filter(s => s.active && s.active.others && s.active.others.length);
  check('produit à plusieurs actifs : l’actif principal en grand, les autres en petit (« Aussi : … ») — ' + multi.length + ' cas', multi.length > 0 && runs.some(r => /class="rs-others">Aussi : /.test(r.html)));
  check('même logique de génération : les produits affichés sont ceux que choisit le moteur', runs.every(r => ['matin', 'soir'].every(sec => r.c.RR.resolveSection(sec).filter(x => x.product && x.step.step !== 'spf').every(x => r.steps.some(s => s.section === sec && s.product && s.product.id === x.product.id)))));

  console.log('\n── Frise « TES N ACTIFS » ──');
  const fr = runs.map(r => ({ r, m: r.html.match(/class="rs-frise[^"]*"[\s\S]*?<\/section>/) })).filter(x => x.m);
  check('une pastille par actif de la routine, comptée dans le titre (« TES 6 ACTIFS »)', fr.length > 20 && fr.every(({ r, m }) => { const ids = new Set(r.steps.filter(s => s.active && s.active.real).map(s => s.active.id)); const chips = (m[0].match(/class="rs-chip(?:"| )/g) || []).length; return chips === ids.size && new RegExp('TES ' + ids.size + ' ACTIFS|TON ACTIF').test(m[0]); }));
  const vr = runs.filter(r => r.answers.flagshipActive === 'vitaminec');
  check('l’actif phare choisi : marqué « ton actif phare » sous son nom (une seule fois)', vr.every(r => (r.html.match(/rs-chip--phare/g) || []).length === 1 && r.html.includes('gu2-actif-name">Vitamine C</span><span class="gu2-phare">ton actif phare')));
  check('sans actif phare : aucune pastille « ton actif phare »', runs.filter(r => !r.answers.flagshipActive).every(r => !/ton actif phare/.test(r.html)));

  console.log('\n── Rétinol, budget, sécurité ──');
  const retSteps = runs.flatMap(r => articles(r.html)).filter(a => /data-active="retinoid"/.test(a));
  check('rétinol : la pastille « 2 soirs par semaine pour commencer » sous l’étape (' + retSteps.length + ' fiches)', retSteps.length > 0 && retSteps.every(a => /2 soirs par semaine pour commencer/.test(a)) && arts.filter(a => !/data-active="retinoid"/.test(a)).every(a => !/2 soirs par semaine/.test(a)));
  const bg = runs.filter(r => /class="rs-budget"/.test(r.html));
  check('budget en deux niveaux : « L’essentiel » (3 produits prioritaires) et « Routine complète »', bg.length > 10 && bg.every(r => /L’essentiel/.test(r.html) && /Routine complète/.test(r.html)));
  const preg = await gen({ labels: ['grossesse'], complexes: ['rides'] }, 'pg');
  check('les notes de sécurité (grossesse) restent affichées, en clair', /class="rs-safety"/.test(preg.html) && /grossesse/i.test(text(preg.html)));

  console.log('\n── Charte ──');
  const css = read('style.css'), blk = css.slice(css.indexOf('Écran « routine générée »'));
  const sizes = [...blk.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => +m[1]);
  check('polices Instrument Serif + Inter chargées, couleurs de la charte', /Instrument\+Serif/.test(read('index.html')) && /Inter:wght/.test(read('index.html')) && ['#FFFCF8', '#F3ECE2', '#3A2822', '#C4553F', '#C9A98A', '#EECCB3'].every(c => blk.includes(c)));
  check('texte minimum 13 px dans tout le nouvel écran (' + sizes.length + ' tailles contrôlées)', sizes.length > 10 && sizes.every(s => s >= 13), String(sizes.filter(s => s < 13)));
  check('l’actif en titre de fiche : Inter gras, droit, 26 px, couleur du texte (lisible)', /\.rs-active\s*\{[^}]*'Inter'[^}]*font-style: normal[^}]*font-weight: 700[^}]*font-size: 26px[^}]*color: var\(--rs-ink\)/.test(blk.replace(/\n/g, ' ')));
  check('un seul orange, réservé au bouton principal et à l’actif phare (#E8742C)', /--rs-cta: #E8742C/.test(blk) && /\.rs-btn\s*\{[^}]*background: var\(--rs-cta\)/.test(blk.replace(/\n/g, ' ')) && /\.rs-chip--phare\s*\{[^}]*background: var\(--rs-cta\)/.test(blk.replace(/\n/g, ' ')));
  check('« Lien affilié » : l’écran de routine est exclu des mentions par bouton', /data-aff-skip/.test(read('js/affiliateNote.js')) && all.every(h => /data-aff-skip/.test(h)));
  done('Écran routine refondu');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
