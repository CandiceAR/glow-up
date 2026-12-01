/* Yepoda « Duo Double Nettoyage » : prix et lien Amazon donnés par Candice le 1/12/2026.
   • Prix : 43 € (indiqué par Candice, page Amazon).
   • Lien : son lien court amzn.eu/d/0fhSLdap mène à https://www.amazon.fr/dp/B0G2N164LF — sans identifiant partenaire (seulement « social_share ») :
     on enregistre donc le lien PROPRE avec l'identifiant d'affiliation glowupapp21-21 (même forme que les autres produits).
   Idempotent. Ne touche qu'à cette fiche.
   Usage : node scripts/set-yepoda-duo-price.js [--write] */
'use strict';
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const p = D.products.find(x => x.brand === 'Yepoda' && x.isCombo === true);
if (!p) throw new Error('duo Yepoda introuvable');
p.price = 43; p.priceVerified = true;
p.priceSource = { name: 'Prix indiqué par Candice (page Amazon.fr)', url: 'https://www.amazon.fr/dp/B0G2N164LF' };
p.priceRetrievedAt = '2026-12-01'; p.priceNote = 'Duo : baume 80 g + mousse 120 ml';
p.amazonUrl = 'https://www.amazon.fr/dp/B0G2N164LF?tag=glowupapp21-21';
console.log(p.id, p.name, '→', p.price, '€ |', p.amazonUrl);
if (!process.argv.includes('--write')) process.exit(0);
const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
let out = JSON.stringify(D, null, lead);
if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(file, out);
console.log('Écrit dans data/products-manual.json');
