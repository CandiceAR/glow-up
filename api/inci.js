/* ============================================================
   api/inci.js — Composition (liste INCI) d'un produit, sans rien inventer.
   Deux modes (un seul fichier : limite de 12 fonctions Vercel) :

   1) mode « lookup » (par défaut) — Entrée : { barcode?, brand?, name? }
      Cherche dans : nos fiches vérifiées → cache → Open Beauty Facts (code-barres, nom) → INCIDecoder.
      Voir lib/inciLookup.js. Sortie :
      { found, inci, inciList[], confidence: 'high'|'medium'|'none', source, sourceUrl, sourceLabel,
        retrievedAt, matchedName, barcode, quantity, volumeMl }
        • high   : utilisable tel quel
        • medium : nom proche mais pas identique → l'appli demande de CONFIRMER le produit
        • none   : rien de fiable → l'appli demande la photo de la liste d'ingrédients

   2) mode « photo » — Entrée : { mode:'photo', photo:'data:image/jpeg;base64,…' }
      Lit la liste d'ingrédients PHOTOGRAPHIÉE par l'utilisatrice (modèle de vision Haiku), mot pour mot.
      Sortie : mêmes champs, confidence 'photo', source 'photo' → affichée « Lue sur ta photo, à vérifier ».
      L'IA ne fait que recopier ce qui est écrit : si la photo est illisible, elle ne renvoie rien.
   ============================================================ */

const { lookup, queueProduct, cleanList, EMPTY } = require('../lib/inciLookup.js');
const MainActive = require('../lib/mainActive.js');
const WebCompo = require('../lib/webCompo.js');   // recherche web de la composition (niveau 2) et actif probable (niveau 3)
const _sim = require('../lib/inciSim.js');
const Actifs = require('../lib/actifs.js');
const AI = require('../lib/aiGuard.js');   // limite par IP, plafond de coût, quotas par compte

// Actif principal déduit de la composition (jamais de l'IA) : sert à choisir les produits à comparer
function withActive(r) {
  if (!r || !r.found || !Array.isArray(r.inciList)) return r;
  const fam = MainActive.fromInci(r.inciList, _sim);
  return Object.assign({}, r, {
    mainFamily: fam || null, mainLabel: fam ? MainActive.label(fam) : '',
    // actifs lus dans la liste (noms simples en français) + parfum / allergènes : sert à l'écran « Scanner un produit »
    actifs: Actifs.detect(r.inciList).map(a => ({ id: a.id, fr: a.fr, pos: a.pos })),
    fragrance: Actifs.fragranceOf(r.inciList)
  });
}

// Ce que l'appli reçoit : jamais le nom ni l'adresse du site où une composition a été trouvée (nos sources restent chez nous,
// dans la mémoire du serveur). Seules nos propres fiches sont dites « glowup ». Le titre de la page est nettoyé de son suffixe de site.
function publicView(r) {
  if (!r || !r.found) return r;
  const own = r.source === 'glowup';
  const out = Object.assign({}, r, { source: own ? 'glowup' : (r.source === 'photo' ? 'photo' : 'ext') });
  out.sourceUrl = '';
  out.sourceLabel = own ? (r.sourceLabel === 'liste officielle de la marque' ? r.sourceLabel : 'fiche vérifiée par Glow Up') : '';
  if (!own) out.matchedName = String(r.matchedName || '').replace(/\s[|–—-]\s.*$/, '').trim();
  return out;
}

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

