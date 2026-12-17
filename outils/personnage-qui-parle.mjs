// Le personnage qui parle : une page pour faire parler le personnage sur N'IMPORTE QUEL audio reçu des cours.
//   node outils/personnage-qui-parle.mjs   →   repertoire/personnage-qui-parle.html (page interne, jamais publiée)
// Lit tous les script-audio.md (comme l'onglet « Audios à fournir » du répertoire), garde les audios déjà reçus,
// et les intègre à la page (en base64, pour qu'elle marche en double-clic, sans serveur).
// Modèle de la page : outils/personnage-qui-parle/modele.html ; le personnage et ses expressions :
// outils/personnage-qui-parle/expressions-personnage.html (la planche d'expressions, d'où viennent les bouches, yeux et sourcils) ;
// les personnages : outils/personnage-qui-parle/personnages/*.svg (réglages dans PERSOS du modèle).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url)), RACINE = join(ICI, '..'), SORTIE = join(RACINE, 'repertoire');
const fichiers = (d, ok, r = []) => { for (const n of readdirSync(d)) { if (/^(node_modules|\.git|repertoire)$/.test(n)) continue; const p = join(d, n); statSync(p).isDirectory() ? fichiers(p, ok, r) : ok(p) && r.push(p); } return r; };
const net = t => t.replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim();

const catalogue = [];
for (const md of fichiers(RACINE, p => p.endsWith(sep + 'script-audio.md'))) {
  const dos = dirname(md), src = readFileSync(md, 'utf8');
  const titre = ((src.match(/^#\s+(.*)$/m) || [])[1] || '').replace(/^Script audio\s*[·:-]\s*/i, '').trim() || dos.split(sep).pop();
  // le cours : le dossier qui le porte (management-inclusif/styles-de-management → « Styles de management »)
  const segs = relative(RACINE, dos).split(sep).filter(x => !/^(management-inclusif|interactifs|videos)$/.test(x));
  const cours = (segs[0] || '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
  const lignes = src.split(/\r?\n/).filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l));
  if (!lignes.length) continue;
  const tete = lignes[0].split('|').slice(1, -1).map(x => x.trim().toLowerCase());
  const iTexte = tete.findIndex(h => h.startsWith('texte à dire')), iFichier = tete.findIndex(h => h === 'fichier'), iEcran = tete.findIndex(h => h === 'écran' || h === 'scène');
  if (iTexte < 0) continue;
  const rangs = lignes.slice(1).map(l => l.split('|').slice(1, -1).map(x => x.trim()));
  const ajouter = (fichier, ecran, texte) => {
    const p = join(dos, fichier);
    if (!existsSync(p)) return; // pas encore reçu
    catalogue.push({ cours, quoi: titre, ecran, chemin: relative(RACINE, p).split(sep).join('/'), texte, audio: 'data:audio/mpeg;base64,' + readFileSync(p).toString('base64') });
  };
  if (iFichier >= 0) for (const r of rangs) ajouter(r[iFichier].replace(/`/g, ''), r[iEcran] || '', net(r[iTexte]));
  else ajouter('audio/voix.mp3', 'toute la vidéo', rangs.map(r => net(r[iTexte])).join(' '));
}
catalogue.sort((a, b) => (a.cours + a.quoi).localeCompare(b.cours + b.quoi, 'fr'));

// le personnage (SVG) et ses pièces (bouches, yeux, sourcils), pris dans la planche d'expressions
const E = readFileSync(join(ICI, 'personnage-qui-parle', 'expressions-personnage.html'), 'utf8');
// les personnages : un SVG par personnage dans outils/personnage-qui-parle/personnages/ (emplacements #yeux, #sourcils, #bouche)
const DOS_P = join(ICI, 'personnage-qui-parle', 'personnages');
const modeleSvg = readdirSync(DOS_P).filter(n => n.endsWith('.svg')).map(n => readFileSync(join(DOS_P, n), 'utf8')).join('\n');
const pieces = E.slice(E.indexOf('// ---------- Les pièces du visage'), E.indexOf('const PAROLE'));
const page = readFileSync(join(ICI, 'personnage-qui-parle', 'modele.html'), 'utf8')
  .replace('@@MODELE@@', () => modeleSvg).replace('@@PIECES@@', () => pieces).replace('@@CATALOGUE@@', () => JSON.stringify(catalogue));
if (!existsSync(SORTIE)) mkdirSync(SORTIE);
writeFileSync(join(SORTIE, 'personnage-qui-parle.html'), page);
console.log(catalogue.length + ' audios reçus intégrés → repertoire/personnage-qui-parle.html');
for (const a of catalogue) console.log(' · ' + a.cours + ' · ' + a.quoi + (a.ecran ? ' · ' + a.ecran : '') + ' (' + a.texte.split(' ').length + ' mots)');
