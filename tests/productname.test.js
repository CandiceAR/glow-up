/* ============================================================
   tests/productname.test.js — Nom de produit affiché : la marque n'est jamais répétée, et n'est jamais perdue.
   ============================================================ */
'use strict';
const fs = require('fs');
const { ROOT, check, done, path } = require('./helpers.js');
const PN = require(path.join(ROOT, 'lib', 'productName.js'));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

console.log('── Les 4 cas demandés ──');
check('nom qui contient déjà la marque : « Beauty of Joseon Dynasty Cream » (pas de répétition)', PN.display('Beauty of Joseon', 'Beauty of Joseon Dynasty Cream') === 'Beauty of Joseon Dynasty Cream');
check('nom qui ne la contient pas : « Augustinus Bader The Cream »', PN.display('Augustinus Bader', 'The Cream') === 'Augustinus Bader The Cream');
check('majuscules différentes : « BEAUTY OF JOSEON » + « Beauty of Joseon Relief Sun » → pas de répétition', PN.display('BEAUTY OF JOSEON', 'Beauty of Joseon Relief Sun') === 'Beauty of Joseon Relief Sun');
check('accents différents : « Embryolisse » / « Avène » vs « Avene … » → pas de répétition', PN.display('Avène', 'Avene Cicalfate+') === 'Avene Cicalfate+');
check('ponctuation différente : « La Roche-Posay » vs « La Roche Posay Effaclar »', PN.display('La Roche-Posay', 'La Roche Posay Effaclar') === 'La Roche Posay Effaclar');
check('« Dr.Althea » + « Dr.Althea 345 Relief Cream » → une seule fois', PN.display('Dr.Althea', 'Dr.Althea 345 Relief Cream') === 'Dr.Althea 345 Relief Cream');
check('nom qui COMMENCE par les mêmes lettres sans être la marque : « Nuxe » + « Nuxellence » → marque ajoutée', PN.display('Nuxe', 'Nuxellence Éclat') === 'Nuxe Nuxellence Éclat');
check('marque au milieu du nom (pas au début) → marque ajoutée devant', PN.display('CeraVe', 'Crème CeraVe') === 'CeraVe Crème CeraVe');
check('sans marque → le nom seul ; sans nom → la marque seule', PN.display('', 'Sérum') === 'Sérum' && PN.display(null, 'Sérum') === 'Sérum' && PN.display('Clarins', '') === 'Clarins');

console.log('\n── Cas inverse : aucun produit du catalogue ne s’affiche SANS sa marque ──');
const j = JSON.parse(read('data/products-manual.json')); const CAT = Array.isArray(j) ? j : j.products;
const lost = CAT.filter(p => p.brand && p.name && !PN.fold(PN.display(p.brand, p.name)).startsWith(PN.fold(p.brand)));
check('les ' + CAT.length + ' produits du catalogue : le nom affiché commence toujours par la marque', lost.length === 0, lost.slice(0, 3).map(p => p.brand + ' | ' + p.name).join(' ; '));
const doubled = CAT.filter(p => p.brand && p.name && PN.fold(PN.display(p.brand, p.name)).startsWith(PN.fold(p.brand) + ' ' + PN.fold(p.brand)));
check('… et jamais deux fois de suite', doubled.length === 0, doubled.slice(0, 3).map(p => p.name).join(' ; '));
const withBrand = CAT.filter(p => p.brand && p.name && PN.fold(p.name).startsWith(PN.fold(p.brand) + ' ')).length;
console.log('   (' + withBrand + ' fiches ont déjà la marque dans le nom : avant, elle s’affichait deux fois)');