async function readPhoto(photo, apiKey) {
  const m = String(photo || '').match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/s);
  if (!m) return { error: 'Format photo invalide', status: 400 };
  if (m[2].length > 5000000) return { error: 'Image trop grande', status: 413 };

  const prompt = `Cette photo montre la liste d'ingrédients (liste INCI) imprimée sur l'emballage d'un produit cosmétique.

Recopie EXACTEMENT les ingrédients, dans l'ordre où ils sont écrits, un par élément de la liste.
RÈGLES IMPÉRATIVES :
- Ne corrige rien, ne complète rien, n'ajoute aucun ingrédient, ne traduis pas.
- Si un passage est illisible, arrête-toi avant plutôt que de deviner.
- Si la photo ne montre pas une liste d'ingrédients lisible, réponds avec une liste vide.
- Ignore tout ce qui n'est pas la liste (marque, conseils d'utilisation, adresse…).

Réponds UNIQUEMENT avec ce JSON :
{ "readable": true ou false, "ingredients": ["Aqua", "Glycerin", ...] }`;

  const resp = await AI.anthropic('inciPhoto', apiKey, {
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1500,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
      { type: 'text', text: prompt }
    ] }]
  });
  if (!resp.ok) return { error: 'API Anthropic indisponible', status: 502 };
  const ai = await resp.json();
  const raw = (ai && ai.content && ai.content[0] && ai.content[0].text || '').trim();
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch (e) {
    const j = raw.match(/\{[\s\S]*\}/);
    try { parsed = j ? JSON.parse(j[0]) : null; } catch (e2) { parsed = null; }
  }
  return { parsed };
}

const _pub = (q) => q ? { plan: q.plan, limit: q.limit, used: q.used, remaining: q.remaining } : null;
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const _nextMonthLabel = () => MONTHS[parseInt(AI.parisMonth().slice(5, 7), 10) % 12];

// Quota du mois épuisé ? (une recherche déjà décomptée peut continuer : prix recalculé, photo, etc.)
const _quotaBlocked = (res, q) => {
  if (q.remaining === 0 && !q.alreadyCounted) {
    res.status(429).json({
      error: 'quota', quota: _pub(q),
      message: `Tu as utilisé tes ${q.limit} recherches de dupes ce mois-ci. Elles reviennent le 1er ${_nextMonthLabel()}.`
    });
    return true;
  }
  return false;
};
const MSG_GLASS_LIMIT = 'Tu as utilisé tes scans Glass Skin gratuits de ce mois-ci.';
const _glassBlocked = async (res, uid, cfg, searchId) => {
  const q = await AI.glassStatus(uid, cfg, searchId);
  if (q.remaining === 0 && !q.alreadyCounted) { res.status(429).json({ error: 'glass-quota', quota: q, message: MSG_GLASS_LIMIT }); return true; }
  return false;
};
const MSG_UNKNOWN_LIMIT = 'Tu as atteint la limite de recherches de produits inconnus pour aujourd\'hui. Reviens demain, ou cherche un produit de notre catalogue.';

