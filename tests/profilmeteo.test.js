/* ============================================================
   tests/profilmeteo.test.js — « Mon profil » (en haut à droite) doit montrer : la peau, les routines, la météo et l'indice UV du jour.
   Depuis la refonte de l'écran de routine, la carte « Ma peau aujourd'hui » n'y est plus : elle vit dans Mon profil (demande de Candice, 10/12/2026).
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DA = require(path.join(ROOT, 'lib', 'dailyAdjust.js'));

(async () => {
  const box = { innerHTML: '' };
  let city = { name: 'Lyon', admin: 'Auvergne-Rhône-Alpes', country: 'France', cc: 'FR' };
  let wx = { current: { temperature_2m: 6.2, relative_humidity_2m: 81 }, daily: { uv_index_max: [1.4] } };
  const ctx = { console, setTimeout, clearTimeout, JSON, Promise, Date, Math, AbortSignal: { timeout: () => undefined },
    document: { getElementById: id => (id === 'dailySkinCard' ? box : null) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async url => ({ json: async () => (/geocoding/.test(url) ? { results: [{ latitude: 45.7, longitude: 4.8, admin1: 'Auvergne-Rhône-Alpes' }] } : /air-quality/.test(url) ? { current: { european_aqi: 22 } } : wx) }) };
  ctx.window = ctx; ctx.DailyAdjust = DA;
  ctx.AppState = { questionnaire: { answers: { get city() { return city; } } }, products: { catalog: [] } };
  vm.createContext(ctx);
  vm.runInContext(read('js/dailySkin.js') + '\nglobalThis.__DS = DailySkin;', ctx);
  const DS = ctx.__DS, text = () => box.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  console.log('── La carte « Ma peau aujourd’hui » ──');
  await DS.mount({ profil: true });
  check('la météo du jour en clair : Température 6 °C, Humidité 81 %', /Température 6 °C/.test(text()) && /Humidité 81 %/.test(text()), text().slice(0, 160));
  check('l’indice UV en clair : « Indice UV 1 »', /Indice UV 1\b/.test(text()));
  check('la qualité de l’air quand elle est connue', /Qualité de l’air bonne/.test(text()));
  check('la ville est rappelée (« Lyon »)', /Lyon/.test(text()));

  city = null; box.innerHTML = '';
  await DS.mount({ profil: true });
  check('sans ville, dans Mon profil : invitation qui mène à l’onglet « Ta peau » (là où se trouve « Ma ville »)', /Ajoute ta ville/.test(box.innerHTML) && /Profil\.setTab\('peau'\)/.test(box.innerHTML));
  box.innerHTML = ''; await DS.mount();
  check('… ailleurs, l’invitation mène à Mon profil', /showScreen\('profil'\)/.test(box.innerHTML));

  city = { name: 'Lyon', cc: 'FR' }; wx = null; box.innerHTML = 'x';
  ctx.fetch = async () => { throw new Error('hors ligne'); };
  vm.runInContext('1', ctx);
  const ctx2ok = await DS.mount({ profil: true }).then(() => true, () => false);
  check('météo indisponible : le profil s’affiche quand même (pas d’erreur)', ctx2ok === true);

  console.log('\n── Mon profil ──');
  const pf = read('js/profil.js');
  check('la carte est en tête de la vue d’ensemble de Mon profil, et remplie à chaque affichage', /function _cOverview\(\) \{ return \(typeof DailySkin !== 'undefined' \? DailySkin\.placeholder\(\) : ''\)/.test(pf) && /DailySkin\.mount\(\{ profil: true \}\)/.test(pf));
  check('Mon profil garde : la peau (indicateurs + onglet « Ta peau »), la routine en cours, l’onglet « Mes routines »', /_renderMetrics\(\)/.test(pf) && /\['peau', '💧', 'Ta peau'\]/.test(pf) && /\['routines', '🗓', 'Mes routines'\]/.test(pf) && /_routineActuelle\(\)/.test(pf));
  check('l’onglet « Ta peau » garde le champ « Ma ville »', /DailySkin\.profilBlock\(\)/.test(pf));
  done('Mon profil : peau, routines, météo, indice UV');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
