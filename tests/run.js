// Lance tous les tests automatiques : npm test  (aucun réseau, aucune clé nécessaire)
const { spawnSync } = require('child_process');
const path = require('path');
const files = ['dupes.test.js', 'guard.test.js', 'admin.test.js', 'account.test.js', 'routes.test.js', 'scanmath.test.js', 'webcompo.test.js', 'webprice.test.js', 'actifs.test.js', 'patchs.test.js', 'patchs-catalogue.test.js', 'contest.test.js', 'affiliate.test.js', 'commonpoints.test.js', 'owner.test.js', 'skinscore.test.js', 'routineverdict.test.js', 'statsroutines.test.js', 'requestedactives.test.js', 'scanproduct.test.js', 'lowbudget.test.js', 'spfcreams.test.js', 'dailyadjust.test.js', 'typology.test.js', 'cycle.test.js', 'scanreplace.test.js', 'wishlist.test.js', 'cyclejournal.test.js', 'cycleui.test.js', 'yepoda.test.js', 'affiliatenote.test.js', 'roc.test.js', 'flagship.test.js', 'flagshipui.test.js', 'routinehistory.test.js', 'photos.test.js', 'routinescreen.test.js', 'cerave.test.js', 'missingactive.test.js', 'profilmeteo.test.js', 'glassskin.test.js', 'campaign.test.js', 'sarahcase.test.js'];
let bad = 0;
files.forEach(f => {
  console.log('\n════════ ' + f + ' ════════');
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' });
  if (r.status !== 0) bad++;
});
console.log('\n' + (bad ? '❌ ' + bad + ' fichier(s) de tests en échec' : '✅ TOUS LES TESTS PASSENT'));
process.exit(bad ? 1 : 0);
