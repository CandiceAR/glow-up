/* ============================================================
   tests/dailyadjust.test.js — « Ma peau aujourd'hui » : règles météo, ville (nom seulement), cache 3 h, panne de l'API,
   produits qu'elle possède d'abord, routine de base inchangée. Aucun réseau (Open-Meteo simulé).
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DA = require(path.join(ROOT, 'lib', 'dailyAdjust.js'));
const ids = w => DA.weatherAdvice(w).map(a => a.id).join(',');

console.log('── Règles météo (seuils exacts) ──');
check('UV 3 → rappel SPF 50 le matin avec ré-application ; UV 2,9 → rien', ids({ uv: 3 }) === 'uv' && ids({ uv: 2.9 }) === '' && /SPF 50/.test(DA.weatherAdvice({ uv: 3 })[0].text) && /ré-appliques/.test(DA.weatherAdvice({ uv: 3 })[0].text));
check('froid : 4 °C → céramides ; 5 °C → rien', ids({ temp: 4 }) === 'cold' && ids({ temp: 5 }) === '' && DA.weatherAdvice({ temp: 4 })[0].active === 'ceramide');
check('humidité 39 % → céramides ; 40 % → rien', ids({ humidity: 39 }) === 'dry' && ids({ humidity: 40 }) === '');
check('chaleur : 26 °C → textures légères ; 25 °C → rien', ids({ temp: 26 }) === 'hot' && ids({ temp: 25 }) === '' && /légères/.test(DA.weatherAdvice({ temp: 26 })[0].text));
check('humidité 71 % → textures légères ; 70 % → rien', ids({ humidity: 71 }) === 'humid' && ids({ humidity: 70 }) === '');
check('pollution : indice 60 → vitamine C le matin + nettoyage du soir ; 59 → rien', ids({ aqi: 60 }) === 'pollution' && ids({ aqi: 59 }) === '' && DA.weatherAdvice({ aqi: 60 })[0].active === 'vitaminec' && /nettoyage soigneux le soir/.test(DA.weatherAdvice({ aqi: 60 })[0].text));
check('air sec ET chaud (ou froid ET humide) : un seul conseil, hydratation en texture légère', ids({ temp: 28, humidity: 30 }) === 'dry-light' && ids({ temp: 2, humidity: 80 }) === 'dry-light');
check('valeurs inconnues (API partielle) : aucune règle appliquée, aucune erreur', ids({}) === '' && ids({ temp: null, uv: undefined }) === '' && ids(null) === '');
check('au plus 2 conseils, les plus prioritaires d’abord (UV puis pollution)', DA.pick(DA.weatherAdvice({ uv: 6, aqi: 80, temp: 2 }), 2).map(a => a.id).join(',') === 'uv,pollution');
const grid = []; [-5, 4, 10, 26, 33].forEach(t => [20, 39, 55, 71, 90].forEach(h => [0, 3, 8].forEach(u => [10, 60, 90].forEach(q => grid.push(DA.weatherAdvice({ temp: t, humidity: h, uv: u, aqi: q }))))));
const texts = grid.flat().map(a => a.text + ' ' + a.why);
check('formulation toujours positive : jamais « évite », « ne pas », « sans », « interdit »… (' + texts.length + ' textes)', !texts.some(t => /évit|ne pas|n’utilise pas|interdit|déconseill|sans /i.test(t)));
check('chaque conseil explique le « pourquoi » en une phrase', grid.flat().every(a => a.why && a.why.length > 20 && (a.why.match(/\./g) || []).length === 1));
check('ligne de résumé : « Lyon 4 °C · UV 1 » ; avec phase du cycle devant', DA.summaryLine('Lyon', { temp: 4, uv: 1 }, '') === 'Lyon 4 °C · UV 1' && DA.summaryLine('Lyon', { temp: 4, uv: 1 }, 'Phase lutéale') === 'Phase lutéale · Lyon 4 °C · UV 1');

console.log('\n── Ville, météo, cache, panne (vrai code du navigateur) ──');
const rules = JSON.parse(read('data/rules.json'));
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js')), RA = require(path.join(ROOT, 'lib', 'requestedActives.js'));
const store = {}, calls = [], box = { innerHTML: '' }, results = { innerHTML: '' };
let now = 1700000000000, apiDown = false, WX = { temp: 4, humidity: 35, uv: 1, aqi: 20 };
const FakeDate = class extends Date { static now() { return now; } };
const ctx = { console: { log() {}, warn() {}, error() {}, info() {} }, AppState: null, Date: FakeDate, AbortSignal, JSON, Promise, setTimeout, clearTimeout,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  sessionStorage: { getItem: () => null, setItem() {} },
  fetch: async url => {
    calls.push(String(url));
    if (/rules\.json/.test(url)) return { ok: true, json: async () => rules };
    if (apiDown) throw new Error('réseau');
    if (/geocoding-api/.test(url)) return { ok: true, json: async () => ({ results: [{ name: 'Lyon', admin1: 'Auvergne-Rhône-Alpes', country: 'France', country_code: 'FR', latitude: 45.74, longitude: 4.84 }] }) };
    if (/air-quality-api/.test(url)) return { ok: true, json: async () => ({ current: { european_aqi: WX.aqi } }) };
    return { ok: true, json: async () => ({ current: { temperature_2m: WX.temp, relative_humidity_2m: WX.humidity }, daily: { uv_index_max: [WX.uv] } }) };
  },
  document: { getElementById: id => (id === 'dailySkinCard' ? box : id === 'resultsContent' ? results : null), querySelectorAll: () => [], addEventListener() {} },
  location: { search: '', href: '', origin: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, RequestedActives: RA, RoutineVerdict: RV,
  Subscription: { canAccess: () => true, getPlan: () => 'glowplus', canGenerateRoutine: () => true }, showToast() {} };
ctx.window = ctx; vm.createContext(ctx);
['lib/productName.js', 'lib/dailyAdjust.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineRenderer.js', 'js/dailySkin.js'].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
vm.runInContext('globalThis.DS = DailySkin; globalThis.RE = RulesEngine; globalThis.RR = RoutineRenderer;', ctx);
const ANS = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', budget: 'medium', oiliness: 'normale', sensitivity: 'normale', labels: [], currentRoutine: [] };
const setState = (extra) => { ctx.AppState = { questionnaire: { answers: Object.assign({}, ANS, extra || {}), completed: false }, routine: null, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' }; };

(async () => {
  await ctx.RE.loadRules(); setState();
  ctx.DS.setCity({ name: 'Lyon', admin: 'Auvergne-Rhône-Alpes', country: 'France', cc: 'FR', latitude: 45.74, longitude: 4.84 });
  const saved = ctx.AppState.questionnaire.answers.city;
  check('la ville enregistrée = nom, région, pays seulement : jamais de coordonnées', JSON.stringify(Object.keys(saved).sort()) === '["admin","cc","country","name"]' && !/45\.74|4\.84|lat|lon/i.test(JSON.stringify(saved) + store.glow_city_v1));
  const w1 = await ctx.DS.getWeather();
  check('météo lue : température, humidité, UV, pollution', w1 && w1.temp === 4 && w1.humidity === 35 && w1.uv === 1 && w1.aqi === 20, JSON.stringify(w1));
  const first = calls.filter(u => !/rules/.test(u));
  check('seuls les 3 services Open-Meteo sont appelés, avec la ville géocodée : aucune donnée de cycle ni de santé dans les requêtes', first.length === 3 && first.every(u => /^https:\/\/(geocoding-api|api|air-quality-api)\.open-meteo\.com\//.test(u)) && !first.some(u => /cycle|regle|boutons|phase|menstru/i.test(u)));
  await ctx.DS.getWeather(); now += 2.9 * 3600 * 1000; await ctx.DS.getWeather();
  check('cache de 3 h par ville : aucune nouvelle requête avant 3 h', calls.filter(u => !/rules/.test(u)).length === 3);
  now += 0.2 * 3600 * 1000; await ctx.DS.getWeather();
  check('après 3 h : la météo est relue', calls.filter(u => !/rules/.test(u)).length === 6);

  console.log('\n── La carte, les produits, la routine de base ──');
  await ctx.DS.mount();
  check('carte « Ma peau aujourd’hui » : « Lyon 4 °C · UV 1 » + conseil céramides (froid, air sec) avec son « pourquoi »', /Ma peau aujourd’hui/.test(box.innerHTML) && /Lyon 4 °C · UV 1/.test(box.innerHTML) && /céramides/i.test(box.innerHTML) && /ds-advice-why/.test(box.innerHTML));
  if (process.env.DS_SHOT) fs.writeFileSync(process.env.DS_SHOT, box.innerHTML + '<hr>' + ctx.DS.cityFieldHtml('dsProfilCity', false));   // aperçu visuel (usage manuel)
  check('1 ou 2 conseils au maximum', (box.innerHTML.match(/class="ds-advice"/g) || []).length <= 2);
  check('produit proposé = du catalogue (rien d’« owned »), jamais un produit de référence (ANR, huile Sisley)', /Notre sélection/.test(box.innerHTML) && !/Advanced Night Repair|Rose Noire/.test(box.innerHTML));
  const cer = CAT.find(p => p.category === 'moisturizer' && ctx.RR.productHasActive(p, 'ceramide') && p.price > 0);
  setState({ currentRoutine: [{ _key: 'k1', id: cer.id, brand: cer.brand, name: cer.name, category: cer.category, fromCatalog: true }] });
  const s = ctx.DS.suggestProduct('ceramide');
  check('un produit à céramides qu’elle possède déjà passe en premier', s && s.owned === true && s.product.id === cer.id, s && s.product.name);
  await ctx.DS.mount();
  check('… et la carte l’annonce « Dans ta routine »', /Dans ta routine/.test(box.innerHTML));

  apiDown = true; ctx.DS.setCity({ name: 'Paris', admin: 'Île-de-France', country: 'France', cc: 'FR' }); now += 1000; box.innerHTML = 'avant';
  await ctx.DS.mount();
  check('API indisponible : aucune carte, aucune erreur', box.innerHTML === '');
  apiDown = false; WX = { temp: 15, humidity: 55, uv: 2, aqi: 20 }; now += 4 * 3600 * 1000; ctx.DS.setCity({ name: 'Lyon', admin: 'Auvergne-Rhône-Alpes', country: 'France', cc: 'FR' });
  await ctx.DS.mount();
  check('temps sans particularité : « ta routine est parfaite telle quelle », sans conseil inventé', /parfaite telle quelle/.test(box.innerHTML) && !/ds-advice"/.test(box.innerHTML));
  setState(); delete ctx.AppState.questionnaire.answers.city; store.glow_city_v1 = undefined; delete store.glow_city_v1;
  await ctx.DS.mount();
  check('sans ville : simple invitation à l’ajouter (la routine reste intacte)', /Ajouter ma ville/.test(box.innerHTML));

  console.log('\n── La routine de base ne change pas ──');
  const run = (withCard) => {
    const { routine } = ctx.RE.evaluate(Object.assign({}, ANS)); routine.seed = 'ds1';
    ctx.AppState = { questionnaire: { answers: Object.assign({}, ANS), completed: false }, routine, face: {}, products: { catalog: CAT.map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare' };
    const ph = ctx.DS.placeholder, mt = ctx.DS.mount;
    if (!withCard) { ctx.DS.placeholder = () => ''; ctx.DS.mount = async () => {}; }   // comme si la fonction n'existait pas
    results.innerHTML = ''; ctx.RR.renderResults(); const html = results.innerHTML;
    ctx.DS.placeholder = ph; ctx.DS.mount = mt; return html;
  };
  const withCard = run(true), without = run(false);
  check('la carte est insérée en haut de la routine (conteneur ajouté)', /id="dailySkinCard"/.test(withCard) && withCard.indexOf('dailySkinCard') < withCard.indexOf('Routine du matin'));
  // le seul ajout autorisé : un commentaire et le conteneur de la carte, rien d'autre
  const strip2 = h => h.replace(/<!-- ☀️ Ma peau aujourd'hui[^>]*-->/, '').replace('<div id="dailySkinCard"></div>', '').replace(/acc-(body|head)-\d+/g, 'acc-$1-N').replace(/\s+/g, ' ');   // les numéros d'accordéon changent à chaque affichage (déjà le cas avant)
  check('routine identique une fois retirés le commentaire et le conteneur de la carte', strip2(withCard) === strip2(without), (() => { const x = strip2(withCard), y = strip2(without); let i = 0; while (i < x.length && x[i] === y[i]) i++; return x === y ? '' : 'écart vers ' + i + ' : « ' + x.slice(i - 60, i + 80) + ' » ≠ « ' + y.slice(i - 60, i + 80) + ' »'; })());
  console.log('\n── Actifs clés : suggestion (option A) quand un moment n’en contient aucun ──');
  const P0 = { retinoidOk: true, sensitive: false, wantsWrinkles: true };
  const g = (pres, prof) => DA.gapAdvice(pres, Object.assign({}, P0, prof || {}));
  check('soir sans actif clé, objectif rides : « Ce soir, un sérum au rétinol compléterait ta routine. »', g({ matin: ['spf'], soir: [] })[0].text === 'Ce soir, un sérum au rétinol compléterait ta routine.' && g({ matin: ['spf'], soir: [] }).length === 1);
  check('enceinte / trop jeune (rétinol non permis) : niacinamide, jamais de rétinol', /niacinamide/.test(g({ matin: ['spf'], soir: [] }, { retinoidOk: false })[0].text) && !/rétinol/.test(g({ matin: ['spf'], soir: [] }, { retinoidOk: false })[0].text));
  check('peau sensible : céramides le soir, niacinamide le matin', /céramides/.test(g({ matin: ['spf'], soir: [] }, { sensitive: true })[0].text) && /niacinamide/.test(g({ matin: [], soir: ['ceramide'] }, { sensitive: true })[0].text));
  check('matin sans aucun actif clé (pas même un SPF) : vitamine C', /Ce matin, un sérum à la vitamine C/.test(g({ matin: [], soir: ['retinoid'] })[0].text));
  check('au moins un actif clé le matin ET le soir : aucune suggestion', g({ matin: ['spf'], soir: ['niacinamide'] }).length === 0);
  check('moment non affiché (petit budget) ou sans étape : aucune suggestion', g({ matin: ['spf'], soir: null }).length === 0 && g({}).length === 0);
  check('les 6 actifs clés sont bien SPF, rétinol, vitamine C, niacinamide, céramides, acide hyaluronique', DA.KEY6.join(',') === 'spf,retinoid,vitaminec,niacinamide,ceramide,hyaluronic');
  const gapTexts = [g({ matin: [], soir: [] }), g({ matin: [], soir: [] }, { sensitive: true }), g({ matin: [], soir: [] }, { retinoidOk: false })].flat().map(a => a.text + ' ' + a.why);
  check('formulation positive, avec son « pourquoi »', !gapTexts.some(t => /évit|ne pas|interdit|déconseill|sans /i.test(t)) && g({ matin: [], soir: [] }).every(a => a.why.length > 20));
  // dans la carte : routine dont le soir n'a aucun actif clé
  setState();
  const sec = { matin: [{ step: { step: 'spf' }, product: null }], soir: [{ step: { step: 'cleanser' }, product: CAT.find(p => p.category === 'cleanser' && !/niacinamide|ceramide|hyaluron|vitamin|retinol/i.test((p.name || '') + (p.ingredientTags || []).join(' '))) }] };
  const realRR = ctx.RoutineRenderer;
  ctx.AppState.routine = { ruleApplied: true, matin: [], soir: [] };
  vm.runInContext('globalThis.__rrBackup = RoutineRenderer.resolveSection; RoutineRenderer.resolveSection = function (s) { return globalThis.__SEC[s] || []; };', ctx);
  ctx.__SEC = sec;
  ctx.DS.setCity({ name: 'Lyon', admin: 'Auvergne-Rhône-Alpes', country: 'France', cc: 'FR' });
  WX = { temp: 15, humidity: 55, uv: 2, aqi: 20 }; now += 4 * 3600 * 1000; await ctx.DS.mount();
  check('carte : « Ce soir, un sérum au rétinol compléterait ta routine. » + pourquoi, sans toucher à la routine', /Ce soir, un sérum au rétinol compléterait ta routine./.test(box.innerHTML) && /ds-advice-why/.test(box.innerHTML) && ctx.AppState.routine.soir.length === 0, box.innerHTML.slice(0, 200));
  vm.runInContext('RoutineRenderer.resolveSection = globalThis.__rrBackup;', ctx);
  done('Ma peau aujourd’hui (météo)');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
