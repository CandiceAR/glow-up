/* ============================================================
   lib/dailyAdjust.js — « Ma peau aujourd'hui » : conseils du jour (météo, plus tard cycle).
   Fonctions PURES : aucune requête, aucun accès au stockage, aucune donnée personnelle en entrée
   (jamais de date de règles : seulement une phase et la météo). Double export : navigateur (window.DailyAdjust) + Node (tests).
   Règle de rédaction : formulation TOUJOURS positive — on dit quoi privilégier, jamais quoi éviter.

   Météo (Open-Meteo : indice UV du jour, température, humidité, indice de qualité de l'air européen) :
     • UV ≥ 3                       → rappel SPF 50 le matin, ré-application si elle sort
     • froid (< 5 °C) ou air sec (humidité < 40 %)   → céramides, hydratant plus nourrissant
     • chaleur (> 25 °C) ou humidité > 70 %          → textures légères (gel, fluide)
     • pollution élevée (indice européen ≥ 60)       → vitamine C le matin, nettoyage soigneux le soir
   ============================================================ */
(function (root) {
  'use strict';

  const TH = { uv: 3, cold: 5, dry: 40, hot: 25, humid: 70, aqi: 60 };

  const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;

  // Météo brute → valeurs propres (null = inconnu : la règle correspondante ne s'applique pas)
  function normalizeWeather(w) {
    w = w || {};
    return { temp: num(w.temp), humidity: num(w.humidity), uv: num(w.uv), aqi: num(w.aqi) };
  }

  /**
   * Conseils météo, du plus important au moins important.
   * Chaque conseil : { id, priority, active, moment, text, why }
   *   active : actif clé concerné (clé de routineRenderer : 'ceramide', 'vitaminec'…, ou 'spf' / null)
   *   moment : 'matin' | 'soir' | 'jour'
   */
  function weatherAdvice(weather) {
    const w = normalizeWeather(weather);
    const out = [];
    if (w.uv !== null && w.uv >= TH.uv) {
      out.push({ id: 'uv', priority: 1, active: 'spf', moment: 'matin',
        text: 'UV ' + Math.round(w.uv) + ' aujourd’hui : ton SPF 50 le matin, et tu le ré-appliques si tu sors.',
        why: 'Les UV abîment la peau même par temps couvert, et ils accélèrent les signes de l’âge.' });
    }
    const cold = w.temp !== null && w.temp < TH.cold, dry = w.humidity !== null && w.humidity < TH.dry;
    const hot = w.temp !== null && w.temp > TH.hot, humid = w.humidity !== null && w.humidity > TH.humid;
    if ((cold || dry) && (hot || humid)) {
      // air sec ET chaud, ou froid ET humide : on garde l'hydratation dans une texture légère
      out.push({ id: 'dry-light', priority: 3, active: 'ceramide', moment: 'jour',
        text: 'Privilégie des céramides dans une texture légère (fluide ou gel).',
        why: 'Aujourd’hui l’air et la température tirent dans des sens opposés : la peau apprécie une hydratation à la fois efficace et légère.' });
    } else if (cold || dry) {
      out.push({ id: cold ? 'cold' : 'dry', priority: 3, active: 'ceramide', moment: 'jour',
        text: 'Privilégie les céramides et un hydratant plus nourrissant.',
        why: cold ? 'Le froid fragilise la barrière de la peau, qui perd plus d’eau.' : 'Quand l’air est sec, la peau perd plus d’eau : les céramides l’aident à la garder.' });
    } else if (hot || humid) {
      out.push({ id: hot ? 'hot' : 'humid', priority: 4, active: null, moment: 'jour',
        text: 'Choisis des textures légères (gel, fluide).',
        why: hot ? 'Quand il fait chaud, la peau produit plus de sébum : une texture légère reste confortable.' : 'Quand l’air est humide, une texture riche pèse sur la peau : le gel ou le fluide suffisent.' });
    }
    if (w.aqi !== null && w.aqi >= TH.aqi) {
      out.push({ id: 'pollution', priority: 2, active: 'vitaminec', moment: 'matin',
        text: 'Air pollué aujourd’hui : vitamine C le matin et un nettoyage soigneux le soir.',
        why: 'La vitamine C protège des effets de la pollution, et le nettoyage du soir retire les particules déposées dans la journée.' });
    }
    return out.sort((a, b) => a.priority - b.priority);
  }

  // ── Actifs clés : au moins un produit le matin et un le soir parmi les 6 (SPF, rétinol, vitamine C, niacinamide, céramides, acide hyaluronique) ──
  // On ne change JAMAIS la routine : quand un moment n'en contient aucun, la carte SUGGÈRE simplement (option « A »).
  const KEY6 = ['spf', 'retinoid', 'vitaminec', 'niacinamide', 'ceramide', 'hyaluronic'];
  const GAP = {
    retinoid:  { text: 'un sérum au rétinol compléterait ta routine.', why: 'Le rétinol est l’actif de référence contre les rides : il agit pendant la nuit.' },
    niacinamide: { text: 'un sérum à la niacinamide compléterait ta routine.', why: 'La niacinamide unifie le teint et resserre l’aspect des pores.' },
    ceramide:  { text: 'une crème aux céramides compléterait ta routine.', why: 'Les céramides renforcent la barrière de la peau pendant qu’elle se repose.' },
    vitaminec: { text: 'un sérum à la vitamine C compléterait ta routine.', why: 'La vitamine C illumine le teint et protège des agressions de la journée.' },
    hyaluronic: { text: 'un sérum à l’acide hyaluronique compléterait ta routine.', why: 'L’acide hyaluronique retient l’eau dans la peau : elle est hydratée et repulpée.' }
  };
  /**
   * presence : { matin: [clés d'actifs présentes], soir: [...] } (null = moment non affiché : pas de suggestion)
   * profile  : { retinoidOk (pas enceinte, âge, peau non sensible), sensitive, wantsWrinkles, wantsGlow }
   * → liste de conseils { id:'gap-matin'|'gap-soir', priority:5, active, moment, text, why } pour chaque moment sans aucun actif clé
   */
  function gapAdvice(presence, profile) {
    presence = presence || {}; profile = profile || {};
    const out = [];
    ['soir', 'matin'].forEach(m => {
      const have = presence[m];
      if (!Array.isArray(have)) return;
      if (have.some(k => KEY6.indexOf(k) >= 0)) return;                  // au moins un actif clé : rien à suggérer
      let key;
      if (m === 'soir') key = (profile.retinoidOk && profile.wantsWrinkles && !profile.sensitive) ? 'retinoid' : (profile.sensitive ? 'ceramide' : 'niacinamide');
      else key = profile.sensitive ? 'niacinamide' : 'vitaminec';
      out.push({ id: 'gap-' + m, priority: 5, active: key, moment: m, text: (m === 'soir' ? 'Ce soir, ' : 'Ce matin, ') + GAP[key].text, why: GAP[key].why });
    });
    return out;
  }

  // 1 ou 2 conseils maximum, les plus prioritaires (à terme : cycle + météo combinés)
  function pick(advice, max) { return (advice || []).slice().sort((a, b) => a.priority - b.priority).slice(0, max || 2); }

  // « Lyon · 4 °C · UV 1 » (les valeurs inconnues sont simplement omises)
  function summaryLine(city, weather, phaseLabel) {
    const w = normalizeWeather(weather), parts = [];
    if (phaseLabel) parts.push(phaseLabel);
    const place = [city].filter(Boolean).join('');
    const meteo = [];
    if (w.temp !== null) meteo.push(Math.round(w.temp) + ' °C');
    if (w.uv !== null) meteo.push('UV ' + Math.round(w.uv));
    if (place) parts.push(place + (meteo.length ? ' ' + meteo.join(' · ') : ''));
    else if (meteo.length) parts.push(meteo.join(' · '));
    return parts.join(' · ');
  }

  // Libellé de la qualité de l'air (indice européen)
  function pollutionLevel(aqi) {
    const a = num(aqi);
    if (a === null) return null;
    return a >= TH.aqi ? 'élevée' : (a >= 40 ? 'moyenne' : 'bonne');
  }

  const api = { TH, KEY6, normalizeWeather, weatherAdvice, gapAdvice, pick, summaryLine, pollutionLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.DailyAdjust = api;
})(typeof window !== 'undefined' ? window : null);
