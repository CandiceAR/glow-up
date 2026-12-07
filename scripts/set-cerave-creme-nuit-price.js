/* CeraVe Crème Hydratante Visage sans SPF (m652) : prix et lien Amazon donnés par Candice le 7/12/2026.
   • Prix : 14 € (indiqué par Candice).
   • Lien : son lien court link.amazon/B0eZbWtz5 mène à https://www.amazon.fr/dp/B09XN22JBT (« CeraVe Crème Hydratante Visage 50-52ml »),
     déjà avec l'identifiant glowupapp21-21 : on enregistre le lien PROPRE avec cet identifiant (même forme que les autres produits).
   Idempotent. Ne touche qu'à cette fiche.
   Usage : node scripts/set-cerave-creme-nuit-price.js [--write] */
'use strict';
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'data', 'products-manual.json');
const raw = fs.readFileSync(file, 'utf8');
const D = JSON.parse(raw);
const p = D.products.find(x => x.id === 'm652' && x.brand === 'CeraVe');
if (!p) throw new Error('fiche m652 introuvable');
p.price = 14; p.priceVerified = true;
p.priceSource = { name: 'Prix indiqué par Candice (page Amazon.fr)', url: 'https://www.amazon.fr/dp/B09XN22JBT' };
p.priceRetrievedAt = '2026-12-07';
p.amazonUrl = 'https://www.amazon.fr/dp/B09XN22JBT?tag=glowupapp21-21';
p.amazonAsin = 'B09XN22JBT';
p.needsReview = false; delete p.needsReviewReason;
console.log(p.id, p.name, '→', p.price, '€ |', p.amazonUrl);
if (!process.argv.includes('--write')) process.exit(0);
const lead = (raw.split(/\r?\n/)[1] || '').match(/^ */)[0].length || 2;
let out = JSON.stringify(D, null, lead);
if (raw.includes('\r\n')) out = out.replace(/\n/g, '\r\n');
if (/\n$/.test(raw)) out += raw.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(file, out);
console.log('Écrit dans data/products-manual.json');
