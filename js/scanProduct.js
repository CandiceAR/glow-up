/* ============================================================
   scanProduct.js — « Scanner un produit »
   Je vois un produit (influenceuse, TikTok, magasin…) : est-il fait
   pour MA peau ? Glow Up répond à partir de MON profil + MA routine.

   RÉUTILISE l'existant (ne recrée rien) :
   • caméra native Capacitor / input photo
   • /api/identifyProduct (photo → marque/nom/catégorie/actifs)
   • SkinConcern (besoins ↔ actifs), AgeGuard (sécurité âge/grossesse)
   • AppState.routine (matin/soir) pour le numéro d'étape réel
   Les FAITS sont calculés ici (fiables) ; /api/scanVerdict ne fait que rédiger.
   ============================================================ */

const ScanProduct = (() => {

  let S = { view: 'intro', busy: false, product: null, facts: null, verdict: null };

  // ── Détection actifs (pour conflits/doublons/placement) ──
  const ACT = {
    retinol: /(retinol|retinoide|retinal|bakuchiol|retinyl|retinaldehyde)/,
    vitc:    /(vitamine c|vitaminec|ascorb|3-o-ethyl|ethyl ascorbic|tetrahexyldecyl)/,
    exfo:    /(salicyl|glycol|lactique|mandeli|\baha\b|\bbha\b|exfoli|peeling|gommage)/,
    niacin:  /niacinamide|nicotinamide/,
    ha:      /hyaluron/,
    peptide: /peptide|matrixyl|argireline/
  };
  const _norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // ── Actifs expliqués simplement (clé = id de lib/actifs.js) : à quoi ça sert · pour quelle peau · quand ──
  const ACT_INFO = {
    txa:        { what: 'Atténue les taches brunes et unifie le teint.', skin: 'peaux avec taches ou teint irrégulier', when: 'matin et soir' },
    niacinamide:{ what: 'Resserre l’aspect des pores, régule le sébum et unifie le teint.', skin: 'toutes les peaux, surtout mixtes à grasses ou ternes', when: 'matin et soir' },
    vitc:       { what: 'Illumine, unifie le teint et protège des agressions (antioxydant).', skin: 'peaux ternes ou avec taches', when: 'plutôt le matin, avant la crème solaire' },
    retinoid:   { what: 'Lisse les rides et affine le grain de peau.', skin: 'peaux matures ou à imperfections (déconseillé pendant la grossesse)', when: 'le soir, avec une crème solaire le lendemain' },
    bakuchiol:  { what: 'Alternative végétale au rétinol : lisse les ridules en douceur.', skin: 'peaux sensibles ou matures', when: 'matin ou soir' },
    kojic:      { what: 'Atténue les taches pigmentaires.', skin: 'peaux avec taches', when: 'le soir' },
    arbutin:    { what: 'Atténue les taches brunes.', skin: 'peaux avec taches', when: 'matin et soir' },
    ha:         { what: 'Retient l’eau dans la peau : elle est hydratée et repulpée.', skin: 'toutes les peaux, surtout déshydratées', when: 'matin et soir' },
    glycolic:   { what: 'Exfolie en surface : peau plus lisse et plus lumineuse.', skin: 'peaux ternes ou au grain irrégulier', when: 'le soir, quelques fois par semaine' },
    lactic:     { what: 'Exfolie en douceur et hydrate.', skin: 'peaux ternes ou sèches', when: 'le soir, quelques fois par semaine' },
    mandelic:   { what: 'Exfoliant doux qui aide à unifier le teint.', skin: 'peaux sensibles ou ternes', when: 'le soir, quelques fois par semaine' },
    salicylic:  { what: 'Nettoie l’intérieur des pores : agit sur boutons et points noirs.', skin: 'peaux grasses ou à imperfections', when: 'le soir, quelques fois par semaine' },
    pha:        { what: 'Exfoliant très doux et hydratant.', skin: 'peaux sensibles', when: 'le soir' },
    azelaic:    { what: 'Calme les rougeurs et atténue taches et boutons.', skin: 'peaux sensibles, à rougeurs ou à imperfections', when: 'matin et soir' },
    ferulic:    { what: 'Antioxydant qui renforce l’effet de la vitamine C.', skin: 'peaux ternes ou exposées à la pollution', when: 'le matin' },
    vite:       { what: 'Antioxydant qui protège la peau et la nourrit.', skin: 'peaux sèches ou matures', when: 'matin et soir' },
    glutathione:{ what: 'Antioxydant qui aide à unifier le teint.', skin: 'teint terne', when: 'matin et soir' },
    peptide:    { what: 'Aident la peau à paraître plus ferme et plus lisse.', skin: 'peaux matures ou qui se relâchent', when: 'matin et soir' },
    pdrn:       { what: 'Aide la peau à se réparer et l’apaise.', skin: 'peaux fatiguées ou sensibilisées', when: 'le soir' },
    collagen:   { what: 'Hydrate et donne un effet repulpant en surface.', skin: 'peaux sèches ou qui manquent de fermeté', when: 'matin et soir' },
    adenosine:  { what: 'Aide à lisser les ridules.', skin: 'peaux matures', when: 'matin et soir' },
    panthenol:  { what: 'Apaise et aide la peau à se réparer.', skin: 'peaux sensibles, sèches ou irritées', when: 'matin et soir' },
    allantoin:  { what: 'Apaise et adoucit.', skin: 'peaux sensibles ou irritées', when: 'matin et soir' },
    bisabolol:  { what: 'Apaisant d’origine végétale.', skin: 'peaux sensibles', when: 'matin et soir' },
    centella:   { what: 'Apaise les rougeurs et aide la peau à se réparer.', skin: 'peaux sensibles, à rougeurs ou à imperfections', when: 'matin et soir' },
    ceramide:   { what: 'Renforcent la barrière de la peau : elle perd moins d’eau et se protège mieux.', skin: 'peaux sèches ou sensibles', when: 'matin et soir' },
    phytosphingosine: { what: 'Renforce la barrière de la peau et la calme.', skin: 'peaux sensibles ou à imperfections', when: 'matin et soir' },
    cholesterol:{ what: 'Aide la barrière de la peau à retenir l’eau.', skin: 'peaux sèches', when: 'matin et soir' },
    snail:      { what: 'Hydrate et apaise.', skin: 'peaux déshydratées ou sensibilisées', when: 'matin et soir' },
    urea:       { what: 'Hydrate en profondeur et adoucit.', skin: 'peaux très sèches', when: 'matin et soir' },
    caffeine:   { what: 'Aide à dégonfler et à réveiller les traits fatigués.', skin: 'peaux fatiguées, contour des yeux', when: 'matin et soir' },
    resveratrol:{ what: 'Antioxydant qui protège la peau.', skin: 'peaux ternes ou matures', when: 'matin et soir' },
    q10:        { what: 'Antioxydant qui aide à protéger et à lisser.', skin: 'peaux matures', when: 'matin et soir' },
    zincpca:    { what: 'Aide à réguler l’excès de sébum.', skin: 'peaux grasses ou mixtes', when: 'matin et soir' },
    licorice:   { what: 'Apaise et aide à unifier le teint.', skin: 'peaux sensibles ou avec taches', when: 'matin et soir' },
    bifida:     { what: 'Aide la peau à se réparer pendant la nuit et à mieux résister aux agressions.', skin: 'peaux fatiguées, ternes ou matures', when: 'matin et soir, surtout le soir' },
    baobab:     { what: 'Extrait de plante qui nourrit et protège.', skin: 'peaux sèches ou fatiguées', when: 'matin et soir' },
    squalane:   { what: 'Huile légère qui nourrit sans graisser et adoucit.', skin: 'toutes les peaux, surtout sèches', when: 'matin et soir' },
    squalene:   { what: 'Huile légère présente naturellement dans la peau : elle nourrit et assouplit.', skin: 'peaux sèches ou matures', when: 'matin et soir' },
    padina:     { what: 'Algue qui aide à lisser et à hydrater.', skin: 'peaux sèches ou fatiguées', when: 'matin et soir' },
    avocado:    { what: 'Nourrissent et assouplissent la peau.', skin: 'peaux sèches', when: 'matin et soir' }
  };
  // Mots (FR/EN, sans accent) qui font reconnaître un actif dans un texte libre (nom du produit, actifs « connus » de la marque)
  const ACT_KW = {
    ha: /hyaluron/, niacinamide: /niacinamide|nicotinamide|vitamine b3/, vitc: /vitamine c|ascorb/, retinoid: /retinol|retinal|retinoide|retinyl/, bakuchiol: /bakuchiol/,
    peptide: /peptid|matrixyl|argireline/, ceramide: /ceramid/, caffeine: /cafeine|caffeine/, panthenol: /panthenol|vitamine b5/, centella: /centella|cica\b|madecass/,
    salicylic: /salicyl/, glycolic: /glycolique|glycolic/, lactic: /lactique|lactic/, mandelic: /mandeli/, txa: /tranexam/, arbutin: /arbutin/, azelaic: /azela/,
    vite: /vitamine e|tocopher/, urea: /\buree\b|\burea\b/, squalane: /squalane|squalene/, collagen: /collagen/, snail: /escargot|snail|mucin/, bifida: /bifida/,
    adenosine: /adenosine/, allantoin: /allantoin/, zincpca: /zinc/, q10: /q10|ubiquinone/, resveratrol: /resveratrol/, kojic: /kojique|kojic/, glutathione: /glutathion/
  };
  // Ingrédients annoncés par la marque, sans liste INCI complète (fiche `knownInfo`) : explication courte, jamais plus que ce que la marque dit
  const EXTRA_INFO = [
    [/padina/, 'Padina pavonica (algue)', 'Algue qui aide à lisser et à hydrater.'],
    [/avocat|avocado/, "Insaponifiables d'avocat", 'Nourrissent et assouplissent la peau.'],
    [/prune|plum|camelina|caméline|cameline/, 'Huiles de prune et de caméline', 'Huiles végétales qui nourrissent la peau.'],
    [/rose noire|black rose/, 'Rose noire', 'Extrait de rose, utilisé pour apaiser et parfumer.'],
    [/huiles? essentielles?|essential oil/, 'Huiles essentielles', 'Parfument et soignent ; peuvent être irritantes pour les peaux sensibles.']
  ];
  // Actif → mot du catalogue (ingredientTags) : permet aux règles existantes (besoins, âge) de fonctionner avec une composition lue
  const ID2TAG = { ha: 'hyaluronique', niacinamide: 'niacinamide', vitc: 'vitaminec', retinoid: 'retinol', peptide: 'peptides', ceramide: 'ceramides', caffeine: 'cafeine',
    panthenol: 'panthenol', allantoin: 'allantoin', centella: 'centella', salicylic: 'salicylique', glycolic: 'glycolique', lactic: 'aha', mandelic: 'aha',
    bakuchiol: 'bakuchiol', txa: 'tranexamicacid', arbutin: 'alphaarbutin', adenosine: 'adenosine', collagen: 'collagene', snail: 'snail', vite: 'tocopherol',
    urea: 'uree', pdrn: 'sodiumdna', squalane: 'squalane', zincpca: 'zinc' };
  // Anciennes fiches du catalogue (sans liste INCI) : leurs mots-clés → actifs
  const TAG2ID = { hyaluronique: 'ha', sodiumhyaluronate: 'ha', hyaluronicacid: 'ha', 'acide-hyaluronique': 'ha', hydrolyzedhyaluronicacid: 'ha', niacinamide: 'niacinamide',
    vitaminec: 'vitc', ascorbicacid: 'vitc', '3oethylascorbicacid': 'vitc', retinol: 'retinoid', retinal: 'retinoid', peptides: 'peptide', ceramides: 'ceramide', ceramidenp: 'ceramide',
    cafeine: 'caffeine', panthenol: 'panthenol', allantoin: 'allantoin', centella: 'centella', centellaasiaticaextract: 'centella', madecassoside: 'centella', asiaticoside: 'centella',
    salicylique: 'salicylic', bha: 'salicylic', glycolique: 'glycolic', aha: 'glycolic', bakuchiol: 'bakuchiol', tranexamicacid: 'txa', tranexamique: 'txa', alphaarbutin: 'arbutin',
    adenosine: 'adenosine', collagene: 'collagen', hydrolyzedcollagen: 'collagen', snail: 'snail', tocopherol: 'vite', vitaminee: 'vite', uree: 'urea', sodiumdna: 'pdrn',
    squalane: 'squalane', zinc: 'zincpca' };
  // « Actifs phares » des 35 ans et plus (à confirmer par Candice) : les 6 actifs de référence contre les signes de l'âge
  const FLAGSHIP_35 = [['retinoid', 'Rétinoïdes'], ['vitc', 'Vitamine C'], ['niacinamide', 'Niacinamide'], ['ha', 'Acide hyaluronique'], ['peptide', 'Peptides'], ['ceramide', 'Céramides']];

  function _answers() { return (AppState.questionnaire && AppState.questionnaire.answers) || {}; }

  // Profil nécessaire ? (routine générée OU questionnaire renseigné)
  function hasProfile() {
    if (AppState.routine && AppState.routine.ruleApplied) return true;
    const a = _answers();
    return !!(a.skinType || (Array.isArray(a.complexes) && a.complexes.length) || (Array.isArray(a.concerns) && a.concerns.length));
  }

  // ─── Cycle de vie ─────────────────────────────────────────────
  function initScreen() {
    S = { view: hasProfile() ? 'intro' : 'gate', busy: false, product: null, facts: null, verdict: null };
    render();
  }

  function render() {
    const c = document.getElementById('scanProductContent');
    if (!c) return;
    let html = '';
    switch (S.view) {
      case 'gate':        html = _vGate(); break;
      case 'identifying': html = _vLoading(); break;
      case 'confirm':     html = _vConfirm(); break;
      case 'result':      html = _vResult(); break;
      default:            html = _vIntro();
    }
    c.innerHTML = html;
  }

  // ─── Vues ─────────────────────────────────────────────────────
  function _vGate() {
    return `
      <div class="scan-wrap">
        <div class="scan-hero">
          <span class="scan-hero-emoji">📷</span>
          <h1 class="scan-title">Scanner un produit</h1>
        </div>
        <div class="scan-gate">
          <p class="scan-gate-txt">Pour savoir si ce produit est <strong>vraiment fait pour ta peau</strong>, Glow Up doit d'abord connaître ta peau.</p>
          <button class="btn btn-dark scan-cta" onclick="ScanProduct.goCreateRoutine()">Créer ma routine skincare</button>
          <p class="scan-gate-sub">C'est rapide, et ensuite tu pourras scanner autant de produits que tu veux ✦</p>
        </div>
      </div>`;
  }

  function _vIntro() {
    return `
      <div class="scan-wrap">
        <div class="scan-hero">
          <span class="scan-hero-emoji">📷</span>
          <h1 class="scan-title">Scanner un produit</h1>
          <p class="scan-sub">Tu désires un produit, mais est-il vraiment fait pour toi ? Prends-le en photo, Glow Up te dit s'il est adapté à <strong>ta</strong> peau.</p>
        </div>
        <div class="scan-actions">
          <button class="btn btn-dark scan-cta" onclick="ScanProduct.scan()">📸 Prendre une photo</button>
          <label class="btn btn-outline scan-cta" style="cursor:pointer;text-align:center;">📂 Choisir dans la galerie
            <input type="file" accept="image/*" style="display:none" onchange="ScanProduct.onFile(this)">
          </label>
        </div>
        <p class="scan-tip">Astuce : photographie le <strong>packaging</strong> ou l'étiquette bien lisible (ou une capture d'écran du produit).</p>
        <button type="button" class="scan-byname" onclick="ScanProduct.byName()">✍️ Pas de photo ? Cherche le produit par son nom</button>
      </div>`;
  }

  function _vLoading() {
    return `
      <div class="scan-wrap scan-wrap--center">
        <div class="scan-spin"></div>
        <p class="scan-loading-txt">${S.searching ? '🔍 Glow Up cherche la composition du produit et la compare à ta peau…<br><small>Cela peut prendre quelques secondes.</small>' : '🔍 Glow Up identifie le produit et le compare à ta peau…'}</p>
      </div>`;
  }

  // Types proposés à la cliente (elle a toujours le dernier mot sur le type)
  const TYPE_CHOICES = [
    ['cleanser', 'Nettoyant / eau micellaire / démaquillant'], ['toner', 'Lotion / tonique'], ['serum', 'Sérum / ampoule / essence'],
    ['moisturizer', 'Crème / soin hydratant'], ['eye', 'Contour des yeux'], ['spf', 'Protection solaire'], ['mask', 'Masque'],
    ['exfoliant', 'Exfoliant / gommage / peeling'], ['oil', 'Huile visage'], ['lipbalm', 'Baume à lèvres'], ['other', 'Autre / je ne sais pas']
  ];
  function _esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function _vConfirm() {
    const p = S.product || {};
    const cur = _normStep(p.category || 'other');
    const sure = S.catSure && cur !== 'other' && TYPE_CHOICES.some(t => t[0] === cur);
    const opts = TYPE_CHOICES.map(t => '<option value="' + t[0] + '"' + (sure && t[0] === cur ? ' selected' : '') + '>' + t[1] + '</option>').join('');
    return `
      <div class="scan-wrap">
        <div class="scan-hero">
          <span class="scan-hero-emoji">🔎</span>
          <h1 class="scan-title">${S.manual ? 'Quel produit veux-tu analyser ?' : 'Vérifions ensemble'}</h1>
          <p class="scan-sub">${S.manual
            ? (S.notRecognized ? "Je n'ai pas reconnu ce produit sur la photo. " : '') + 'Écris son <strong>nom</strong> (avec la marque si tu la connais) et choisis son <strong>type</strong> : je m\'occupe du reste.'
            : "Pour être sûre de ne pas me tromper, confirme le <strong>produit</strong> et son <strong>type</strong> avant l'analyse."}</p>
        </div>
        <div class="scan-block">
          <label class="scan-block-h" for="scanConfName">${S.manual ? 'Nom du produit' : 'Produit lu sur la photo'}</label>
          <input id="scanConfName" type="text" maxlength="120" placeholder="Ex : CeraVe Crème Hydratante" value="${_esc(ProductName.display(p.brand, p.name))}" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px;font-size:16px;box-sizing:border-box;">
          <label class="scan-block-h" for="scanConfType" style="display:block;margin-top:14px;">Quel type de produit est-ce ?</label>
          <select id="scanConfType" style="width:100%;padding:12px;border:1px solid #ccc;border-radius:10px;font-size:16px;box-sizing:border-box;">
            ${sure ? '' : '<option value="" selected disabled>— Choisis le type —</option>'}${opts}
          </select>
          <p class="scan-tip" style="margin-top:10px;">${sure ? "J'ai détecté ce type d'après le nom. Change-le si ce n'est pas le bon." : "Je ne suis pas certaine du type : choisis-le pour que l'analyse soit juste."}</p>
        </div>
        <div class="scan-result-ctas">
          <button class="btn btn-dark scan-cta" onclick="ScanProduct.confirmType()">✓ Confirmer et analyser</button>
          <button class="btn btn-outline scan-cta" onclick="ScanProduct.reset()">↩ Reprendre une photo</button>
        </div>
      </div>`;
  }

  const VERDICT = {
    green:   { cls: 'green',   ic: '✅', label: 'Fait pour toi' },
    orange:  { cls: 'orange',  ic: '⚠️', label: 'Pas idéal' },
    red:     { cls: 'red',     ic: '❌', label: 'Pas adapté' },
    unknown: { cls: 'unknown', ic: '🤔', label: 'Je ne peux pas encore te le dire' }
  };
  const _strip = t => String(t == null ? '' : t).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

  function _vResult() {
    const p = S.product || {};
    const r = S.result || {};
    const v = S.verdict;
    const badge = VERDICT[v] || VERDICT.red;
    const f = S.facts || {};
    const hasRoutine = !!(AppState.routine && AppState.routine.ruleApplied);
    // Ajout / remplacement possibles pour tout produit reconnu, même de composition inconnue : jamais quand le verdict est rouge (sécurité).
    // En petit budget, le soir n'est pas affiché : pas d'ajout d'étape qui resterait invisible.
    const canAdd = hasRoutine && v !== 'red' && (f.replaceOffer || !f.lowBudget || f.slotState === 'empty');
    const offer = v !== 'red' && f.replaceOffer && f.replaceKey;
    const reasons = (r.reasons || []).filter(x => !((f.duplicate || f.ownedDup) && /aucun conflit|aucun doublon|rien d.équivalent|pas de doublon/i.test(_strip(x)))).map(x => `<li>${x}</li>`).join('');
    // Doublon : UNE seule décision (computeFacts) → soit le bloc 🔁, soit « rien d'équivalent », jamais les deux
    const dup = f.duplicate || f.ownedDup || null;
    // 1 à 2 phrases d'explication (sans les phrases de doublon : elles ont leur ligne ; et, s'il y a un doublon,
    // sans « aucun conflit / rien d'équivalent avec ta routine » qui le contredirait)
    const NO_DUP = /aucun conflit|aucun doublon|rien d.équivalent|pas de doublon/i;
    const why = (r.reasons || []).map(_strip).filter(x => x && !/doublon|même rôle/i.test(x) && !(dup && NO_DUP.test(x))).slice(0, 2);
    // Alerte de l'IA : masquée quand elle ne fait que répéter le doublon (le bloc 🔁 le dit déjà) ; gardée si elle porte une alerte sécurité / un conflit
    const noteTxt = _strip(r.note);
    const note = (r.note && dup && /doublon|même rôle|remplacer/i.test(noteTxt) && !f.safety && !(f.conflicts || []).length) ? ''
      : (r.note && dup && NO_DUP.test(noteTxt) ? '' : r.note);
    const dupHtml = dup
      ? (dup.same
        ? `<div class="scan-dup scan-dup--yes">🔁 <span>Ce produit est <strong>déjà dans ta routine</strong>.</span></div>`
        : `<div class="scan-dup scan-dup--yes">🔁 <span>Tu as déjà <strong>« ${_esc(dup.label)} »</strong> dans ta routine, qui fait la même chose${dup.active ? ' <em>(même actif : ' + _esc(dup.active) + ')</em>' : ''}.</span></div>`)
      : `<div class="scan-dup scan-dup--no">✨ <span>Tu n'as rien d'équivalent dans ta routine.</span></div>`;
    const inList = (typeof Wishlist !== 'undefined') && Wishlist.has(p);
    const routineLabel = offer ? 'Remplacer « ' + _esc(f.replacesLabel || 'mon produit') + ' » dans ma routine'
      : 'Ajouter à ma routine' + (f.slotState === 'suggestion' && f.replacesLabel ? ' (à la place de « ' + _esc(f.replacesLabel) + ' »)' : (f.slotState === 'empty' ? ' (étape libre)' : ''));
    return `
      <div class="scan-wrap">
        <div class="scan-prod-head" style="display:flex;align-items:center;gap:12px;">
          ${S.photo ? `<img src="${S.photo}" alt="Photo de ton produit" style="width:64px;height:64px;object-fit:cover;border-radius:12px;flex:none;border:1px solid rgba(0,0,0,.1);">` : ''}
          <div class="scan-prod-id">
            <span class="scan-prod-brand">${_esc(p.brand || '')}</span>
            <span class="scan-prod-name">${_esc(ProductName.withoutBrand(p.brand, p.name) || 'Produit')}</span>
          </div>
        </div>

        <div class="scan-verdict scan-verdict--${badge.cls}">
          <span class="scan-verdict-ic">${badge.ic}</span>
          <h2 class="scan-verdict-title">${badge.label}</h2>
        </div>
        ${why.length ? `<p class="scan-why">${why.map(_esc).join(' ')}</p>` : ''}

        ${dupHtml}

        ${note ? `<div class="scan-note">⚠️ ${note}</div>` : ''}
        ${f.fragranceNote && f.fragranceNote !== r.note && f.fragranceLevel !== 'info' ? `<div class="scan-note scan-note--soft">🌸 ${_esc(f.fragranceNote)}</div>` : ''}

        <details class="scan-more">
          <summary>Voir le détail</summary>
          ${(f.missingNotes || []).map(m => `<div class="scan-note scan-note--soft">🎯 ${_esc(m)}</div>`).join('')}
          ${f.fragranceNote && f.fragranceNote !== r.note && f.fragranceLevel === 'info' ? `<div class="scan-note scan-note--soft">🌸 ${_esc(f.fragranceNote)}</div>` : ''}
  ${reasons ? `<div class="scan-block"><h3 class="scan-block-h">Pourquoi</h3><ul class="scan-reasons">${reasons}</ul></div>` : ''}

          ${(r.expected && (r.expected.purpose || r.expected.results || r.expected.forYou)) ? `
            <div class="scan-block scan-expected">
              <h3 class="scan-block-h">Résultats attendus</h3>
              ${r.expected.purpose ? `<p class="scan-line"><span class="scan-line-ic">🎯</span> <span><strong>À quoi il sert :</strong> ${r.expected.purpose}</span></p>` : ''}
              ${r.expected.results ? `<p class="scan-line"><span class="scan-line-ic">✨</span> <span><strong>Ce que tu peux en attendre :</strong> ${r.expected.results}${r.expected.timeline ? ` <em>(en général ${r.expected.timeline})</em>` : ''}</span></p>` : ''}
              ${r.expected.forYou ? `<p class="scan-line"><span class="scan-line-ic">👤</span> <span><strong>Pour toi :</strong> ${r.expected.forYou}</span></p>` : ''}
            </div>` : ''}

          ${_vActives(f)}

          ${(v !== 'red' && (r.timing || r.step)) ? `
            <div class="scan-block">
              <h3 class="scan-block-h">Comment l'utiliser</h3>
              ${r.timing ? `<p class="scan-line"><span class="scan-line-ic">⏰</span> ${r.timing}</p>` : ''}
              ${r.step   ? `<p class="scan-line"><span class="scan-line-ic">📍</span> ${r.step}</p>` : ''}
            </div>` : ''}

          ${_vFlagship(f)}
${f.level === 'estimated' || f.level === 'probable' ? `<p class="scan-estimate">${f.level === 'probable'
          ? 'Composition trouvée pour un produit très proche : si ta peau est sensible ou si tu es enceinte, vérifie la liste d’ingrédients sur l’emballage.'
          : 'Actifs estimés d’après les informations connues du produit : si ta peau est sensible ou si tu es enceinte, vérifie la liste d’ingrédients sur l’emballage.'}</p>` : ''}
        ${f.activesVerified && f.compoDate ? `<p class="scan-estimate">Composition relevée le ${_esc(_dateFr(f.compoDate))}.</p>` : ''}
        </details>

        <div class="scan-result-ctas scan-result-ctas--3">
          ${canAdd ? `<button class="btn btn-dark scan-cta" onclick="ScanProduct.addToRoutine()">✦ ${routineLabel}</button>`
            : (!hasRoutine && v !== 'red' ? `<button class="btn btn-dark scan-cta" onclick="ScanProduct.goCreateRoutine()">✦ Créer ma routine pour l'ajouter</button>` : '')}
          <button class="btn btn-outline scan-cta scan-wish${inList ? ' on' : ''}" onclick="${inList ? "showScreen('wishlist')" : 'ScanProduct.addWish()'}">${inList ? '❤️ Dans ma liste d\'envies' : '🤍 Ajouter à ma liste d\'envies'}</button>
          ${_dupeEligible(p) ? `<button class="btn btn-outline scan-cta" onclick="ScanProduct.findDupe()">🔍 Voir un dupe</button>${_quotaLine()}` : ''}
          <button class="scan-again" onclick="ScanProduct.reset()">📷 Scanner un autre produit</button>
        </div>
      </div>`;
  }

  const _dateFr = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(d || ''); };
  // Le dupe ne concerne que le soin (pas le maquillage, ni « autre / je ne sais pas »)
  function _dupeEligible(p) { const c = _normStep((p && p.category) || 'other'); return !!c && c !== 'other' && !/^(foundation|concealer|powder|blush|mascara|lipstick|eyeliner|eyeshadow|bronzer|highlighter|primer|eyebrow|lipgloss|lipliner)$/.test(c); }

  // Actifs clés : pour chacun, à quoi il sert, pour quelle peau, quand
  function _vActives(f) {
    const list = (f.actifsDetail || []).slice(0, 6);
    if (!list.length) return '';
    const items = list.map(x => {
      const info = x.id ? ACT_INFO[x.id] : null;
      const what = x.what || (info && info.what) || '';
      const meta = info ? `<span class="scan-act-meta">Pour : ${_esc(info.skin)} · Quand : ${_esc(info.when)}</span>` : '';
      return `<li><strong>${_esc(x.fr)}</strong>${what ? ' — ' + _esc(what) : ''}${meta}</li>`;
    }).join('');
    const h = f.level === 'verified' ? 'Actifs clés' : 'Actifs clés (estimés)';
    return `<div class="scan-block scan-actives"><h3 class="scan-block-h">${h}</h3><ul class="scan-act-list">${items}</ul></div>`;
  }
  // Après 35 ans : lesquels des 6 actifs phares ce produit contient-il ?
  function _vFlagship(f) {
    const g = f.flagship;
    if (!g) return '';
    const txt = g.have.length
      ? `Ce produit contient <strong>${g.have.length} des 6 actifs phares</strong> après 35 ans : ${g.have.map(_esc).join(', ')}.`
      : `Ce produit ne contient <strong>aucun des 6 actifs phares</strong> après 35 ans. Les 6 : ${g.all.map(_esc).join(', ')}.`;
    return `<div class="scan-block"><h3 class="scan-block-h">Après 35 ans</h3><p class="scan-line"><span class="scan-line-ic">⭐</span> <span>${txt}</span></p></div>`;
  }
  function _quotaLine() {
    const q = S.quota;
    if (!q || q.limit == null || q.remaining == null) return '';
    const n = q.remaining;
    return `<p class="scan-quota">${n > 0 ? `Il te reste <strong>${n}</strong> dupe${n > 1 ? 's' : ''} ce mois-ci` : 'Tu as utilisé tous tes dupes ce mois-ci'}</p>`;
  }
  async function _loadQuota() {
    try {
      const r = await _post('/api/inci', { mode: 'quota' }, 8000);
      if (r.ok && r.data && r.data.quota) { S.quota = r.data.quota; if (S.view === 'result') render(); }
    } catch (e) { /* le compteur est un confort */ }
  }
  // Petite vignette (96 px) de la photo prise : sert d'image dans « Ma liste d'envies » pour un produit hors catalogue
  function _thumb(dataUrl, size, quality) {
    size = size || 96; quality = quality || 0.6;
    return new Promise(resolve => {
      if (!dataUrl) return resolve(null);
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
            const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
            cv.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
            resolve(cv.toDataURL('image/jpeg', quality));
          } catch (e) { resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      } catch (e) { resolve(null); }
    });
  }
  async function addWish() {
    const p = S.product, f = S.facts;
    if (!p || !f || S.wishing) return;
    if (typeof Wishlist === 'undefined') return;
    S.wishing = true;
    try {
      const own = _ownEntry(p);
      const why = ((S.result && S.result.reasons) || []).map(_strip).filter(x => x && !/doublon|même rôle/i.test(x))[0] || '';
      const thumb = (own && own.imageUrl) ? null : await _thumb(S.photo);
      const res = await Wishlist.add({ brand: p.brand || '', name: p.name || '', category: p.category || 'other', catId: own ? own.id : null, imageUrl: own && own.imageUrl ? own.imageUrl : null, thumb,
        verdict: S.verdict || 'unknown', why: why.slice(0, 160), actifs: (f.actifsDetail || []).filter(x => x.id).slice(0, 8).map(x => ({ id: x.id, fr: x.fr, pos: x.pos || null })) });
      if (typeof showToast === 'function') {
        if (res.reason === 'full') showToast("Ta liste d'envies est pleine (" + Wishlist.MAX + " produits) : retires-en un pour en ajouter un autre.", 'info', 5000);
        else if (res.reason === 'dup') showToast("Ce produit est déjà dans ta liste d'envies ✦", 'info', 2800);
        else if (res.cloudFailed) showToast("Ajouté sur cet appareil, mais pas encore enregistré sur ton compte (" + (res.error || 'connexion') + "). Vérifie ta connexion.", 'error', 6500);
        else showToast("Ajouté à ta liste d'envies ♥", 'success', 2600);
      }
    } finally { S.wishing = false; render(); }
  }
  // Recherche par nom (sans photo)
  function byName() { S = { view: 'confirm', busy: false, product: { brand: '', name: '', category: 'other', confidence: 'manual' }, facts: null, verdict: null, photo: null, manual: true, catSure: false }; render(); }

  function findDupe() {
    const p = S.product; if (!p) return;
    try { if (window.Analytics && Analytics.event) Analytics.event('dupe_ouvrir', { depuis: 'scan' }); } catch (e) {}
    if (typeof DupeFinder !== 'undefined' && DupeFinder.startFromScan) DupeFinder.startFromScan(p);
    else if (typeof showScreen === 'function') showScreen('dupe-finder');
  }

  // ─── Navigation ───────────────────────────────────────────────
  function goCreateRoutine() {
    try { sessionStorage.setItem('glow_after_routine_scan', '1'); } catch (e) {}
    if (typeof startGlowUp === 'function') startGlowUp(); else showScreen('questionnaire');
  }
  function reset() { S = { view: 'intro', busy: false, product: null, facts: null, verdict: null, photo: null }; render(); }

  // ─── Capture photo (caméra native en app, input fichier sinon) ──
  async function _capturePhoto() {
    const C = window.Capacitor;
    const native = !!(C && (typeof C.isNativePlatform === 'function' ? C.isNativePlatform() : (C.platform && C.platform !== 'web')));
    if (native && typeof C.registerPlugin === 'function') {
      try {
        const Camera = C.registerPlugin('Camera');
        const photo = await Camera.getPhoto({
          quality: 80, allowEditing: false, resultType: 'dataUrl', source: 'PROMPT', saveToGallery: false,
          promptLabelHeader: 'Scanner un produit', promptLabelPicture: 'Prendre une photo',
          promptLabelPhoto: 'Choisir dans la galerie', promptLabelCancel: 'Annuler'
        });
        return photo && (photo.dataUrl || (photo.base64String ? 'data:image/jpeg;base64,' + photo.base64String : null));
      } catch (e) {
        const msg = (e && (e.message || e.errorMessage)) ? (e.message || e.errorMessage) : String(e);
        if (!/cancel|annul/i.test(msg)) { try { alert('Photo — erreur : ' + msg); } catch (_) {} }
        return null;
      }
    }
    // Web / navigateur : input fichier
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*';
      input.onchange = () => {
        const f = input.files && input.files[0];
        if (!f) return resolve(null);
        const rd = new FileReader();
        rd.onload = e => resolve(e.target.result);
        rd.onerror = () => resolve(null);
        rd.readAsDataURL(f);
      };
      input.click();
    });
  }

  // Réduit l'image avant envoi (perf + coût)
  function _compress(dataUrl, maxW = 1100) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        try { resolve(cv.toDataURL('image/jpeg', 0.82)); } catch (e) { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // Galerie via input fichier (geste utilisateur direct → fiable dans la WebView iOS)
  function onFile(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = e => scan(e.target.result);
    rd.onerror = () => { try { alert('Lecture de la photo impossible'); } catch (_) {} };
    rd.readAsDataURL(f);
  }

  // ─── Flux principal : scan ───────────────────────────────────
  async function scan(rawIn) {
    if (S.busy) return;
    if (!hasProfile()) { S.view = 'gate'; render(); return; }
    const raw = rawIn || await _capturePhoto();
    if (!raw) return;                       // annulé
    // La photo part vers l'IA : uniquement avec l'accord de l'utilisatrice
    if (typeof AIConsent !== 'undefined' && !(await AIConsent.ensure())) {
      if (typeof showToast === 'function') showToast("Sans ton accord, la photo n'est pas envoyée à notre IA.", 'info', 4500);
      return;
    }
    S.busy = true; S.view = 'identifying'; render();
    try {
      const photo = await _compress(raw);
      S.photo = photo;                         // gardée en mémoire seulement, pour l'afficher en petit dans la fiche
      // 1) Identifier le produit (brique existante)
      const idResp = await fetch(apiUrl('/api/identifyProduct'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photo })
      });
      const prod = await idResp.json().catch(() => null);
      if (!idResp.ok || !prod || (!prod.brand && !prod.name)) {
        // Produit non reconnu : pas d'impasse, on propose de le chercher par son nom
        S.busy = false; S.product = { brand: '', name: '', category: 'other', confidence: 'low' }; S.manual = true; S.notRecognized = true; S.catSure = false; S.view = 'confirm'; render();
        if (typeof showToast === 'function') showToast("Je n'ai pas reconnu ce produit : écris son nom et je l'analyse ✦", 'info', 4500);
        return;
      }
      // Le TYPE du produit ne doit jamais dépendre de la seule IA : catalogue, puis règles sur le NOM
      // (ex. « eau micellaire » = nettoyant, jamais une crème).
      prod.category = _fixCategory(prod);
      S.product = prod;
      // Le type est toujours CONFIRMÉ par l'utilisatrice avant l'analyse (aucune erreur silencieuse)
      S.catSure = prod.confidence !== 'low' && prod.category !== 'other';
      S.busy = false; S.view = 'confirm'; render();
    } catch (e) {
      console.warn('[ScanProduct] scan échoué:', e.message);
      S.busy = false; S.view = 'intro'; render();
      try { alert('Analyse impossible : ' + (e && e.message ? e.message : e)); } catch (_) {}
    }
  }

  // Étape 2 : après confirmation du type par l'utilisatrice
  async function confirmType() {
    if (S.busy || !S.product) return;
    const nameEl = document.getElementById('scanConfName'), typeEl = document.getElementById('scanConfType');
    const cat = typeEl && typeEl.value;
    if (!cat) { if (typeof showToast === 'function') showToast('Choisis d’abord le type de produit.', 'info', 3000); return; }
    const prod = S.product;
    const typed = nameEl ? nameEl.value.trim() : '';
    const orig = ProductName.display(prod.brand, prod.name);
    if (!typed && !orig) { if (typeof showToast === 'function') showToast('Écris d’abord le nom du produit.', 'info', 3000); return; }
    if (typed && typed !== orig) { prod.brand = ''; prod.name = typed.slice(0, 120); }   // nom corrigé par elle : on le prend tel quel
    prod.category = cat;                                                                  // le type choisi par elle fait foi
    prod.userConfirmedType = true;
    return _runAnalysis(prod);
  }

  // Depuis « Ma liste d'envies » : même analyse, sans photo ni confirmation (le produit est déjà connu)
  function analyzeProduct(prod, opts) {
    if (!prod) return;
    S = { view: 'identifying', busy: false, product: Object.assign({ keyActives: [] }, prod, { userConfirmedType: true }), facts: null, verdict: null, photo: null, fromWish: (opts && opts.fromWish) || null, wishThumb: (opts && opts.thumb) || null };
    return _runAnalysis(S.product);
  }

  async function _runAnalysis(prod) {
    S.busy = true; S.view = 'identifying'; S.searching = true; render();
    try {
      // 2) Trouver la composition (catalogue → recherche automatique → estimation), puis calculer les FAITS
      const compo = await _findCompo(prod);
      S.searching = false;
      S.compo = compo;
      const facts = computeFacts(prod, compo);
      S.facts = facts;
      S.verdict = facts.verdict;
      _loadQuota();

      // 3) Rédaction du verdict par l'IA (ne décide rien, met en mots)
      const a = _answers();
      const profile = {
        skinType: (AppState.face && AppState.face.skinAnalysis && AppState.face.skinAnalysis.skinType && AppState.face.skinAnalysis.skinType.type) || a.skinType || null,
        concerns: a.concerns || a.complexes || [],
        objective: a.objectives || null,
        age: (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null,
        pregnant: Array.isArray(a.labels) && a.labels.includes('grossesse')
      };
      // Rien de connu sur le produit : texte fixe (pas de verdict rédigé par l'IA), mais l'écran reste complet (moment, dupe…)
      if (facts.verdict === 'unknown') {
        S.result = _localText(prod, facts);
      } else {
        try {
          // L'IA ne reçoit que les actifs retenus par l'appli (liste lue, ou estimation signalée), pas sa propre mémoire
          const sendProd = Object.assign({}, prod, { keyActives: facts.keyActives });
          const vResp = await fetch(apiUrl('/api/identifyProduct'), {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'verdict', product: sendProd, verdict: facts.verdict, facts, profile })
          });
          S.result = await vResp.json().catch(() => null);
        } catch (e) { S.result = null; }
        if (!S.result || !S.result.title) S.result = _localText(prod, facts);
      }

      // analytics (funnel)
      try { if (window.Analytics && Analytics.event) Analytics.event('scan_product', { verdict: facts.verdict }); } catch (e) {}

      S.busy = false; S.view = 'result'; render();
    } catch (e) {
      console.warn('[ScanProduct] scan échoué:', e.message);
      S.busy = false; S.view = 'intro'; render();
      try { alert('Analyse impossible : ' + (e && e.message ? e.message : e)); } catch (_) {}
    }
  }

  // ─── Composition du produit scanné ────────────────────────────
  // Un produit identifié reçoit TOUJOURS une analyse (jamais de cul-de-sac « actifs non vérifiés »). Ordre :
  //   1. liste INCI de notre catalogue (nom reconnu malgré accents, casse, nom partiel ou autre nom : « ANR »)    → level 'verified'
  //   2. recherche automatique de la liste (nos fiches, mémoire des produits déjà cherchés, bases ouvertes, web) → 'verified' ou 'probable'
  //      (le serveur garde ce qu'il trouve : la fois suivante, le produit est déjà connu)
  //   3. dernier recours : actifs annoncés par la marque / lus sur l'emballage, estimés                         → 'estimated'
  //   4. rien du tout                                                                                              → 'none'
  async function _idToken() {
    try { const u = (typeof firebase !== 'undefined') && firebase.auth && firebase.auth().currentUser; return u ? await u.getIdToken() : null; }
    catch (e) { return null; }
  }
  async function _post(path, payload, timeoutMs) {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeoutMs || 30000);
    try {
      const idToken = await _idToken();
      if (!idToken) return { status: 401, ok: false, data: null };
      const resp = await fetch(apiUrl(path), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, payload, { idToken })), signal: controller.signal
      });
      const data = await resp.json().catch(() => null);
      return { status: resp.status, ok: resp.ok, data };
    } catch (e) { return { status: 0, ok: false, data: null }; }
    finally { clearTimeout(tid); }
  }

  function _ownEntry(prod) {
    try {
      if (typeof SameProduct !== 'undefined') return ((AppState.products && AppState.products.catalog) || []).find(p => SameProduct.same(prod, p)) || null;
    } catch (e) {}
    return null;
  }
  const _A = () => (typeof Actifs !== 'undefined' ? Actifs : null);
  // Actifs lus dans une liste INCI → [{ id, fr }]
  function _actifsFromList(list) {
    const A = _A(); if (!A || !Array.isArray(list) || !list.length) return [];
    try { return A.detect(list).map(x => ({ id: x.id, fr: x.fr, pos: x.pos })); } catch (e) { return []; }
  }
  // Actifs reconnus dans un texte libre (nom du produit, mots-clés du catalogue, actifs « connus » de la marque)
  function _actifsFromText(txt) {
    const h = _norm(txt); const out = [];
    Object.keys(ACT_KW).forEach(id => { if (ACT_KW[id].test(h)) out.push({ id, fr: (_A() && _A().ACTIFS.find(a => a.id === id) || {}).fr || id }); });
    return out;
  }
  function _extrasFromText(arr) {
    const out = [];
    (arr || []).forEach(t => { const h = _norm(t); const e = EXTRA_INFO.find(x => x[0].test(h)); if (e && !out.some(o => o.fr === e[1])) out.push({ id: null, fr: e[1], what: e[2] }); });
    return out;
  }
  function _compo(level, o) {
    const actifs = (o.actifs || []).slice();
    return Object.assign({ level, actifs, extras: [], fragrance: { parfum: false, allergens: [] }, essentialOils: false, moment: '', note: '', list: [] }, o, { actifs });
  }

  async function _findCompo(prod) {
    const own = _ownEntry(prod);
    // 1) liste INCI de notre catalogue
    if (own) {
      const list = (Array.isArray(own.inciNormalized) && own.inciNormalized.length >= 5 && (!own.inciVerificationStatus || own.inciVerificationStatus === 'verified')) ? own.inciNormalized : null;
      const tags = Array.isArray(own.ingredientTags) ? own.ingredientTags : [];
      if (list || tags.length) {
        let actifs = list ? _actifsFromList(list) : [];
        tags.forEach(t => { const id = TAG2ID[_norm(t).replace(/[^a-z0-9-]/g, '')]; if (id && !actifs.some(a => a.id === id)) actifs.push({ id, fr: (_A() && _A().ACTIFS.find(a => a.id === id) || {}).fr || id }); });
        const frag = (list && _A() && _A().fragranceOf) ? _A().fragranceOf(list) : { parfum: false, allergens: [] };
        const ki = own.knownInfo || null;   // moment d'usage donné par la marque (fiche)
        const moment = ki && ki.moment ? (ki.moment.charAt(0).toUpperCase() + ki.moment.slice(1) + (ki.dropsPerUse ? ' (' + ki.dropsPerUse + ')' : '')) : '';
        return _compo('verified', { actifs, tags, list: list || [], fragrance: frag, essentialOils: !!own.containsEssentialOils, moment, own, via: 'catalogue', date: own.inciLastVerifiedAt || '' });
      }
    }
    // 2) recherche automatique de la composition (compte nécessaire, comme pour les dupes)
    const r = await _post('/api/inci', { mode: 'scan', brand: prod.brand || '', name: prod.name || '' }, 20000);
    const d = r.ok && r.data;
    if (d && d.found && Array.isArray(d.inciList) && d.inciList.length >= 8) {
      const actifs = Array.isArray(d.actifs) ? d.actifs.map(a => ({ id: a.id, fr: a.fr, pos: a.pos })) : _actifsFromList(d.inciList);
      return _compo(d.confidence === 'high' ? 'verified' : 'probable', { actifs, list: d.inciList, fragrance: d.fragrance || { parfum: false, allergens: [] },
        own, via: 'recherche', date: d.retrievedAt || '' });
    }
    // Rien de sûr : on garde le produit de côté pour compléter la base (aucune donnée personnelle)
    if (r.ok || r.status === 0) _post('/api/inci', { mode: 'queue', brand: prod.brand || '', name: prod.name || '', category: prod.category || '', reason: 'scan' }, 8000);

    // 3) dernier recours : ce que la marque annonce (fiche du catalogue) ou ce qui est connu du produit (IA), jamais présenté comme vérifié
    const ki = own && own.knownInfo;
    if (ki) {
      const txt = (ki.actives || []).join(' ');
      const actifs = _actifsFromText(txt);
      const extras = _extrasFromText(ki.actives);
      const essential = (ki.actives || []).some(x => /huiles? essentielles?|essential oil/i.test(_norm(x)));
      return _compo('estimated', { actifs, extras, fragrance: { parfum: !!ki.fragrance, allergens: ki.allergens || [] }, essentialOils: essential,
        moment: ki.moment ? (ki.moment.charAt(0).toUpperCase() + ki.moment.slice(1) + (ki.dropsPerUse ? ' (' + ki.dropsPerUse + ')' : '')) : '', own, via: 'marque' });
    }
    const guess = _actifsFromText((prod.keyActives || []).join(' ') + ' ' + (prod.name || ''));
    if (guess.length) return _compo('estimated', { actifs: guess, own, via: 'ia' });
    return _compo('none', { own });
  }

  // ─── Type du produit : jamais « deviné » par l'IA seule ──────────
  function _fixCategory(prod) {
    // 1) produit connu du catalogue → sa catégorie fait foi
    try {
      if (typeof SameProduct !== 'undefined') {
        const own = ((AppState.products && AppState.products.catalog) || []).find(p => p.category && SameProduct.same(prod, p));
        if (own) return own.category;
      }
    } catch (e) {}
    // 2) sinon : déduit du NOM (règles déterministes)
    try {
      if (typeof CurrentRoutine !== 'undefined' && CurrentRoutine.inferCategory) return CurrentRoutine.inferCategory(prod.name || '', prod.category);
    } catch (e) {}
    return prod.category || 'other';
  }
  const KIND_FR = {
    cleanser: "nettoyant / démaquillant (produit de nettoyage : il nettoie la peau, ce n'est pas un soin qui reste sur le visage)",
    toner: 'tonique / lotion', serum: 'sérum', moisturizer: 'crème ou soin hydratant', spf: 'protection solaire',
    eye: 'soin contour des yeux', mask: 'masque', exfoliant: 'exfoliant', oil: 'huile', lipbalm: 'baume à lèvres', treatment: 'soin ciblé'
  };
  function _kindFr(prod) {
    if (/micellaire|micellar/i.test(prod.name || '')) return "eau micellaire (nettoyant démaquillant : elle nettoie la peau, ce n'est PAS une crème ni un soin qui reste sur le visage)";
    return KIND_FR[_normStep(prod.category || 'other')] || '';
  }

  // Repli texte local si l'IA échoue (toujours cohérent avec les faits)
  function _localText(product, facts) {
    if (facts.verdict === 'unknown') {
      // Aucune composition ni actif connu : on le dit simplement, et l'écran propose quand même le moment d'usage et la recherche de dupe
      const reasons = ["Je n'ai trouvé aucune information sur les actifs de ce produit pour le moment : je préfère ne rien affirmer."];
      if (facts.safety) reasons.unshift(facts.safety);
      return { title: 'Produit reconnu, composition introuvable', reasons: reasons.slice(0, 3), timing: facts.moment || '', step: facts.stepText || '', note: '' };
    }
    const title = facts.verdict === 'green'  ? 'Oui, ce produit peut te convenir'
                : facts.verdict === 'orange' ? 'Oui, mais avec quelques précautions'
                :                              "Non, ce produit n'est pas idéal pour toi";
    const reasons = [];
    if ((facts.addresses || []).length) reasons.push('Il répond à ' + facts.addresses.join(', ') + '.');
    if (facts.replaceOffer && facts.replacesLabel) reasons.push((facts.slotKind === 'actifs' ? 'Il fait doublon avec « ' : 'Il joue le même rôle que « ') + facts.replacesLabel + ' » : tu peux le remplacer dans ta routine.');
    (facts.conflicts || []).forEach(c => reasons.push(c));
    if (facts.safety)                   reasons.push(facts.safety);
    if (facts.basic) reasons.unshift("C'est un produit de base de la routine : il ne cible pas un besoin précis, il a un rôle (nettoyer, tonifier ou protéger).");
    if (!reasons.length && (facts.keyActives || []).length) reasons.push('Il apporte surtout : ' + facts.keyActives.slice(0, 3).join(', ') + '. Ce n’est pas un soin ciblé sur un besoin précis de ton profil.');
    if (!reasons.length)                reasons.push("Aucun besoin clair identifié dans ton profil pour ce produit.");
    return { title, reasons: reasons.slice(0, 3), timing: facts.moment || '', step: facts.stepText || '', note: facts.safety || (facts.conflicts || [])[0] || '' };
  }

  // ─── Calcul des FAITS (cœur fiable) ───────────────────────────
  // tags = actifs retenus comme FAITS (catalogue). Les « actifs connus » de l'IA (mémoire) n'en font pas partie.
  function _pseudo(prod, tags) {
    return {
      name: (prod.brand || '') + ' ' + (prod.name || ''),
      brand: prod.brand || '', category: prod.category || 'other',
      ingredientTags: (tags || []).map(s => String(s))
    };
  }

  function _actives(hay) {
    const h = _norm(hay); const out = {};
    Object.keys(ACT).forEach(k => out[k] = ACT[k].test(h));
    return out;
  }

  function _currentHay() {
    const r = AppState.routine || {};
    let hay = [...(r.matin || []), ...(r.soir || [])].map(s => (s.label || '') + ' ' + (s.note || '')).join(' ');
    (AppState.products && AppState.products.recommended || []).forEach(p => { hay += ' ' + (p.name || '') + ' ' + ((p.ingredientTags || []).join(' ')); });
    if (typeof CurrentRoutine !== 'undefined' && CurrentRoutine.list) {
      try { CurrentRoutine.list().forEach(e => { hay += ' ' + (e.name || '') + ' ' + (e.brand || ''); }); } catch (e) {}
    }
    return hay;
  }

  // Produits que l'utilisatrice UTILISE VRAIMENT (choisis par elle dans « Modifier ma routine » ou déjà possédés).
  // Les suggestions de Glow Up ne comptent pas : ce ne sont pas des produits qu'elle a.
  function _ownedInfo() {
    const out = { hay: '', products: [] };
    try {
      if (typeof RoutineRenderer === 'undefined' || !RoutineRenderer.resolveSection) return out;
      ['matin', 'soir'].forEach(sec => (RoutineRenderer.resolveSection(sec) || []).forEach(row => {
        if (row.removed) return;
        if (row.kept) out.hay += ' ' + (row.kept.name || '') + ' ' + (row.kept.brand || '');
        else if (row.overridden && row.product) {
          out.hay += ' ' + (row.product.name || '') + ' ' + (row.product.brand || '') + ' ' + ((row.product.ingredientTags || []).join(' '));
          out.products.push(row.product);
        }
      }));
    } catch (e) {}
    return out;
  }

  // Étape de la routine où le produit scanné irait : étape libre > suggestion de Glow Up > produit déjà choisi par elle.
  // state : 'empty' (étape libre) | 'suggestion' (suggestion Glow Up, remplaçable sans doublon) | 'mine' (son produit)
  // Doublon d'actif CONFIRMÉ par les listes d'ingrédients : un même actif parmi les 10 premiers ingrédients des deux produits.
  // Sans liste d'un côté, ou sans actif commun en tête de liste : pas de doublon (on ne l'affirme jamais sans preuve).
  function _sharedKeyActive(myActifs, otherProd) {
    try {
      const A = _A(); const list = otherProd && Array.isArray(otherProd.inciNormalized) && (!otherProd.inciVerificationStatus || otherProd.inciVerificationStatus === 'verified') ? otherProd.inciNormalized : null;
      if (!A || !list || list.length < 8) return null;
      // les actifs « de confort » (panthénol, vitamine E, adénosine, squalane…) ne comptent pas comme actif principal
      const comfort = new Set(A.ACTIFS.filter(x => x.maxPos).map(x => x.id));
      const theirs = new Map(A.detect(list).filter(x => x.pos <= 10 && !comfort.has(x.id)).map(x => [x.id, x]));
      const mine = (myActifs || []).filter(x => x.pos && x.pos <= 10 && !comfort.has(x.id) && theirs.has(x.id));
      return mine.length ? mine[0].fr : null;
    } catch (e) { return null; }
  }
  function _slotFor(prod, prodActives, preferSection, myActifs) {
    try {
      if (typeof RoutineRenderer === 'undefined' || !RoutineRenderer.resolveSection) return null;
      const cat = _normStep(prod.category || 'other');
      if (cat === 'other') return null;
      const SER = ['serum', 'treatment'];
      const SINGLE = ['cleanser', 'moisturizer', 'spf'];
      const actKeys = Object.keys(prodActives).filter(k => prodActives[k]);
      const low = _lowBudgetNow(), lowSoir = low ? RoutineRenderer.lowBudgetSoirStep() : null;
      const secs = low ? ['matin'].concat(lowSoir ? ['soir'] : []) : (preferSection === 'soir' ? ['soir', 'matin'] : ['matin', 'soir']);
      let best = null;
      for (const section of secs) {
        const rows = RoutineRenderer.resolveSection(section) || [];
        rows.forEach((row, i) => {
          if (low && section === 'soir' && row.step !== lowSoir) return;      // en petit budget seule l'étape rétinol du soir est affichée
          const t = _normStep(row.step.step);
          if (!(t === cat || (SER.includes(t) && SER.includes(cat)))) return;
          let state = 'suggestion', txt = '', label = '';
          if (row.removed) state = 'empty';
          else if (row.kept) { state = 'mine'; txt = (row.kept.name || '') + ' ' + (row.kept.brand || ''); label = ProductName.display(row.kept.brand, row.kept.name); }
          else if (row.product) {
            txt = (row.product.name || '') + ' ' + (row.product.brand || '') + ' ' + ((row.product.ingredientTags || []).join(' '));
            label = ProductName.display(row.product.brand, row.product.name);
            if (row.overridden) state = 'mine';
          }
          const have = txt ? _actives(txt) : {};
          const same = actKeys.some(k => have[k]);
          // Sérum / soin ciblé : « doublon » seulement si les listes d'ingrédients des DEUX produits confirment un même actif en tête de liste.
          // Sinon ce n'est pas un doublon : le produit s'ajoute, il ne remplace rien.
          let shared = null;
          if (!SINGLE.includes(cat) && state !== 'empty') {
            const slotProd = row.product || (row.kept && row.kept.id ? ((AppState.products && AppState.products.catalog) || []).find(c => c.id === row.kept.id) : null);
            shared = _sharedKeyActive(myActifs, slotProd);
            if (!shared) return;
          }
          const score = state === 'empty' ? 0 : (state === 'suggestion' ? (same ? 1 : 2) : (same ? 3 : 4));
          const rank = secs.indexOf(section) * 10 + score;      // la section préférée passe d'abord
          if (!best || rank < best.rank) best = { rank, key: row.key, label: label || row.step.label, state, section, pos: i + 1, same, shared, kind: SINGLE.includes(cat) ? 'role' : 'actifs' };
        });
        if (best && best.rank < 10) break;                       // trouvé dans la section préférée
      }
      return best;
    } catch (e) { return null; }
  }

  // Produits qu'elle POSSÈDE : « Ma routine actuelle » + ceux qu'elle a choisis elle-même (scan, « Modifier ma routine »). Pas les suggestions de Glow Up.
  function _ownedProducts() {
    const out = [], seen = new Set(), cat = (AppState.products && AppState.products.catalog) || [];
    const push = (brand, name, category, p) => {
      const label = ProductName.display(brand, name);
      if (!label.trim() || seen.has(label.toLowerCase())) return;
      seen.add(label.toLowerCase()); out.push({ label: label.trim(), brand: brand || '', name: name || '', category: category || (p && p.category) || 'other', product: p || null });
    };
    try { (CurrentRoutine.list() || []).forEach(e => push(e.brand, e.name, e.category, e.id ? cat.find(x => x.id === e.id) : null)); } catch (e) {}
    try {
      ['matin', 'soir'].forEach(sec => (RoutineRenderer.resolveSection(sec) || []).forEach(row => {
        if (row.overridden && row.product && !row.removed) push(row.product.brand, row.product.name, row.product.category, row.product.custom ? null : row.product);
      }));
    } catch (e) {}
    return out;
  }
  /**
   * « Tu as déjà … dans ta routine, qui fait la même chose » : même catégorie ET, pour les soins ciblés, un même actif clé confirmé par les listes d'ingrédients
   * (nettoyant / crème / SPF : même rôle). item : { brand, name, category, actifs:[{id,fr,pos}] } → null | { label, kind, active?, same? }
   */
  function duplicateWithOwned(item) {
    try {
      const cat = _normStep((item && item.category) || 'other');
      if (!item || cat === 'other') return null;
      const grp = c => (c === 'serum' || c === 'treatment' ? 'serum' : c);
      const SINGLE = ['cleanser', 'moisturizer', 'spf'];
      for (const o of _ownedProducts()) {
        if (typeof SameProduct !== 'undefined' && SameProduct.same({ brand: item.brand, name: item.name }, { brand: o.brand, name: o.name })) return { same: true, label: o.label };
        if (grp(_normStep(o.category)) !== grp(cat)) continue;
        if (SINGLE.includes(cat)) return { label: o.label, kind: 'role' };
        const shared = _sharedKeyActive(item.actifs, o.product);
        if (shared) return { label: o.label, kind: 'actifs', active: shared };
      }
    } catch (e) {}
    return null;
  }

  function computeFacts(prod, compoIn) {
    const a = _answers();
    // compo : composition trouvée par _findCompo (catalogue, recherche automatique ou, en dernier recours, estimation).
    // Sans elle (appel direct), on retombe sur la seule fiche du catalogue.
    const own = _ownEntry(prod);
    const compo = compoIn || (own && Array.isArray(own.ingredientTags) && own.ingredientTags.length
      ? _compo('verified', { actifs: own.ingredientTags.map(t => TAG2ID[_norm(t).replace(/[^a-z0-9-]/g, '')]).filter(Boolean).map(id => ({ id, fr: id })), tags: own.ingredientTags, own })
      : _compo('none', { own }));
    const activesVerified = compo.level === 'verified';
    const hasActives = compo.level !== 'none';
    // mots-clés du catalogue (règles besoins / âge) : fiche + actifs lus ou estimés
    const factTags = (compo.tags || []).slice();
    compo.actifs.forEach(x => { const t = ID2TAG[x.id]; if (t && !factTags.includes(t)) factTags.push(t); });
    const aiActives = (prod.keyActives || []).map(String);   // mémoire de l'IA : sert seulement à signaler une précaution
    const pseudo = _pseudo(prod, factTags);
    // actifs du produit pour les règles de conflit / placement : noms simples des actifs (jamais toute la liste INCI : « butylene glycol » ≠ acide glycolique)
    const prodActives = _actives(pseudo.name + ' ' + (compo.tags || []).join(' ') + ' ' + compo.actifs.map(x => x.fr).join(' '));
    const curActives  = _actives(_currentHay());
    const owned = _ownedInfo();
    const ownedActives = _actives(owned.hay);

    // 1) Besoins du profil couverts par le produit
    const userTags = a.concerns || a.complexes || [];
    let addresses = [];
    try {
      const keys = SkinConcern.concernsForTags(userTags);
      addresses = keys.filter(k => (SkinConcern.scoreProductForConcern(pseudo, k).score || 0) > 0)
                      .map(k => { const c = SkinConcern.concern(k); return c && c.label; })
                      .filter(Boolean);
    } catch (e) {}

    // 2) Sécurité (grossesse / âge)
    let restricted = false, safety = null;
    const pregnant = Array.isArray(a.labels) && a.labels.includes('grossesse');
    if (pregnant && (prodActives.retinol || prodActives.exfo)) {
      restricted = true;
      safety = "Grossesse : ce produit contient un actif déconseillé (rétinol ou acides). À éviter — demande l'avis de ton médecin.";
    } else if (typeof AgeGuard !== 'undefined' && AgeGuard.isRestricted) {
      try {
        const age = AgeGuard.age ? AgeGuard.age(a) : null;
        const rr = AgeGuard.isRestricted(pseudo, age);
        if (rr && rr.restricted) { restricted = true; safety = rr.reason || (AgeGuard.scanMessage && AgeGuard.scanMessage()); }
      } catch (e) {}
    }

    // 3) Ingrédient que l'utilisatrice veut éviter
    const avoid = Array.isArray(a.avoidIngredients) ? a.avoidIngredients : [];
    const AVOID = { parfum: /parfum|fragrance/, alcool: /alcool|alcohol denat/, silicones: /silicone|dimethicone/, parabens: /paraben/ };
    let avoidHit = null;
    const prodHay = _norm(pseudo.name + ' ' + factTags.join(' '));
    avoid.forEach(x => { if ((AVOID[x] && AVOID[x].test(prodHay)) || (x === 'parfum' && compo.fragrance && compo.fragrance.parfum)) avoidHit = x; });
    if (avoidHit && !safety) safety = "Ce produit contient " + avoidHit + ", que tu préfères éviter.";

    // 4) Conflits d'actifs avec la routine actuelle
    const conflicts = [];
    if (prodActives.retinol && curActives.exfo)    conflicts.push("Ta routine contient déjà des acides (AHA/BHA) : n'utilise pas rétinol + acides le même soir, alterne.");
    if (prodActives.exfo && curActives.retinol)    conflicts.push("Tu as déjà un rétinol le soir : alterne, n'ajoute pas d'acides le même soir.");

    // 5) Doublon : indiqué APRÈS le verdict, à part (le verdict ne dépend jamais de la routine enregistrée)
    let duplicateOf = null;

    // 6) Moment + position réelle dans la routine
    const place = _placeInRoutine(prod, prodActives);
    // Étape visée dans la routine (libre / suggestion Glow Up / produit déjà choisi par elle)
    const slot = _slotFor(prod, prodActives, place.section, compo.actifs);
    let slotState = null, slotKind = null, slotActive = '';
    if (slot) {
      const sl = slot.section === 'soir' ? 'du soir' : 'du matin';
      slotState = slot.state;
      place.replaceKey = slot.key; place.replacesLabel = slot.label; place.section = slot.section; place.pos = slot.pos;
      if (slot.state === 'empty') {
        place.replacesLabel = null;
        place.stepText = `L'étape ${slot.pos} de ta routine ${sl} est libre : il sera ajouté ici.`;
      } else {
        // « doublon » = même actif confirmé par les listes d'ingrédients ; « même rôle » = nettoyant / crème / SPF qui se remplacent
        const mine = slot.state === 'mine';
        const where = `étape ${slot.pos} de ta routine ${sl}${mine ? '' : ', proposé par Glow Up'}`;
        slotKind = slot.kind; slotActive = slot.shared || '';
        if (slot.kind === 'actifs') {
          duplicateOf = '« ' + slot.label + (mine ? ' » que tu utilises déjà' : ' », proposé dans ta routine');
          place.stepText = `Il fait doublon avec « ${slot.label} » (${where}) : les deux contiennent ${slot.shared} parmi leurs premiers ingrédients. Tu peux le remplacer, mais garde un seul des deux.`;
        } else {
          place.stepText = `Il joue le même rôle que « ${slot.label} » (${where}) : tu peux le remplacer, mais garde un seul des deux.`;
        }
      }
    } else if (place.replaceKey) { place.replaceKey = null; place.replacesLabel = null; }

    // 7) Verdict (déterministe)
    // Produit de BASE (nettoyant, tonique, SPF) : il ne « cible » pas un besoin, il a un rôle dans la routine.
    // On ne lui reproche donc pas de ne rien cibler ; on ne prétend pas non plus vérifier sa composition (inconnue).
    const baseCat  = _normStep(prod.category || 'other');
    const isBasic  = baseCat === 'cleanser' || baseCat === 'toner' || baseCat === 'spf';
    const sensitive = a.skinType === 'sensible' || (Array.isArray(a.complexes) && a.complexes.includes('rougeurs'))
                      || (typeof a.sensitivity === 'number' && a.sensitivity >= 6);
    if (isBasic && sensitive && !safety && !activesVerified) {
      safety = "Peau sensible : vérifie sur l'emballage qu'il est sans parfum ni alcool — Glow Up n'a pas pu vérifier sa composition.";
    }
    // Parfum / allergènes de parfum / huiles essentielles : signalés pour peau sensible et grossesse, sans dramatiser
    const fr = compo.fragrance || { parfum: false, allergens: [] };
    let fragranceNote = '', fragranceLevel = 'info';
    if (fr.parfum || compo.essentialOils) {
      const what = (compo.essentialOils ? 'des huiles essentielles' : 'du parfum') + (fr.allergens.length ? ' et des allergènes de parfum (' + fr.allergens.join(', ') + ')' : '');
      if (pregnant) fragranceLevel = 'pregnant';
      else if (sensitive) fragranceLevel = 'sensitive';
      if (pregnant) fragranceNote = 'Il contient ' + what + ' : par prudence pendant la grossesse, demande l’avis de ton médecin ou de ta sage-femme avant de l’utiliser.';
      else if (sensitive) fragranceNote = 'Il contient ' + what + ' : sur une peau sensible, fais d’abord un petit test sur le poignet ou derrière l’oreille.';
      else fragranceNote = 'Il contient ' + what + ' : sans souci pour la plupart des peaux, à éviter seulement si la tienne réagit facilement.';
    }
    // Objectif / besoin du profil dont l'actif de référence n'est PAS dans la liste d'ingrédients (dite seulement si la liste est vérifiée)
    // Ex. « Rides & ridules » → rétinoïde. Jamais pour un produit de base, jamais un rétinoïde pour une femme enceinte ou trop jeune.
    const missingNotes = [];
    if (activesVerified && !isBasic && Array.isArray(compo.list) && compo.list.length >= 8 && typeof SkinConcern !== 'undefined') {
      try {
        const ageForRef = (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null;
        const tags = a.concerns || a.complexes || [];
        const holder = { inciNormalized: compo.list.map(x => _norm(x)), ingredientTags: [], actives: [] };
        SkinConcern.concernsForTags(tags).forEach(k => {
          const prim = ((SkinConcern.RULES[k] || {}).primary || []);
          if (missingNotes.length >= 2 || !prim.length || prim[0] === 'spf') return;
          if (prim.some(p => SkinConcern.hasActive(holder, p))) return;                   // un actif de référence est présent : rien à signaler
          if (prim[0] === 'retinoid') {
            if (pregnant) return;
            if (typeof AgeGuard !== 'undefined' && AgeGuard.isRestricted) { const rr = AgeGuard.isRestricted({ name: 'rétinol', ingredientTags: ['retinol'] }, ageForRef); if (rr && rr.restricted) return; }
          }
          const c = SkinConcern.concern(k);
          missingNotes.push('Pour « ' + ((c && c.label) || k) + ' », l’actif de référence (' + (SkinConcern.ACTIVE_LABEL[prim[0]] || prim[0]) + ') n’est pas dans la liste d’ingrédients de ce produit.');
        });
      } catch (e) {}
    }
    // Précaution (jamais un fait) : l'IA a cité de mémoire un actif sensible alors que nous ne l'avons pas vérifié
    let aiCaution = null;
    if (!activesVerified && aiActives.length && !restricted) {
      const ai = _actives(aiActives.join(' '));
      if (pregnant && (ai.retinol || ai.exfo)) aiCaution = "Grossesse : ce produit pourrait contenir du rétinol ou des acides (information non vérifiée). Vérifie la liste d'ingrédients sur l'emballage et demande l'avis de ton médecin.";
      else if (typeof AgeGuard !== 'undefined' && AgeGuard.isRestricted) {
        try {
          const rr = AgeGuard.isRestricted(_pseudo(prod, aiActives), AgeGuard.age ? AgeGuard.age(a) : null);
          if (rr && rr.restricted) aiCaution = (AgeGuard.scanMessage && AgeGuard.scanMessage()) || "Ce produit pourrait ne pas être adapté à ton âge (information non vérifiée).";
        } catch (e) {}
      }
    }
    if (aiCaution && !safety) safety = aiCaution;

    // Verdict : UNIQUEMENT selon la personne (sécurité, préférences, besoins, sensibilité), jamais selon sa routine enregistrée
    // Actifs non vérifiés (produit hors catalogue, actifs seulement « connus » de l'IA) : pas de verdict tranché.
    // Composition lue (vérifiée / probable) ou estimée : verdict normal. Seul le cas « rien du tout » reste sans verdict tranché.
    const needsActives = !isBasic;
    let verdict;
    if (restricted || avoidHit)                                                   verdict = 'red';
    else if (!hasActives && needsActives)                                         verdict = 'unknown';
    else if (prodActives.retinol && (a.skinType === 'sensible'))                  verdict = 'orange';
    else if (pregnant && compo.essentialOils)                                     verdict = 'orange';
    else if (isBasic)                                                             verdict = sensitive ? 'orange' : 'green';
    else if (addresses.length)                                                    verdict = 'green';
    else                                                                          verdict = 'orange';

    // Doublon : UNE seule décision (oui/non) pour tout l'écran (bloc 🔁 / ✨, bouton, texte de l'IA).
    // D'abord un produit qu'elle possède (même produit, même rôle, même actif) ; sinon le produit de l'étape visée
    // dans sa routine, y compris une proposition de Glow Up (avant le 18/12/2026, celle-ci était ignorée par le bloc ✨ → contradiction).
    const owned1 = duplicateWithOwned({ brand: prod.brand, name: prod.name, category: prod.category, actifs: compo.actifs });
    let duplicate = owned1 ? Object.assign({ mine: true }, owned1) : null;
    if (!duplicate && slot && slot.state !== 'empty' && slot.label) {
      duplicate = { label: slot.label, kind: slot.kind, mine: slot.state === 'mine' };
      if (slot.kind === 'actifs' && slot.shared) duplicate.active = slot.shared;
    }
    if (duplicate && !duplicateOf) duplicateOf = '« ' + duplicate.label + (duplicate.mine ? ' » que tu utilises déjà' : ' », proposé dans ta routine');

    // Après 35 ans : le produit contient-il l'un des 6 actifs phares ?
    const ageNow = (typeof AgeGuard !== 'undefined' && AgeGuard.age) ? AgeGuard.age(a) : null;
    let flagship = null;
    if (ageNow != null && ageNow >= 35) {
      const have = FLAGSHIP_35.filter(f => compo.actifs.some(x => x.id === f[0])).map(f => f[1]);
      flagship = { have, all: FLAGSHIP_35.map(f => f[1]) };
    }
    return { verdict, addresses, duplicateOf, conflicts, safety, moment: compo.moment || place.moment, stepText: place.stepText, section: place.section, pos: place.pos,
             basic: isBasic, kindFr: _kindFr(prod), replaceKey: place.replaceKey || null, replacesLabel: place.replacesLabel || null, slotKind, slotActive,
             missingNotes, activesVerified, fragranceLevel, level: compo.level, compoDate: compo.date || '', compoVia: compo.via || '',
             keyActives: compo.actifs.map(x => x.fr).concat((compo.extras || []).map(x => x.fr)),
             actifsDetail: compo.actifs.concat(compo.extras || []), fragranceNote, flagship,
             // pas de proposition « remplacer » tant que le verdict n'est pas établi
             replaceOffer: !!(place.replaceKey && verdict !== 'red' && (slotState === 'mine' || slotState === 'suggestion')), slotState,
             lowBudget: _lowBudgetNow(),
             duplicate, ownedDup: duplicate };
  }

  const _STEP_ORDER = ['cleanser', 'toner', 'exfoliant', 'serum', 'treatment', 'eye', 'moisturizer', 'oil', 'spf'];
  function _normStep(c) { const M = { sunscreen: 'spf', eye_cream: 'eye', mist: 'toner', nightmask: 'treatment' }; return M[c] || c; }

  function _placeInRoutine(prod, prodActives) {
    const r = AppState.routine || {};
    const cat = _normStep(prod.category || 'other');
    let moment = 'Matin et soir ☀️🌙', section = 'matin';
    if (cat === 'spf')                                       { moment = 'Matin ☀️'; section = 'matin'; }
    else if (prodActives.retinol || cat === 'exfoliant' || cat === 'treatment') { moment = 'Soir 🌙'; section = 'soir'; }
    else if (prodActives.vitc)                               { moment = 'Matin ☀️'; section = 'matin'; }
    // Baume ou huile démaquillante, double nettoyage (dont le duo Yepoda) : c'est un geste du SOIR, il remplace le nettoyant du soir
    if (cat === 'cleanser' && /baume d[ée]maquillant|cleansing balm|calm balm|huile d[ée]maquillante|cleansing oil|double nettoyage|double cleans/i.test(((prod.brand || '') + ' ' + (prod.name || '')))) { moment = 'Soir 🌙'; section = 'soir'; }

    const stepCat = prodActives.retinol ? 'treatment' : cat;
    const idxWanted = _STEP_ORDER.indexOf(stepCat);
    const steps = (r[section] || []);
    let pos = 1, after = null, before = null;
    steps.forEach(s => {
      const oi = _STEP_ORDER.indexOf(_normStep(s.step));
      if (oi >= 0 && idxWanted >= 0 && oi <= idxWanted) { pos++; after = s.label; }
      else if (oi > idxWanted && !before) { before = s.label; }
    });
    const sectionLabel = section === 'soir' ? 'du soir' : 'du matin';
    let stepText = `Dans ta routine ${sectionLabel}, utilise-le en étape ${pos}`;
    if (after)  stepText += `, après ${after}`;
    if (before) stepText += ` et avant ${before}`;
    stepText += '.';

    // Étape « unique » (nettoyant, crème, SPF) : le produit PREND LA PLACE de celui de l'étape, il ne s'ajoute pas
    if (['cleanser', 'moisturizer', 'spf'].includes(stepCat)) {
      const sorted = [...steps].sort((x, y) => x.order - y.order);
      const idx = sorted.findIndex(s => _normStep(s.step) === stepCat);
      if (idx >= 0) {
        const n = sorted.slice(0, idx).filter(s => s.step === sorted[idx].step).length;
        const replacesLabel = sorted[idx].label;
        return { moment, section, pos: idx + 1, replaceKey: section + '|' + sorted[idx].step + '|' + n, replacesLabel,
                 stepText: `Il remplacerait le produit de l'étape ${idx + 1} (« ${replacesLabel} ») de ta routine ${sectionLabel} : garde l'un ou l'autre, pas les deux.` };
      }
    }
    return { moment, stepText, section, pos };
  }

  // ─── Ajouter à ma routine (réutilise AppState.routine + RoutineSaver) ──
  function _lowBudgetNow() { try { return !!(typeof RoutineRenderer !== 'undefined' && RoutineRenderer.isLowBudget && RoutineRenderer.isLowBudget()); } catch (e) { return false; } }

  // Clé de l'étape (section | type | n° d'occurrence) : la même que celle de l'écran de routine et de « Modifier ma routine »
  function _stepKeyOf(section, stepObj) {
    const sorted = ((AppState.routine && AppState.routine[section]) || []).slice().sort((x, y) => x.order - y.order);
    let n = 0;
    for (const s of sorted) { if (s === stepObj) break; if (s.step === stepObj.step) n++; }
    return section + '|' + stepObj.step + '|' + n;
  }

  // « Remplacer dans ma routine » / « Ajouter à ma routine » : le produit scanné prend la place de l'ancien (même étape, même moment),
  // le choix est enregistré sur l'appareil ET sur le compte, et on confirme — ou on dit clairement que l'enregistrement a échoué.
  // L'ancien produit n'est jamais supprimé du catalogue : seule son affichage dans CETTE routine change.
  async function addToRoutine() {
    const p = S.product, f = S.facts;
    if (!p || !f || S.saving) return;
    if (typeof RoutineEdit === 'undefined' || !RoutineEdit.setChoice) {
      console.error('[ScanProduct] RoutineEdit indisponible : remplacement impossible');
      if (typeof showToast === 'function') showToast("Impossible de modifier ta routine pour l'instant. Réessaie dans un instant.", 'error', 4500);
      return;
    }
    S.saving = true;
    try {
      // Produit du catalogue (actif) → on garde son identifiant ; sinon (inconnu) → une entrée « produit perso » avec marque + nom
      let own = null;
      try { if (typeof SameProduct !== 'undefined') own = ((AppState.products && AppState.products.catalog) || []).find(c => c.category && c.active !== false && SameProduct.same(p, c)) || null; } catch (e) {}
      // Image de la routine : la photo officielle si on l'a ; sinon la petite vignette de SA photo (même de qualité moyenne), pour ne jamais afficher une case vide
      const needThumb = !(own && own.imageUrl && String(own.imageUrl).trim());
      const thumb = needThumb ? (S.wishThumb || await _thumb(S.photo, 256, 0.72)) : null;
      const entry = own ? { id: own.id, thumb } : { custom: { brand: p.brand || '', name: p.name || '', category: p.category || 'other' }, thumb };
      const sec = f.section || 'matin';
      let key = f.replaceKey, replaced = !!(f.replaceKey && f.slotState !== 'empty');
      if (!key) {
        // Pas d'étape à remplacer : on ajoute une étape, et on y rattache le produit (sinon la routine n'afficherait pas le produit scanné)
        const r = AppState.routine || (AppState.routine = { matin: [], soir: [] });
        if (!Array.isArray(r[sec])) r[sec] = [];
        const label = ProductName.display(p.brand, p.name || 'Produit scanné');
        const oldLabel = ((p.brand ? p.brand + ' ' : '') + (p.name || 'Produit scanné')).trim().toLowerCase();   // libellé d'avant le 18/12/2026 (marque parfois répétée)
        let stepObj = r[sec].find(x => x.scanned && [label.toLowerCase(), oldLabel].includes((x.label || '').toLowerCase()));
        if (!stepObj) {
          const insertAt = Math.max(0, Math.min(r[sec].length, (f.pos || r[sec].length + 1) - 1));
          stepObj = { order: insertAt + 1, step: _normStep(p.category || 'serum'), label, note: f.moment || 'Ajouté via le scan produit', scanned: true,
                      product: { brand: p.brand || '', name: p.name || '', category: p.category || 'other' } };
          r[sec].splice(insertAt, 0, stepObj);
          r[sec].forEach((x, i) => { x.order = i + 1; });
        }
        key = _stepKeyOf(sec, stepObj);
      }
      const res = await RoutineEdit.setChoice(key, entry);
      const where = sec === 'soir' ? 'du soir' : 'du matin';
      if (!res || res.local === false) {
        console.error('[ScanProduct] enregistrement local impossible', res);
        if (typeof showToast === 'function') showToast("Le changement n'a pas pu être enregistré sur cet appareil (stockage plein ou bloqué).", 'error', 6000);
      } else if (res.signedIn && res.cloud === false) {
        console.error('[ScanProduct] enregistrement sur le compte ÉCHOUÉ', res.error);
        if (typeof showToast === 'function') showToast("Ta routine est modifiée sur cet appareil, mais pas encore enregistrée sur ton compte (" + (res.error || 'connexion') + "). Vérifie ta connexion puis réessaie.", 'error', 7000);
      } else if (typeof showToast === 'function') {
        showToast(replaced ? 'Produit remplacé dans ta routine ' + where + ' ✦' : 'Produit ajouté à ta routine ' + where + ' ✦', 'success', 3200);
      }
      // Passé de la liste d'envies à la routine : il quitte la liste
      if (S.fromWish && typeof Wishlist !== 'undefined' && res && res.local !== false) {
        try { await Wishlist.remove(S.fromWish); if (typeof showToast === 'function') setTimeout(() => showToast("Il quitte ta liste d'envies : il est dans ta routine ✦", 'success', 3200), 400); } catch (e) {}
        S.fromWish = null;
      }
      if (AppState.routine && AppState.routine.ruleApplied) showScreen('results');
    } finally { S.saving = false; }
  }

  return { initScreen, scan, confirmType, analyzeProduct, duplicateWithOwned, addWish, byName, onFile, reset, goCreateRoutine, addToRoutine, computeFacts, hasProfile, findDupe, _findCompo, _ownEntry, _capturePhoto, _compress, _thumb };
})();

if (typeof window !== 'undefined') window.ScanProduct = ScanProduct;