console.log('\n── Plus aucune concaténation « marque + nom » à l’affichage dans l’appli ──');
const FILES = ['currentRoutine', 'dupeFinder', 'glassSkin', 'glowCoach', 'productCatalog', 'profil', 'questionnaire', 'routineAnalyzer', 'routineEdit', 'routineHistory', 'routineRenderer', 'routineScreen', 'scanProduct', 'makeupRoutine'];
const OLD = /brand \? [a-zA-Z_.]*brand \+ ' ' : ''\) \+ \(?[a-zA-Z_.]*name|\$\{[a-zA-Z_.]*brand \? [a-zA-Z_.]*brand \+ ' ' : ''\}\$\{|\$\{[a-zA-Z_.]*\.brand\} \$\{[a-zA-Z_.]*\.name\}|encodeURIComponent\(\(?[a-zA-Z_.]*brand (\|\| ''\) )?\+ ' ' \+/;
FILES.forEach(f => {
  const lines = read('js/' + f + '.js').split('\n').filter(l => OLD.test(l) && !/oldLabel|libellé d'avant/.test(l));
  check(f + '.js : tout passe par ProductName.display', lines.length === 0, lines.map(l => l.trim().slice(0, 90)).join(' | '));
});
check('index.html charge lib/productName.js avant les autres scripts', /<script src="lib\/productName\.js\?v=\d+"><\/script>\s*<script src="js\/lookGenerator/.test(read('index.html')));

console.log('\n── Marque écrite en petit AU-DESSUS du nom : le nom ne la répète pas ──');
check('« BEAUTY OF JOSEON » au-dessus → « Dynasty Cream » en dessous', PN.withoutBrand('Beauty of Joseon', 'Beauty of Joseon Dynasty Cream') === 'Dynasty Cream');
check('nom sans la marque : inchangé (« The Cream »)', PN.withoutBrand('Augustinus Bader', 'The Cream') === 'The Cream');
check('majuscules / accents / ponctuation : « Avène » + « Avene Cicalfate+ » → « Cicalfate+ » ; « Dr.Jart+ » → « Cicapair… »', PN.withoutBrand('Avène', 'Avene Cicalfate+') === 'Cicalfate+' && PN.withoutBrand('Dr.Jart+', 'Dr.Jart+ Cicapair Tiger Grass') === 'Cicapair Tiger Grass' && PN.withoutBrand('La Roche-Posay', 'La Roche-Posay Effaclar Duo+') === 'Effaclar Duo+');
check('« COSRX - Advanced Snail 96 » → « Advanced Snail 96 » (tiret retiré)', PN.withoutBrand('COSRX', 'COSRX - Advanced Snail 96') === 'Advanced Snail 96');
check('nom = la marque seule (« CeraVe ») : gardé, jamais vide', PN.withoutBrand('CeraVe', 'CeraVe') === 'CeraVe');
check('mêmes lettres sans être la marque (« Nuxe » / « Nuxellence ») : inchangé', PN.withoutBrand('Nuxe', 'Nuxellence Éclat') === 'Nuxellence Éclat');
const empties = CAT.filter(p => p.name && !PN.withoutBrand(p.brand, p.name).trim());
check('aucun des ' + CAT.length + ' produits n’a un nom vide sous sa marque', empties.length === 0);
const stillDup = CAT.filter(p => p.brand && p.name && PN.fold(PN.withoutBrand(p.brand, p.name)).startsWith(PN.fold(p.brand) + ' '));
check('aucun nom sous la marque ne recommence par la marque', stillDup.length === 0, stillDup.slice(0, 3).map(p => p.name).join(' ; '));
// Chaque écran « marque au-dessus » : le nom juste après passe par withoutBrand
const PAIRS = [['currentRoutine', 'cr-kept-name'], ['dupeFinder', 'df-row-name'], ['glassSkin', 'gs-sug-name'], ['makeupRoutine', 'premium-card-name'], ['productCatalog', 'product-name'],
  ['productCatalog', 'modal-paired-name'], ['productCatalog', 'dupe-name'], ['questionnaire', 'cr-result-name'], ['routineAnalyzer', 'ra-result-name'], ['routineAnalyzer', 'ra-miss-name'],
  ['routineEdit', 're-prod-name">${_esc(P'], ['routineRenderer', 'step-product-name'], ['routineRenderer', 'premium-card-name'], ['routineScreen', 'rs-pname'], ['scanProduct', 'scan-prod-name'],
  ['skinAnalysis', 'prob-prod-name'], ['skinAnalysis', 'budget-item-name'], ['skinAnalysis', 'mkr-reco-name'], ['wishlist', 'wl-name']];
PAIRS.forEach(([f, cls]) => {
  const src = read('js/' + f + '.js');
  const lines = src.split('\n').filter(l => l.includes(cls.startsWith('re-prod') ? cls.replace('${_esc(P', '') : 'class="' + cls + '"'));
  const ok = lines.length && lines.every(l => /withoutBrand|\$\{nm\}|esc\(name\)|Ton produit actuel|\$\{_pName|\$\{text\}/.test(l));
  check(f + '.js (' + cls.split('"')[0] + ') : nom sous la marque sans répétition', ok, lines.map(l => l.trim().slice(0, 80)).join(' | '));
});
check('cartes « alternatives » : le nom raccourci est calculé après avoir retiré la marque', /nm0 = ProductName\.withoutBrand/.test(read('js/routineRenderer.js')) && /nm0 = ProductName\.withoutBrand/.test(read('js/makeupRoutine.js')));
check('routineScreen.js : name calculé par la fonction commune', /const name = ProductName\.withoutBrand\(brand, p\.name\)/.test(read('js/routineScreen.js')));

done('Nom de produit affiché (marque jamais répétée, jamais perdue)');
