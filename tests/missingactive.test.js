/* ============================================================
   tests/missingactive.test.js — « Analyser ma routine » : la règle de L'ACTIF MANQUANT (lib/missingActive.js).
   Cas de Candice (7/12/2026) : peau déshydratée, routine du matin avec l'Eucerin Hyaluron-Filler + Elasticity SPF 30
   (acide hyaluronique : oui, céramides : non) → « il lui manque des céramides » + CeraVe Crème Hydratante Visage + rappel du SPF.
   Puis : la règle est générale (balayage de tout le catalogue) et elle s'affiche dans l'écran de l'analyse (vrai code).
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const MA = require(path.join(ROOT, 'lib', 'missingActive.js'));
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js'));
const SC = require(path.join(ROOT, 'js', 'skinConcern.js'));
const CAT = (() => { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products-manual.json'), 'utf8')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false); })();
const byId = id => CAT.find(p => p.id === id);
const DESHY = { concerns: ['deshydratation'], complexes: ['deshydratation'] };

console.log('── Le cas de Candice : Eucerin Hyaluron-Filler SPF 30, peau déshydratée, matin ──');
const eu = byId('m548');
check('l\'Eucerin a maintenant sa vraie liste d\'ingrédients (acide hyaluronique : oui, céramides : non)', MA.hasInci(eu) && MA.has(eu, 'hyaluronic_acid') && !MA.has(eu, 'ceramides') && MA.hasSpf(eu));
check('pas de faux actif : le filtre solaire « Ethylhexyl Salicylate » de l\'Eucerin n\'est PAS de l\'acide salicylique', !MA.has(eu, 'salicylic_acid') && JSON.stringify(MA.activesOf(eu).map(a => a.label)) === '["SPF 30","Acide hyaluronique"]', JSON.stringify(MA.activesOf(eu).map(a => a.label)));
check('… le bakuchiol n\'est pas du rétinol, la phytosphingosine seule n\'est pas un céramide', !MA.has({ inciRaw: 'aqua, glycerin, bakuchiol, phytosphingosine, squalane, parfum' }, 'retinoid') && !MA.has({ inciRaw: 'aqua, glycerin, bakuchiol, phytosphingosine, squalane, parfum' }, 'ceramides') && MA.has({ inciRaw: 'aqua, glycerin, salicylic acid, retinal, ceramide np' }, 'salicylic_acid') && MA.has({ inciRaw: 'aqua, glycerin, salicylic acid, retinal, ceramide np' }, 'retinoid'));
check('peau déshydratée : actifs recommandés = acide hyaluronique + céramides', JSON.stringify(MA.recommended(DESHY)) === '["hyaluronic_acid","ceramides"]', JSON.stringify(MA.recommended(DESHY)));
const r = MA.analyze(eu, { answers: DESHY, moment: 'matin', catalog: CAT, routineHasSpf: true });
check('« Ton produit est bien, mais il lui manque des céramides. Ils retiennent l\'eau dans ta peau. »', r.status === 'partial' && r.message + ' ' + r.why === 'Ton produit est bien, mais il lui manque des céramides. Ils retiennent l’eau dans ta peau.', r.message + ' ' + r.why);
check('alternative : CeraVe Crème Hydratante Visage, 14 €, 52 ml', r.alternative && r.alternative.id === 'm652' && r.alternative.price === 14 && r.alternative.volumeMl === 52, r.alternative && r.alternative.name);
check('✓ Acide hyaluronique ✓ 3 céramides essentiels ✓ Niacinamide ✓ Sans parfum ✓ Sans alcool dénaturé', JSON.stringify(r.highlights) === JSON.stringify(['Acide hyaluronique', '3 céramides essentiels', 'Niacinamide', 'Sans parfum', 'Sans alcool dénaturé']), JSON.stringify(r.highlights));
check('+ rappel : l\'étape SPF est à garder (l\'Eucerin apportait le SPF 30)', r.spfNote === 'Garde ton étape SPF : ton Eucerin t’apportait le SPF 30.', r.spfNote);
check('le même résultat à chaque fois (pas de hasard : on peut le filmer)', [1, 2, 3].every(() => MA.analyze(eu, { answers: DESHY, moment: 'matin', catalog: CAT, routineHasSpf: true }).alternative.id === 'm652'));

console.log('\n── Les autres cas de la règle ──');
const cv = byId('m652');
const full = MA.analyze(cv, { answers: DESHY, moment: 'soir', catalog: CAT, routineHasSpf: true });
check('produit qui a tout : « Ton produit contient tout ce qu\'il faut pour ta peau. » et aucune alternative', full.status === 'complete' && full.message === 'Ton produit contient tout ce qu’il faut pour ta peau.' && !full.alternative);
check('produit sans liste d\'ingrédients : rien (on ne devine pas à partir du nom)', MA.analyze({ id: 'x', name: 'Crème aux céramides et acide hyaluronique', category: 'moisturizer' }, { answers: DESHY, catalog: CAT }).status === 'unknown');
check('nettoyant : aucun actif réclamé', MA.analyze(Object.assign({}, cv, { id: 'clean', category: 'cleanser' }), { answers: DESHY, catalog: CAT }).status === 'n/a');
const fake = Object.assign({}, eu, { id: 'zz', inciRaw: eu.inciRaw + ', Ceramide NP', inciNormalized: eu.inciNormalized.concat(['ceramide np']) });
const noAlt = MA.analyze(eu, { answers: DESHY, moment: 'matin', catalog: [eu], routineHasSpf: true });
check('aucun produit du catalogue ne convient : le message sur l\'actif manquant, sans alternative', noAlt.status === 'partial' && /il lui manque des céramides/.test(noAlt.message) && noAlt.alternative === null && noAlt.spfNote === '');
check('le matin sans autre SPF : une crème sans SPF se voit proposer le SPF en premier', MA.analyze(cv, { answers: DESHY, moment: 'matin', catalog: CAT, routineHasSpf: false }).top === 'spf');
check('le soir : jamais de SPF réclamé', MA.relevantFor(cv, DESHY, 'soir', false).indexOf('spf') < 0);
check('le matin : jamais de rétinol réclamé', MA.relevantFor({ category: 'serum' }, { concerns: ['rides'] }, 'matin', true).indexOf('retinoid') < 0);
const preg = MA.analyze(fake, { answers: { concerns: ['rides', 'deshydratation'], labels: ['grossesse'] }, moment: 'soir', catalog: CAT, routineHasSpf: true });
check('grossesse : l\'alternative ne contient jamais de rétinol ni d\'acides exfoliants', !preg.alternative || !['retinoid', 'salicylic_acid', 'glycolic_acid', 'lactic_acid'].some(k => MA.has(preg.alternative, k)));

console.log('\n── Règle générale : tout le catalogue × plusieurs profils ──');
const PROFILES = [DESHY, { concerns: ['rides'], complexes: ['rides', 'fermete'] }, { concerns: ['taches'], complexes: ['taches', 'eclat'] }, { skinType: 'seche', concerns: ['secheresse'] },
  { skinType: 'sensible', concerns: ['rougeurs'] }, { concerns: ['acne', 'pores'] }];
let partial = 0, complete = 0, withAlt = 0, bad = [];
CAT.filter(MA.hasInci).forEach(p => PROFILES.forEach(a => ['matin', 'soir'].forEach(m => {
  const x = MA.analyze(p, { answers: a, moment: m, catalog: CAT, routineHasSpf: m === 'matin' });
  if (x.status === 'complete') complete++;
  if (x.status !== 'partial') return; partial++;
  if (!/^Ton produit est bien, mais il lui manque /.test(x.message) || !x.why) bad.push(p.id + ' message');
  if (/mauvais|à éviter|ne l’utilise pas|arrête/i.test(x.message + x.why)) bad.push(p.id + ' ton négatif');
  if (!x.alternative) return; withAlt++;
  const keep = x.present.filter(k => k !== 'spf').concat(x.top);
  if (!keep.every(k => MA.has(x.alternative, k))) bad.push(p.id + ' → ' + x.alternative.id + ' perd un actif');
  if (x.alternative.id === p.id) bad.push(p.id + ' se propose lui-même');
  if (!x.alternative.imageUrl) bad.push(x.alternative.id + ' sans photo');
  if (MA.hasSpf(p) && !MA.hasSpf(x.alternative) && !/Garde ton étape SPF/.test(x.spfNote)) bad.push(p.id + ' SPF non signalé');
  if (m === 'matin' && x.present.concat(x.missing).some(k => ['retinoid', 'glycolic_acid', 'lactic_acid'].includes(k))) bad.push(p.id + ' actif du soir réclamé le matin');
})));
check(partial + ' messages « il lui manque », ' + complete + ' « contient tout », ' + withAlt + ' alternatives : ton positif, l\'alternative garde TOUS les actifs du produit + l\'actif manquant, a une photo, SPF signalé', partial > 50 && withAlt > 30 && bad.length === 0, bad.slice(0, 6).join(' ; '));
check('aucun nom de produit codé en dur dans la règle', !/m548|m652|eucerin|cerave/i.test(fs.readFileSync(path.join(ROOT, 'lib', 'missingActive.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));

console.log('\n── Dans l\'écran « Analyser ma routine » (vrai code) ──');
const holder = { innerHTML: '' };
const ctx = { console, window: {}, setTimeout, clearTimeout, RoutineVerdict: RV, SkinConcern: SC, MissingActive: MA,
  document: { getElementById: id => (id === 'routineAnalyzerContent' ? holder : null) },
  localStorage: { _s: {}, getItem(k) { return this._s[k] || null; }, setItem(k, v) { this._s[k] = String(v); } },
  ProductCatalog: { openProductModal() {} }, Subscription: { getPlan: () => 'glowplus' }, showToast() {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'lib', 'productName.js'), 'utf8'), ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'routineAnalyzer.js'), 'utf8') + '\nglobalThis.__RA = RoutineAnalyzer;', ctx);
const GEL = byId('m321') || CAT.find(p => p.category === 'cleanser');
ctx.AppState = { user: { uid: null }, face: {}, questionnaire: { answers: DESHY }, products: { catalog: CAT } };
ctx.localStorage.setItem('glow_routine_analysis', JSON.stringify({ score: 70, moment: 'matin',
  result: { score: 70, products: [{ ref: 0, verdict: 'adapted', why: 'Hydrate bien.' }, { ref: 1, verdict: 'adapted', why: 'Doux.' }], routine: {} },
  products: [{ id: 'm548', brand: eu.brand, name: eu.name, category: eu.category, fromCatalog: true }, { id: GEL.id, brand: GEL.brand, name: GEL.name, category: GEL.category, fromCatalog: true }] }));
ctx.__RA.reconsult();
const h = holder.innerHTML;
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
check('la carte de l\'Eucerin affiche le message, puis l\'actif expliqué', /Ton produit est bien, mais il lui manque des céramides\. Ils retiennent l’eau dans ta peau\./.test(strip(h)));
check('… puis l\'alternative CeraVe : 14,00 € · 52 ml, ses points forts, UN bouton « Voir le produit »', /ra-miss-brand">CeraVe<\/span>/.test(h) && /ra-miss-name">Crème Hydratante Visage/.test(h) && /14,00 € · 52 ml/.test(h) && /✓ 3 céramides essentiels/.test(h) && (h.match(/ra-miss-btn/g) || []).length === 1);
check('… et le rappel « Garde ton étape SPF : ton Eucerin t\'apportait le SPF 30. »', /Garde ton étape SPF : ton Eucerin t’apportait le SPF 30\./.test(h));
check('le produit d\'origine reste dans la routine (« Tu la gardes »)', /Tu la gardes/.test(h) && /Ton produit reste dans ta routine/.test(h));
check('produit « Déconseillé » : pas de « Ton produit est bien » (on ne se contredit pas)', (() => {
  const ra = JSON.parse(ctx.localStorage.getItem('glow_routine_analysis')); ra.result.products[0].verdict = 'discouraged';
  ctx.localStorage.setItem('glow_routine_analysis', JSON.stringify(ra)); ctx.AppState.routineAnalysis = null; ctx.__RA.reconsult();
  return !/Ton produit est bien/.test(holder.innerHTML);
})());

// ── La composition trouvée TOUTE SEULE pour n'importe quel produit scanné (3 filets) ──
(async () => {
  console.log('\n── Produit scanné hors catalogue : la composition est trouvée toute seule ──');
  const els = {}; const el = id => (els[id] = els[id] || { innerHTML: '', value: '', dataset: {}, click() {} });
  const calls = [];
  const WEB = ['Aqua', 'Glycerin', 'Niacinamide', 'Butylene Glycol', 'Sodium Hyaluronate', 'Panthenol', 'Carbomer', 'Phenoxyethanol', 'Parfum'];
  const BACK = ['Aqua', 'Glycerin', 'Cetearyl Alcohol', 'Ceramide NP', 'Ceramide AP', 'Sodium Hyaluronate', 'Phenoxyethanol'];
  let logged = true;
  const c2 = { console, window: {}, setTimeout, clearTimeout, AbortController, RoutineVerdict: RV, SkinConcern: SC, MissingActive: MA, JSON, Promise,
    document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [] }, localStorage: { getItem: () => null, setItem() {} }, setInterval: () => 0, clearInterval() {}, requestAnimationFrame() {},
    ProductCatalog: { openProductModal() {} }, Subscription: { getPlan: () => 'glowplus' }, showToast() {}, apiUrl: p => p,
    firebase: { apps: [], auth: () => ({ currentUser: logged ? { getIdToken: async () => 'tok' } : null }) },
    Image: function () { setTimeout(() => this.onerror && this.onerror(), 0); },
    FileReader: function () { this.readAsDataURL = () => setTimeout(() => this.onload({ target: { result: 'data:image/jpeg;base64,AAAA' } }), 0); },
    fetch: async (url, opt) => {
      const b = JSON.parse(opt.body); calls.push({ url, b });
      const json = d => ({ ok: true, status: 200, json: async () => d });
      if (url === '/api/inci' && b.mode === 'scan') return json(/inconnue/i.test(b.name) ? { found: true, inciList: WEB, confidence: 'medium' } : { found: false });
      if (url === '/api/inci' && b.mode === 'photo') return json({ found: true, readable: true, inciList: BACK, confidence: 'photo' });
      if (url === '/api/analyzeRoutine') return json({ score: 66, products: b.products.map((p, i) => ({ ref: i, verdict: 'adapted', why: 'Bien.' })), routine: {} });
      return json({});
    } };
  vm.createContext(c2);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'lib', 'productName.js'), 'utf8'), c2); vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'routineAnalyzer.js'), 'utf8') + '\nglobalThis.__RA = RoutineAnalyzer;', c2);
  c2.AppState = { user: { uid: 'u1' }, face: {}, questionnaire: { answers: {} }, products: { catalog: CAT } };
  const RA = c2.__RA, wait = ms => new Promise(r => setTimeout(r, ms));
  RA.initScreen(); RA.start('matin');
  const addManual = (brand, name, cat) => { el('raBrand').value = brand; el('raName').value = name; el('raCat').value = cat; RA.addManual(); };

  RA.addFromCatalog('m548');
  check('1er filet — produit du catalogue : « 30 ingrédients lus · fiche vérifiée par Glow Up », actifs affichés tout de suite, aucun appel au serveur', /30 ingrédients lus<\/strong> · fiche vérifiée par Glow Up/.test(el('raList').innerHTML) && /✓ SPF 30/.test(el('raList').innerHTML) && /✓ Acide hyaluronique/.test(el('raList').innerHTML) && calls.length === 0);

  addManual('Marque', 'Sérum Inconnue B3', 'serum');
  check('2e filet — produit hors catalogue : « Glow Up lit sa composition… » pendant la recherche', /Glow Up lit sa composition/.test(el('raList').innerHTML));
  await wait(30);
  check('… puis « 9 ingrédients lus · composition trouvée en ligne » + ses actifs (niacinamide, acide hyaluronique, panthénol)', /9 ingrédients lus<\/strong> · composition trouvée en ligne/.test(el('raList').innerHTML) && ['Niacinamide', 'Acide hyaluronique', 'Panthénol'].every(x => el('raList').innerHTML.includes('✓ ' + x)));
  check('… la recherche ne consomme pas le quota de dupes (mode « scan »)', calls.some(x => x.b.mode === 'scan' && x.b.name === 'Sérum Inconnue B3' && x.b.idToken === 'tok'));

  addManual('Petite Marque', 'Crème Artisanale', 'moisturizer'); await wait(30);
  check('3e filet — rien de fiable en ligne : on propose de photographier la liste d\'ingrédients (un seul bouton)', /Composition pas encore connue : retourne ton produit/.test(el('raList').innerHTML) && (el('raList').innerHTML.match(/Photographier la liste d’ingrédients/g) || []).length === 1);
  const key = (el('raList').innerHTML.match(/pickInciPhoto\('([^']+)'\)/) || [])[1];
  RA.pickInciPhoto(key); RA.onInciPhoto({ files: [{}], value: 'x' }); await wait(60);
  check('… après la photo du dos : « 7 ingrédients lus · lue sur ta photo » + céramides et acide hyaluronique', /7 ingrédients lus<\/strong> · lue sur ta photo/.test(el('raList').innerHTML) && /✓ Céramides/.test(el('raList').innerHTML) && !/Photographier la liste/.test(el('raList').innerHTML));
  check('… la photo ne consomme pas non plus le quota de dupes (from: routine)', calls.some(x => x.b.mode === 'photo' && x.b.from === 'routine') && /body\.from !== 'routine' && _quotaBlocked/.test(fs.readFileSync(path.join(ROOT, 'api', 'inci.js'), 'utf8')));

  console.log('\n── L\'analyse se sert de ces compositions ──');
  RA.qToggle('skinDesc', 'deshydratee', true, 3);
  await RA.analyze();
  const sent = (calls.find(x => x.url === '/api/analyzeRoutine') || {}).b;
  check('les actifs LUS sont envoyés à l\'analyse (plus seulement le nom du produit)', sent && sent.products[1].ingredientTags.includes('Niacinamide') && sent.products[2].ingredientTags.includes('Céramides'));
  const out = el('routineAnalyzerContent').innerHTML, txt = strip(out);
  check('tableau « Les actifs de ta routine » : « Ta routine contient 3 des 3 actifs recommandés pour ta peau »', /Les actifs de ta routine/.test(out) && /Ta routine contient 3 des 3 actifs/.test(txt), (txt.match(/Ta routine contient[^.]*\./) || [])[0]);
  check('… SPF dans l\'Eucerin, acide hyaluronique dans 3 produits, céramides dans la crème photographiée', /SPF dans Eucerin/.test(txt) && /Céramides dans Petite Marque Crème Artisanale/.test(txt) && (out.match(/ra-act-row--ok/g) || []).length === 3);
  check('… et la règle « l\'actif manquant » marche aussi sur un produit hors catalogue (l\'Eucerin : il lui manque des céramides)', /il lui manque des céramides/.test(txt));

  RA.initScreen(); RA.start('matin'); addManual('Marque', 'Sérum Inconnue B3', 'serum'); await wait(30);
  RA.qToggle('objectives', 'rides', true, 3); RA.qToggle('skinDesc', 'seche', true, 3);
  await RA.analyze();
  const out2 = strip(el('routineAnalyzerContent').innerHTML);
  check('routine incomplète : les actifs absents sont dits « manque à ta routine », avec à quoi ils servent', /Ta routine contient 0 des \d actifs/.test(out2) && /SPF manque à ta routine · Il protège ta peau du soleil/.test(out2) && /Céramides manque à ta routine · Ils retiennent l’eau dans ta peau/.test(out2), (out2.match(/Ta routine contient[^.]*\./) || [])[0]);
  check('… le matin, le rétinol n\'est pas réclamé (actif du soir)', !/Rétinol manque/.test(out2));

  logged = false; RA.initScreen(); RA.start('soir'); addManual('Marque', 'Sérum Inconnue B3', 'serum'); await wait(30);
  check('sans compte : « Connecte-toi pour que Glow Up lise sa composition » (jamais d\'actif deviné)', /Connecte-toi pour que Glow Up lise sa composition/.test(el('raList').innerHTML) && !/ingrédients lus/.test(el('raList').innerHTML));
  done('L\'actif manquant');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
