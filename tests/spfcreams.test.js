/* ============================================================
   tests/spfcreams.test.js — Les 15 crèmes / sérums SPF 15 ou 30 ajoutés au catalogue (24/11/2026) :
   liste d'ingrédients recopiée de la source citée, filtres UV réellement présents, aucun prix ni lien inventé.
   ============================================================ */
'use strict';
const fs = require('fs');
const { ROOT, check, done, path } = require('./helpers.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const P = JSON.parse(read('data/products-manual.json')).products;
const SRC = JSON.parse(read('data/spf-creams-2026-11-24.json')).products;
const mine = P.filter(p => p.curatedBy === 'spf-creams-2026-11-24');
const UV = /titanium dioxide|zinc oxide|avobenzone|butyl methoxydibenzoylmethane|octocrylene|homosalate|ethylhexyl salicylate|ethylhexyl methoxycinnamate|ethylhexyl triazone|bis-ethylhexyloxyphenol|drometrizole|terephthalylidene|diethylamino hydroxybenzoyl|methylene bis-benzotriazolyl|octisalate|butyloctyl salicylate|benzophenone/i;

check('15 produits ajoutés', mine.length === 15, String(mine.length));
check('identifiants uniques, noms uniques', new Set(mine.map(p => p.id)).size === 15 && new Set(mine.map(p => p.brand + ' ' + p.name)).size === 15);
check('SPF 15 ou 30 uniquement (valeur lue dans le titre de la page source)', mine.every(p => p.spfValue === 15 || p.spfValue === 30) && mine.every(p => new RegExp('SPF ?' + p.spfValue + '\\b', 'i').test(p.name)));
check('chaque fiche contient de vrais filtres UV dans sa liste d\'ingrédients', mine.every(p => p.inciNormalized.some(x => UV.test(x))));
check('listes d\'ingrédients identiques à celles relevées sur la page citée', mine.every(p => { const s = SRC.find(x => 'https://incidecoder.com/products/' + x.slug === p.inciSourceUrl); return s && p.inciRaw === s.inci.join(', '); }));
check('source citée et date de relevé sur chaque fiche', mine.every(p => /^https:\/\/incidecoder\.com\/products\//.test(p.inciSourceUrl) && p.inciLastVerifiedAt === '2026-11-24' && p.inciVerificationStatus === 'verified'));
check('aucun prix ni lien d\'achat inventé (l\'appli relève le prix elle-même)', mine.every(p => p.price == null && !p.amazonUrl && !p.shopUrl && !p.priceVerified));
check('jamais « includesSPF » (un SPF 15 ou 30 ne remplace pas l\'étape SPF 50 de la routine)', mine.every(p => !p.includesSPF));
check('sérums / fluides solaires rangés en « sunscreen » (jamais sérum de soir), crèmes en « moisturizer »', mine.filter(p => /Mineral UV|Ampoule Protect/.test(p.name)).every(p => p.category === 'sunscreen') && mine.filter(p => !/Mineral UV|Ampoule Protect/.test(p.name)).every(p => p.category === 'moisturizer'));
done('Crèmes et sérums SPF 15 / 30');