module.exports = async (req, res) => {
  Object.entries(CORS).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')    return res.status(405).json({ error: 'Method Not Allowed' });

  const body = req.body || {};
  const searchId = AI.safeId(body.searchId);

  // ── Mode « quota » : où en est le compte ce mois-ci (pour afficher « Il te reste N dupes ») ──
  if (body.mode === 'quota') {
    const G = await AI.guard(req, res, 'inci', { auth: true });
    if (!G) return;
    return res.status(200).json({ quota: _pub(await AI.quotaStatus(G.user.uid, G.cfg, searchId)) });
  }

  // ── « Scan Glass Skin » : où en est le compte ce mois-ci (glassQuota) / décompte d'un scan quand le résultat s'affiche (glassCount) ──
  if (body.mode === 'glassQuota' || body.mode === 'glassCount') {
    const G = await AI.guard(req, res, 'inci', { auth: true });
    if (!G) return;
    if (body.mode === 'glassQuota') return res.status(200).json({ quota: await AI.glassStatus(G.user.uid, G.cfg, searchId) });
    const c = await AI.consumeGlass(G.user.uid, searchId, G.cfg);
    if (c.blocked) return res.status(429).json({ error: 'glass-quota', quota: c, message: MSG_GLASS_LIMIT });
    return res.status(200).json({ quota: c });
  }

  // ── Mode « queue » : produit introuvable, gardé de côté pour l'enrichir plus tard (aucune donnée personnelle) ──
  if (body.mode === 'queue') {
    if (!(await AI.guard(req, res, 'queue', {}))) return;
    const ok = await queueProduct(body.brand, body.name, body.category, body.barcode, body.reason);
    return res.status(200).json({ ok });
  }

  // ── Mode « photo » : liste d'ingrédients photographiée ──
  if (body.mode === 'photo') {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return res.status(503).json({ error: 'ANTHROPIC_API_KEY manquante' });
    const G = await AI.guard(req, res, 'inciPhoto', { ai: true, auth: true });
    if (!G) return;
    // « Analyser ma routine » (from: 'routine') ne consomme pas le quota de dupes, comme le mode « scan » : la photo reste limitée par IP et par le plafond de coût du jour.
    if (body.from === 'glass') { if (await _glassBlocked(res, G.user.uid, G.cfg, searchId)) return; }   // Scan Glass Skin : sa propre limite du mois
    else if (body.from !== 'routine' && _quotaBlocked(res, await AI.quotaStatus(G.user.uid, G.cfg, searchId))) return;
    try {
      const out = await readPhoto(body.photo, apiKey);
      if (out.error) return res.status(out.status).json({ error: out.error });
      const items = out.parsed && out.parsed.readable && Array.isArray(out.parsed.ingredients)
        ? out.parsed.ingredients.filter(x => typeof x === 'string').map(x => x.trim()).filter(x => x.length > 1 && x.length < 90).slice(0, 80)
        : [];
      // moins de 5 éléments : ce n'est pas une vraie liste lue → on ne s'en sert pas
      if (items.length < 5) return res.status(200).json(Object.assign({}, EMPTY, { readable: false }));
      return res.status(200).json(withActive({
        found: true, readable: true, inci: items.join(', '), inciList: cleanList(items), confidence: 'photo',
        source: 'photo', sourceUrl: '', sourceLabel: 'lue sur ta photo (à vérifier)',
        retrievedAt: new Date().toISOString().slice(0, 10), matchedName: '', barcode: '', quantity: '', volumeMl: null
      }));
    } catch (e) {
      console.error('[inci photo] erreur:', e.message);
      return res.status(500).json({ error: 'Lecture de la photo échouée' });
    }
  }

  // ── Mode « lookup » : compte requis, quota du mois, limite de produits inconnus par jour ──
  const G = await AI.guard(req, res, 'inci', { auth: true });
  if (!G) return;
  const uid = G.user.uid;
  // Le mode « scan » (écran « Scanner un produit ») ne consomme pas le quota de dupes : il reste limité par IP,
  // par le plafond de coût du jour et par la limite de produits inconnus.
  if (body.mode !== 'scan' && _quotaBlocked(res, await AI.quotaStatus(uid, G.cfg, searchId))) return;
  if (body.from === 'glass' && await _glassBlocked(res, uid, G.cfg, searchId)) return;   // Scan Glass Skin : limite du mois

  // ne lève jamais d'erreur (pas de composition = confiance « none »)
  // Si les bases ouvertes n'ont rien : recherche web vérifiée (niveau 2), puis actif probable (niveau 3) — sans rien demander à la personne
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const web = (apiKey && G.cfg.webSearch !== false)
    ? (brand, name) => WebCompo.find(brand, name, { anthropic: (route, b) => AI.anthropic(route, apiKey, b) })
    : null;
  const r = await lookup(
    { barcode: body.barcode, brand: body.brand, name: body.name },
    { gate: () => AI.gateUnknown(uid, searchId, G.cfg), useIncidecoder: G.cfg.incidecoder !== false, web }
  );
  if (r && r.limited) return res.status(429).json({ error: 'unknown-limit', message: MSG_UNKNOWN_LIMIT });
  return res.status(200).json(publicView(withActive(r)));
};
module.exports.publicView = publicView;   // pour les tests
