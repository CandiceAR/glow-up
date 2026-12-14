/* ============================================================
   tests/campaign.test.js — Suivi des Reels (demande de Candice, 14/12/2026)
   • js/campaign.js : campagne gardée le temps de la visite, enregistrée sur la fiche à la création du compte, événements Google Analytics
   • lib/campaignStats.js : l'onglet admin « 📣 Campagnes » (totaux seulement)
   Vrai code, aucun réseau.
   ============================================================ */
'use strict';
const fs = require('fs'), vm = require('vm');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function makeCtx(search) {
  const ss = {}, ls = {}, events = [], writes = [];
  const ctx = { console, Date, JSON, URLSearchParams,
    window: null, location: { search },
    sessionStorage: { getItem: k => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); } },
    localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); } },
    firebase: { apps: [1], firestore: () => ({ collection: c => ({ doc: id => ({ set: (d, o) => { writes.push({ c, id, d, o }); return Promise.resolve(); } }) }) }) } };
  ctx.window = ctx; ctx.window.location = ctx.location;
  ctx.Track = { ga: (n, p) => events.push({ n, p }) };
  vm.createContext(ctx);
  vm.runInContext(read('js/campaign.js') + '\nglobalThis.__C = Campaign;', ctx);
  return { C: ctx.__C, events, writes, ss, ls, ctx };
}
const user = (uid, minutesAgo, provider) => ({ uid, metadata: { creationTime: new Date(Date.now() - minutesAgo * 60000).toUTCString() }, providerData: [{ providerId: provider || 'password' }] });

console.log('── La campagne d\'arrivée ──');
const a = makeCtx('?utm_source=Instagram&utm_medium=reel&utm_campaign=SephoraKids&autre=x');
check('lien du Reel : « instagram / reel / sephorakids » gardé le temps de la visite (minuscules, rien d\'autre)', JSON.stringify(a.C.current()) === '{"source":"instagram","medium":"reel","campaign":"sephorakids"}');
check('gardé dans sessionStorage seulement (effacé à la fermeture de l\'onglet), jamais dans localStorage', !!a.ss.glow_utm_v1 && !Object.keys(a.ls).length);
a.ctx.location.search = '?utm_source=tiktok&utm_campaign=autre'; a.C.capture();
check('la PREMIÈRE campagne de la visite compte', a.C.current().campaign === 'sephorakids');
const b = makeCtx('');
check('arrivée sans lien de campagne : rien n\'est gardé', b.C.current() === null && !Object.keys(b.ss).length);
const z = makeCtx('?utm_campaign=<script>alert(1)</script>' + 'x'.repeat(80));
check('valeurs nettoyées (lettres, chiffres, - _ . ; 40 caractères au plus)', /^[a-z0-9_\-.]{1,40}$/.test(z.C.current().campaign));

console.log('\n── Création du compte ──');
a.C.onSignIn(user('u1', 0.5, 'password'));
check('nouveau compte : événement Google Analytics « sign_up » (méthode e-mail) avec la campagne', a.events.some(e => e.n === 'sign_up' && e.p.method === 'email' && e.p.campagne === 'sephorakids'));
const w = a.writes[0];
check('la campagne est enregistrée sur SA fiche (users/u1.signupSource), fusionnée sans rien écraser', a.writes.length === 1 && w.c === 'users' && w.id === 'u1' && w.o && w.o.merge === true && w.d.signupSource.campaign === 'sephorakids' && w.d.signupSource.source === 'instagram' && w.d.signupSource.medium === 'reel' && !!w.d.signupSource.at);
check('seulement ces 4 informations (source, support, campagne, date)', Object.keys(w.d).join() === 'signupSource' && Object.keys(w.d.signupSource).sort().join() === 'at,campaign,medium,source');
a.C.onSignIn(user('u1', 0.6, 'password'));
check('une seule fois par compte (pas de doublon à la reconnexion)', a.writes.length === 1 && a.events.filter(e => e.n === 'sign_up').length === 1);
a.C.onSignIn(user('u2', 600, 'google.com'));
check('ancien compte qui se reconnecte : ni « sign_up » ni campagne enregistrée', a.writes.length === 1 && a.events.filter(e => e.n === 'sign_up').length === 1);
const g = makeCtx('?utm_source=instagram&utm_campaign=glassskin'); g.C.onSignIn(user('u3', 1, 'google.com'));
check('compte Google : méthode « google »', g.events.some(e => e.n === 'sign_up' && e.p.method === 'google'));
b.C.onSignIn(user('u4', 1, 'apple.com'));
check('nouveau compte SANS lien de campagne : « sign_up » envoyé, mais rien n\'est ajouté à la fiche', b.events.some(e => e.n === 'sign_up' && e.p.method === 'apple' && !e.p.campagne) && b.writes.length === 0);

