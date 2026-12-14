/* ============================================================
   lib/campaignStats.js — Espace admin, onglet « 📣 Campagnes » : combien de comptes chaque campagne (Reel, post…) a créés.
   Lit le champ users/{uid}.signupSource posé par js/campaign.js à la création du compte.
   Renvoie seulement des TOTAUX (aucune adresse e-mail, aucun identifiant). Appelé par api/saveProducts.js APRÈS la vérification administratrice.
   ============================================================ */
'use strict';
const fb = require('./fb.js');

// Regroupe les fiches : [{ source, medium, campaign, count, last }] trié par nombre décroissant
function summarize(docs) {
  const map = new Map();
  let total = 0, withCampaign = 0;
  docs.forEach(d => {
    total++;
    const s = d && d.signupSource;
    if (!s || (!s.source && !s.campaign)) return;
    withCampaign++;
    const k = [s.source || '', s.medium || '', s.campaign || ''].join('|');
    const row = map.get(k) || { source: s.source || '', medium: s.medium || '', campaign: s.campaign || '', count: 0, last: '' };
    row.count++;
    if (s.at && s.at > row.last) row.last = s.at;
    map.set(k, row);
  });
  const rows = [...map.values()].sort((a, b) => b.count - a.count || (b.last > a.last ? 1 : -1));
  return { total, withCampaign, rows };
}

async function handle(req, res) {
  const db = fb.getDb();
  if (!db) return res.status(503).json({ error: 'db', message: 'Base de données indisponible.' });
  try {
    const snap = await db.collection('users').select('signupSource').get();
    const docs = []; snap.forEach(d => docs.push(d.data() || {}));
    return res.status(200).json(summarize(docs));
  } catch (e) {
    console.error('[campaignStats]', e.message);
    return res.status(500).json({ error: 'read', message: 'Lecture impossible pour le moment.' });
  }
}

module.exports = { handle, summarize };
