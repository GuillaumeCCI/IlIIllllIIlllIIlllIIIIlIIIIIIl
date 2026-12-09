/* CORRIGÉ DES RÉPONSES OUVERTES · le modèle validé sur S1 A et S1 B.
 *
 * Une petite aide partagée par les écrans du module :
 *   - le score estimatif en tête (« Votre score estimatif ») ;
 *   - une ligne par réponse : à gauche le numéro, le titre, la phrase de
 *     l'apprenant (mots repérés surlignés), puis « Ce qu'on attend dans
 *     votre réponse » ; à droite l'encadré neutre « Une réponse possible ».
 *     La couleur du numéro suit le score de la réponse ;
 *   - le tableau « Votre autoévaluation, critère par critère », en haut du
 *     corrigé, sous le score.
 * La grille de l'exercice (js/grilles.js) porte `integre: true` : le moteur
 * n'affiche plus le score à part dans le pavé du bas.
 * Styles : extras.css (.an-*). Sans indicateur (tests), le texte s'affiche tel quel.
 */
(() => {
  'use strict';
  const core = () => window.AtelierCore;
  const analyse = () => window.AtelierAnalyse;
  const esc = value => core().esc(value);

  // Le score de l'exercice, ou null (pas de grille, pas d'indicateur).
  function score(key, values) {
    const grid = window.ATELIER_GRILLES && window.ATELIER_GRILLES[key];
    return grid && analyse() ? analyse().score(grid, values) : null;
  }

  // La couleur suit le résultat : tout trouvé, rien trouvé, entre les deux.
  function toneOf(bloc) {
    if (!bloc) return 'neutral';
    const lines = bloc.lines.filter(l => l.kind !== 'warn');
    const ok = lines.filter(l => l.kind === 'ok').length;
    return ok === lines.length ? 'good' : ok === 0 ? 'bad' : 'neutral';
  }

  /* Le score d'un seul cas (exercice à plusieurs clients) : le bloc i de la
   * grille, ou les blocs listés ([2, 3]), seuls, pour que les cas pas encore
   * traités ne comptent pas. */
  function scoreCase(key, i, values) {
    const grid = window.ATELIER_GRILLES && window.ATELIER_GRILLES[key];
    const blocs = grid ? [].concat(i).map(n => grid.blocs[n]).filter(Boolean) : [];
    return blocs.length && analyse() ? analyse().score({ blocs }, values) : null;
  }

  /* En tête du corrigé, « Le bilan de votre activité » (modèle validé) : un
   * anneau pour le score ; avec `self` (les options de compare()), un
   * second pour l'auto-évaluation, et le tableau critère par critère dans
   * une fenêtre, derrière un bouton bleu nuit. */
  const POINTS = { oui: 2, partie: 1, non: 0 };
  function head(result, self) {
    if (!result) return self ? compareTable(self) : '';
    const more = [];
    let band = '';
    if (self) {
      const grades = self.rubric.map((_, i) => gradeFn(self)(i));
      more.push({ n: grades.reduce((sum, g) => sum + (POINTS[g.id] || 0), 0), total: self.rubric.length * 2, label: 'votre auto-évaluation' });
      band = `<div class="an-detail-band"><p>Votre avis, critère par critère, face à ce que l’outil a repéré dans votre texte.</p>
          <button type="button" class="button primary an-detail-open">${core().icon('document', { size: 18 })}<span>Voir mon auto-évaluation</span></button>
          <template class="an-detail-body">${compareTable(self)}</template></div>`;
    }
    const bilan = analyse().head(result, more);
    return band ? bilan.replace(/<\/section>\s*$/, `${band}</section>`) : bilan;
  }
  // Un seul écouteur pour la page : le bouton ouvre le tableau en fenêtre.
  document.addEventListener('click', event => {
    const button = event.target.closest && event.target.closest('.an-detail-open');
    if (!button) return;
    const body = button.parentElement.querySelector('.an-detail-body');
    if (body) core().openDialog('Votre auto-évaluation, critère par critère', body.innerHTML);
  });

  // La réponse de l'apprenant, mots repérés surlignés ; `text` sans score.
  const answer = (bloc, text) => (bloc ? analyse().answer(bloc) : esc(text));

  /* Un morceau de la réponse d'un bloc qui lit plusieurs champs (un
   * argument parmi d'autres) : ses mots repérés, et eux seuls. */
  function part(bloc, text) {
    const piece = String(text ?? '').trim();
    if (!bloc) return esc(piece);
    const at = bloc.text.indexOf(piece);
    if (at < 0 || !piece) return esc(piece);
    const end = at + piece.length;
    const marks = bloc.marks.filter(([a, b]) => a >= at && b <= end).map(([a, b, kind]) => [a - at, b - at, kind]);
    return analyse().answer({ text: piece, marks });
  }

  // Ce qu'on attend dans la réponse, sous la phrase (sans répéter le texte).
  const expect = bloc => (bloc ? analyse().lines(bloc, { withText: false }) : '');

  /* Une ligne du corrigé. `yours` : le HTML de la réponse (par défaut, la
   * phrase surlignée entre guillemets) ; `model` : un texte ou une liste de
   * paragraphes, ou `modelHtml` déjà prêt ; `extra` : ce qui suit, sur
   * toute la largeur ; `half` : deux colonnes égales (réponses longues). */
  function row({ n, title, bloc, text = '', yours, model, modelHtml, label = 'Une réponse possible', extra = '', half = false }) {
    const paragraphs = (Array.isArray(model) ? model : [model]).filter(Boolean);
    return `<li class="an-row tone-${toneOf(bloc)}${half ? ' is-half' : ''}">
        <div class="an-yours">
          <span class="an-n" aria-hidden="true">${esc(n)}</span>
          <div><h2>${esc(title)}</h2>${yours !== undefined ? yours : `<p>« ${answer(bloc, text)} »</p>`}${expect(bloc)}</div>
        </div>
        <div class="an-verdict">
          <span class="an-mark" aria-hidden="true">${core().icon('lightbulb', { size: 20, strokeWidth: 3 })}</span>
          <div><h3>${esc(label)}</h3>${modelHtml !== undefined ? modelHtml : paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}</div>
        </div>
        ${extra}
      </li>`;
  }
  const rows = list => `<ol class="an-rows">${list.join('')}</ol>`;

  /* L'autoévaluation face au score : pour chaque critère de la grille, ce
   * que l'apprenant a répondu, et ce que le score a repéré sous le même nom,
   * dans le seul bloc évalué. `what` : ce qui est évalué (« votre réponse ») ;
   * `grade` : la réponse de l'apprenant au critère i, { id, label }, quand
   * l'écran n'emploie pas l'échelle commune Oui / En partie / Non. */
  function gradeFn({ selfKey, grade: gradeOf }) {
    const ex = window.AtelierExercise;
    return gradeOf || (i => ex.selfGrades.find(g => g.id === ex.value(selfKey(i))) || { id: 'vide', label: 'Sans réponse' });
  }
  // Ancien appel (tableau posé dans la page) : désormais dans head(result, self).
  const compare = opts => head(null, opts);
  function compareTable(opts) {
    const { rubric, bloc, what } = opts;
    const grade = gradeFn(opts);
    const lines = bloc ? bloc.lines : [];
    const seen = title => {
      const same = lines.filter(l => l.nom === title || l.nom.startsWith(`${title} :`));
      if (!same.length) return '<span class="an-seen is-none">L’outil ne sait pas le repérer : à juger vous-même</span>';
      // Tout repéré : oui ; rien du tout : non ; entre les deux : en partie.
      if (same.every(l => l.kind === 'ok')) return '<span class="an-seen is-ok"><svg class=coche viewBox=0,0,24,24 width=1em height=1em aria-hidden=true style=display:inline-block;vertical-align:-.14em><path d=M5,12.5l4.6,4.6L19,7.5 fill=none stroke=currentColor stroke-width=3.2 stroke-linecap=round stroke-linejoin=round /></svg> Oui</span>';
      if (same.every(l => l.kind === 'miss')) return '<span class="an-seen is-miss">○ Non</span>';
      return '<span class="an-seen is-part">◐ En partie</span>';
    };
    return `<div class="an-compare is-dialog">
        <p class="muted">Ce que vous avez répondu pour ${esc(what)}, face à ce que l’outil a repéré dans votre texte.</p>
        <table><thead><tr><th>Critère</th><th>Votre avis</th><th>Repéré dans votre texte ?</th></tr></thead>
        <tbody>${rubric.map(([title], i) => `<tr><th>${esc(title)}</th><td><span class="self-pill is-${grade(i).id}">${esc(grade(i).label)}</span></td><td>${seen(title)}</td></tr>`).join('')}</tbody></table>
      </div>`;
  }

  window.AtelierCorrige = Object.freeze({ score, scoreCase, toneOf, head, answer, part, expect, row, rows, compare });
})();