console.log('\n── Les événements dans l\'app ──');
check('« routine_generee » quand une routine est créée', /Campaign\.event\('routine_generee'\)/.test(read('js/questionnaire.js')));
check('« analyse_routine_terminee » quand le résultat de l\'analyse s\'affiche (matin / soir)', /S\.result = data;\n\s+try \{ if \(typeof Campaign !== 'undefined'\) Campaign\.event\('analyse_routine_terminee', \{ moment:/.test(read('js/routineAnalyzer.js')));
check('« sign_up » branché sur la connexion', /Campaign\.onSignIn\(user\)/.test(read('js/auth.js')));
check('aucune donnée de peau ni de santé dans les événements', !/Campaign\.event\([^)]*(score|skin|peau|concern|cycle|answers)/i.test(read('js/routineAnalyzer.js') + read('js/questionnaire.js')));
check('Google Analytics reste soumis à l\'accord cookies (js/analytics.js inchangé sur ce point)', /function _on\(\) \{ return !!window\._glowAnalyticsOn; \}/.test(read('js/analytics.js')) && /if \(_on\(\) &&/.test(read('js/analytics.js')));
const idx = read('index.html');
check('le module est chargé avant la connexion', idx.indexOf('js/campaign.js') > 0 && idx.indexOf('js/campaign.js') < idx.indexOf('js/auth.js'));

console.log('\n── Espace admin : onglet « 📣 Campagnes » ──');
const S = require(path.join(ROOT, 'lib', 'campaignStats.js'));
const sum = S.summarize([
  { signupSource: { source: 'instagram', medium: 'reel', campaign: 'sephorakids', at: '2026-12-15T10:00:00Z' } },
  { signupSource: { source: 'instagram', medium: 'reel', campaign: 'sephorakids', at: '2026-12-16T10:00:00Z' } },
  { signupSource: { source: 'instagram', medium: 'reel', campaign: 'glassskin', at: '2026-12-20T10:00:00Z' } },
  { email: 'x' }, {}
]);
check('totaux par campagne, du plus grand au plus petit, avec la date de la dernière inscription', sum.total === 5 && sum.withCampaign === 3 && sum.rows[0].campaign === 'sephorakids' && sum.rows[0].count === 2 && sum.rows[0].last === '2026-12-16T10:00:00Z' && sum.rows[1].campaign === 'glassskin');
check('aucune adresse e-mail ni identifiant renvoyé', !/@|"uid"|email/.test(JSON.stringify(sum)));
const sp = read('api/saveProducts.js');
check('réservé à l\'administratrice (après la vérification du compte admin)', sp.indexOf("mode === 'campaignStats'") > sp.indexOf('requireAdmin(req, res)'));
const ap = read('js/adminPanel.js'), ah = read('admin.html');
check('onglet « 📣 Campagnes » dans l\'espace admin', /Admin\.showTab\('campaigns'\)">📣 Campagnes/.test(ah) && /id="tabCampaigns"/.test(ah) && /'contest', 'campaigns'\]/.test(ap) && /loadCampaigns,/.test(ap));
check('politique de confidentialité mise à jour (campagne enregistrée sur le compte)', /D’où tu viens quand tu crées ton compte/.test(read('confidentialite/index.html')) && /Dernière mise à jour : 14 décembre 2026/.test(read('confidentialite/index.html')));
done('Suivi des campagnes (Reels)');
