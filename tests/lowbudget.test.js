/* ============================================================
   tests/lowbudget.test.js — Routine petit budget : le rétinol du soir est AFFICHÉ et compté, les totaux sont cohérents,
   et l'économie n'est annoncée qu'avec des prix vérifiés et datés. Vrai moteur de règles, vrai catalogue, aucun réseau.
   Cas : femme de 35 ans, objectif « rides », budget petit.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const RV = require(path.join(ROOT, 'lib', 'routineVerdict.js'));
const RA = require(path.join(ROOT, 'lib', 'requestedActives.js'));
const rules = JSON.parse(read('data/rules.json'));
const CAT = (() => { const j = JSON.parse(read('data/products-manual.json')); return (Array.isArray(j) ? j : j.products).filter(p => p.active !== false && !p.discontinued); })();
const holder = { innerHTML: '' };
const ctx = { console: { log() {}, warn() {}, error() {}, info() {} }, AppState: null, fetch: async () => ({ ok: true, json: async () => rules }),
  localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  document: { getElementById: id => (id === 'resultsContent' ? holder : null), querySelectorAll: () => [], addEventListener() {} },
  location: { search: '', href: '', origin: '', hostname: 'localhost' }, navigator: { userAgent: 'test' }, RequestedActives: RA, RoutineVerdict: RV,
  Subscription: { canAccess: () => true, getPlan: () => 'glowplus', canGenerateRoutine: () => true } };
ctx.window = ctx; vm.createContext(ctx);
['lib/productName.js', 'js/rulesEngine.js', 'js/skinConcern.js', 'js/skinpedia.js', 'js/currentRoutine.js', 'js/routineRenderer.js'].forEach(f => vm.runInContext(read(f), ctx, { filename: f }));
vm.runInContext('globalThis.RE = RulesEngine; globalThis.RR = RoutineRenderer;', ctx);
const strip = s => s.replace(/<[^>]+>/g, '\n').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
const num = s => parseFloat(String(s).replace(',', '.'));

(async () => {
  await ctx.RE.loadRules();
  const base = { skinType: 'normale', ageGroup: '30-40', complexes: ['rides'], concerns: ['rides'], objectives: 'anti-age', oiliness: 'normale', sensitivity: 'normale', labels: [] };
  let catOverride = null;
  const run = (answers, seed, current, analysis) => {
    const { routine } = ctx.RE.evaluate(answers); routine.seed = seed;
    ctx.AppState = { questionnaire: { answers: Object.assign({}, answers, { currentRoutine: current || [] }) }, routine, face: {}, products: { catalog: (catOverride || CAT).map(p => Object.assign({}, p)), recommended: [] }, routineChoice: 'skincare', routineAnalysis: analysis || null };
    holder.innerHTML = ''; ctx.RR.renderResults();
    return strip(holder.innerHTML);
  };
  const hasRet = p => !!(p && ctx.SkinConcernHas);
  console.log('── Petit budget : le soir montre le rétinol que la routine a choisi ──');
  let withRet = 0, shown = 0, mismatch = 0, incoherent = 0, tot = 0;
  for (let k = 0; k < 20; k++) {
    const page = run(Object.assign({}, base, { budget: 'low' }), 'lb' + k);
    const rows = ctx.RR.resolveSection('soir') || [];
    const ret = rows.some(r => !r.removed && !r.kept && r.product && ctx.RR.productHasActive(r.product, 'retinoid'));
    const sees = /Un seul produit en plus/.test(page);
    if (ret) withRet++; if (sees) shown++; if (ret !== sees) mismatch++;
    const notice = (page.match(/Budget serré · (\d+) produits? · ([\d,]+) €/) || []);
    const glob = (page.match(/Budget routine estimé\s*\n\s*([\d,]+) €/) || []);
    tot++; if (!notice[2] || !glob[1] || num(notice[2]) !== num(glob[1])) incoherent++;
    if (/Max ~40/.test(page)) incoherent++;
  }
  check('la routine choisit un rétinol le soir dans ce profil (' + withRet + '/20 tirages)', withRet > 0);
  check('rétinol choisi ⇔ affiché (jamais choisi mais caché, jamais affiché sans être choisi)', mismatch === 0, mismatch + ' écarts');
  check('le bandeau « Budget serré · N produits · X € » et le « Budget routine estimé » donnent le même montant (20/20)', incoherent === 0, incoherent + ' écarts');
  const p1 = run(Object.assign({}, base, { budget: 'low' }), 'lb0');
  check('la section « Routine du soir » affiche bien un sérum rétinol avec son prix', /Routine du soir[\s\S]*R[ée]tinol/i.test(p1) && /Total routine \(1 produit\)/.test(p1));
  const pMed = run(Object.assign({}, base, { budget: 'medium' }), 'lb0');
  check('budget moyen : rien ne change (pas de bandeau petit budget, pas de phrase « un seul produit en plus »)', !/Budget serré/.test(pMed) && !/Un seul produit en plus/.test(pMed));

  console.log('\n── Économie : seulement avec des prix vérifiés et datés ──');
  const anr = CAT.find(p => p.id === 'm619'), sis = CAT.find(p => p.id === 'm620');
  const entry = p => ({ _key: 'k' + p.id, id: p.id, brand: p.brand, name: p.name, category: p.category, fromCatalog: true, loved: false });
  const ra = (ps, verdicts) => ({ score: 40, moment: 'soir', result: { score: 40, products: ps.map((p, i) => ({ ref: i, verdict: verdicts[i], why: 'ok' })), optimized: { keep: [] } }, products: ps.map(entry), keepProducts: [] });
  const low = Object.assign({}, base, { budget: 'low' });
  const none = run(low, 'lb0', [], null);
  check('sans produits actuels : aucune économie annoncée', !/Tu économises/.test(none));
  const pA = run(low, 'lb0', [entry(anr)], ra([anr], ['weak']));
  const totA = num((pA.match(/Budget routine estimé\s*\n\s*([\d,]+) €/) || [])[1]);
  const saveA = num((pA.match(/Tu économises (?:au moins )?([\d, ]+) €/) || [])[1]);
  check('ANR (250 € vérifié) à remplacer : « Tu économises » = 250 € − total de la routine', totA > 0 && Math.abs(saveA - (250 - totA)) < 0.011, 'total ' + totA + ' → économie ' + saveA);
  check('… et le détail cite le produit compté avec son prix', /Comptés \(prix vérifiés\) : [^.]*Advanced Night Repair : 250 €/.test(pA));
  const pB = run(low, 'lb0', [entry(anr), entry(sis)], ra([anr, sis], ['weak', 'weak']));
  check('huile Sisley (prix approximatif, non vérifié) ajoutée : seul l\'ANR est compté, l\'économie devient « au moins »', /Tu économises au moins/.test(pB) && !/Rose Noire[^.]*230/.test(pB));
  const pC = run(low, 'lb0', [entry(sis)], ra([sis], ['weak']));
  check('seul un produit au prix non vérifié : aucune économie annoncée', !/Tu économises/.test(pC));
  const pD = run(low, 'lb0', [entry(anr)], ra([anr], ['adapted']));
  check('produit actuel « adapté » (on le garde) : aucune économie annoncée', !/Tu économises/.test(pD));
  console.log('\n── Crème avec SPF 30 : pas de crème solaire en plus (moins de produits, moins de dépenses) ──');
  const withOnly = id => CAT.filter(p => p.category !== 'moisturizer' || p.id === id);
  const spfStepShown = page => /Protection solaire/.test(page) && /Routine du matin[\s\S]*Protection solaire/.test(page);
  const count = page => (page.match(/Total routine \((\d+) produits?\)/) || [])[1];
  catOverride = withOnly('m628');   // Nivea Q10 Power SPF30 : la seule crème possible
  const p30 = run(low, 'sp1');
  check('petit budget, crème SPF30 choisie : « Crème hydratante + SPF 30 », aucune étape protection solaire', /Crème hydratante \+ SPF 30/.test(p30) && !/Protection solaire/.test(p30) && count(p30) === '2', 'produits : ' + count(p30));
  const p30m = run(Object.assign({}, base, { budget: 'medium' }), 'sp1');
  check('budget moyen : même règle (pas de protection solaire en plus)', !/Protection solaire/.test(p30m) && /SPF 30/.test(p30m));
  const p30h = run(Object.assign({}, base, { budget: 'high' }), 'sp1');
  check('budget confortable : même règle', !/Protection solaire/.test(p30h));
  catOverride = withOnly('m627');   // Nivea Q10 Power SPF15 : insuffisant, l’étape SPF reste
  const p15 = run(low, 'sp1');
  check('crème SPF15 : l’étape protection solaire reste (un SPF 15 ne suffit pas)', /Protection solaire/.test(p15) && count(p15) === '3', 'produits : ' + count(p15));
  catOverride = withOnly('m187');   // crème SPF50 déjà dans le catalogue
  const p50 = run(low, 'sp1');
  check('crème SPF50 : « Crème hydratante + SPF 50 », aucune protection solaire en plus', /Crème hydratante \+ SPF 50/.test(p50) && !/Protection solaire/.test(p50), JSON.stringify(p50.match(/.{0,50}(SPF|solaire).{0,50}/gi)));
  catOverride = null;
  done('Routine petit budget');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
