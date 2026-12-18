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

done('Nom de produit affiché (marque jamais répétée, jamais perdue)');
