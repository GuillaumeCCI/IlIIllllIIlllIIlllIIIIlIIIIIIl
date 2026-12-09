/* MÉCANIQUES D’EXERCICE · quatre écrans paramétrés par le contenu (1-1-4, 1-2-1…).
 *
 * La plupart des 34 exercices du module partagent une mécanique :
 *   mountDeck     une carte à la fois, classée dans l'une des zones
 *                 (vrai / faux, signal verbal / non verbal…) ;
 *   mountMatch    une carte à la fois, reliée à une zone qui ne sert
 *                 qu'une fois (leviers, techniques de conclusion…) ;
 *   mountCompare  deux réponses à comparer, un choix, une justification ;
 *   mountForm     un ou plusieurs cas, chacun avec sa scène (réplique,
 *                 dialogue, image, e-mail) et ses champs à remplir.
 *
 * Le contenu (js/content-s1.js à s5.js) décrit l'exercice ; l'écran
 * (js/screens/*.js) se contente d'appeler la bonne mécanique. Tout l'état
 * reste dans le brouillon de l'exercice, donc sauvegardé et restauré.
 */
(function (root) {
  'use strict';

  const core = () => root.AtelierCore;
  const ex = () => root.AtelierExercise;
  const kit = () => root.AtelierKit;
  const esc = (...a) => kit().esc(...a);
  const icon = (...a) => kit().icon(...a);
  // Le bouton « Le contexte » des écrans qui ont une fenêtre d'introduction (content.welcome : { title, rows }).
  const introButton = content => (content.welcome ? kit().contextButton() : '');
  const LETTERS = 'abcdefghij';
  const intOr = (v, fallback = null) => (Number.isInteger(v) ? v : fallback);

  /* Le score des réponses ouvertes (moteur/js/reponses-ouvertes.js et
   * js/grilles.js) : `blocOf(key, champ)` donne le bloc de la grille qui lit
   * ce champ, ou -1 (pas de grille, ou champ non noté). */
  const ouvert = () => root.AtelierOuvert;
  const blocOf = (key, name) => {
    const grid = ouvert() && root.ATELIER_GRILLES && root.ATELIER_GRILLES[key];
    return grid && grid.blocs ? grid.blocs.findIndex(b => (b.champs || []).includes(name)) : -1;
  };
  const blocFields = (key, index) => root.ATELIER_GRILLES[key].blocs[index].champs;
  // `scope` : ce que le score évalue, quand l'exercice mêle choix et réponse rédigée.
  const scoreHead = (key, scope) => {
    const html = ouvert() ? ouvert().head(key) : '';
    return html && scope ? `<p class="open-scope">${esc(scope)}</p>${html}` : html;
  };

  /* ───────────────────────────── Scènes ───────────────────────────────── */

  // Espaces insécables avant « ? ! : ; » et dans les guillemets : un signe ne reste jamais seul en fin de ligne.
  const nb = html => String(html).replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');

  /* Tous les textes d'une scène (paroles, bulles, entretien, repères) : la
   * correction s'en sert pour repérer une réponse recopiée (indicateur.js). */
  function sceneTexts(blocks) {
    return [].concat(blocks || []).flatMap(b => {
      if (!b || typeof b !== 'object') return [];
      const out = [b.quote, b.say, b.info, b.intro].filter(t => typeof t === 'string');
      [].concat(b.said || []).forEach(t => out.push(t));
      [].concat(b.bubbles || [], b.dialogue || [], (b.script && b.script.lines) || [], b.facts || [], (b.sheet && b.sheet.fields) || []).forEach(x => x && x.text && out.push(x.text));
      if (b.email) [].concat(b.email.lines || []).forEach(t => out.push(t));
      return out;
    });
  }
  root.AtelierSceneTexts = sceneTexts;
  /* Pour un écran sur mesure : les paroles de la situation dans son contenu
   * (citations, répliques, questions d'un guide, réponses d'un client…), sans
   * les modèles, critères ni consignes. */
  const KEEP = new Set(['quote', 'text', 'lines', 'questions', 'from', 'answer', 'context', 'profile', 'signal', 'said']);
  const SKIP = new Set(['criteria', 'selfCheck', 'tasks', 'oral', 'models', 'model', 'modelValues', 'emerge', 'why', 'keyPoint', 'welcome', 'tour', 'briefing']);
  function sourceFrom(content) {
    const out = [];
    const walk = (value, keep) => {
      if (typeof value === 'string') { if (keep) out.push(value); return; }
      if (Array.isArray(value)) { value.forEach(v => walk(v, keep)); return; }
      if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => { if (!SKIP.has(k)) walk(v, keep || KEEP.has(k)); });
    };
    walk(content, false);
    return out;
  }
  root.AtelierSourceFrom = sourceFrom;

  /* Une scène est un bloc, ou une liste de blocs :
   *   { quote, speaker }              une réplique du client ;
   *   { dialogue: [{ who, label, text, mark }] }   un échange ;
   *   { image, alt, bubble, caption } une illustration (chemin du projet) ;
   *   { email: { to, subject, lines } }            un e-mail ;
   *   { info, symbol, strong }        une phrase de contexte (strong : début en gras) ;
   *   { facts: [{ symbol, text }], title }         une liste de repères ;
   *   { sheet: { kind, logo, name, tagline, help, fields: [{ label, text }] } }
   *                                   un document dessiné (fiche de poste…) :
   *                                   en-tête, phrase d'usage, rubriques ;
   *   { person: { portrait, name, role }, intro, said: [texte] }
   *                                   une personne, puis ses paroles numérotées. */
  const MEDIA = [];
  // La transcription reprend l'affichage des dialogues de scene().
  // Chaque réplique porte son rang (--i) : elles arrivent en cascade, chacune de son côté.
  const dialogueHtml = lines => { let i = 0; return scene({ dialogue: lines }).replace(/<li class="sc-line/g, () => `<li style="--i:${i++}" class="sc-line`); };
  // Ce que lit la voix : qui parle, puis ses mots, sans les indications entre crochets.
  const spoken = lines => lines.map(line => `${String(line.label || '').replace(/^L\d+ · /, '')}. ${line.text.replace(/\[[^\]]*\]/g, ' ')}`).join(' ');
  function mediaBlock(block) {
    const id = MEDIA.push(block) - 1;
    // Une illustration encore « en attente » au catalogue (pending) n'est pas demandée : le cadre la remplace.
    const waiting = ex() && ex().current && ex().current.pending;
    const art = block.image && !waiting
      ? `<img src="${esc(core().webAsset(block.image))}" alt="${esc(block.alt || '')}" decoding="async" onerror="this.parentNode.classList.add('is-missing')">`
      : '';
    return `<div class="sc-media">
      <figure class="sc-media-art ${block.image && !waiting ? '' : 'is-missing'}">${art}<figcaption class="sc-media-missing">${icon('users', { size: 34 })}<span>${esc(block.placeholder || 'Illustration à venir')}</span></figcaption>
        <button type="button" class="play-button" data-act="sc-listen" data-media="${id}" aria-label="${esc(block.listenLabel || 'Écouter')}">${icon('play', { size: 30 })}</button></figure>
      <div class="media-actions">
        <button type="button" class="button primary with-icon" data-act="sc-listen" data-media="${id}">${icon('play', { size: 18 })}<span>${esc(block.listenLabel || 'Écouter')}</span></button>
        <button type="button" class="button subtle" data-act="sc-transcript" data-media="${id}">${esc(block.transcriptLabel || 'Voir la transcription')}</button>
      </div>
      ${block.note ? `<p class="asset-note">${esc(block.note)}</p>` : ''}
    </div>`;
  }
  const mediaHandlers = {
    'sc-listen': el => { const b = MEDIA[Number(el.dataset.media)]; if (b && root.AtelierMedia) root.AtelierMedia.listen(b.src ? { src: b.src } : { transcript: spoken(b.transcript) }); },
    'sc-transcript': el => { const b = MEDIA[Number(el.dataset.media)]; if (b) core().openDialog(b.title || 'Transcription', `<div class="sc-transcript">${b.intro ? `<p class="k-muted">${esc(b.intro)}</p>` : ''}${dialogueHtml(b.transcript)}</div>`); }
  };

  /* Les bulles sur l'image s'écrivent petit à petit (effet machine à écrire),
   * l'une après l'autre, dans l'ordre où elles sont dites. Le texte entier
   * est déjà dans la page (invisible tant qu'il n'est pas « tapé ») : la bulle
   * garde sa taille et un lecteur d'écran lit tout. Un échange ne s'écrit
   * qu'une fois ; redessiné ensuite (un choix, un retour), il s'affiche entier. */
  // Retenu bulle par bulle : changer de réponse ne réécrit que la bulle
  // nouvelle ; celle qui ne change pas (le client) reste affichée telle quelle.
  const TYPED = new Set();
  const lineKey = (image, b) => `${image}|${b.who || ''}|${b.text}`;
  const noTyping = () => root.__noTypewriter || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function typeBubbles() {
    if (!root.document) return;
    // Une fenêtre (le contexte) ou la visite guidée cache l'écran : on attend.
    if (root.document.querySelector('dialog[open], .tour')) { root.setTimeout(typeBubbles, 300); return; }
    root.document.querySelectorAll('.sc-talk[data-tw]').forEach(list => {
      list.removeAttribute('data-tw');
      const lines = [...list.querySelectorAll('.sc-talk-line:not(.is-still)')].filter(line => !TYPED.has(line.dataset.twLine));
      if (!lines.length || noTyping()) { lines.forEach(line => TYPED.add(line.dataset.twLine)); list.classList.remove('is-typing'); return; }
      let at = 0;
      const next = () => {
        if (!list.isConnected) return;
        if (at >= lines.length) { list.classList.remove('is-typing'); return; }
        const line = lines[at++];
        // Retenue dès qu'elle commence : un clic pendant la frappe redessine
        // l'écran, et la bulle doit alors s'afficher entière.
        TYPED.add(line.dataset.twLine);
        const span = line.querySelector('.sc-talk-text');
        const full = span.textContent;
        line.classList.add('is-on');
        let n = 0;
        const tick = () => {
          if (!span.isConnected) return;
          n = Math.min(full.length, n + 2);
          span.innerHTML = `${esc(full.slice(0, n))}<span class="sc-tw-rest">${esc(full.slice(n))}</span>`;
          if (n < full.length) root.setTimeout(tick, 26);
          else { span.textContent = full; root.setTimeout(next, 300); }
        };
        tick();
      };
      next();
    });
  }

  /* L'ENTRETIEN À LIRE ({ script: { title, intro, lines, focus, until } }) :
   * le dialogue affiché tel quel, comme un texte de théâtre (qui parle, ce
   * qu'il dit), sans bulle ni fenêtre. `focus` : les rangs des répliques dont
   * il est question, surlignées ; `until` : au-delà de ce rang, les lignes sont
   * estompées (hors du passage étudié). La liste défile d'elle-même jusqu'à
   * la première réplique surlignée. Ce qui est entre crochets (gestes,
   * silences) est en italique. */
  function scriptBlock(s) {
    const focus = new Set(s.focus || []);
    const gesture = text => esc(text).replace(/\[([^\]]+)\]/g, '<em class="sc-script-act">$1</em>');
    // Tout de suite, puis une fois l'animation de changement d'étape finie.
    root.setTimeout(scrollScripts, 40);
    root.setTimeout(scrollScripts, 600);
    return `<section class="sc-script">${s.title ? `<p class="sc-script-title">${esc(s.title)}</p>` : ''}${s.intro ? `<p class="sc-script-intro">${esc(s.intro)}</p>` : ''}
      <ol class="sc-script-list" ${focus.size ? 'data-focus="1"' : ''}>${s.lines.map((line, i) => `<li class="sc-script-line ${line.who === 'seller' ? 'is-seller' : 'is-client'} ${focus.has(i) ? 'is-focus' : ''} ${s.until != null && i > s.until ? 'is-dim' : ''}">
        <span class="sc-script-who">${esc(line.label || '')}</span><p>${gesture(line.text)}</p></li>`).join('')}</ol></section>`;
  }
  /* Centre la première réplique surlignée dans la liste (sans faire défiler
   * la page). L'écran est redessiné à chaque étape : la nouvelle liste
   * reprend d'abord la position de l'ancienne, puis glisse en douceur
   * jusqu'à la nouvelle réplique (pas de saut). */
  let scriptTop = 0;
  function scrollScripts() {
    if (!root.document) return;
    root.document.querySelectorAll('.sc-script-list[data-focus]').forEach(list => {
      const first = list.querySelector('.is-focus');
      if (!first) return;
      if (!list.dataset.ready) {
        list.dataset.ready = '1';
        list.scrollTo({ top: scriptTop, behavior: 'instant' });
        list.addEventListener('scroll', () => { scriptTop = list.scrollTop; }, { passive: true });
      }
      // La liste est positionnée (CSS) : offsetTop se mesure depuis son haut.
      const top = Math.max(0, first.offsetTop - (list.clientHeight - first.offsetHeight) / 2);
      const still = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (Math.abs(list.scrollTop - top) > 2) list.scrollTo({ top, behavior: still ? 'instant' : 'smooth' });
    });
  }

  function scene(blocks) {
    const list = Array.isArray(blocks) ? blocks : blocks ? [blocks] : [];
    return list.map(block => {
      if (block.script) return scriptBlock(block.script);
      if (block.media) return mediaBlock(block.media);
      if (block.quote) {
        // La réplique seule du client : sa carte illustrée, un portrait par
        // exercice (toujours le même pour une page donnée).
        const speaker = block.speaker && !/^(le )?client$/i.test(block.speaker) ? block.speaker : 'Le client vous dit';
        return kit().clientCard(block.quote, block.portrait === false ? false : (block.portrait || null), speaker);
      }
      if (block.dialogue) {
        return `<ol class="sc-dialogue">${block.dialogue.map(line => {
          const seller = line.who === 'seller';
          const text = line.mark && line.text.includes(line.mark)
            ? `${esc(line.text.slice(0, line.text.indexOf(line.mark)))}<mark>${esc(line.mark)}</mark>${esc(line.text.slice(line.text.indexOf(line.mark) + line.mark.length))}`
            : esc(line.text);
          // (le texte de la réplique reçoit ses espaces insécables ci-dessous)
          return `<li class="sc-line ${seller ? 'is-seller' : ''}"><span class="sc-avatar ${seller ? 'is-seller' : ''} ${line.face ? 'has-face' : ''}">${line.face ? `<img class="sc-avatar-face" src="../assets/illustrations/visages/${esc(line.face)}.webp" alt="" decoding="async">` : icon(seller ? 'headset' : 'users', { size: 24 })}<small>${esc(line.label || (seller ? 'Commercial' : 'Client'))}</small></span><p>« ${nb(text)} »</p></li>`;
        }).join('')}</ol>`;
      }
      if (block.image && block.bubbles) {
        // Un échange court posé sur l'image : chaque réplique dans une bulle,
        // du côté de celui qui parle (side), l'une sous l'autre dans l'ordre
        // où elles sont dites. Sur un écran étroit, les bulles passent sous l'image.
        // Une bulle déjà écrite (même image, même personne, même texte)
        // reste en place, sans animation ; seules les nouvelles s'écrivent.
        const keys = block.bubbles.map(b => lineKey(block.image, b));
        const typing = keys.some(k => !TYPED.has(k)) && !noTyping();
        if (typing) root.setTimeout(typeBubbles, 60);
        return `<figure class="sc-picture has-bubbles"><img ${block.flip ? 'class="is-flipped" ' : ''}src="${esc(core().webAsset(block.image))}" alt="${esc(block.alt || '')}" decoding="sync">
          <ol class="sc-talk ${typing ? 'is-typing' : ''}" ${typing ? 'data-tw="1"' : ''}>${block.bubbles.map((b, j) => `<li class="sc-talk-line is-${b.side === 'right' ? 'right' : 'left'} ${b.who === 'seller' ? 'is-seller' : ''} ${typing && TYPED.has(keys[j]) ? 'is-on is-still' : ''}" data-tw-line="${esc(keys[j])}"><small>${esc(b.label || '')}</small><span class="sc-talk-text">«&nbsp;${nb(esc(b.text))}&nbsp;»</span></li>`).join('')}</ol></figure>`;
      }
      if (block.image && block.say) {
        // La réplique du client posée en bas de l'image, sur un dégradé
        // sombre (comme les scènes de 1-1-1) : on lit la scène et la phrase d'un seul regard.
        return `<figure class="sc-picture has-say"><img src="${esc(core().webAsset(block.image))}" alt="${esc(block.alt || '')}" decoding="sync" style="object-position:${esc(block.position || 'top')}">
          <figcaption class="sc-say">${block.sayLabel ? `<small>${esc(block.sayLabel)}</small>` : ''}<span class="sc-say-text"><span class="sc-say-mark" aria-hidden="true">“</span>${esc(block.say)}<span class="sc-say-mark" aria-hidden="true">”</span></span></figcaption></figure>`;
      }
      if (block.image) {
        return `<figure class="sc-picture ${block.wide ? 'is-wide' : ''}"><img src="${esc(core().webAsset(block.image))}" alt="${esc(block.alt || '')}" decoding="sync" style="object-position:${esc(block.position || 'center')}">
          ${block.bubble ? `<p class="sc-bubble">« ${esc(block.bubble)} »</p>` : ''}
          ${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`;
      }
      if (block.email) {
        const mail = block.email;
        return `<article class="sc-email">
          <header><span class="sc-email-symbol">${icon('mail', { size: 26 })}</span><div>${mail.to ? `<p><strong>À :</strong> ${esc(mail.to)}</p>` : ''}${mail.subject ? `<p><strong>Objet :</strong> ${esc(mail.subject)}</p>` : '<p class="k-label">E-mail de relance</p>'}</div></header>
          ${mail.lines.map(line => `<p>${esc(line)}</p>`).join('')}
        </article>`;
      }
      if (block.info) {
        return `<p class="sc-info">${icon(block.symbol || 'info', { size: 22 })}<span>${block.strong ? `<strong>${esc(block.strong)}</strong> ` : ''}${esc(block.info)}</span></p>`;
      }
      if (block.person) {
        // Une personne qui se présente (portrait, nom, rôle, une phrase de
        // contexte), puis ce qu'elle a dit, avec ses mots, numéroté.
        const p = block.person;
        return `<div class="sc-person">
          <div class="sc-person-head">${p.portrait ? `<img src="${esc(core().asset(core().portraitFor(p.portrait)))}" alt="" decoding="async">` : ''}<p><strong>${esc(p.name || '')}</strong>${p.role ? `<span>${esc(p.role)}</span>` : ''}</p></div>
          ${block.intro ? `<p class="sc-person-intro">${esc(block.intro)}</p>` : ''}
          ${block.said ? `<ol class="sc-said">${block.said.map((text, i) => `<li><span class="sc-said-n">${i + 1}</span><span>«&nbsp;${esc(text)}&nbsp;»</span></li>`).join('')}</ol>` : ''}
        </div>`;
      }
      if (block.sheet) {
        const s = block.sheet;
        return `<div class="sc-sheet">
          ${s.kind ? `<p class="sc-sheet-kind">${esc(s.kind)}</p>` : ''}
          <div class="sc-sheet-head">${s.logo ? `<span class="sc-sheet-logo" aria-hidden="true">${esc(s.logo)}</span>` : ''}<p><strong>${esc(s.name || '')}</strong>${s.tagline ? `<span>${esc(s.tagline)}</span>` : ''}</p></div>
          ${s.help ? `<p class="sc-sheet-help">${esc(s.help)}</p>` : ''}
          <dl class="sc-sheet-fields">${(s.fields || []).map(f => `<div class="sc-sheet-field ${f.wide ? 'is-wide' : ''}"><dt>${esc(f.label)}</dt><dd>${esc(f.text)}</dd></div>`).join('')}</dl>
        </div>`;
      }
      if (block.facts) {
        return `<div class="sc-facts">${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<ul>${block.facts.map(f =>
          `<li><span class="sc-fact-symbol">${icon(f.symbol || 'check', { size: 20 })}</span><span>${f.strong ? `<strong>${esc(f.strong)}</strong> ` : ''}${esc(f.text)}</span></li>`).join('')}</ul></div>`;
      }
      return '';
    }).join('');
  }

  /* La carte qui change glisse en place : depuis la droite pour la suivante,
   * depuis la gauche quand on revient en arrière. Rien au simple redessin. */
  function slideFrom() {
    let shown = null;
    return index => {
      const cls = shown !== null && shown !== index ? (index > shown ? 'is-next' : 'is-prev') : '';
      shown = index;
      return cls;
    };
  }

  /* ─────────────────────── Une carte, des zones ─────────────────────── */

  /* content : eyebrow, title, subtitle, context { situation, read, choose }
   * (fenêtre ouverte à l'arrivée sur l'exercice), legend (une ligne de rappel), question, cardLabel, letters (a, b, c…), symbol, quoted, zones
   * [{ id, label, sub, tone, symbol, letter }], cards [{ text, answer, why }]. */
  /* Un fond illustré différent pour la carte de chaque exercice ; content.banner
   * (numéro de carte-NN.webp, ou false) le choisit depuis le contenu. */
  const DECK_BANNERS = { 's1-1.1': 1, 's2-2.1': 2, 's3-3.1': 3, 's4-4.1': 4, 's5-1.1': 5, 's5-2.1': 6, 's5-3.1': 7, 's5-4.1': 8 };

  function mountDeck(key, content) {
    const banner = content.banner ?? DECK_BANNERS[key];
    const cards = content.cards;
    const zones = content.zones;
    const total = cards.length;
    const noun = content.cardLabel || 'Affirmation';
    const pick = () => (zones.some(z => z.id === ex().value('pick')) ? ex().value('pick') : '');
    const label = i => `${noun} ${content.letters ? `${LETTERS[i]} · ` : ''}${i + 1} / ${total}`;
    // Espaces insécables avant ? ! : ; et dans les guillemets : jamais un « » » ou un « ? » seul en début de ligne.
    const text = card => (content.quoted ? `« ${esc(card.text).replace(/ ([?!:;])/g, ' $1')} »` : esc(card.text));

    function confirm(zone) {
      kit().deckPlace(total, zone);
      ex().setValue('pick', '');
    }

    /* Le contexte, dans une fenêtre qui s'ouvre à l'arrivée sur
     * l'exercice, le fond flouté : la situation, ce qu'on va lire, et le
     * choix à faire. Une information par ligne. « Le contexte », en haut à
     * droite, la rouvre. */
    let contextSeen = false;
    function openContext() {
      core().openDialog('Le contexte', `${contextBox()}<p class="dk-context-go"><button type="button" class="button primary" data-act="dk-context-go">C’est parti</button></p>`);
      const dialog = document.querySelector('#info-dialog');
      if (!dialog) return;
      dialog.classList.add('is-context');
      dialog.addEventListener('close', () => dialog.classList.remove('is-context'), { once: true });
    }
    // Elle attend l'exercice lui-même : pas sur la page de consigne, et
    // seulement une fois le carton de titre de « Commencer » retiré.
    function onMount() {
      if (contextSeen || !content.context || ex().reviewing() || kit().deckCurrent(total) === null) return;
      if (!root.document.querySelector('#main .dk-board')) return;
      contextSeen = true;
      const wait = setInterval(() => {
        if (root.document.querySelector('.launch-veil')) return;
        clearInterval(wait);
        if (root.document.querySelector('#main .dk-board')) openContext();
      }, 200);
    }
    const contextBox = () => `<section class="dk-context" aria-label="Le contexte">
        <ul>${[
          ['target', 'La situation', content.context.situation],
          ['document', 'Vous allez lire', content.context.read],
          ['pointer', 'Votre choix', content.context.choose]
        ].map(([symbol, label, line]) => `<li><span class="dk-context-icon">${icon(symbol, { size: 20 })}</span><span><strong>${label}</strong>${esc(line)}</span></li>`).join('')}</ul>
      </section>`;

    const slide = slideFrom();
    function playScreen(index) {
      const history = ex().value('history');
      // L'avancement se lit sur la carte elle-même : sa bordure haute se
      // remplit à chaque réponse donnée.
      const answered = kit().deckPlaced(total).filter(zone => zone !== null).length;
      return `<div class="dk-board">
        <article class="dk-card ${banner ? 'has-banner' : ''} ${slide(index)}"${banner ? ` style="--card-bg: url(../assets/illustrations/cartes/carte-${String(banner).padStart(2, '0')}.webp)"` : ''} tabindex="0" aria-label="${esc(label(index))} : ${esc(cards[index].text)}">
          <span class="dk-progress" role="progressbar" aria-label="Réponses données" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${answered}"><span style="width:${Math.round(answered / total * 100)}%"></span></span>
          <p class="dk-pos">${esc(label(index))}</p>
          <div class="dk-body">${content.symbol ? `<span class="dk-symbol">${icon(content.symbol, { size: 34 })}</span>` : ''}<div class="dk-words"><p class="dk-text">${text(cards[index])}</p>${content.question && zones.length === 2 ? `<p class="dk-question is-inline">${esc(content.question)}</p>` : ''}</div></div>
        </article>
        ${content.question && zones.length !== 2 ? `<p class="dk-question">${esc(content.question)}</p>` : ''}
        <div class="dk-zones count-${zones.length}" role="radiogroup" aria-label="${esc(content.question || 'Votre réponse')}">${zones.map(z => `
          <button type="button" class="dk-zone tone-${esc(z.tone || 'neutral')} ${pick() === z.id ? 'is-chosen' : ''}" role="radio" aria-checked="${pick() === z.id}" data-drop="${esc(z.id)}" data-act="dk-pick" data-zone="${esc(z.id)}">
            <span class="dk-zone-mark">${zones.length === 2 && (z.tone === 'good' || z.tone === 'bad') ? icon(z.tone === 'good' ? 'check' : 'close', { size: 30 }) : z.letter ? esc(z.letter) : icon(z.symbol || 'check', { size: 26 })}</span>
            <span class="dk-zone-words"><strong>${esc(z.label)}</strong>${z.sub ? `<small>${esc(z.sub)}</small>` : ''}</span>
            ${zones.length === 2 ? `<span class="dk-zone-go">${icon('chevronRight', { size: 22 })}</span>` : ''}
          </button>`).join('')}</div>
        ${content.drag ? `<p class="dk-hint">${icon('pointer', { size: 18 })}<span>Choisissez une zone, puis validez.</span></p>` : ''}
      </div>
      ${kit().bar({
        left: kit().act('deck-undo', `${icon('undo', { size: 17 })}<span>Annuler</span>`, 'secondary', Array.isArray(history) && history.length ? '' : 'disabled'),
        right: kit().act('dk-confirm', `<span>${esc(content.confirmLabel || 'Valider et continuer')}</span>${icon('arrowRight', { size: 18 })}`, 'primary', pick() ? '' : 'disabled')
      })}`;
    }

    function screen() {
      const reviewing = ex().reviewing();
      const index = kit().deckCurrent(total);
      const placed = kit().deckPlaced(total);
      const right = cards.filter((card, i) => placed[i] === card.answer).length;
      const body = reviewing
        ? `${kit().result(right, total, content.resultLabel || 'bonnes réponses')}${kit().deckReview(cards, zones)}${kit().keyPoint(content.keyPoint)}${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`
        : index === null
          ? `<h2>Relisez vos réponses</h2><p class="k-muted">Cliquez sur une ligne pour la modifier, puis validez.</p>${kit().deckRecap(cards, zones, 'Valider mes réponses')}`
          : playScreen(index);
      return `<div class="k-page dk-page">
        ${kit().head({ eyebrow: content.eyebrow, title: content.title, subtitle: content.subtitle,
          aside: reviewing ? '' : index !== null
            ? (content.context ? kit().act('dk-context', `${icon('document', { size: 18 })}<span>Le contexte</span>`, 'secondary dk-context-open') : '')
            : `<p class="k-count"><strong>${placed.filter(Boolean).length} / ${total}</strong> réponses</p>` })}
        ${content.legend && !reviewing ? `<p class="dk-legend">${content.legend.map(l => `<span><strong>${esc(l.label)} :</strong> ${esc(l.text)}</span>`).join('')}</p>` : ''}
        <form class="dk-form" novalidate>${body}${reviewing ? '' : core().errorsBox()}</form>
        ${reviewing ? '' : kit().utility(`Corrigé disponible après les ${total} ${content.cardsLabel || 'cartes'}`)}
      </div>`;
    }

    function validate() {
      const left = kit().deckPlaced(total).filter(zone => zone === null).length;
      return left ? [{ key: 'placed', message: `Il reste ${kit().plural(left, 'carte')} à classer.` }] : [];
    }

    // Le score est déjà en tête du corrigé : le pavé final ne garde que « Continuer ».
    const feedback = () => [];

    kit().on({
      'dk-pick': el => { ex().setValue('pick', el.dataset.zone); kit().commit(); },
      'dk-confirm': () => { if (pick()) { confirm(pick()); kit().commit(); } },
      'deck-undo': () => { kit().deckUndo(total); ex().setValue('pick', ''); kit().commit(); },
      'deck-reopen': el => { kit().deckReopen(total, Number(el.dataset.index)); kit().commit(); },
      'dk-context': () => openContext(),
      'dk-context-go': () => document.querySelector('#info-dialog')?.close()
    });

    ex().mount(key, { screen, validate, feedback, onMount, compactFeedback: true });
  }

  /* ────────────────── Une carte, une zone qui sert une fois ──────────── */

  /* content : eyebrow, title, subtitle, cardLabel, zoneTitle, zoneHelp,
   * cards [{ text, answer: index de zone, why }], zones [{ label, sub }],
   * intro (facultatif) : { title, subtitle, scene, next } lu avant de
   * commencer, puis rappelé par un lien. */
  // Le fond aquarelle de la carte à associer, par exercice (4.2 : à fournir).
  const MATCH_BANNERS = { 's2-2.2': 9, 's3-3.2': 10 };

  function mountMatch(key, content) {
    const banner = content.banner ?? MATCH_BANNERS[key];
    const cards = content.cards;
    const zones = content.zones;
    const n = cards.length;
    const hasIntro = Boolean(content.intro);
    const at = () => (hasIntro ? kit().stage(2) : 2);
    const link = i => intOr(ex().value(`link${i}`));
    const owner = z => cards.findIndex((_, i) => link(i) === z);
    const count = () => cards.filter((_, i) => link(i) !== null).length;
    const current = () => {
      const asked = intOr(ex().value('card'));
      if (asked !== null && asked >= 0 && asked < n) return asked;
      const free = cards.findIndex((_, i) => link(i) === null);
      return free === -1 ? 0 : free;
    };

    function assign(z) {
      const i = current();
      const previous = owner(z);
      if (previous !== -1 && previous !== i) ex().setValue(`link${previous}`, null);
      ex().setValue(`link${i}`, z);
      let next = -1;
      for (let step = 1; step <= n && next === -1; step++) if (link((i + step) % n) === null) next = (i + step) % n;
      ex().setValue('card', next === -1 ? i : next);
    }

    function dots(i) {
      return `<span class="mt-dots">${cards.map((_, k) => `<button type="button" class="mt-dot ${k === i ? 'is-current' : link(k) !== null ? 'is-filled' : ''}" data-act="mt-card" data-index="${k}" aria-label="${esc(content.cardLabel)} ${LETTERS[k]}">${LETTERS[k]}</button>`).join('')}</span>`;
    }

    const slide = slideFrom();
    /* `content.ask` : l'écran du trieur carte par carte validé (19/11) : la
     * carte décorée (« Extrait 1 sur 3 » + pastilles), la question en bandeau,
     * puis les réponses en cartes ; une réponse déjà donnée le dit. */
    let shownCard = null;
    function sorterScreen() {
      const i = current();
      // Extrait suivant : son contenu apparaît en fondu (la copie de l'écran s'efface par-dessus, exercise.js).
      const fresh = shownCard !== null && shownCard !== i ? 'is-fresh' : '';
      shownCard = i;
      const pastilles = cards.map((_, k) => `<button type="button" class="sorter-dot ${k === i ? 'current' : link(k) !== null ? 'filled' : ''}" data-act="mt-card" data-index="${k}" aria-label="${esc(content.cardLabel)} ${k + 1}" aria-current="${k === i}"></button>`).join('');
      const choices = zones.map((z, k) => {
        const by = owner(k);
        return `<button type="button" class="sorter-choice ${by === i ? 'is-chosen' : ''} ${by !== -1 && by !== i ? 'is-used' : ''}" data-drop="${k}" data-act="mt-zone" data-zone="${k}" aria-pressed="${by === i}">
          <span class="sorter-choice-label">${esc(z.label)}${by !== -1 && by !== i ? `<small>Déjà choisie pour l’${esc(content.cardLabel.toLowerCase())} ${by + 1}</small>` : z.sub ? `<small>${esc(z.sub)}</small>` : ''}</span>
        </button>`;
      }).join('');
      return `<div class="sorter is-card-screen mt-sorter ${fresh}">
        <article class="sorter-card" draggable="true" data-drag="${i}" tabindex="0">
          <div class="sorter-card-top"><span class="sorter-card-tag">${esc(content.cardLabel)} ${i + 1} sur ${n}</span><span class="sorter-dots">${pastilles}</span></div>
          <p class="sorter-card-text">${content.quoted === false ? esc(cards[i].text) : `« ${esc(cards[i].text)} »`}</p>
        </article>
        <p class="k-ask">${esc(content.ask)}</p>
        <div class="sorter-choices count-${zones.length}">${choices}</div>
        ${hasIntro ? `<div class="sorter-foot">${kit().dialogButton('intro', content.intro.reread || 'Relire le document', 'text-button', 'document')}</div>` : ''}
      </div>`;
    }

    function playScreen() {
      if (content.ask) return sorterScreen();
      const i = current();
      return `<div class="mt-board">
        <section class="mt-card-side">
          <article class="mt-card ${banner ? 'has-banner' : ''} ${slide(i)}"${banner ? ` style="--card-bg: url(../assets/illustrations/cartes/carte-${String(banner).padStart(2, '0')}.webp)"` : ''} draggable="true" data-drag="${i}" tabindex="0">
            <p class="dk-pos">${esc(content.cardLabel)} ${i + 1} / ${n}</p>
            <span class="mt-letter">${LETTERS[i]}</span>
            <p class="mt-text">${content.quoted === false ? esc(cards[i].text) : `« ${esc(cards[i].text)} »`}</p>
            ${link(i) !== null ? `<p class="mt-current">${icon('check', { size: 16 })}<span>Associée à : ${esc(zones[link(i)].label)}</span></p>` : ''}
          </article>
          <p class="k-help">${icon('info', { size: 17 })}<span>Chaque ${esc(content.zoneNoun || 'proposition')} ne s’utilise qu’une fois.</span></p>
        </section>
        <section class="k-panel mt-zones">
          <h2>${esc(content.zoneTitle)}</h2>
          ${content.zoneHelp ? `<p class="k-muted">${esc(content.zoneHelp)}</p>` : ''}
          <ul>${zones.map((z, k) => {
            const by = owner(k);
            return `<li><button type="button" class="mt-zone ${by === i ? 'is-chosen' : by !== -1 ? 'is-used' : ''}" data-drop="${k}" data-act="mt-zone" data-zone="${k}" aria-pressed="${by === i}">
              <span class="mt-zone-n">${content.zoneLetters ? esc(content.zoneLetters[k]) : k + 1}</span><span class="mt-zone-text"><strong>${esc(z.label)}</strong>${z.sub ? `<small>${esc(z.sub)}</small>` : ''}</span>
              ${by !== -1 ? `<span class="mt-zone-by">${LETTERS[by]}</span>` : ''}
            </button></li>`;
          }).join('')}</ul>
        </section>
      </div>`;
    }

    function introScreen() {
      return `<section class="k-panel mt-intro">${scene(content.intro.scene)}</section>
        ${kit().bar({ center: `${n} ${content.cardsLabel || 'cartes'} à placer`, right: kit().submit(content.intro.next || 'Passer aux associations') })}`;
    }

    function reviewScreen() {
      const right = cards.filter((c, i) => link(i) === c.answer).length;
      return `${kit().result(right, n, 'associations justes')}
        <ol class="mt-review">${cards.map((c, i) => {
          const ok = link(i) === c.answer;
          return `<li class="${ok ? 'is-ok' : 'is-ko'}"><span class="mt-letter is-small">${LETTERS[i]}</span>
            <span class="mt-review-text"><strong>${content.quoted === false ? esc(c.text) : `« ${esc(c.text)} »`}</strong><span>${icon('arrowRight', { size: 15 })} ${esc(zones[c.answer].label)}</span>${c.why ? `<small>${esc(c.why)}</small>` : ''}</span>
            ${kit().mark(ok, ok ? 'Correct' : `Vous : ${link(i) === null ? 'rien' : zones[link(i)].label}`)}</li>`;
        }).join('')}</ol>
        ${kit().keyPoint(content.keyPoint)}
        ${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`;
    }

    function screen() {
      const reviewing = ex().reviewing();
      const stage = at();
      const intro = !reviewing && stage === 1;
      return `<div class="k-page mt-page">
        ${kit().head({ eyebrow: content.eyebrow, title: intro ? content.intro.title : content.title, subtitle: intro ? content.intro.subtitle : content.subtitle,
          aside: intro ? (content.tour ? introButton(content) + kit().tourButton() : '') : content.ask ? (content.tour && !reviewing ? introButton(content) + kit().tourButton() : '') : `<p class="k-count"><strong>${count()} / ${n}</strong> associations</p>${reviewing ? '' : dots(current())}${content.tour && !reviewing ? introButton(content) + kit().tourButton() : ''}` })}
        ${hasIntro && !intro && !reviewing && !content.ask ? `<p class="mt-reread">${kit().dialogButton('intro', content.intro.reread || 'Relire le document', 'text-button', 'document')}</p>` : ''}
        <form novalidate class="mt-form">
          ${reviewing ? reviewScreen() : intro ? introScreen() : `${playScreen()}${core().errorsBox()}${kit().bar({
            left: kit().reset(),
            center: content.ask ? '' : `${count()} / ${n} associations faites`,
            right: kit().submit(content.submitLabel || 'Vérifier mes associations', count() === n ? '' : 'data-pending="true"')
          })}`}
        </form>
        ${reviewing ? '' : kit().utility('Corrigé disponible après validation')}
      </div>`;
    }

    function validate() {
      if (at() === 1) return [];
      const left = n - count();
      return left ? [{ key: 'link', message: `Associez encore ${kit().plural(left, 'carte')}.` }] : [];
    }

    function intercept() {
      if (at() !== 1) return false;
      kit().setStage(2);
      return true;
    }

    // Le score est déjà en tête du corrigé : le pavé final ne garde que « Continuer ».
    const feedback = () => [];

    kit().on({
      'mt-zone': el => { assign(Number(el.dataset.zone)); kit().commit(); },
      'mt-card': el => { ex().setValue('card', Number(el.dataset.index)); kit().commit(); }
    });
    kit().onDrop((id, z) => { ex().setValue('card', Number(id)); assign(Number(z)); kit().commit(); });
    if (hasIntro) kit().dialogs({ intro: { title: content.intro.title, html: scene(content.intro.scene) } });
    if (content.welcome) kit().context(content.welcome.rows, content.welcome.title);
    if (content.tour) kit().tour(key, content.tour);

    ex().mount(key, { screen, validate, intercept, feedback, compactFeedback: true });
  }

  /* ───────────────────── Deux réponses à comparer ───────────────────── */

  /* content : eyebrow, title, subtitle, badge, speaker, quote, image,
   * options [{ id, label, text | lines, analysis }], answer, listTitle,
   * whyLabel, whyHelp, hint, model ; criteria [{ id, label, symbol }]
   * (au moins deux à cocher) ou criteriaFields (nombre de critères à
   * rédiger) remplacent ou complètent la justification libre. */
  /* Un e-mail dessiné : barre de fenêtre, De / À / Objet, corps, signature.
   * `lines` : la formule d'appel, les paragraphes, puis la signature
   * (« Bien cordialement, Thomas » se coupe en deux lignes). */
  function mailView({ from = '', to = '', subject = '', title = 'Message' } = {}, lines = []) {
    const body = lines.slice();
    const last = body.length > 1 ? body.pop() : '';
    const cut = last.lastIndexOf(', ');
    const sign = cut > 0 ? [last.slice(0, cut + 1), last.slice(cut + 2)] : [last];
    const greet = body.length > 1 && /,$/.test(body[0]) ? body.shift() : '';
    return `<span class="mail-view">
      <span class="mail-bar"><i></i><i></i><i></i><span>${esc(title)}</span></span>
      <span class="mail-head">
        ${from ? `<span><b>De</b>${esc(from)}</span>` : ''}
        ${to ? `<span><b>À</b>${esc(to)}</span>` : ''}
        ${subject ? `<span class="mail-subject"><b>Objet</b>${esc(subject)}</span>` : ''}
      </span>
      <span class="mail-body">
        ${greet ? `<span class="mail-p">${esc(greet)}</span>` : ''}
        ${body.map(line => `<span class="mail-p">${esc(line)}</span>`).join('')}
        ${last ? `<span class="mail-sign">${sign.map(s => `<span>${esc(s)}</span>`).join('')}</span>` : ''}
      </span>
    </span>`;
  }

  function mountCompare(key, content) {
    const chosen = () => ex().value('pick');
    const ticked = () => (Array.isArray(ex().value('criteria')) ? ex().value('criteria') : []);
    const fields = content.criteriaFields || 0;
    // `content.mail` ({ from, to, subject }) : chaque réponse se lit dans une vraie fenêtre d'e-mail.
    const optionText = option => (content.mail && option.lines ? mailView({ ...content.mail, ...(option.mail || {}) }, option.lines)
      : option.lines ? option.lines.map(line => `<span class="cmp-line">${esc(line)}</span>`).join('') : `« ${esc(option.text)} »`);

    function sceneBlock() {
      if (content.image) return `<section class="cmp-scene">${scene({ image: content.image, alt: content.imageAlt, wide: true })}</section>`;
      if (content.context) return `<p class="cmp-context">${icon('mail', { size: 20 })}<span>${esc(content.context)}</span></p>`;
      return content.quote ? `<section class="cmp-client">${scene({ quote: content.quote, speaker: content.speaker })}</section>` : '';
    }

    // `answer` peut lister plusieurs réponses quand le corrigé les accepte toutes.
    const accepted = () => [].concat(content.answer);
    const both = () => accepted().length > 1;

    function optionCard(option, reviewing) {
      const isChosen = chosen() === option.id;
      if (reviewing) {
        const ok = accepted().includes(option.id);
        const okLabel = both() ? (isChosen ? 'Votre choix, pertinent' : 'Pertinente aussi') : isChosen ? 'Votre choix, le plus efficace' : 'Le plus efficace';
        // Un e-mail entier se replie au corrigé (« Relire ») : l'analyse passe devant.
        const text = content.mail && option.lines
          ? `<details class="cmp-reread"><summary>Relire la ${esc(option.label.charAt(0).toLowerCase() + option.label.slice(1))}</summary>${optionText(option)}</details>`
          : `<p class="cmp-text">${optionText(option)}</p>`;
        return `<section class="cmp-option is-static ${ok ? 'is-answer' : isChosen ? 'is-wrong' : ''} ${content.mail ? 'is-mail' : ''}">
          <header><span class="cmp-review-radio ${isChosen ? 'is-on' : ''}" aria-hidden="true"></span><strong>${esc(option.label)}</strong>${ok ? kit().mark(true, okLabel) : isChosen ? kit().mark(false, 'Votre choix') : ''}</header>
          ${content.mail ? '' : text}
          <ul class="cmp-analysis ${ok ? 'is-good' : 'is-bad'}">${option.analysis.map(line => { const at = line.indexOf(' : '); return at > 0 && at < 40 ? `<li><strong>${esc(line.slice(0, at))}</strong> : ${esc(line.slice(at + 3))}</li>` : `<li>${esc(line)}</li>`; }).join('')}</ul>
          ${content.mail ? text : ''}
        </section>`;
      }
      return `<label class="cmp-option ${isChosen ? 'is-chosen' : ''}">
        <input type="radio" class="sr-only" name="pick" data-field="pick" value="${esc(option.id)}" ${isChosen ? 'checked' : ''}>
        <span class="cmp-option-body"><strong>${esc(option.label)}</strong><span class="cmp-text">${optionText(option)}</span></span>
        <span class="cmp-choose"><span class="cmp-radio" aria-hidden="true"></span>${esc(content.chooseLabel || 'Je choisis cette réponse')}</span>
      </label>`;
    }

    function criteriaBlock(reviewing) {
      if (!content.criteria) return '';
      return `<div class="cmp-criteria" role="group" aria-label="Critères">${content.criteria.map(c => {
        const on = ticked().includes(c.id);
        return reviewing
          ? `<span class="cmp-criterion is-static ${on ? 'is-on' : ''}">${icon(c.symbol, { size: 20 })}<span>${esc(c.label)}</span></span>`
          : `<button type="button" class="cmp-criterion ${on ? 'is-on' : ''}" data-act="cmp-criterion" data-id="${esc(c.id)}" aria-pressed="${on}"><span class="cmp-tick">${on ? icon('check', { size: 14 }) : ''}</span>${icon(c.symbol, { size: 20 })}<span>${esc(c.label)}</span></button>`;
      }).join('')}</div>`;
    }

    /* En tête du corrigé, UN seul bilan : le choix, et le score estimé de la
     * justification s'il y en a un, chacun dans son anneau (plus de second bilan plus bas). */
    function reviewHead(ok) {
      const rings = [{ n: ok ? 1 : 0, total: 1, label: both() ? 'les deux réponses peuvent convenir' : ok ? 'vous avez choisi la plus efficace' : 'la plus efficace était l’autre' }];
      const scored = ouvert() && blocOf(key, fields ? 'crit0' : 'why') >= 0 ? ouvert().result(key) : null;
      if (scored) rings.push({ n: scored.points, total: scored.total, label: 'le score estimé de votre justification' });
      const intro = scored ? 'Le score de la justification est estimé d’après les mots repérés : une réponse juste, dite autrement, peut être sous-estimée.' : '';
      return kit().bilan({ rings, intro });
    }

    function screen() {
      const reviewing = ex().reviewing();
      const ok = accepted().includes(chosen());
      const minNote = content.criteria ? `<span class="k-count cmp-min" data-live="cmp-min"><strong>${Math.min(ticked().length, 2)} / 2</strong> critères minimum</span>` : '';
      return `<div class="k-page cmp-page">
        ${kit().head({ eyebrow: content.eyebrow, title: content.title, subtitle: content.subtitle,
          aside: `${content.badge ? `<p class="cmp-badge">${esc(content.badge)}</p>` : ''}${content.tour && !reviewing ? introButton(content) + kit().tourButton() : ''}` })}
        ${sceneBlock()}
        <form novalidate class="cmp-form">
          ${content.listTitle && !reviewing ? `<h2 class="cmp-list-title">${esc(content.listTitle)}</h2>` : ''}
          ${reviewing ? reviewHead(ok) : ''}
          <div class="cmp-options" ${reviewing ? '' : 'role="radiogroup"'}>${content.options.map(option => optionCard(option, reviewing)).join('')}</div>
          <section class="k-panel cmp-why">
            <header class="cmp-why-head"><span class="cmp-why-symbol">${icon('pencil', { size: 22 })}</span><div><h2>${esc(content.whyLabel)}</h2><p class="k-muted">${esc(content.whyHelp)}</p></div>${reviewing ? '' : minNote}</header>
            ${criteriaBlock(reviewing)}
            ${reviewing
              ? (blocOf(key, fields ? 'crit0' : 'why') >= 0
                ? `${fields
                    ? `<div class="open-answer">${Array.from({ length: fields }, (_, i) => `<p class="open-answer-title">Votre critère ${i + 1}</p>${ouvert().quote(key, blocOf(key, `crit${i}`), ex().value(`crit${i}`), undefined, [`crit${i}`])}`).join('')}${ouvert().expected(key, blocOf(key, 'crit0'))}${ouvert().model(content.model)}</div>`
                    : ouvert().answer(key, blocOf(key, 'why'), { title: 'Votre justification', text: ex().value('why'), model: content.model })}`
                : `${fields ? Array.from({ length: fields }, (_, i) => kit().yours(`Votre critère ${i + 1}`, ex().value(`crit${i}`))).join('') : kit().yours('Votre justification', ex().value('why'))}${kit().model('Corrigé', content.model)}`)
              : `${fields
                  ? `<div class="cmp-fields">${Array.from({ length: fields }, (_, i) => `<div><p class="cmp-field-label"><span>${i + 1}</span>Critère ${i + 1}</p>${ex().field(`crit${i}`, `Critère ${i + 1}`, { placeholder: 'Saisissez votre critère…', max: 300, rows: 3, hideLabel: true })}</div>`).join('')}</div>`
                  : ex().field('why', content.whyLabel, { placeholder: content.whyPlaceholder || 'Expliquez votre choix…', max: 600, rows: 3, hideLabel: true })}
                <div class="cmp-why-row">${content.hint ? kit().dialogButton('hint', 'Voir un repère', 'secondary', 'book') : '<span></span>'}${kit().submit(content.submitLabel || 'Valider mon analyse')}</div>`}
          </section>
          ${reviewing ? `${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>` : core().errorsBox()}
        </form>
        ${reviewing ? '' : kit().utility('Analyse des deux réponses après validation')}
      </div>`;
    }

    function validate(values) {
      const errors = [];
      if (!values.pick) errors.push({ key: 'pick', message: 'Choisissez une réponse.' });
      if (content.criteria && ticked().length < 2) errors.push({ key: 'criteria', message: 'Cochez au moins deux critères.' });
      if (fields) {
        for (let i = 0; i < fields; i++) if (!kit().filled(values[`crit${i}`])) errors.push({ key: `crit${i}`, message: `Rédigez le critère ${i + 1}.` });
      } else if (!kit().filled(values.why)) errors.push({ key: 'why', message: 'Expliquez votre choix en une ou deux phrases.' });
      return errors;
    }

    const feedback = () => [both()
      ? 'Les deux réponses peuvent convenir : comparez votre justification au corrigé.'
      : accepted().includes(chosen())
      ? 'Bon choix. Comparez votre justification à l’analyse des deux réponses.'
      : 'Ce n’était pas la réponse la plus efficace : relisez l’analyse des deux réponses.'];

    kit().on({
      'cmp-criterion': el => {
        const list = ticked().slice();
        const at = list.indexOf(el.dataset.id);
        if (at === -1) list.push(el.dataset.id); else list.splice(at, 1);
        ex().setValue('criteria', list);
        kit().commit();
      }
    });
    if (content.hint) kit().dialogs({ hint: { title: 'Un repère', html: `<p>${esc(content.hint)}</p>` } });
    if (content.welcome) kit().context(content.welcome.rows, content.welcome.title);
    if (content.tour) kit().tour(key, content.tour);

    ex().mount(key, { screen, validate, feedback, compactFeedback: true });
  }

  /* ─────────────────────── Des cas, des champs ──────────────────────── */

  /* content : eyebrow, title, subtitle, countLabel, caseNoun, sequential,
   * layout ('side' | 'stack'), scene (par défaut), fields (par défaut),
   * side (bloc de contexte affiché à gauche), resources (liste en fenêtre),
   * hint, tokens (champs à insérer), stepper (frise d'étapes dans l'en-tête,
   * étape numérotée, bouton « Précédent »), tip (astuce à droite),
   * tour (bulles de la visite guidée, voir kit.tour), fieldSteps (un seul
   * cas rempli champ par champ ; chaque champ porte stepSub, symbol, intro,
   * tip), pills (onglets légers : numéro et nom seulement), selfCheck
   * ({ title, question, rows [{ title, text }] } : une auto-évaluation,
   * ouverte une fois tous les cas faits, avant le corrigé), cases [{ tab,
   * title, scene, fields, answers, models, checks, model, next }].
   *
   * Un champ : { id, label, sub, type: 'textarea' | 'input' | 'select' |
   * 'choice' | 'chips', placeholder, rows, max, options, answer, model,
   * min, optional, help }. Clé dans le brouillon : `c<cas>_<id>`. */
  function mountForm(key, content) {
    const cases = content.cases;
    const n = cases.length;
    // Onglets en pastilles : remplacés par la barre de progression à flèches (navLine).
    const navBar = !!content.pills && n > 1 && !content.stepper;
    const fieldsOf = i => (cases[i].fields || content.fields || []).map(f => Object.assign({}, f, {
      answer: (cases[i].answers || {})[f.id] ?? f.answer,
      model: (cases[i].models || {})[f.id] ?? f.model
    }));
    const k = (i, f) => `c${i}_${f.id || f}`;
    const val = (i, f) => ex().value(k(i, f));
    const chips = (i, f) => (Array.isArray(val(i, f)) ? val(i, f) : []);
    const filledField = (i, f) => (f.type === 'chips' ? chips(i, f).length >= (f.min || 1) : kit().filled(val(i, f)));
    const complete = i => {
      const fields = fieldsOf(i);
      return fields.length ? fields.every(f => f.optional || filledField(i, f)) : ex().value(k(i, 'read')) === true;
    };
    const doneCount = () => cases.filter((_, i) => complete(i)).length;
    /* Plusieurs cas : on compte les cas complets. Un seul : ses champs. */
    const countLine = () => {
      if (n > 1) return `<strong>${doneCount()} / ${n}</strong> ${esc(content.countLabel || 'étapes complétées')}`;
      const fields = fieldsOf(0);
      return `<strong>${fields.filter(f => filledField(0, f)).length} / ${fields.length}</strong> ${esc(content.countLabel || 'étapes')}`;
    };
    /* Le compteur de l'en-tête en barre de progression : « Réponses jugées
     * 3 / 8 », puis une barre qui se remplit. (La frise d'étapes garde countLine.) */
    const progressLine = () => {
      const fields = n > 1 ? null : fieldsOf(0);
      const done = n > 1 ? doneCount() : fields.filter(f => filledField(0, f)).length;
      const total = n > 1 ? n : fields.length;
      const label = String(content.countLabel || (n > 1 ? 'étapes complétées' : 'étapes'));
      const head = `<span class="k-progress-label">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</span><strong>${done} / ${total}</strong>`;
      if (navBar) return navLine(head);
      const pct = total ? Math.round(done / total * 100) : 0;
      return `${head}<span class="k-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${pct}%"></i></span>`;
    };
    /* LA BARRE QUI REMPLACE LES ONGLETS (content.pills) : un segment par cas,
     * cliquable (bleu plein : répondu ; bleu clair : vu ; gris : pas encore
     * vu ; le cas ouvert est marqué), et deux flèches pour passer au cas
     * précédent ou suivant. Après le dernier cas, la flèche mène à
     * l'auto-évaluation quand elle est ouverte. */
    function navLine(head) {
      const at = current();
      const last = selfOn && doneCount() === n ? SELF : n - 1;
      const go = (i, dir) => {
        const ok = i >= 0 && i <= last && (i === SELF || reachable(i));
        const name = i === SELF ? 'Auto-évaluation' : ok ? cases[i].tab : '';
        return `<button type="button" class="k-progress-arrow" data-act="fm-case" data-index="${i}" ${ok ? '' : 'disabled'} aria-label="${dir === 'prev' ? 'Précédent' : 'Suivant'}${name ? ` : ${esc(name)}` : ''}" title="${esc(name)}">${icon(dir === 'prev' ? 'arrowLeft' : 'arrowRight', { size: 18 })}</button>`;
      };
      const segs = cases.map((c, i) => {
        const state = complete(i) ? 'is-done' : seen(i) ? 'is-seen' : '';
        return `<button type="button" class="k-progress-seg ${state} ${i === at ? 'is-current' : ''}" data-act="fm-case" data-index="${i}" ${reachable(i) ? '' : 'disabled'} ${i === at ? 'aria-current="step"' : ''} aria-label="${esc(c.tab)} · ${tabLabel(i, at)}" title="${esc(c.tab)}"></button>`;
      }).join('');
      const selfSeg = selfOn ? `<button type="button" class="k-progress-seg is-self ${at === SELF ? 'is-current' : ''}" data-act="fm-case" data-index="${SELF}" ${doneCount() === n ? '' : 'disabled'} aria-label="Auto-évaluation" title="Auto-évaluation"></button>` : '';
      return `${go(at === SELF ? n - 1 : at - 1, 'prev')}${head}<span class="k-progress-segs" role="group" aria-label="Étapes">${segs}${selfSeg}</span>${go(at === SELF ? SELF + 1 : at + 1, 'next')}`;
    }
    const reachable = i => !content.sequential || cases.slice(0, i).every((_, j) => complete(j));
    /* Les cas déjà ouverts (brouillon `seen`) : un onglet distingue « pas
     * encore vu », « vu, pas fini » et « répondu ». */
    const seenList = () => (Array.isArray(ex().value('seen')) ? ex().value('seen') : []);
    const seen = i => seenList().includes(i) || complete(i);
    const tabState = (i, at) => (complete(i) ? 'is-done' : i !== at && seen(i) ? 'is-seen' : i !== at ? 'is-unseen' : '');
    const tabLabel = (i, at) => (i === at ? 'en cours' : complete(i) ? 'répondu' : seen(i) ? 'commencé, à terminer' : 'pas encore vu');
    // L'auto-évaluation se place après le dernier cas (index n).
    const SELF = n;
    const selfOn = !!content.selfCheck && !content.fieldSteps && !content.stepper;
    const selfScale = [{ id: '2', label: 'Oui' }, { id: '1', label: 'En partie' }, { id: '0', label: 'Pas encore' }];
    /* Le cas affiché. Sans choix mémorisé, le premier ; un cas encore
     * fermé (étapes successives) renvoie au premier cas incomplet. L'écran
     * mémorise ensuite le cas qu'il affiche : remplir ce cas ne doit pas
     * faire glisser la validation vers le suivant. */
    const current = () => {
      const asked = intOr(ex().value('case'));
      if (asked === null) return 0;
      if (selfOn && asked === SELF && doneCount() === n) return SELF;
      if (asked >= 0 && asked < n && reachable(asked)) return asked;
      const free = cases.findIndex((_, i) => !complete(i));
      return free === -1 ? n - 1 : free;
    };
    let lastFocus = null;

    /* La frise d'étapes de l'en-tête (content.stepper), à la place des onglets. */
    function stepper(at) {
      // `lean` (écran allégé) : sous le titre, en petites cartes validées (numéro toujours visible,
      // carte en cours bleu nuit, coche sarcelle une fois faite), sans « Étape 1 sur 4 » ni compteur.
      const lean = !!content.lean;
      return `<div class="fm-stepper ${lean ? 'is-lean' : ''}">${lean ? '' : `<p class="fm-stepper-now">${esc(content.caseNoun || 'Étape')} ${at + 1} sur ${n}</p><p class="fm-stepper-count" data-live="fm-count">${countLine()}</p>`}
        <ol>${cases.map((c, i) => `<li class="${i === at ? 'is-current' : ''} ${tabState(i, at)}"><button type="button" data-act="fm-case" data-index="${i}" ${reachable(i) ? '' : 'disabled'} ${i === at ? 'aria-current="step"' : ''} aria-label="${esc(c.tab)} · ${tabLabel(i, at)}"><span class="fm-stepper-dot">${complete(i) && !lean ? icon('check', { size: 16 }) : i + 1}</span><span class="fm-stepper-label">${esc(c.tab)}</span>${lean && complete(i) ? `<span class="k-step-check">${icon('check', { size: 14 })}</span>` : ''}</button></li>`).join('')}</ol></div>`;
    }

    function tabs(at) {
      if (n < 2 || content.stepper || navBar) return '';
      return `<div class="fm-tabs count-${n} ${content.sequential ? 'is-steps' : ''} ${content.pills ? 'is-pills' : ''}">${cases.map((c, i) => `<button type="button" class="fm-tab ${i === at ? 'is-current' : ''} ${tabState(i, at)}" data-act="fm-case" data-index="${i}" ${reachable(i) ? '' : 'disabled'} ${i === at ? 'aria-current="step"' : ''} title="${tabLabel(i, at).replace(/^./, ch => ch.toUpperCase())}">
        <span class="fm-tab-n">${complete(i) ? icon('check', { size: 18 }) : content.sequential ? i + 1 : String(i + 1).padStart(2, '0')}</span><span class="fm-tab-text">${esc(c.tab)}${c.tabSub && !content.pills ? `<small>${esc(c.tabSub)}</small>` : ''}${c.tabNote && !content.pills ? `<small class="fm-tab-note">${esc(c.tabNote)}</small>` : ''}</span></button>`).join('<span class="fm-tab-line" aria-hidden="true"></span>')}${selfOn ? `
        <button type="button" class="fm-tab is-self ${at === SELF ? 'is-current' : ''}" data-act="fm-case" data-index="${SELF}" ${doneCount() === n ? '' : 'disabled'}>
        <span class="fm-tab-n">${icon(doneCount() === n ? 'list' : 'lock', { size: 16 })}</span><span class="fm-tab-text">Auto-évaluation</span></button>` : ''}</div>`;
    }

    /* L'auto-évaluation (content.selfCheck) : on relit ses réponses, puis on
     * note chaque critère (Oui, En partie, Pas encore). */
    function selfPanel() {
      const sc = content.selfCheck;
      return `<section class="k-panel fm-panel"><div class="fm-main">
        <p class="k-label">Auto-évaluation</p>
        <h2 class="fm-title">${esc(sc.title || 'Relisez vos réponses')}</h2>
        <ol class="fm-reread">${cases.map((c, i) => `<li><strong>${esc(c.tab)}</strong>${fieldsOf(i).map(f => `<span>« ${esc(val(i, f))} »</span>`).join('')}</li>`).join('')}</ol>
        <p class="fm-self-question">${esc(sc.question || 'Vos réponses remplissent-elles ces critères ?')}</p>
        ${kit().matrix({ key: 'self', rows: sc.rows, columns: selfScale, head: 'Critère', round: true })}
        ${core().errorsBox()}
        <div class="fm-actions">${kit().act('fm-case', `${icon('arrowLeft', { size: 18 })}<span>Revenir à : ${esc(cases[n - 1].tab)}</span>`, 'secondary', `data-index="${n - 1}"`)}
          ${kit().submit(content.selfCheck.submit || 'Valider mon auto-évaluation')}</div>
      </div></section>`;
    }
    const selfScore = () => content.selfCheck.rows.reduce((sum, _, i) => sum + (Number(ex().value(`self${i}`)) || 0), 0);
    /* En tête du corrigé, UN seul bilan : le score estimé des réponses
     * rédigées et l'auto-évaluation, chacun dans son anneau. */
    function reviewHead() {
      const scored = ouvert() ? ouvert().result(key) : null;
      const rings = [];
      // Des choix seulement (sans réponse rédigée) : l'anneau des bonnes réponses.
      if (!scored && content.reviewLayout === 'lines') {
        const all = cases.flatMap((c, i) => fieldsOf(i).filter(f => f.type === 'choice' && [].concat(f.answer || []).length).map(f => [].concat(f.answer).includes(val(i, f))));
        if (all.length) rings.push({ n: all.filter(Boolean).length, total: all.length, label: 'bonnes réponses' });
      }
      if (scored) rings.push({ n: scored.points, total: scored.total, label: content.scoreLabel || 'le score estimé de vos réponses' });
      if (selfOn) rings.push({ n: selfScore(), total: content.selfCheck.rows.length * 2, label: 'votre auto-évaluation' });
      if (!rings.length) return '';
      const intro = scored ? 'Le score est estimé d’après les mots repérés dans vos réponses : une réponse juste, dite autrement, peut être sous-estimée. Comparez aussi avec la réponse possible.' : '';
      return (scored && content.scoreScope ? `<p class="open-scope">${esc(content.scoreScope)}</p>` : '') + kit().bilan({ rings, intro });
    }

    function fieldBlock(i, f) {
      const key = k(i, f);
      const label = f.label ? `<p class="fm-label">${f.symbol ? icon(f.symbol, { size: 20 }) : ''}<span>${esc(f.label)}</span></p>${f.sub ? `<p class="fm-sub">${esc(f.sub)}</p>` : ''}` : '';
      if (f.type === 'choice') {
        // `ask` : la question en bandeau bleu nuit, face aux réponses ; `stack` : les choix l'un sous l'autre.
        const head = f.ask ? `<p class="fm-ask">${esc(f.label)}</p>${f.sub ? `<p class="fm-sub fm-ask-sub">${esc(f.sub)}</p>` : ''}` : label;
        return `<div class="fm-field">${head}<div class="fm-choices count-${f.options.length} ${f.stack ? 'is-stack' : ''}" role="radiogroup">${f.options.map(o => `
          <button type="button" class="fm-choice ${val(i, f) === o.id ? 'is-chosen' : ''}" role="radio" aria-checked="${val(i, f) === o.id}" data-act="fm-choice" data-key="${esc(key)}" data-id="${esc(o.id)}" data-field="${esc(key)}">
            ${o.symbol ? `<span class="fm-choice-symbol tone-${esc(o.tone || 'blue')}">${icon(o.symbol, { size: 26 })}</span>` : '<span class="fm-radio"></span>'}
            <span><strong>${esc(o.label)}</strong>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
          </button>`).join('')}</div></div>`;
      }
      if (f.type === 'chips') {
        return `<div class="fm-field">${label}<div class="fm-chips ${f.columns ? `cols-${f.columns}` : ''}">${f.options.map(o => {
          const on = chips(i, f).includes(o.id);
          return `<button type="button" class="fm-chip ${on ? 'is-on' : ''}" data-act="fm-chip" data-key="${esc(key)}" data-id="${esc(o.id)}" data-field="${esc(key)}" aria-pressed="${on}"><span class="fm-tick">${on ? icon('check', { size: 14 }) : ''}</span>${o.symbol ? icon(o.symbol, { size: 22 }) : ''}<span>${esc(o.label)}</span></button>`;
        }).join('')}</div><p class="k-muted" data-live="chips-${esc(key)}">${chipsLine(i, f)}</p></div>`;
      }
      if (f.type === 'select') {
        return `<div class="fm-field">${label}${ex().select(key, f.label, f.options, f.placeholder || 'Choisir…')}</div>`;
      }
      return `<div class="fm-field ${f.inline ? 'is-inline' : ''}">${label}${ex().field(key, f.label || f.placeholder || 'Votre réponse', { placeholder: f.placeholder || '', max: f.max || 500, rows: f.rows || 3, hideLabel: true, type: f.type === 'input' ? 'input' : 'textarea' })}${f.help ? `<p class="k-muted">${esc(f.help)}</p>` : ''}</div>`;
    }

    const chipsLine = (i, f) => {
      const c = chips(i, f).length;
      return `${c} ${f.chipNoun || 'élément'}${c > 1 ? 's' : ''} choisi${c > 1 ? 's' : ''}${f.min > 1 ? ` · ${f.min} minimum` : ''}`;
    };

    /* Deux champs `half` qui se suivent partagent une ligne. */
    function fieldRows(i, fields) {
      let html = '';
      for (let at = 0; at < fields.length; at++) {
        if (fields[at].half && fields[at + 1] && fields[at + 1].half) {
          html += `<div class="fm-row">${fieldBlock(i, fields[at])}${fieldBlock(i, fields[at + 1])}</div>`;
          at++;
        } else html += fieldBlock(i, fields[at]);
      }
      return html;
    }

    /* Un cas `numbered` : chaque champ dans sa carte, avec un grand numéro
     * rond dont la couleur alterne. */
    const TONES = ['blue', 'coral', 'green'];
    /* `matrix: true` sur un cas : ses choix qui ont les mêmes options se
     * lisent en grille (une ligne par élément, une colonne par option,
     * cases rondes), comme les grilles d'auto-évaluation. */
    const matrixFields = (i, fields) => {
      const options = fields[0].options;
      return `<table class="k-matrix is-round fm-matrix">
        <thead><tr><th scope="col" class="k-matrix-label"></th>${options.map(o => `<th scope="col"><strong>${esc(o.label)}</strong>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</th>`).join('')}</tr></thead>
        <tbody>${fields.map(f => {
          const key = k(i, f);
          return `<tr><th scope="row" class="k-matrix-label"><span class="k-matrix-text">${esc(f.label)}</span></th>${options.map(o => `<td><label class="k-box-label"><input type="radio" class="k-box-input" name="${esc(key)}" data-field="${esc(key)}" value="${esc(o.id)}" ${val(i, f) === o.id ? 'checked' : ''}><span class="k-box" aria-hidden="true">${icon('check', { size: 16 })}</span><span class="sr-only">${esc(f.label)} : ${esc(o.label)}</span></label></td>`).join('')}</tr>`;
        }).join('')}</tbody>
      </table>`;
    };
    const numberedFields = (i, fields) => `<ol class="fm-numbered">${fields.map((f, j) => `<li class="fm-num-card"><span class="fm-num tone-${TONES[j % TONES.length]}">${j + 1}</span><div>${fieldBlock(i, f)}</div></li>`).join('')}</ol>`;

    function checksBlock(i) {
      const checks = cases[i].checks || content.checks;
      if (!checks) return '';
      return `<div class="fm-checks"><p class="k-label">${esc(content.checksLabel || 'Vérifiez votre réponse')}</p><div class="fm-checks-row">${checks.map((label, j) =>
        `<label class="call-key"><input type="checkbox" data-field="${k(i, `k${j}`)}" ${val(i, `k${j}`) === true ? 'checked' : ''}><span class="call-key-box" aria-hidden="true">${icon('check', { size: 14 })}</span><span>${esc(label)}</span></label>`).join('')}</div></div>`;
    }

    function tokens() {
      if (!content.tokens) return '';
      // En étapes, l'étiquette se lit sans crochets ; le champ inséré les garde.
      const shown = t => (content.fieldSteps ? t.replace(/[[\]]/g, '') : t);
      return `<div class="fm-tokens"><span class="k-label">Insérer un champ${content.fieldSteps ? ' <small>(facultatif)</small>' : ''}</span>${content.tokens.map(t => `<button type="button" class="fm-token" data-act="fm-token" data-token="${esc(t)}">${icon('plus', { size: 14 })}<span>${esc(shown(t))}</span></button>`).join('')}</div>`;
    }

    /* UN CAS REMPLI CHAMP PAR CHAMP (content.fieldSteps) : à gauche la liste
     * des parties, à droite la partie en cours dans sa carte, avec son
     * astuce. Une partie s'ouvre quand les précédentes sont remplies. */
    const fieldAt = () => {
      const fields = fieldsOf(0);
      const asked = intOr(ex().value('fstep'));
      const first = fields.findIndex(f => !filledField(0, f));
      const at = asked === null ? (first === -1 ? 0 : first) : asked;
      return Math.min(Math.max(0, at), fields.length - 1);
    };
    const fieldOpen = j => fieldsOf(0).slice(0, j).every(f => f.optional || filledField(0, f));
    let shownField = null;

    /* UNE QUESTION À LA FOIS DANS CHAQUE CAS (content.oneField) : les champs
     * d'un cas s'affichent l'un après l'autre ; « Continuer » passe au
     * suivant, « Précédent » revient. `fsub<cas>` garde la question affichée. */
    const subAt = i => {
      const fields = fieldsOf(i);
      const asked = intOr(ex().value(`fsub${i}`));
      if (asked !== null) return Math.min(Math.max(0, asked), fields.length - 1);
      const first = fields.findIndex(f => !f.optional && !filledField(i, f));
      return first === -1 ? 0 : first;
    };
    const subMore = i => content.oneField && subAt(i) < fieldsOf(i).length - 1;
    // La question qui change glisse en place (le cas qui change glisse déjà en entier).
    let shownSub = null;
    const slideSub = i => {
      const s = subAt(i);
      // L'écran mémorise la question affichée : y répondre ne la fait pas
      // glisser vers la suivante avant « Continuer ».
      if (!ex().reviewing() && ex().value(`fsub${i}`) !== s) ex().setValue(`fsub${i}`, s);
      const cls = shownSub && shownSub[0] === i && shownSub[1] !== s ? (s > shownSub[1] ? 'is-next' : 'is-prev') : '';
      shownSub = [i, s];
      return cls;
    };

    function fieldStepsPanel() {
      const fields = fieldsOf(0);
      const at = fieldAt();
      const f = fields[at];
      const last = at === fields.length - 1;
      // L’écran mémorise la partie affichée : la remplir ne fait pas glisser
      // la validation vers la suivante.
      if (!ex().reviewing() && ex().value('fstep') !== at) ex().setValue('fstep', at);
      const entering = shownField !== null && shownField !== at ? (at > shownField ? 'is-next' : 'is-prev') : '';
      shownField = at;
      // `mailSteps` : la question en bandeau, et le champ dans une fenêtre d'e-mail
      // où les parties déjà écrites apparaissent au-dessus (l'e-mail se construit).
      if (content.adSteps) return adStepsPanel(fields, at, f, last, entering);
      const mail = content.mailSteps;
      const head = mail && f.ask
        ? `<p class="k-ask">${esc(f.ask)}</p>`
        : `<div class="fs-head"><span class="fs-symbol">${icon(f.symbol || 'pencil', { size: 26 })}</span><div><h2>${at + 1}. ${esc(f.label)}</h2>${f.intro ? `<p>${esc(f.intro)}</p>` : ''}</div></div>`;
      const input = fieldBlock(0, Object.assign({}, f, { label: '' }));
      const before = fields.slice(0, at).filter(g => g.id !== 'subject' && kit().filled(val(0, g)));
      const subject = fields.find(g => g.id === 'subject');
      const body = mail
        ? `<div class="fs-mail"><p class="fs-mail-bar"><i></i><i></i><i></i><span>${esc(mail.title || 'Nouveau message')}</span></p>
            <p class="fs-mail-line"><b>À</b><span>${esc(mail.to || '')}</span></p>
            ${f.id === 'subject' ? `<div class="fs-mail-line is-field"><b>Objet</b>${input}</div>`
              : `<p class="fs-mail-line"><b>Objet</b><span>${esc((subject && val(0, subject)) || '')}</span></p>
                 <div class="fs-mail-body">${before.map(g => `<p class="fs-mail-done">${esc(val(0, g))}</p>`).join('')}${input}</div>`}
          </div>`
        : input;
      return `<div class="fs-layout ${mail ? 'is-mail' : ''}">
        <ol class="fs-nav">${fields.map((g, j) => `<li class="${j === at ? 'is-current' : ''} ${filledField(0, g) ? 'is-done' : ''}"><button type="button" data-act="fm-field" data-index="${j}" ${fieldOpen(j) ? '' : 'disabled'} ${j === at ? 'aria-current="step"' : ''}>
          <span class="fs-n">${filledField(0, g) && j !== at ? icon('check', { size: 16 }) : j + 1}</span><span class="fs-text"><strong>${esc(g.label)}</strong>${g.stepSub ? `<small>${esc(g.stepSub)}</small>` : ''}</span></button></li>`).join('')}</ol>
        <section class="k-panel fs-panel">
          <div class="fs-step ${entering}">
            ${head}
            ${tokens()}
            ${body}
            ${f.tip ? `<p class="fs-tip">${icon('lightbulb', { size: 24 })}<span>${esc(f.tip)}</span></p>` : ''}
          </div>
          ${core().errorsBox()}
          <div class="fm-actions">${at ? `<button type="button" class="button secondary" data-act="fm-field" data-index="${at - 1}">${icon('arrowLeft', { size: 18 })}<span>Précédent</span></button>` : '<span></span>'}
            ${kit().submit(last ? (content.submitLabel || 'Valider mes réponses') : (content.nextLabel || 'Passer à l’étape suivante'))}</div>
        </section>
      </div>`;
    }

    /* RÉDIGER UNE ANNONCE DANS L'ANNONCE (content.adSteps : { logo, company,
     * title }) : à gauche, l'annonce dessinée, rubrique par rubrique ; la
     * rubrique en cours est la zone d'écriture, les rubriques écrites
     * s'affichent (cliquer pour y revenir), les suivantes sont en attente.
     * À droite : la question, ce que dit la fiche pour cette rubrique
     * (champ `fact`), le conseil, l'avancement et les boutons. Pas de
     * colonne d'étapes : l'annonce elle-même montre où l'on en est. */
    /* `adSteps.rows` (facultatif) : toutes les lignes de l'annonce, dans
     * l'ordre ; { label, text } = une ligne déjà écrite, qu'on ne touche pas ;
     * { field: 'id' } = la rubrique à écrire. Sans `rows` : les champs seuls.
     * Un champ `was` (la phrase d'origine) s'affiche barré pendant l'écriture. */
    /* L'annonce a l'allure d'une vraie offre (25/11, « ça ne fait pas très
     * vraie fiche ») : bande de couverture aux décors de la charte, logo posé
     * dessus, intitulé en grand (`job`), étiquettes (`tags`), bouton
     * « Postuler » dessiné, référence en pied (`ref`). `note` : la bulle de la
     * formatrice, posée en marge de la rubrique en cours. */
    function adBody(fields, at, input, values, note) {
      const ad = content.adSteps;
      const writing = input !== null;
      const was = g => g.was && writing ? `<p class="ad-rub-was"><s>${esc(g.was)}</s></p>` : '';
      const rub = (g, j) => {
        const v = values(g);
        if (j === at && input) return `<section class="ad-rub is-current"><p class="ad-rub-head">${esc(g.label)}</p>${was(g)}${input}${note || ''}</section>`;
        if (kit().filled(v)) return `<section class="ad-rub is-done">${writing ? `<button type="button" class="ad-rub-go" data-act="fm-field" data-index="${j}" aria-label="Revenir à « ${esc(g.label)} »">` : '<div>'}<p class="ad-rub-head">${esc(g.label)}</p><p class="ad-rub-text">${esc(v)}</p>${writing ? '</button>' : '</div>'}</section>`;
        return `<section class="ad-rub is-todo ${g.was && writing ? 'has-was' : ''}"><p class="ad-rub-head">${esc(g.label)}${g.was && writing ? '<span class="ad-rub-flag">À réécrire</span>' : ''}</p>${g.was && writing ? `<p class="ad-rub-text">${esc(g.was)}</p>` : `<p class="ad-rub-wait">${writing ? 'À écrire ensuite.' : 'Non rédigée.'}</p>`}</section>`;
      };
      const body = ad.rows
        ? ad.rows.map(r => {
            if (!r.field) return `<section class="ad-rub is-fixed"><p class="ad-rub-head">${esc(r.label)}</p><p class="ad-rub-text">${esc(r.text)}</p></section>`;
            const j = fields.findIndex(g => g.id === r.field);
            return j < 0 ? '' : rub(fields[j], j);
          }).join('')
        : fields.map(rub).join('');
      return `<div class="ad-sheet">
        <div class="ad-cover" aria-hidden="true"></div>
        <div class="ad-top"><span class="ad-logo" aria-hidden="true">${esc(ad.logo || '')}</span>
          <div class="ad-id">${ad.job ? `<small class="ad-cap">${esc(ad.title || '')}</small><strong>${esc(ad.job)}</strong>` : `<strong>${esc(ad.title || 'Votre annonce')}</strong>`}<small>${esc(ad.company || '')}</small></div>
          ${ad.job ? '<span class="ad-apply" aria-hidden="true">Postuler</span>' : ''}</div>
        ${(ad.tags || []).length ? `<p class="ad-tags">${ad.tags.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
        ${body}
        ${ad.ref ? `<p class="ad-ref">${esc(ad.ref)}</p>` : ''}
      </div>`;
    }
    /* Mise en page validée (maquette A, 25/11) : l'annonce seule, les étapes
     * en petites cartes au-dessus, et la bulle de la formatrice en marge de
     * la rubrique en cours (question, intention, fiche, conseil, boutons). */
    function adStepsPanel(fields, at, f, last, entering) {
      const input = fieldBlock(0, Object.assign({}, f, { label: '' }));
      const steps = `<ol class="ad-steps">${fields.map((g, j) => {
        const done = kit().filled(val(0, g)) && j !== at;
        const tag = j === at ? 'span' : 'button';
        return `<li><${tag} ${tag === 'button' ? `type="button" data-act="fm-field" data-index="${j}"` : 'aria-current="step"'} class="ad-step ${j === at ? 'is-on' : done ? 'is-done' : ''}"><i>${done ? icon('check', { size: 12, strokeWidth: 3 }) : j + 1}</i>${esc(g.label)}</${tag}></li>`;
      }).join('')}</ol>`;
      const note = `<aside class="ad-note fs-step ${entering}">
          <p class="ad-note-who"><img src="${esc(core().asset('../../moteur/assets/illustrations/retours/formatrice-attention.webp'))}" alt="">Votre formatrice<span>${esc(content.adSteps.countNoun || 'Rubrique')} ${at + 1} sur ${fields.length}</span></p>
          <p class="ad-note-q">${nb(esc(f.ask || f.label))}</p>
          ${f.intro ? `<p class="ad-intro">${esc(f.intro)}</p>` : ''}
          ${f.fact ? `<div class="ad-fact"><p class="ad-fact-label">Dans la fiche de poste</p><p>${esc(f.fact)}</p></div>` : ''}
          ${f.tip ? `<p class="fs-tip">${icon('lightbulb', { size: 20 })}<span>${esc(f.tip)}</span></p>` : ''}
          ${core().errorsBox()}
          <div class="fm-actions">${at ? `<button type="button" class="soft-button" data-act="fm-field" data-index="${at - 1}">${icon('arrowLeft', { size: 16 })}<span>Précédent</span></button>` : '<span></span>'}
            ${kit().submit(last ? (content.submitLabel || 'Valider mon annonce') : (content.nextLabel || 'Rubrique suivante'))}</div>
        </aside>`;
      return `<div class="fs-layout is-ad is-margin">
        ${steps}
        <div class="ad-col">${adBody(fields, at, input, g => val(0, g), note)}</div>
      </div>`;
    }

    /* L'aperçu du canal (content.skin) : les champs listés prennent l'allure
     * du canal choisi dans le champ `skin.field` (e-mail, appel, rendez-vous,
     * messagerie, courrier). Tous les habillages sont dans la page ; le
     * changement de canal ne fait que basculer `data-skin`. */
    function skinBlock(i, fields) {
      const sk = content.skin;
      const on = val(i, { id: sk.field }) || 'none';
      const deco = (cls, html) => `<div class="${cls}" aria-hidden="true">${html}</div>`;
      const who = `<span class="sk-avatar">${esc(sk.initials || '')}</span><span class="sk-who"><strong>${esc(sk.name)}</strong><small>${esc(sk.role || '')}</small></span>`;
      return `<div class="fm-skin" data-skin="${esc(on)}" data-skin-for="${esc(k(i, sk.field))}">
        ${deco('sk-hint sk-none', `${icon('info', { size: 18 })}<span>Choisissez un canal : la zone d’écriture prendra son apparence.</span>`)}
        ${deco('sk-head sk-email', `<p class="sk-bar"><i></i><i></i><i></i><span>Nouveau message</span></p><p class="sk-line"><b>À</b><span class="sk-chip">${esc(sk.name)}</span></p><p class="sk-line"><b>Objet</b><span>${esc(sk.subject || '')}</span></p>`)}
        ${deco('sk-head sk-phone', `${who}<span class="sk-call">${icon('phone', { size: 16 })} Appel en cours</span>`)}
        ${deco('sk-head sk-visit', `${icon('calendar', { size: 22 })}<span class="sk-who"><strong>Rendez-vous sur place</strong><small>Avec ${esc(sk.name)} · vos notes pour l’entretien</small></span>`)}
        ${deco('sk-head sk-linkedin', `<p class="sk-bar"><span>Messagerie</span></p><div class="sk-line">${who}</div>`)}
        ${deco('sk-head sk-mail', `<p class="sk-to"><strong>${esc(sk.name)}</strong><br>${esc(sk.role || '')}</p><p class="sk-line"><b>Objet :</b> <span>${esc(sk.subject || '')}</span></p>`)}
        <div class="sk-body">${fieldRows(i, fields)}</div>
        ${deco('sk-foot sk-email', `<span class="sk-send">Envoyer ${icon('arrowRight', { size: 16 })}</span>`)}
        ${deco('sk-foot sk-phone', `<span class="sk-hang">${icon('phone', { size: 20 })}</span>`)}
        ${deco('sk-foot sk-linkedin', `<span class="sk-send">Envoyer</span>`)}
        ${deco('sk-foot sk-mail', `<span class="sk-sign">Bien cordialement,<br>Votre signature</span>`)}
      </div>`;
    }

    // Le cas qui change glisse en place, comme les cartes.
    const slide = slideFrom();
    function casePanel(i) {
      const move = selfOn && i === SELF ? '' : slide(i);
      if (content.fieldSteps) return fieldStepsPanel();
      if (selfOn && i === SELF) return selfPanel();
      const c = cases[i];
      const fields = fieldsOf(i);
      const sceneHtml = scene(c.scene || content.scene);
      const after = cases.findIndex((_, j) => j > i && !complete(j));
      const next = after !== -1 ? after : cases.findIndex((_, j) => j !== i && !complete(j));
      const label = subMore(i) ? (content.continueLabel || 'Continuer') : next === -1 ? (selfOn ? 'Enregistrer et s’auto-évaluer' : content.submitLabel || 'Valider mes réponses') : (c.next || content.nextLabel || `Enregistrer et continuer`);
      if (content.stepper) {
        const prev = i > 0 ? `data-act="fm-case" data-index="${i - 1}"` : 'disabled';
        // L'astuce se pose à côté du cadre blanc, sur le fond de la page.
        // `lean` : ni carte de contexte, ni colonne d'astuce ; les ressources passent en bouton, en bas.
        const lean = !!content.lean;
        const resButton = lean && content.resources ? kit().dialogButton('resources', content.resourcesLabel || 'Mes ressources', 'secondary', 'stack') : '';
        return `<div class="fm-step-wrap ${!lean && (content.tip || content.resources) ? 'has-tip' : ''} ${lean ? 'is-lean' : ''}"><section class="k-panel fm-panel fm-step ${move}">
          <div class="fm-main">
            ${content.side && !lean ? `<div class="fm-side-card">${scene(content.side)}</div>` : ''}
            ${lean && c.ask
              // Écran allégé : la vraie question en bandeau bleu nuit, puis une ligne qui dit quoi faire.
              ? `${content.situation ? `<p class="fm-situation">${esc(content.situation)}</p>` : ''}<p class="k-ask">${esc(c.ask)}</p>`
              : `<div class="fm-step-head"><span class="fm-step-n">${String(i + 1).padStart(2, '0')}</span><div><h2 class="fm-step-title">${esc(c.tab)}</h2>${c.intro ? `<p class="fm-intro">${esc(c.intro)}</p>` : ''}</div></div>`}
            ${content.skin ? fieldRows(i, fields.filter(f => !content.skin.fields.includes(f.id))) + skinBlock(i, fields.filter(f => content.skin.fields.includes(f.id))) : fieldRows(i, fields)}${core().errorsBox()}</div>
          <div class="fm-actions"><button type="button" class="button secondary fm-prev" ${prev}>${icon('arrowLeft', { size: 18 })}<span>Précédent</span></button>
            <span class="fm-actions-right">${resButton}${kit().submit(label)}</span></div>
        </section>${!lean && (content.tip || content.resources) ? `<aside class="fm-side-col">
          ${content.tip ? `<div class="fm-tip">${icon('lightbulb', { size: 30 })}<p><strong>Astuce :</strong> ${esc(content.tip)}</p></div>` : ''}
          ${content.resources ? `<div class="fm-res"><p class="fm-res-title">${icon('stack', { size: 22 })}<span>${esc(content.resourcesTitle || 'Vos ressources')}</span></p><p class="fm-res-text">${content.resources.length} idées à piocher pour donner de la valeur à chaque relance.</p>${kit().dialogButton('resources', content.resourcesLabel || 'Mes ressources', 'primary', '')}</div>` : ''}
        </aside>` : ''}</div>`;
      }
      const form = `<div class="fm-main">
        ${c.title && n > 1 ? `<p class="k-label">${esc(content.caseNoun || 'Cas')} ${i + 1} / ${n}</p>` : ''}${c.title ? `<h2 class="fm-title">${esc(c.title)}</h2>` : ''}
        ${c.intro ? `<p class="fm-intro">${esc(c.intro)}</p>` : ''}
        ${tokens()}
        ${content.oneField ? `<div class="fm-one ${slideSub(i)}">${fieldBlock(i, fields[subAt(i)])}</div>` : c.matrix ? matrixFields(i, fields) : c.numbered ? numberedFields(i, fields) : fieldRows(i, fields)}
        ${checksBlock(i)}
        ${core().errorsBox()}
        <div class="fm-actions">${content.oneField && subAt(i) > 0 ? `<button type="button" class="button secondary" data-act="fm-sub" data-index="${subAt(i) - 1}">${icon('arrowLeft', { size: 18 })}<span>Précédent</span></button>` : content.hint || c.hint ? kit().dialogButton(`hint${c.hint ? i : ''}`, content.hintLabel || 'Voir un repère', 'secondary', 'lightbulb') : '<span></span>'}
          ${content.resources ? kit().dialogButton('resources', content.resourcesLabel || 'Mes ressources', 'text-button', 'stack') : ''}${kit().submit(label)}</div>
      </div>`;
      if (!sceneHtml) return `<section class="k-panel fm-panel ${move}">${form}</section>`;
      return `<section class="fm-panel ${content.layout === 'stack' ? 'is-stack' : 'is-side'} ${move}"><div class="k-panel fm-scene">${sceneHtml}</div><div class="k-panel">${form}</div></section>`;
    }

    /* LE CORRIGÉ EN ACCORDÉON (content.review) : une ligne par étape, avec
     * son badge ; la première est ouverte. Dans chaque étape, un tableau
     * « Votre réponse / Une réponse possible / Notre avis » et un encadré
     * « Ce qu'il faut retenir ». Seuls le délai et le canal sont jugés (ils
     * se vérifient) ; les champs rédigés reçoivent une question pour se
     * relire, jamais une fausse note. */
    // Délai en jours depuis l'envoi : « J+3 », « 3 jours », « 2 semaines », « un mois », « le 6 juin ».
    function daysOf(text) {
      const t = String(text || '').toLowerCase();
      const n = x => (/\d/.test(x) ? Number(x) : 1);
      let m = t.match(/j\s*\+\s*(\d+)/);
      if (m) return Number(m[1]);
      m = t.match(/(\d+|un)\s*mois/);
      if (m) return n(m[1]) * 30;
      m = t.match(/(\d+|une)\s*(semaines?|sem\b)/);
      if (m) return n(m[1]) * 7;
      m = t.match(/(\d+)\s*(jours?|j\b)/);
      if (m) return Number(m[1]);
      m = content.review.start && t.match(/(\d{1,2})\s*(juin|juillet)/);
      if (m) return (m[2] === 'juillet' ? 30 : 0) + Number(m[1]) - content.review.start;
      return null;
    }

    function accordionReview() {
      const rv = content.review;
      const symbols = rv.symbols || {};
      const tone = { ok: ['Bien vu', 'check'], fix: ['À préciser', 'info'], ko: ['À ajuster', 'close'], read: ['À vérifier', 'search'] };
      const channelField = fieldsOf(0).find(f => f.id === rv.channel);
      const channelLabel = id => ((channelField?.options || []).find(o => o.id === id) || {}).label || id || 'rien';
      const verdicts = cases.map((c, i) => {
        const r = c.review || {};
        const out = {};
        const days = daysOf(val(i, { id: rv.when }));
        const before = i > 0 ? daysOf(val(i - 1, { id: rv.when })) : 0;
        if (days === null) out[rv.when] = ['fix', 'Indiquez un délai précis, par exemple J+3 : trois jours après l’envoi.'];
        else if (before !== null && days <= before) out[rv.when] = ['ko', 'Cette relance arrive avant la précédente, ou en même temps : espacez-les dans le temps.'];
        else if (r.days && (days < r.days[0] || days > r.days[1])) out[rv.when] = ['fix', r.whenTip];
        else out[rv.when] = ['ok', r.whenOk];
        const chosen = val(i, { id: rv.channel });
        if (i > 0 && chosen && chosen === val(i - 1, { id: rv.channel })) out[rv.channel] = ['ko', `Même canal qu’à l’étape précédente : variez pour relancer l’attention. ${r.channelWhy}`];
        else if ((r.channels || []).includes(chosen)) out[rv.channel] = ['ok', r.channelWhy];
        else out[rv.channel] = ['fix', `${channelLabel((r.channels || [])[0])} conviendrait mieux ici. ${r.channelWhy}`];
        (rv.written || []).forEach(id => { out[id] = ['read', (r.check || {})[id] || '']; });
        const states = Object.values(out).map(v => v[0]);
        const badge = states.includes('ko') ? ['ko', 'À ajuster'] : states.includes('fix') ? ['fix', 'À améliorer'] : ['ok', 'Bien réalisée'];
        return { out, badge };
      });
      const shownOf = (i, f) => (f.type === 'select' ? channelLabel(val(i, f)) : val(i, f)) || 'rien';
      return `${scoreHead(key)}<div class="rva">${cases.map((c, i) => {
        const { out, badge } = verdicts[i];
        const r = c.review || {};
        return `<details class="rva-item tone-${badge[0]}" ${i === 0 ? 'open' : ''}>
          <summary><span class="rva-n">${i + 1}</span><span class="rva-title"><strong>${esc(c.tab)}</strong>${r.subtitle ? `<small>${esc(r.subtitle)}</small>` : ''}</span>
            <span class="rva-badge tone-${badge[0]}"><i></i>${esc(badge[1])}</span><span class="rva-chev">${icon('chevronRight', { size: 20 })}</span></summary>
          <div class="rva-body">
            <div class="rva-grid" role="table">
              <div class="rva-row rva-headrow" role="row"><span role="columnheader"></span><span role="columnheader">Votre réponse</span><span role="columnheader">Une réponse possible</span><span role="columnheader">Notre avis</span></div>
              ${fieldsOf(i).map(f => {
                const [state, text] = out[f.id] || ['read', ''];
                return `<div class="rva-row" role="row">
                  <span class="rva-field" role="rowheader"><span class="rva-symbol">${icon(symbols[f.id] || 'pencil', { size: 20 })}</span><strong>${esc(f.label)}</strong></span>
                  <span class="rva-cell" role="cell">${blocOf(key, k(i, f)) >= 0 ? `<span class="rva-open">${ouvert().quote(key, blocOf(key, k(i, f)), val(i, f))}${ouvert().expected(key, blocOf(key, k(i, f)))}</span>` : esc(shownOf(i, f))}</span>
                  <span class="rva-cell is-model" role="cell">${esc(f.model || '')}</span>
                  <span class="rva-avis tone-${state}" role="cell"><span class="rva-mark">${icon(tone[state][1], { size: 14, strokeWidth: 3 })}</span><span><strong>${tone[state][0]}</strong>${text ? `<small>${esc(text)}</small>` : ''}</span></span>
                </div>`;
              }).join('')}
            </div>
            ${r.retain ? `<div class="rva-retain">${icon('lightbulb', { size: 30 })}<strong>Ce qu’il faut retenir</strong><ul>${r.retain.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
            ${c.lesson ? ex().inlineNote(c.lesson, 'neutral') : ''}
          </div>
        </details>`;
      }).join('')}</div>${kit().keyPoint(content.keyPoint)}${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`;
    }

    const optionLabel = (f, id) => (f.options.find(o => o.id === id) || {}).label || 'rien';
    /* Une décision relue : ce qui a été choisi, ce qu'il fallait choisir. */
    // `withWhy` : l'explication sous les tuiles (plusieurs décisions par cas),
    // et la question sans son « 1 · », déjà donné par la pastille numérotée.
    function pick(i, f, withWhy = false) {
      const accepted = [].concat(f.answer || []);
      const topic = withWhy ? String(f.label || '').replace(/^[0-9]+ · /, '') : f.label;
      return kit().picked(accepted.includes(val(i, f)), optionLabel(f, val(i, f)), accepted.map(id => optionLabel(f, id)).join(' ou '), topic, withWhy ? f.why : '');
    }
    /* Des éléments à repérer (chips avec `answer`) : repérés, oubliés, en trop. */
    function chipsReview(i, f) {
      const expected = [].concat(f.answer);
      const chosen = chips(i, f);
      const rows = f.options.filter(o => expected.includes(o.id) || chosen.includes(o.id)).map(o => {
        const want = expected.includes(o.id);
        const got = chosen.includes(o.id);
        const note = want && got ? 'repéré' : want ? 'à repérer aussi' : (f.extraNote || 'pas attendu ici');
        return `<li>${kit().mark(want && got, o.label)}<small>${note}${o.why ? ` · ${esc(o.why)}` : ''}</small></li>`;
      });
      const found = expected.filter(id => chosen.includes(id)).length;
      return `<div class="fm-chips-review"><p class="review-line">${esc(f.label)} : <strong>${found} sur ${expected.length}</strong></p><ul>${rows.join('')}</ul></div>`;
    }

    /* Le corrigé en lignes (reviewLayout: 'lines') : regroupé par ce que la
     * personne a dit (dit une seule fois), puis une ligne par réplique jugée :
     * pastille ✓ / ✗, la réplique, la bonne réponse et sa raison, et ce
     * qu'on avait répondu quand c'est faux. */
    /* La bonne réponse dite en phrase : `f.verdictLead` + `option.of`
     * (« Nadia adopte ici l'attitude » + « de soutien »), sinon le libellé. */
    const optionOf = (f, id) => f.options.find(o => o.id === id) || {};
    const verdictOf = (f, accepted) => (f.verdictLead && accepted.every(id => optionOf(f, id).of)
      ? `${f.verdictLead} ${accepted.map(id => optionOf(f, id).of).join(' ou ')} :`
      : `${accepted.map(id => optionLabel(f, id)).join(' ou ')}.`);
    const yoursOf = (f, id) => (!id ? 'Vous n’aviez pas répondu.'
      : f.verdictLead && optionOf(f, id).of ? `Vous aviez choisi l’attitude ${optionOf(f, id).of}.` : `Vous aviez répondu : ${optionLabel(f, id)}.`);
    function linesReview() {
      // Le rôle de chaque réplique, dit par un verbe : « a dit », « a répondu ».
      const said = line => `${esc(line.label || '')} ${line.who === 'seller' ? 'a répondu' : 'a dit'}`;
      const groups = [];
      cases.forEach((c, i) => {
        const talk = [].concat(c.reviewScene || []).flatMap(b => b.dialogue || []);
        const before = talk.length > 1 ? talk[talk.length - 2] : null;
        const judged = talk[talk.length - 1];
        const key = before ? before.text : `cas${i}`;
        let g = groups.find(x => x.key === key);
        if (!g) groups.push(g = { key, before, rows: [] });
        fieldsOf(i).filter(f => f.type === 'choice' && [].concat(f.answer || []).length).forEach(f => {
          const accepted = [].concat(f.answer);
          const ok = accepted.includes(val(i, f));
          /* Deux informations à ne pas confondre : la réplique jugée est-elle
           * bonne (étiquette à côté d'elle, `goodWhen`), et l'apprenant a-t-il
           * vu juste (une ligne à part, qui lui parle, avec sa pastille). */
          const good = f.goodWhen ? accepted.some(id => [].concat(f.goodWhen).includes(id)) : null;
          // `tags` : une étiquette précise par bonne réponse (« À éviter : elle juge… »).
          const tagText = (f.tags && accepted.map(id => f.tags[id]).find(Boolean)) || (good ? (f.goodLabel || 'La bonne attitude') : (f.badLabel || 'Une maladresse'));
          const tag = good === null ? '' : `<span class="fm-ltag ${good ? 'is-good' : 'is-bad'}">${esc(tagText)}</span>`;
          g.rows.push(`<li class="fm-lrow">
            <p class="fm-lreply">${judged ? `${said(judged)} : « ${esc(judged.text)} »` : esc(c.tab || '')}${tag}</p>
            <p class="fm-lwhy"><strong>${esc(verdictOf(f, accepted))}</strong> ${esc(f.why || '')}</p>
            <p class="fm-lyou ${ok ? 'is-ok' : 'is-ko'}"><span class="fm-lmark" aria-hidden="true">${icon(ok ? 'check' : 'close', { size: 12, strokeWidth: 3 })}</span>${esc(ok ? (f.rightLabel || 'Vous l’aviez bien repéré.') : yoursOf(f, val(i, f)))}</p></li>`);
        });
      });
      return `<div class="fm-lines">${groups.map(g => `<section class="fm-lgroup">
          ${g.before ? `<p class="fm-lsaid"><span>${said(g.before)}</span>« ${esc(g.before.text)} »</p>` : ''}
          <ul>${g.rows.join('')}</ul></section>`).join('')}</div>`;
    }

    /* Corrigé d'un e-mail écrit partie par partie (content.mailSteps) : votre
     * e-mail et un modèle possible côte à côte, puis une ligne par partie
     * (« Au point », ou un seul conseil). Rien d'autre. */
    function mailReview() {
      const fields = fieldsOf(0);
      const subj = fields.find(f => f.id === 'subject');
      const body = fields.filter(f => f.id !== 'subject');
      const box = (subject, lines) => `<div class="mr-mail"><p class="fs-mail-bar"><i></i><i></i><i></i><span>${esc(content.mailSteps.title || 'Message')}</span></p>
          <p class="fs-mail-line"><b>Objet</b><span>${esc(subject)}</span></p>
          <div class="mr-body">${lines.filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('')}</div></div>`;
      const rows = fields.map(f => {
        const i = blocOf(key, k(0, f));
        const b = i >= 0 ? ouvert().blocOf(key, i) : null;
        const miss = b ? (b.lines || []).filter(l => l.kind !== 'ok') : [];
        const ok = b ? miss.length === 0 : kit().filled(val(0, f));
        const tip = miss[0] ? (miss[0].conseil || miss[0].nom) : (ok ? '' : 'À écrire.');
        return `<li class="mr-row ${ok ? 'is-ok' : 'is-ko'}"><span class="mr-mark">${icon(ok ? 'check' : 'close', { size: 12, strokeWidth: 3 })}</span><strong>${esc(f.label)}</strong><span class="mr-tip">${ok ? 'Au point' : esc(tip)}</span></li>`;
      }).join('');
      return `${reviewHead()}<section class="k-panel mr">
          <div class="mr-pair">
            <div><p class="mr-label">Votre modèle</p>${box(subj ? val(0, subj) : '', body.map(f => val(0, f)))}</div>
            <div class="is-model"><p class="mr-label">Un modèle possible</p>${box(subj ? subj.model : '', body.map(f => f.model))}</div>
          </div>
          <h3 class="mr-h">Partie par partie</h3>
          <ul class="mr-rows">${rows}</ul>
        </section>${kit().keyPoint(content.keyPoint)}${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`;
    }

    function adReview() {
      const fields = fieldsOf(0);
      const rows = fields.map(f => {
        const i = blocOf(key, k(0, f));
        const b = i >= 0 ? ouvert().blocOf(key, i) : null;
        const miss = b ? (b.lines || []).filter(l => l.kind !== 'ok') : [];
        const ok = b ? miss.length === 0 : kit().filled(val(0, f));
        const tip = miss[0] ? (miss[0].conseil || miss[0].nom) : (ok ? '' : 'À écrire.');
        return `<li class="mr-row ${ok ? 'is-ok' : 'is-ko'}"><span class="mr-mark">${icon(ok ? 'check' : 'close', { size: 12, strokeWidth: 3 })}</span><strong>${esc(f.label)}</strong><span class="mr-tip">${ok ? 'Au point' : esc(tip)}</span></li>`;
      }).join('');
      return `${reviewHead()}<section class="k-panel mr">
          <div class="mr-pair">
            <div><p class="mr-label">Votre annonce</p>${adBody(fields, -1, null, g => val(0, g))}</div>
            <div class="is-model"><p class="mr-label">Une annonce possible</p>${adBody(fields, -1, null, g => g.model || '')}</div>
          </div>
          <h3 class="mr-h">Rubrique par rubrique</h3>
          <ul class="mr-rows">${rows}</ul>
        </section>${kit().keyPoint(content.keyPoint)}${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`;
    }

    function reviewScreen() {
      if (content.review) return accordionReview();
      if (content.mailSteps) return mailReview();
      if (content.adSteps) return adReview();
      return reviewHead() + (content.reviewIntro && content.reviewLayout === 'rows' ? `<details class="fm-review-intro is-folded"><summary class="fm-review-intro-label">${icon('users', { size: 18 })}<span>Relire ${esc((content.reviewIntroTitle || 'la situation').toLowerCase().replace(/^l’/, 'l’'))}</span></summary>${scene(content.reviewIntro)}</details>` : '') + (content.reviewIntro && content.reviewLayout !== 'rows' ? `<section class="fm-review-intro">${content.reviewIntroTitle ? `<p class="fm-review-intro-label">${icon('users', { size: 18 })}<span>${esc(content.reviewIntroTitle)}</span></p>` : ''}${scene(content.reviewIntro)}</section>${content.reviewListTitle ? `<h2 class="fm-review-list-title">${esc(content.reviewListTitle)}</h2>` : ''}` : '') + cases.map((c, i) => {
        const fields = fieldsOf(i);
        if (!fields.length && !c.model && !c.lesson) return '';
        // `reviewDialogue: 'seller'` : au corrigé, seule la réponse du vendeur est redite
        // (la réplique du client, commune à tous les cas, est en tête : `reviewIntro`).
        const shownScene = [].concat(Array.isArray(c.reviewScene) ? c.reviewScene : (c.scene || content.scene || [])).filter(b => b.quote || b.info || b.dialogue || b.facts || b.person)
          .map(b => (b.dialogue && content.reviewDialogue ? Object.assign({}, b, { dialogue: b.dialogue.filter(line => line.who === content.reviewDialogue) }) : b));
        const sceneHtml = c.reviewScene !== false && shownScene.length ? scene(shownScene) : '';
        // Un onglet qui se contente de répéter « Situation 2 » n'est pas redit.
        const noun = `${content.caseNoun || 'Cas'} ${i + 1}`;
        const heading = c.tab && c.tab !== noun ? `${noun} · ${c.tab}` : noun;
        /* `reviewLayout: 'rows'` : un corrigé léger. Le client en une ligne,
         * puis une ligne par champ : votre réponse (mots repérés, petites
         * coches, note) à gauche, la réponse possible à droite. */
        // `reviewLayout: 'lines'` : le corrigé est dressé à part (linesReview), regroupé.
        if (content.reviewLayout === 'lines' && !c.reviewRows) return '';
        if (content.reviewLayout === 'rows' || c.reviewRows) {
          // La réplique du client : une citation, ou la phrase posée sur une image.
          const said = [].concat(c.scene || []).map(b => (b.quote ? b : b.say ? { quote: b.say, speaker: b.sayLabel } : null)).find(Boolean);
          const person = [].concat(c.scene || []).find(b => b.person);
          const MARK = { ok: '<svg class=coche viewBox=0,0,24,24 width=1em height=1em aria-hidden=true style=display:inline-block;vertical-align:-.14em><path d=M5,12.5l4.6,4.6L19,7.5 fill=none stroke=currentColor stroke-width=3.2 stroke-linecap=round stroke-linejoin=round /></svg>', part: '◐', miss: '○', warn: '!' };
          const row = f => {
            if (f.type === 'choice') {
              const accepted = [].concat(f.answer || []);
              const ok = accepted.includes(val(i, f));
              const yours = val(i, f) ? `<p class="fm-rv-pick ${accepted.length ? (ok ? 'is-ok' : 'is-ko') : ''}">${accepted.length ? `<span class="fm-rv-mark" aria-hidden="true">${icon(ok ? 'check' : 'close', { size: 12, strokeWidth: 3.2 })}</span>` : ''}${esc(optionLabel(f, val(i, f)))}${accepted.length ? `<span class="sr-only">${ok ? ' : bonne réponse' : ' : à revoir'}</span>` : ''}</p>` : '<p class="result-answer-text is-empty"><em>Non renseigné.</em></p>';
              const model = accepted.length ? `<p><strong>${esc(accepted.map(id => optionLabel(f, id)).join(' ou '))}</strong>${f.why ? `<br>${esc(f.why)}` : ''}</p>` : '';
              return `<div class="fm-rv-row">
                <p class="fm-rv-label">${esc(f.label)}</p>
                <div class="fm-rv-you">${yours}</div>
                <div class="fm-rv-model">${model}</div>
              </div>`;
            }
            const text = val(i, f);
            const b = blocOf(key, k(i, f));
            const bloc = b >= 0 && ouvert() ? ouvert().blocOf(key, b) : null;
            const pts = bloc && bloc.max && kit().filled(text) ? Math.round(bloc.earned / bloc.max * 10 * 2) / 2 : null;
            const marks = bloc && kit().filled(text) ? `<ul class="fm-rv-marks">${bloc.lines.map(item => {
              const tip = item.kind === 'ok' ? '' : item.kind === 'warn' ? `Repéré : ${(item.found || []).map(w => `« ${w} »`).join(', ')}. ${item.conseil || ''}` : (item.conseil || '');
              return `<li class="is-${item.kind}" ${tip ? `tabindex="0" data-tip="${esc(tip)}"` : ''}><span aria-hidden="true">${MARK[item.kind] || ''}</span>${esc(item.nom)}</li>`;
            }).join('')}</ul>` : '';
            const yours = b >= 0 && ouvert() ? ouvert().quote(key, b, text) : (kit().filled(text) ? `<p class="result-answer-text">« ${esc(text)} »</p>` : '<p class="result-answer-text is-empty"><em>Non renseigné.</em></p>');
            return `<div class="fm-rv-row">
              <p class="fm-rv-label">${esc(f.label)}${pts !== null ? `<span class="fm-rv-pts"><b>${String(pts).replace('.', ',')}</b> / 10</span>` : ''}</p>
              <div class="fm-rv-you">${yours}${marks}</div>
              <div class="fm-rv-model">${f.model ? `<p>${esc(f.model)}</p>` : ''}</div>
            </div>`;
          };
          return `<section class="k-panel fm-review is-rows">
            <p class="k-label">${esc(heading)}</p>
            ${said ? `<p class="fm-rv-said"><span>${esc(said.speaker || 'Le client')}</span> « ${esc(said.quote)} »</p>` : person ? `<p class="fm-rv-said is-person">${esc(person.person.name || '')}${person.person.role ? `, ${esc(person.person.role.charAt(0).toLowerCase() + person.person.role.slice(1))}` : ''}</p>` : ''}
            <div class="fm-rv-head" aria-hidden="true"><span></span><span>Votre réponse</span><span>Une réponse possible</span></div>
            ${fields.map(row).join('')}
          </section>`;
        }
        // Les champs courts (un mot, une date) se lisent en tableau.
        const compact = fields.length > 2 && fields.every(f => f.type !== 'choice' && f.type !== 'chips' && blocOf(key, k(i, f)) < 0);
        // Deux décisions ou plus (choix avec réponse attendue) : une ligne chacune.
        const decisions = fields.filter(f => f.type === 'choice' && [].concat(f.answer || []).length);
        // Le corrigé du cas sert de réponse possible quand un seul champ est noté.
        const scored = fields.filter(f => blocOf(key, k(i, f)) >= 0);
        const caseModel = scored.length === 1 && !scored[0].model ? c.model : '';
        if (compact) {
          const shownOf = f => (f.type === 'select' ? ((f.options.find(o => (o.id || o) === val(i, f)) || {}).label || val(i, f)) : val(i, f));
          return `<section class="k-panel fm-review">
            ${n > 1 ? `<p class="k-label">${esc(heading)}</p>` : ''}
            <table class="fm-review-table"><thead><tr><th scope="col"></th><th scope="col">Votre réponse</th><th scope="col">Une réponse possible</th></tr></thead>
              <tbody>${fields.map(f => `<tr><th scope="row">${esc(f.label)}</th><td>${esc(shownOf(f))}</td><td>${f.model ? esc(f.model) : ''}</td></tr>`).join('')}</tbody></table>
          </section>`;
        }
        return `<section class="k-panel fm-review">
          ${n > 1 ? `<p class="k-label">${esc(heading)}</p>` : ''}
          ${c.title ? `<h3 class="fm-review-title">${esc(c.title)}</h3>` : ''}
          ${sceneHtml && (n > 1 || Array.isArray(c.reviewScene)) ? `<div class="fm-review-scene">${sceneHtml}</div>` : ''}
          ${decisions.length > 1 ? `<div class="k-pick-pair">${decisions.map(f => pick(i, f, true)).join('')}</div>` : ''}
          ${fields.map(f => {
            if (f.type === 'choice') {
              const accepted = [].concat(f.answer || []);
              if (!accepted.length) return `<p class="review-line">${esc(f.label)} : <strong>${esc(optionLabel(f, val(i, f)))}</strong></p>`;
              if (decisions.length > 1) return '';
              return `${pick(i, f)}${f.why ? kit().explain(f.why) : ''}`;
            }
            if (f.type === 'chips' && f.answer) return chipsReview(i, f);
            if (f.type === 'chips') {
              const labels = chips(i, f).map(id => (f.options.find(o => o.id === id) || {}).label).filter(Boolean);
              return `<p class="review-line">${esc(f.label)} : <strong>${esc(labels.join(' · ') || 'aucun')}</strong></p>`;
            }
            const shown = f.type === 'select' ? ((f.options.find(o => (o.id || o) === val(i, f)) || {}).label || val(i, f)) : val(i, f);
            const b = blocOf(key, k(i, f));
            if (b >= 0) {
              const group = blocFields(key, b);
              if (group.length === 1) return ouvert().answer(key, b, { title: f.label || 'Votre réponse', text: shown, model: f.model || caseModel });
              // Un bloc qui lit plusieurs champs : chaque champ surligné, puis les coches une fois.
              const last = group[group.length - 1] === k(i, f);
              return `<div class="open-answer"><p class="open-answer-title">${esc(f.label || 'Votre réponse')}</p>${ouvert().quote(key, b, shown, undefined, [k(i, f)])}${last ? ouvert().expected(key, b) : ''}${f.model ? ouvert().model(f.model) : ''}</div>`;
            }
            return `<div class="fm-review-pair ${f.model ? '' : 'is-single'}">${kit().yours(f.label || 'Votre réponse', shown)}${f.model ? kit().model(f.modelLabel || 'Une réponse possible', f.model) : ''}</div>`;
          }).join('')}
          ${c.model && !caseModel ? kit().model(content.modelLabel || 'Une réponse possible', c.model) : ''}
          ${c.lesson ? ex().inlineNote(c.lesson, 'neutral') : ''}
        </section>`;
      }).join('') + (content.reviewLayout === 'lines' ? linesReview() : '') + `${kit().keyPoint(content.keyPoint)}${core().feedbackBox()}<div class="k-utility">${kit().reset()}</div>`;
    }

    function screen() {
      const reviewing = ex().reviewing();
      const at = current();
      if (!reviewing && ex().value('case') !== at) ex().setValue('case', at);
      if (!reviewing && at < n && !seenList().includes(at)) ex().setValue('seen', [...seenList(), at]);
      return `<div class="k-page fm-page ${content.className || ''}">
        ${kit().head({ eyebrow: content.eyebrow, title: content.title, subtitle: content.subtitle,
          aside: `${content.fieldSteps ? '' : content.stepper && !reviewing ? stepper(at) : n > 1 || content.countLabel ? `<p class="k-count fm-count is-progress" data-live="fm-progress">${progressLine()}</p>` : ''}${content.reread && !reviewing ? `<button type="button" class="text-button with-icon tour-replay k-reread" data-act="dialog" data-dialog="reread">${icon('document', { size: 18 })}<span>${esc(content.reread.label || 'Relire le document')}</span></button>` : ''}${content.tour && !reviewing ? (introButton(content) || (at === SELF ? kit().contextButton() : '')) + kit().tourButton() : ''}` })}
        ${content.side && !reviewing && !content.stepper ? `<div class="k-panel fm-side">${scene(content.side)}</div>` : ''}
        ${reviewing ? reviewScreen() : `${tabs(at)}<form novalidate class="fm-form">${casePanel(at)}</form>`}
        ${reviewing ? '' : kit().utility(content.lock || 'Corrigé disponible après validation')}
      </div>`;
    }

    function caseErrors(values, i) {
      const fields = fieldsOf(i);
      if (!fields.length) return [];
      return fields.filter(f => !f.optional && !(f.type === 'chips'
        ? (Array.isArray(values[k(i, f)]) ? values[k(i, f)] : []).length >= (f.min || 1)
        : kit().filled(values[k(i, f)])))
        .map(f => ({ key: k(i, f), message: `${n > 1 ? `${content.caseNoun || 'Cas'} ${i + 1} : ` : ''}${f.type === 'chips' && f.min > 1 ? `choisissez au moins ${f.min} éléments` : f.type === 'choice' || f.type === 'select' ? 'faites un choix' : 'complétez'} « ${f.label || f.placeholder} ».` }));
    }

    function validate(values) {
      if (content.fieldSteps) {
        const own = caseErrors(values, 0).filter(e => e.key === k(0, fieldsOf(0)[fieldAt()]));
        return own.length ? own : caseErrors(values, 0);
      }
      const at = current();
      if (content.oneField && at !== SELF && fieldsOf(at).length) {
        // Seule la question affichée est vérifiée ; la suivante vient ensuite.
        const one = caseErrors(values, at).filter(e => e.key === k(at, fieldsOf(at)[subAt(at)]));
        if (one.length) return one;
        if (subMore(at)) return [];
      }
      const own = at === SELF ? [] : caseErrors(values, at);
      if (own.length) return own;
      const missing = cases.findIndex((_, i) => !complete(i) && i !== at);
      if (missing !== -1) return [{ key: 'case', message: `Complétez aussi : ${cases[missing].tab}.` }];
      if (!selfOn || at !== SELF) return [];
      const unrated = content.selfCheck.rows.findIndex((_, i) => !values[`self${i}`]);
      return unrated === -1 ? [] : [{ key: `self${unrated}`, message: `Évaluez chacune des ${content.selfCheck.rows.length} lignes.` }];
    }

    function intercept(values) {
      if (content.fieldSteps) {
        // La partie en cours remplie : on passe à la suivante, puis, depuis
        // la dernière, au premier champ resté vide. Tout est rempli : on valide.
        const fields = fieldsOf(0);
        const j = fieldAt();
        const open = g => g.optional || kit().filled(values[k(0, g)]);
        if (!open(fields[j])) return false;
        if (j < fields.length - 1) { ex().setValue('fstep', j + 1); return true; }
        const gap = fields.findIndex(g => !open(g));
        if (gap === -1) return false;
        ex().setValue('fstep', gap);
        return true;
      }
      const at = current();
      if (at !== SELF && subMore(at) && kit().filled(values[k(at, fieldsOf(at)[subAt(at)])])) {
        ex().setValue(`fsub${at}`, subAt(at) + 1);
        return true;
      }
      if (at === SELF || caseErrors(values, at).length) return false;
      if (!fieldsOf(at).length) ex().setValue(k(at, 'read'), true);
      // Le cas suivant encore incomplet, sinon le premier qui l'est.
      const after = cases.findIndex((_, j) => j > at && !complete(j));
      const target = after !== -1 ? after : cases.findIndex((_, j) => !complete(j));
      if (target === -1 && selfOn) { ex().setValue('case', SELF); return true; }
      if (target === -1) return false;
      ex().setValue('case', target);
      return true;
    }

    const feedback = () => [content.feedback || 'Comparez vos réponses au corrigé.'];

    kit().on({
      'fm-case': el => { ex().setValue('case', Number(el.dataset.index)); if (content.oneField) ex().setValue(`fsub${el.dataset.index}`, null); kit().commit(); },
      'fm-sub': el => { ex().setValue(`fsub${current()}`, Number(el.dataset.index)); kit().commit(); },
      ...mediaHandlers,
      'fm-field': el => { ex().setValue('fstep', Number(el.dataset.index)); kit().commit(); },
      'fm-choice': el => { ex().setValue(el.dataset.key, el.dataset.id); kit().commit(); },
      'fm-chip': el => {
        const list = Array.isArray(ex().value(el.dataset.key)) ? ex().value(el.dataset.key).slice() : [];
        const at = list.indexOf(el.dataset.id);
        if (at === -1) list.push(el.dataset.id); else list.splice(at, 1);
        ex().setValue(el.dataset.key, list);
        kit().commit();
      },
      'fm-token': el => {
        const target = lastFocus && root.document.body.contains(lastFocus) ? lastFocus : core().$('.fm-main textarea, .fm-main input[type="text"], .fs-panel textarea, .fs-panel input[type="text"]');
        if (!target) return;
        const start = target.selectionStart ?? target.value.length;
        const before = target.value.slice(0, start), after = target.value.slice(target.selectionEnd ?? start);
        // Une espace sépare le champ des mots voisins ; le curseur se place après.
        const token = `${before && !/\s$/.test(before) ? ' ' : ''}${el.dataset.token}${/^\s/.test(after) ? '' : ' '}`;
        target.value = `${before}${token}${after}`;
        ex().setValue(target.dataset.field, target.value);
        ex().changed();
        target.focus();
        target.setSelectionRange(before.length + token.length, before.length + token.length);
      }
    });
    if (root.document && typeof root.document.addEventListener === 'function') {
      // Nouveau canal choisi : l'aperçu bascule aussitôt.
      root.document.addEventListener('change', event => {
        const field = event.target && event.target.dataset && event.target.dataset.field;
        if (!field) return;
        root.document.querySelectorAll(`.fm-skin[data-skin-for="${field}"]`).forEach(el => { el.dataset.skin = event.target.value || 'none'; });
      });
      root.document.addEventListener('focusin', event => {
        if (event.target.matches && event.target.matches('.fm-main textarea, .fm-main input[type="text"], .fs-panel textarea, .fs-panel input[type="text"]')) lastFocus = event.target;
      });
    }
    kit().live(() => {
      const at = current();
      const parts = { 'fm-count': countLine(), 'fm-progress': progressLine() };
      if (at === SELF) return parts;
      fieldsOf(at).filter(f => f.type === 'chips').forEach(f => { parts[`chips-${k(at, f)}`] = chipsLine(at, f); });
      return parts;
    });
    // Les textes de la situation (tous les cas) : une réponse qui les recopie est plafonnée.
    // Les faits donnés à côté du champ (`fact`, « Dans la fiche de poste ») en
    // font partie : recopier la fiche n'est pas rédiger (remarque du 25/11).
    root.AtelierSourceText = () => cases.flatMap(c => sceneTexts(c.scene))
      .concat(cases.flatMap((c, i) => fieldsOf(i).map(f => f.fact).filter(Boolean)))
      .concat(sceneTexts(content.scene), sceneTexts(content.side), sceneTexts(content.reviewIntro), content.reread ? sceneTexts(content.reread.scene) : []);
    const dialogTable = {};
    // `reread` : le document entier (un entretien…), relu dans une fenêtre.
    if (content.reread) dialogTable.reread = { title: content.reread.title, html: scene(content.reread.scene) };
    if (content.hint) dialogTable.hint = { title: content.hintLabel || 'Un repère', html: `<p>${esc(content.hint)}</p>` };
    cases.forEach((c, i) => { if (c.hint) dialogTable[`hint${i}`] = { title: content.hintLabel || 'Un repère', html: `<p>${esc(c.hint)}</p>` }; });
    if (content.resources) dialogTable.resources = { title: content.resourcesTitle || 'Vos ressources', html: `<ul class="dialog-list">${content.resources.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` };
    kit().dialogs(dialogTable);

    if (content.welcome) kit().context(content.welcome.rows, content.welcome.title);
    // À l'arrivée sur l'auto-évaluation : ce qu'on a sous les yeux.
    if (selfOn) kit().selfContext('.fm-reread', [
      ['eye', 'Ce que vous voyez', [`En haut, vos réponses aux ${n} cas, telles que vous les avez écrites.`, `En dessous, les ${content.selfCheck.rows.length} critères à vérifier.`]],
      ['list', 'Ce qui vous est demandé', 'Relisez vos réponses. Pour chaque critère, répondez « Oui », « En partie » ou « Pas encore ».'],
      ['checkCircle', 'Ensuite', 'Le corrigé s’affiche, avec votre score.']
    ]);
    // Onglets en pastilles remplacés par la barre de progression à flèches :
    // l'étape de visite qui présentait les onglets présente cette barre.
    const tourSteps = content.tour && navBar
      ? content.tour.map(step => (/\.fm-tabs\b/.test(step.target) ? Object.assign({}, step, { target: '.fm-count.is-progress', text: `${step.text} Passez de l’une à l’autre avec les flèches, ou en cliquant sur la barre.` }) : step))
      : content.tour;
    if (tourSteps) kit().tour(key, tourSteps);
    ex().mount(key, { screen, validate, intercept, feedback, compactFeedback: true });
  }

  root.AtelierMounts = Object.freeze({ scene, mailView, mountDeck, mountMatch, mountCompare, mountForm });
})(globalThis);
