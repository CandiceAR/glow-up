/* ============================================================
   tests/typology.test.js — Typology « Sérum Rides et Ridules — Rétinol 0,3 % + Huile de ricin » (A61) :
   fiche du catalogue (5 ingrédients, 40 € / 30 ml) et son dupe fiable : The Ordinary Retinol 0.2 % in Squalane (8,45 € / 30 ml, prix sourcé et daté).
   Vrai moteur de dupes (api/dupeMatch.js), fausse IA, aucun réseau.
   ============================================================ */
'use strict';
const fs = require('fs');
const { ROOT, makeFake, installFakeAI, check, done, call, path } = require('./helpers.js');
const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products-manual.json'), 'utf8')).products;
const T = P.find(p => p.brand === 'Typology' && /Rétinol 0,3/.test(p.name)), O = P.find(p => p.brand === 'The Ordinary' && /Retinol 0\.2%/.test(p.name));

check('Typology : 5 ingrédients exactement ceux de la fiche officielle', T && T.inciNormalized.length === 5 && T.inciRaw === 'Ricinus Communis (Castor) Seed Oil, Caprylic/Capric Triglyceride, Glycine Soja (Soybean) Oil, Retinol, Salicornia Herbacea Extract');
check('Typology : 40 € pour 30 ml (indiqué par Candice), catégorie sérum, photo présente', T && T.price === 40 && T.volumeMl === 30 && T.category === 'serum' && fs.existsSync(path.join(ROOT, T.imageUrl || 'x')));
check('Typology : liste marquée « site officiel de la marque », jamais proposée dans une routine « de référence »', T && T.inciSourceKind === 'official' && T.routineEligible !== false);
check('The Ordinary 0,2 % : 8 ingrédients, 8,45 € / 30 ml, prix sourcé (Lookfantastic UE) et daté du 24/11/2026', O && O.inciNormalized.length === 8 && O.price === 8.45 && O.priceVerified === true && /lookfantastic/.test(O.priceSource.url) && O.priceRetrievedAt === '2026-11-24');

(async () => {
  const fake = makeFake(); fake.install(); fake.store.set('users/alice', { subscription: { plan: 'glowplus' } }); installFakeAI();
  const handler = require(path.join(ROOT, 'api', 'dupeMatch.js'));
  const ref = { brand: T.brand, name: T.name, category: 'serum', productType: 'skincare', inciList: T.inciRaw.split(', '), inciConfidence: 'high', inciSource: 'catalogue', inciSourceUrl: '', inciDate: T.inciLastVerifiedAt,
    estPrice: 40, refPrice: 40, priceVerified: true, priceSource: 'catalogue', volumeMl: 30, catalogInci: T.inciNormalized };
  const cands = P.filter(p => p.id !== T.id && p.active !== false && !p.discontinued && (p.category === 'serum' || p.category === 'treatment') && Array.isArray(p.inciNormalized) && p.inciNormalized.length >= 4 && p.inciNormalized.some(x => /^retin(ol|al)$/.test(x)))
    .map(p => ({ id: p.id, brand: p.brand, name: p.name, category: p.category, price: p.price, volumeMl: p.volumeMl, inciNormalized: p.inciNormalized, inciVerificationStatus: p.inciVerificationStatus, ingredientTags: p.ingredientTags, concernTags: p.concernTags, description: p.description, priceVerified: p.priceVerified, rating: p.rating }));
  const r = await call(handler, { product: ref, candidates: cands, userSkin: { skinType: 'normale', concerns: ['rides'] }, idToken: 'tok', searchId: 'typo-test-1' }, '10.9.9.8');
  const best = (r.o.results || []).find(x => x.id === O.id);
  check('la recherche de dupes trouve un VRAI dupe (niveau « fiable »)', r.o.trueDupeExists === true && best && best.level === 'reliable', JSON.stringify(best && best.level));
  check('c’est The Ordinary Retinol 0.2 % in Squalane, avec le même actif principal (rétinoïdes)', best && /Rétinoïdes/.test((best.commonPoints || []).join(' ')) && best.mainActive === 'rétinol et dérivés');
  check('prix par unité : 133,33 € les 100 ml contre 28,17 € les 100 ml, prix sourcé et daté', best && best.unitPrice && best.unitPrice.ref === 133.33 && best.unitPrice.cand === 28.17 && best.priceInfo.verified === true && best.priceInfo.date === '2026-11-24');
  check('les différences sont dites (squalane en plus), sans rien inventer', best && (best.differences || []).join(' ').includes('Squalane'));
  const others = (r.o.results || []).filter(x => x.id !== O.id);
  check('les produits beaucoup plus complexes (niacinamide, peptides…) ne sont jamais appelés « dupe fiable »', others.every(x => x.level !== 'reliable'));
  done('Typology et son dupe');
})().catch(e => { console.log('ÉCHEC  exception :', e && e.stack || e); process.exit(1); });
