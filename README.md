# L’Atelier Vente · les parcours

Un dépôt, plusieurs parcours d’exercices interactifs. Publié par GitHub Pages à chaque envoi sur GitHub (branche `main`, dossier racine) : https://guillaumecci.github.io/IlIIllllIIlllIIlllIIIIlIIIIIIl/. Le dépôt doit rester public, sinon GitHub Pages (gratuit) s’arrête.

```
atelier-vente/            ← ce dépôt (Documents\atelier-vente)
├── index.html            l’accueil général (liste des parcours, généré)
├── moteur/               UNE copie des fichiers communs à tous les parcours :
│                         scripts (sons, glisser-déposer, exercices…), styles
│                         de base, sons, polices, fonds de chargement
├── atelier-vente/        un parcours
│   ├── index.html        son accueil (généré)
│   ├── integrer.html     liens et codes d’intégration LMS (généré)
│   ├── 1-1-1/            un module : pages, scripts, styles, illustrations,
│   ├── 1-1-2/            tests (tests/) et outils (tools/) du module
│   └── …
├── outils/               assembler.mjs (pages générées), tester.mjs (tests)
└── _redirects            anciennes redirections Netlify, sans effet sur GitHub Pages
```

## Travailler

- **Modifier un exercice** : directement dans `atelier-vente/1-1-x/` (VS Code). Live Server à la racine du dépôt montre tout le site.
- **Après un ajout de module ou un changement de titre** : `npm run assembler` (régénère les accueils et la page « Intégrer »).
- **Tester tout** : `npm test` (ou `npm test -- atelier-vente` pour un seul parcours).
- **Publier** : enregistrer (commit) puis envoyer (push) sur GitHub. Le site en ligne se met à jour seul, en une minute environ.

## Les liens LMS

Un thème d’un module : `https://guillaumecci.github.io/IlIIllllIIlllIIlllIIIIlIIIIIIl/atelier-vente/cadre.html?module=1-1-2&theme=s3`. Le cadre (`atelier-vente/cadre.html`) garde le plein écran d’un exercice à l’autre : le navigateur le quitte à chaque changement de page, et ici seule la page intérieure change. La page `atelier-vente/integrer.html` donne tous les liens : module entier, thème par thème, exercice seul.

## Le moteur commun

Un fichier de `moteur/` sert à tous les modules de tous les parcours : le modifier change tout le site. Un fichier présent dans un module (`js/`, `css/`) reste propre à ce module. Les pages chargent le moteur par `../../moteur/` (accueil d’un module) ou `../../../moteur/` (page d’exercice).

## Réglages communs

- Carte « citation client » : variables `--client-card-*` en fin de `css/extras.css` ; portraits page par page dans `js/catalog.js` (rubrique `portraits`).
- Les captures de contrôle (`captures/`) et les maquettes (`references/`) restent sur l’ordinateur, jamais publiées.

## Paquet SCORM depuis une sauvegarde de la plateforme

`node outils/scorm-depuis-mbz.mjs <sauvegarde .mbz décompressée> <sortie.zip>` fabrique un paquet SCORM 1.2. Par défaut, un seul élément pour la plateforme : le lecteur (`outils/scorm-commun/lecteur.*`), avec notre sommaire en menu burger, flèches, plein écran, et le suivi de chaque activité (statut, score, reprise, 4 096 caractères au plus pour Totara). `--sans "<nom exact>"` laisse une activité hors du paquet (option répétable ; un nom introuvable arrête l’outil). `--facultatif "<nom exact>"` garde une activité (synthèse facultative) sans la compter pour terminer le paquet. Une page d’entraînement vide sur Totara (ou « Texte ») prend son introduction (objectifs, durée) dans `outils/scorm-intros.json` ; une capsule sans description prend ses objectifs dans `outils/scorm-accueils.json`. Dans le sommaire, les entraînements ont un 📝 devant leur nom, les capsules un 🎬. Avec `--multi` : un élément suivi par activité, dans l'ordre des sections (SCORM repris tels quels, pages, fichiers à télécharger, achèvement manuel quand la sauvegarde le prévoit, temps passé). Une page qui affiche nos exercices devient une page suivie (`outils/scorm-commun/activites.js`) : les exercices lui envoient leur état (`atelier-vente:suivi`, depuis `moteur/js/core.js`, relayé par `cadre.html`), elle le transmet à la plateforme (exercices faits, « terminé » quand toute la série est faite, score moyen des bilans, réponses rendues sur un autre ordinateur par `atelier-vente:etat`).
