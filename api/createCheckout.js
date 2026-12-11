/* ============================================================
   api/createCheckout.js — Session Stripe Checkout (Vercel)
   ============================================================ */

const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const isTestMode = process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_');

const PRICE_IDS = isTestMode ? {
  // ── Tarifs 2026 ─────────────────────────────────────────────
  // Premium 3,99€/mois · 29,99€/an · Coach 15,99€/mois · 149,99€/an
  premium_monthly: 'REPLACE_premium_monthly_TEST',   // ⚠️ 3,99€/mois — créer dans Stripe (test)
  glass_monthly:   'REPLACE_glass_monthly_TEST',     // ⚠️ Scans Glass Skin illimités 4,99€/mois — créer dans Stripe (test)
  premium_yearly:  'REPLACE_premium_yearly_TEST',    // ⚠️ 29,99€/an — créer dans Stripe (test)
  coach_monthly:   'price_1Tp41iJeKx7T3paEdAff3s5W',  // 15,99€/mois (test)
  coach_yearly:    'price_1Tp426JeKx7T3paEGBsDy1z9',  // 149,99€/an (test)
  // ── Legacy (conservés pour compat abonnés existants) ──────────
  glow_monthly: 'price_1TMp8JJeKx7T3paERKVr8oFx',
  glow_yearly:  'price_1TMp8lJeKx7T3paEC2DxJx6j',
  glowplus:     'price_1TMp9CJeKx7T3paE1o7Ml1rO',
  glow_year:    'price_1Tc0xDJeKx7T3paEf15SP5dB',
  coach_year:   'price_1Tc133JeKx7T3paET9l1IJHe',
  glow_found:   'price_1Tc13bJeKx7T3paE9pnJtpP9',
  coach_found:  'price_1TdmseJeKx7T3paEU6Ldaz0M'
} : {
  // ── Tarifs 2026 — LIVE ────────────────────────────────────────
  premium_monthly: 'price_1TuuvQJeKx7T3paEjNG1qIEa',  // 3,99€/mois (live)
  glass_monthly:   'REPLACE_glass_monthly_LIVE',       // ⚠️ Scans Glass Skin illimités 4,99€/mois — à créer dans Stripe (live)
  premium_yearly:  'price_1Tuux2JeKx7T3paEDWPlMT4w',  // 29,99€/an (live)
  coach_monthly:   'price_1Tp3zWJeKx7T3paEr2lI46Fo',  // 15,99€/mois (live)
  coach_yearly:    'price_1Tp3zrJeKx7T3paENfT1wLf9',  // 149,99€/an (live)
  // ── Legacy ────────────────────────────────────────────────────
  glow_monthly: 'price_1TM1rqJeKx7T3paEB3gqZnxF',
  glow_yearly:  'price_1TM1tTJeKx7T3paEmWdCIWXE',
  glowplus:     'price_1TM1ttJeKx7T3paEN7e7CZDa',
  glow_year:    'price_1Tc16MJeKx7T3paEKoE2tEj7',
  coach_year:   'price_1Tc17gJeKx7T3paEzIZBTNqK',
  glow_found:   'price_1Tc198JeKx7T3paEzArs3QmO',
  coach_found:  'price_1TdmqvJeKx7T3paEytDBrEUI'
};

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

module.exports = async (req, res) => {
  Object.entries(CORS).forEach(([k, v]) => res.setHeader(k, v));

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')    return res.status(405).json({ error: 'Method not allowed' });

  // Suppression de compte (Apple 5.1.1) : on réutilise cette fonction (limite de 12 fonctions Vercel).
  if (req.body && req.body.mode === 'deleteAccount') {
    const out = await require('../lib/accountDelete').handle(req.body);
    return res.status(out.status).json(out.json);
  }

  // SÉCURITÉ (23 oct. 2026) : le paiement exige un compte identifié ; l'identifiant et l'e-mail viennent du jeton vérifié
  // par le serveur, plus de ce que le navigateur prétend (avant : n'importe qui pouvait créer des paiements au nom d'un autre uid).
  const G = await require('../lib/aiGuard.js').guard(req, res, 'checkout', { auth: true });
  if (!G) return;

  try {
    const { priceKey } = req.body || {};
    const uid = G.user.uid, email = G.user.email;
    const priceId = PRICE_IDS[priceKey];
    if (!priceId || /^REPLACE_/.test(priceId)) return res.status(400).json({ error: 'Plan invalide' });   // tarif pas encore créé dans Stripe : aucun paiement

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: email || undefined,
      client_reference_id: uid,
      success_url: 'https://www.glowupskin.app/?checkout=success',
      cancel_url:  'https://www.glowupskin.app/?checkout=cancel',
      metadata: { uid, priceKey }
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('[createCheckout]', err);
    return res.status(500).json({ error: err.message });
  }
};
