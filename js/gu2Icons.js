/* ============================================================
   gu2Icons.js — Habillage v2 (décembre 2026) : petites icônes SVG au trait fin (1,4px, #A8432F)
   qui remplacent les emojis des réponses du questionnaire et des cartes de l'accueil.
   VISUEL SEULEMENT : aucune donnée, aucune logique. Une réponse sans icône évidente reçoit un petit point terracotta.
   ============================================================ */
const Gu2Icons = (() => {
  'use strict';
  // Tracés 24×24 (trait seulement)
  const P = {
    drop:     '<path d="M12 3.5c3.2 4 5.5 7.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-3 2.3-6.2 5.5-10.2z"/>',
    sparkle:  '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2"/>',
    sun:      '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
    moon:     '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
    snow:     '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 6l2.5-1.5M9.5 19.5L12 18l2.5 1.5"/>',
    leaf:     '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l8-8"/>',
    sprout:   '<path d="M12 20v-8"/><path d="M12 12c0-3.5-2.5-6-6.5-6 0 3.5 2.5 6 6.5 6z"/><path d="M12 14c0-3 2-5 5.5-5 0 3-2 5-5.5 5z"/>',
    shield:   '<path d="M12 3.5l7 2.8v5.2c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6.3z"/>',
    cross:    '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
    eye:      '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    undereye: '<path d="M3 10s3.5-4.5 9-4.5S21 10 21 10s-3.5 4.5-9 4.5S3 10 3 10z"/><circle cx="12" cy="10" r="2"/><path d="M6 18c2 1.2 4 1.8 6 1.8s4-.6 6-1.8"/>',
    lips:     '<path d="M3 12c2.5-3.5 5-4.5 6.5-3.5.9.6 1.6.6 2.5 0s1.6-.6 2.5 0c1.5-1 4 0 6.5 3.5-2.5 3.5-5.5 5-9 5s-6.5-1.5-9-5z"/><path d="M3 12h18"/>',
    ban:      '<circle cx="12" cy="12" r="8"/><path d="M6.4 6.4l11.2 11.2"/>',
    alert:    '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17v.3"/>',
    waves:    '<path d="M3 9c3-2 6 2 9 0s6-2 9 0M3 15c3-2 6 2 9 0s6-2 9 0"/>',
    clock:    '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    lift:     '<path d="M12 20V5M6.5 10.5L12 5l5.5 5.5"/><path d="M5 20h14"/>',
    shine:    '<circle cx="12" cy="12" r="2.5"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>',
    half:     '<circle cx="12" cy="12" r="8"/><path d="M12 4v16"/><path d="M12 8h4M12 12h6M12 16h4"/>',
    check:    '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.2l2.4 2.4 4.6-4.9"/>',
    crack:    '<path d="M4 6h16v12H4z"/><path d="M9 6l2 4-3 3 2 5M15 6l-1 3 3 3-2 6"/>',
    heat:     '<path d="M8 19c-1.5-2.5 1.5-4.5 0-7M12 19c-1.5-2.5 1.5-4.5 0-7M16 19c-1.5-2.5 1.5-4.5 0-7"/><path d="M6 6.5h12"/>',
    dots:     '<circle cx="8" cy="9" r="1.8"/><circle cx="15.5" cy="8" r="1.2"/><circle cx="14" cy="15" r="2.2"/><circle cx="7.5" cy="16" r="1"/>',
    bandage:  '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M10.5 11.5h.01M13.5 12.5h.01"/>',
    lens:     '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    face:     '<path d="M12 3.5c-4 0-6.5 3.3-6.5 7.5 0 5 3 9.5 6.5 9.5s6.5-4.5 6.5-9.5c0-4.2-2.5-7.5-6.5-7.5z"/><path d="M9.5 15.5c1.5 1 3.5 1 5 0"/>',
    jar:      '<rect x="5" y="9" width="14" height="10" rx="3"/><path d="M6.5 9V6.5h11V9"/>',
    tube:     '<path d="M8 3.5h8l-1 13H9z"/><path d="M9.5 16.5h5v3.5h-5z"/>',
    bottle:   '<path d="M10 3.5h4v3l2 2.5V20H8V9l2-2.5z"/>',
    gem:      '<path d="M7 4.5h10l3.5 5L12 20 3.5 9.5z"/><path d="M3.5 9.5h17M12 20L9 9.5 12 4.5l3 5z"/>',
    bolt:     '<path d="M13 3L6 13.5h5L10.5 21 18 10h-5.5z"/>',
    line:     '<path d="M5 12h14"/>',
    heart:    '<path d="M12 19.5s-7.5-4.4-7.5-9.8A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.7c0 5.4-7.5 9.8-7.5 9.8z"/>',
    bubble:   '<circle cx="9" cy="13" r="4.5"/><circle cx="16.5" cy="8.5" r="2.8"/><circle cx="17" cy="16.5" r="1.6"/>',
    palette:  '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z"/>',
    matte:    '<circle cx="12" cy="12" r="8"/><path d="M7 9h10M6 12h12M7 15h10"/>',
    // Cartes de l'accueil
    scan:     '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 12h8"/>',
    mirror:   '<ellipse cx="12" cy="10" rx="6" ry="7"/><path d="M12 17v4M9 21h6M9.5 7.5l2-2"/>',
    swap:     '<path d="M5 9h13l-3.5-3.5M19 15H6l3.5 3.5"/>',
    list:     '<path d="M9 7h10M9 12h10M9 17h10"/><circle cx="5" cy="7" r=".6"/><circle cx="5" cy="12" r=".6"/><circle cx="5" cy="17" r=".6"/>',
    plus:     '<path d="M12 5v14M5 12h14"/>'
  };
  // Valeur de réponse → icône (le sens de la réponse, pas l'ancien emoji)
  const BY_VALUE = {
    seche: 'crack', secheresse: 'crack', grasse: 'shine', mixte: 'half', normale: 'check', sensible: 'heat',
    deshydratation: 'drop', fluide: 'drop', eclat: 'sparkle', teint: 'sparkle', glam: 'sparkle', soigne: 'sparkle', aucune: 'check',
    rides: 'clock', ridules: 'waves', sillons: 'waves', lion: 'waves', front: 'waves', fermete: 'lift', anti_age: 'shield',
    taches: 'dots', imperfections: 'dots', points_noirs: 'dots', points_blancs: 'dots', acne: 'dots', kystes: 'dots',
    cicatrices: 'bandage', pores: 'lens', rougeurs: 'heat', rouge_rose: 'heat', cernes: 'undereye', legeres: 'undereye', marquees: 'undereye',
    poches: 'bubble', yeux: 'eye', levres: 'lips', joues: 'face', nez: 'face', menton: 'face', partout: 'face',
    uniformite: 'palette', matifiant: 'matte', warm: 'sun', cool: 'snow', complet: 'sun',
    bio: 'leaf', naturel: 'leaf', vegan: 'sprout', 'petits-prix': 'sprout', 'bon-rapport': 'leaf', dermo: 'cross', luxe: 'gem', premium: 'gem',
    minimaliste: 'line', non_comedogenique: 'check', alcool: 'ban', parfum: 'ban', parabens: 'ban', silicones: 'ban',
    aha_bha: 'alert', retinol: 'alert', niacinamide: 'alert',
    creme: 'jar', baume: 'jar', gel: 'tube', huile: 'bottle', rapide: 'bolt', grossesse: 'heart'
  };
  const svg = name => `<svg class="gu2-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>`;
  function option(value) {
    const name = BY_VALUE[value];
    return name && P[name] ? svg(name) : '<span class="gu2-ico-dot" aria-hidden="true"></span>';
  }
  function named(name) { return P[name] ? svg(name) : '<span class="gu2-ico-dot" aria-hidden="true"></span>'; }
  return { option, named, BY_VALUE };
})();
if (typeof window !== 'undefined') window.Gu2Icons = Gu2Icons;
