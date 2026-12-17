// RÉPERTOIRE INTERNE · fabrique, dans repertoire/ (gardé sur l'ordinateur,
// jamais publié : voir .gitignore), quatre pages à ouvrir dans le navigateur :
//   index.html     accueil du répertoire
//   images.html    toutes les images (illustrations, vignettes, fonds) et les icônes
//   activites.html tous les exercices, en vitrine, avec leur vignette
//   videos.html    toutes les vidéos et activités (fiches video.json / interactif.json), par cours
//   audios.html    les audios à fournir : texte à copier, pastille verte (reçu) ou rouge (à fournir)
//   temps.html     le temps passé : mesuré (versions + sessions) et estimé
//
//   node outils/repertoire.mjs
//
// Tout est relu à chaque lancement : catalogues des modules, dossiers
// d'images, icônes du moteur, historique Git, sessions de travail gardées.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync, createReadStream } from 'node:fs';
import { join, relative, extname, basename, dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import vm from 'node:vm';

const RACINE = join(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SORTIE = join(RACINE, 'repertoire');
mkdirSync(SORTIE, { recursive: true });

const PARCOURS = [
  { dossier: 'atelier-vente', nom: 'Techniques de vente', modules: ['1-1-1', '1-1-2', '1-1-3', '1-1-4'] },
  { dossier: 'decouverte-client', nom: 'Découverte client', modules: ['1-2-1', '1-2-2'] },
  { dossier: 'management-inclusif', nom: 'Management inclusif', modules: ['annonce-emploi'] }
];
const IMAGES = new Set(['.webp', '.png', '.jpg', '.jpeg', '.svg', '.gif']);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const url = p => p.split(/[\\/]/).map(encodeURIComponent).join('/');
const ko = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.round(n / 1024) + ' Ko';
const nf = n => Math.round(n).toLocaleString('fr-FR');

function fichiers(dossier, garder = () => true) {
  const out = [];
  if (!existsSync(dossier)) return out;
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    const p = join(dossier, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|captures|references|tests|tools|\.git)$/.test(e.name)) out.push(...fichiers(p, garder)); }
    else if (garder(p)) out.push(p);
  }
  return out;
}

function catalogue(dossierModule) {
  const f = join(dossierModule, 'js', 'catalog.js');
  if (!existsSync(f)) return null;
  const ctx = { window: {} }; ctx.globalThis = ctx;
  try { vm.runInNewContext(readFileSync(f, 'utf8'), ctx); } catch (e) { console.warn('catalogue illisible', f, e.message); return null; }
  return ctx.window.ATELIER_CATALOG || null;
}

// ---------- Inventaire : modules, exercices, images ----------
const modules = [];
for (const p of PARCOURS) for (const m of p.modules) {
  const dossier = join(RACINE, p.dossier, m);
  if (!existsSync(dossier)) continue;
  const cat = catalogue(dossier) || { series: [] };
  const exercices = [];
  const usages = new Map(); // chemin relatif au module -> [libellés]
  const noter = (chemin, quoi) => { if (!chemin) return; const k = chemin.replace(/^\.\.\//, ''); (usages.get(k) || usages.set(k, []).get(k)).push(quoi); };
  noter(cat.commonBackground, 'Fond commun du module');
  for (const s of cat.series || []) {
    noter(s.cover, `Accueil de la série « ${s.label} »`);
    for (const x of s.exercises || []) {
      const nom = `${x.id} · ${x.label}`;
      exercices.push({ parcours: p.nom, module: m, serie: s.label, serieId: s.id, ...x, lien: `../${p.dossier}/${m}/exercices/${x.file}.html` });
      noter(x.thumb, `Vignette de ${nom}`); noter(x.image, `Illustration de ${nom}`); noter(x.background, `Fond de ${nom}`);
    }
  }
  // Images trouvées ailleurs dans le code (écrans sur mesure, contenus, styles)
  const textes = fichiers(dossier, f => /\.(js|css|html)$/.test(f)).map(f => readFileSync(f, 'utf8')).join('\n');
  const images = fichiers(join(dossier, 'assets'), f => IMAGES.has(extname(f).toLowerCase())).map(f => {
    const rel = relative(dossier, f).replace(/\\/g, '/');
    const u = usages.get(rel) || [];
    const ailleurs = !u.length && textes.includes(basename(f, extname(f)));
    return { chemin: f, rel, taille: statSync(f).size, usages: u, ailleurs };
  });
  modules.push({ parcours: p.nom, dossier: p.dossier, module: m, titre: cat.title || m, intro: cat.intro || '', series: cat.series || [], exercices, images });
}
const moteurImages = fichiers(join(RACINE, 'moteur', 'assets'), f => IMAGES.has(extname(f).toLowerCase()))
  .map(f => ({ chemin: f, rel: relative(join(RACINE, 'moteur'), f).replace(/\\/g, '/'), taille: statSync(f).size, usages: [], ailleurs: true }));

const ctxIcones = {}; ctxIcones.globalThis = ctxIcones;
vm.runInNewContext(readFileSync(join(RACINE, 'moteur', 'js', 'icons.js'), 'utf8'), ctxIcones);
const ICONES = ctxIcones.AtelierIcons;

// ---------- Temps : versions Git + sessions de travail ----------
const PAUSE = 20 * 60 * 1000;
const log = execSync('git log --all --no-merges --format=@@%aI --name-only', { cwd: RACINE, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const versions = [];
for (const bloc of log.split('@@').filter(Boolean)) {
  const [date, ...noms] = bloc.trim().split(/\r?\n/).filter(Boolean);
  versions.push({ t: Date.parse(date), fichiers: noms });
}
const zone = f => f.startsWith('moteur/') ? 'Moteur commun' : f.startsWith('outils/') ? 'Outils (SCORM, vérifications)' : f.startsWith('atelier-vente/') ? 'Techniques de vente' : f.startsWith('decouverte-client/') ? 'Découverte client' : f.startsWith('management-inclusif/') ? 'Management inclusif' : 'Autres pages';
const versionsParZone = {};
for (const v of versions) for (const z of new Set(v.fichiers.map(zone))) versionsParZone[z] = (versionsParZone[z] || 0) + 1;

const dossierSessions = join(homedir(), '.claude', 'projects', 'C--Users-Guillaume-THIBAULT-Documents-IlIIllllIIlllIIlllIIIIlIIIIIIl');
const instants = versions.map(v => v.t);
let demandes = 0, premiereSession = Infinity;
if (existsSync(dossierSessions)) {
  for (const f of readdirSync(dossierSessions).filter(n => n.endsWith('.jsonl'))) {
    const rl = createInterface({ input: createReadStream(join(dossierSessions, f), 'utf8'), crlfDelay: Infinity });
    for await (const ligne of rl) {
      const m = ligne.match(/"timestamp":"([^"]+)"/);
      if (!m) continue;
      const t = Date.parse(m[1]);
      if (!Number.isFinite(t)) continue;
      instants.push(t); premiereSession = Math.min(premiereSession, t);
      if (ligne.startsWith('{"parentUuid') || ligne.includes('"type":"user"')) {
        let o; try { o = JSON.parse(ligne); } catch { continue; }
        if (o.type !== 'user' || o.isMeta || o.isSidechain) continue;
        const c = o.message?.content;
        const texte = typeof c === 'string' ? c : Array.isArray(c) && !c.some(b => b.type === 'tool_result') ? c.filter(b => b.type === 'text').map(b => b.text).join(' ') : '';
        if (texte.trim() && !/^\s*(<|\[Request interrupted)/.test(texte)) demandes++;
      }
    }
  }
}
// Début du chantier : l'ancien répertoire (perdu, chiffres relevés sur sa
// capture) couvrait du 30 septembre au 16 octobre. On les ajoute tels quels
// et on ne mesure ici qu'À PARTIR du 17 octobre, pour ne rien compter deux fois.
const ANCIEN = { debut: new Date('2026-09-30T09:00:00'), finJour: Date.parse('2026-10-17T00:00:00'), heures: 41, demandes: 270, jours: 11, illustrations: 210 };
instants.sort((a, b) => a - b);
const recents = instants.filter(t => t >= ANCIEN.finJour);
let mesure = 0;
const jours = new Set();
for (let i = 0; i < recents.length; i++) {
  jours.add(new Date(recents[i]).toLocaleDateString('fr-FR'));
  if (i && recents[i] - recents[i - 1] <= PAUSE) mesure += recents[i] - recents[i - 1];
}
const heuresRecentes = mesure / 3600000;
const heuresMesurees = ANCIEN.heures + heuresRecentes;
const versionsRecentes = versions.filter(v => v.t >= ANCIEN.finJour).length;
// 12 jours retirés du total en jours de 7 h (tuile bleu nuit), à la demande
// de l'utilisateur (07/12/2026) ; les heures et les jours de travail ne bougent pas.
const JOURS_RETIRES = 12;
const nbJours = ANCIEN.jours + jours.size;
demandes += ANCIEN.demandes;
const debut = ANCIEN.debut, fin = new Date(instants[instants.length - 1]);
const toutesImages = [...modules.flatMap(m => m.images), ...moteurImages];
const illustrations = toutesImages.filter(i => /illustrations|accueil|clients|visages|dialogues|cartes|apercus|retours/.test(i.rel)).length;
const fonds = toutesImages.length - illustrations;
// Mêmes règles d'estimation que l'ancien répertoire (30/09 - 16/10) :
// 3 min par illustration retenue, une gardée sur 2 ou 3 ; retouche ~0,6 à 0,8 min
// par fichier ; contenu pédagogique, essais à la main et relectures = 37 à 60 %
// du temps mesuré.
const gen0 = [illustrations * 3 * 2 / 60, illustrations * 3 * 3 / 60];
const ret0 = [toutesImages.length * 0.55 / 60, toutesImages.length * 0.85 / 60];
const cont0 = [heuresMesurees * 0.37, heuresMesurees * 0.6];
// Les 12 jours retirés (84 h) le sont du MAXIMUM ; les postes estimés sont
// réduits dans la même proportion, le temps mesuré ne bouge jamais.
const estMax = gen0[1] + ret0[1] + cont0[1];
const f = Math.max(0, (estMax - JOURS_RETIRES * 7) / estMax);
const [gen, ret, cont] = [gen0, ret0, cont0].map(([a, b]) => [a * f, b * f]);
const total = [heuresMesurees + gen[0] + ret[0] + cont[0], heuresMesurees + gen[1] + ret[1] + cont[1]];
const exercicesTous = modules.flatMap(m => m.exercices);

// ---------- Mise en page commune ----------
const CSS = `
@font-face{font-family:"Fira Sans";src:url(../moteur/assets/fonts/fira-sans-400.woff2) format("woff2");font-weight:400}
@font-face{font-family:"Fira Sans";src:url(../moteur/assets/fonts/fira-sans-600.woff2) format("woff2");font-weight:600}
@font-face{font-family:"Fira Sans";src:url(../moteur/assets/fonts/fira-sans-800.woff2) format("woff2");font-weight:800}
:root{--nuit:#101448;--bleu:#1b2370;--pale:#eef2fb;--sarcelle:#0f8b8d;--gris:#5b6178;--trait:#e3e7f2}
*{box-sizing:border-box}body{margin:0;font-family:"Fira Sans","Segoe UI",Arial,sans-serif;color:var(--nuit);background:#f7f8fc;line-height:1.45}
header.haut{background:var(--nuit);color:#fff;padding:22px 40px;display:flex;align-items:center;gap:28px;flex-wrap:wrap}
header.haut h1{font-size:22px;margin:0;font-weight:800}header.haut nav{display:flex;gap:6px;margin-left:auto}
header.haut nav a{color:#fff;text-decoration:none;padding:8px 14px;border-radius:999px;font-size:15px}
header.haut nav a.ici,header.haut nav a:hover{background:rgba(255,255,255,.14)}
main{max-width:1280px;margin:0 auto;padding:32px 40px 60px}
h2{font-size:24px;margin:40px 0 6px;font-weight:800}h3{font-size:17px;margin:26px 0 10px;color:var(--bleu)}
p.sous{color:var(--gris);margin:0 0 18px}
.tuiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin:8px 0 28px}
.tuile{background:#fff;border-radius:16px;padding:18px 20px;box-shadow:0 1px 3px rgba(16,20,72,.07)}
.tuile b{display:block;font-size:30px;font-weight:800}.tuile span{color:var(--gris);font-size:14px}
.tuile.fort{background:var(--nuit);color:#fff}.tuile.fort span{color:#cdd3f0}
.grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px}
.img{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 1px 3px rgba(16,20,72,.07);display:flex;flex-direction:column}
.img a.vue{display:block;aspect-ratio:4/3;background:var(--pale) center/contain no-repeat}
.img .txt{padding:8px 10px 10px;font-size:12.5px}.img .nom{font-weight:600;word-break:break-all}
.img .use{color:var(--gris)}.img .use.non{color:#b3264d}
.filtres{position:sticky;top:0;background:#f7f8fc;padding:12px 0;z-index:2;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.filtres input{font:inherit;padding:9px 14px;border-radius:999px;border:1px solid var(--trait);min-width:280px}
.filtres button{font:inherit;font-size:14px;border:0;background:#fff;color:var(--nuit);padding:8px 14px;border-radius:999px;cursor:pointer;box-shadow:0 1px 2px rgba(16,20,72,.08)}
.filtres button.ici{background:var(--nuit);color:#fff}
.icones{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}
.icone{background:#fff;border-radius:12px;padding:16px 8px 10px;text-align:center;font-size:12.5px;color:var(--gris)}
.icone svg{color:var(--bleu);display:block;margin:0 auto 8px}
.tete{float:right;width:84px;height:84px;border-radius:50%;background-color:#fff;background-repeat:no-repeat;border:1px solid #dfe3f0;box-shadow:0 2px 8px rgba(16,20,72,.12);margin:0 0 6px 8px}
.vitrine{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:18px}
.ex{background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 1px 3px rgba(16,20,72,.07);text-decoration:none;color:inherit;display:flex;flex-direction:column;transition:transform .25s,box-shadow .25s}
.ex:hover{transform:translateY(-3px);box-shadow:0 10px 26px rgba(16,20,72,.13)}
.ex .vg{aspect-ratio:16/10;background:var(--pale) center/cover no-repeat}
.ex .c{padding:12px 16px 16px}.ex .id{font-size:13px;color:var(--sarcelle);font-weight:600}
.ex .t{font-weight:600;font-size:16px;margin-top:2px}.ex .m{font-size:13px;color:var(--gris);margin-top:4px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(16,20,72,.07)}
th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--gris);text-align:left;padding:14px 18px;border-bottom:1px solid var(--trait)}
td{padding:16px 18px;border-bottom:1px solid var(--trait);vertical-align:top;font-size:14.5px}
td.poste{font-weight:600;font-size:15.5px;width:26%}td.tps{font-weight:800;font-size:17px;white-space:nowrap}
.pastille{display:inline-block;font-size:12px;padding:2px 10px;border-radius:999px;margin-top:6px;font-weight:600}
.mesure{background:#e3f4f1;color:#0b6b62}.estime{background:var(--pale);color:var(--bleu)}
.barre{height:8px;border-radius:99px;background:var(--pale);width:110px;display:inline-block;vertical-align:middle;margin-right:10px;overflow:hidden}
.barre i{display:block;height:100%;background:var(--bleu);border-radius:99px}
.note{color:var(--gris);font-size:13.5px;margin-top:14px}
.accueil{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px;margin-top:20px}
.accueil a{background:#fff;border-radius:18px;padding:26px;text-decoration:none;color:inherit;box-shadow:0 1px 3px rgba(16,20,72,.07)}
.accueil a b{font-size:20px;display:block;margin-bottom:6px}.accueil a span{color:var(--gris)}
dialog{border:0;border-radius:18px;padding:0;max-width:92vw;max-height:92vh;box-shadow:0 20px 60px rgba(0,0,0,.35)}
dialog img{display:block;max-width:90vw;max-height:80vh}dialog p{margin:0;padding:10px 16px;font-size:13px;color:var(--gris)}
`;
const page = (titre, ici, corps, script = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titre)} · Répertoire</title><style>${CSS}</style></head><body>
<header class="haut"><h1>Répertoire interne</h1><nav>${[['index.html', 'Accueil'], ['images.html', 'Images et icônes'], ['activites.html', 'Activités'], ['videos.html', 'Vidéos et interactifs'], ['audios.html', 'Audios à fournir'], ['personnage-qui-parle.html', 'Personnage qui parle'], ['temps.html', 'Temps passé']].map(([h, t]) => `<a href="${h}"${h === ici ? ' class="ici"' : ''}>${t}</a>`).join('')}</nav></header>
<main>${corps}</main>${script ? `<script>${script}</script>` : ''}</body></html>`;
const maj = `Mis à jour le ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;

// ---------- images.html ----------
const carteImage = (img, base) => {
  const src = url(base + img.rel);
  const u = img.usages.length ? img.usages.join(' · ') : img.ailleurs ? 'Dans un écran de l’exercice' : 'Pas trouvée dans le code';
  return `<div class="img" data-q="${esc((img.rel + ' ' + u).toLowerCase())}"><a class="vue" href="${src}" style="background-image:url('${src}')" data-src="${src}" title="Agrandir"></a><div class="txt"><div class="nom">${esc(basename(img.rel))}</div><div class="use${!img.usages.length && !img.ailleurs ? ' non' : ''}">${esc(u)}</div><div class="use">${esc(dirname(img.rel).replace(/^assets\//, ''))} · ${ko(img.taille)}</div></div></div>`;
};
let corpsImages = `<p class="sous">${maj}. Cliquez sur une image pour l’agrandir.</p>
<div class="tuiles"><div class="tuile fort"><b>${nf(toutesImages.length)}</b><span>images dans les modules</span></div><div class="tuile"><b>${nf(illustrations)}</b><span>illustrations (vignettes, scènes, visages, cartes)</span></div><div class="tuile"><b>${nf(fonds)}</b><span>fonds et décors</span></div><div class="tuile"><b>${ICONES.names.length}</b><span>icônes du moteur</span></div></div>
<div class="filtres"><input type="search" id="q" placeholder="Chercher une image (nom, exercice, dossier)…"><button data-f="" class="ici">Tout</button>${PARCOURS.map(p => `<button data-f="${esc(p.nom)}">${esc(p.nom)}</button>`).join('')}<button data-f="personnages">Personnages</button><button data-f="moteur">Moteur commun</button><button data-f="icones">Icônes</button></div>`;
for (const m of modules) {
  const base = `../${m.dossier}/${m.module}/`;
  const groupes = {};
  for (const i of m.images) { const g = /backgrounds/.test(i.rel) ? 'Fonds' : /accueil/.test(i.rel) ? 'Vignettes d’accueil' : /clients|visages/.test(i.rel) ? 'Personnages' : 'Illustrations'; (groupes[g] ||= []).push(i); }
  corpsImages += `<section data-p="${esc(m.parcours)}"><h2>${esc(m.parcours)} · ${esc(m.module)}</h2><p class="sous">${esc(m.titre)} · ${m.images.length} images</p>`;
  for (const g of ['Vignettes d’accueil', 'Illustrations', 'Personnages', 'Fonds']) if (groupes[g]) corpsImages += `<h3>${g} (${groupes[g].length})</h3><div class="grille">${groupes[g].map(i => carteImage(i, base)).join('')}</div>`;
  corpsImages += `</section>`;
}
// Banque de personnages (planches fournies par l'utilisateur, détourées) : management-inclusif/personnages/personnages.json
const BANQUE = join(RACINE, 'management-inclusif', 'personnages', 'personnages.json');
if (existsSync(BANQUE)) {
  const b = JSON.parse(readFileSync(BANQUE, 'utf8'));
  const base = '../management-inclusif/personnages/';
  const tete = p => { const [w, hh] = p.taille, [x, y] = p.tete, r = 62, k = 84 / (2 * r); return `<span class="tete" style="background-image:url('${url(base + p.fichier)}');background-size:${w * k}px ${hh * k}px;background-position:${-(x - r) * k}px ${-(y - r) * k}px"></span>`; };
  corpsImages += `<section data-p="personnages"><h2>Banque de personnages</h2><p class="sous">${esc(b.titre)} · ${b.personnages.length} personnages détourés · tête en cercle blanc telle qu’elle apparaîtra · catalogue : management-inclusif/personnages/personnages.json</p>
<h3>Planches d’origine (${b.planches.filter(p => p.fichier).length})</h3><div class="grille">${b.planches.filter(p => p.fichier).map(p => `<div class="img" data-q="${esc(p.titre.toLowerCase())}"><a class="vue" href="${url(base + p.fichier)}" style="background-image:url('${url(base + p.fichier)}')" data-src="${url(base + p.fichier)}"></a><div class="txt"><div class="nom">${esc(p.titre)}</div><div class="use">${esc(p.fichier)}</div></div></div>`).join('')}</div>
<h3>Personnages (${b.personnages.length})</h3><div class="grille">${b.personnages.map(p => `<div class="img" data-q="${esc((p.fichier + ' ' + p.description + ' ' + p.usages).toLowerCase())}"><a class="vue" href="${url(base + p.fichier)}" style="background-image:url('${url(base + p.fichier)}');background-size:contain" data-src="${url(base + p.fichier)}"></a><div class="txt">${tete(p)}<div class="nom">${esc(p.fichier.replace('.png', ''))}</div><div class="use">${esc(p.description)}</div><div class="use">Pour : ${esc(p.usages)}</div>${p.utilise_dans ? `<div class="use">Utilisé dans : ${esc(p.utilise_dans.join(', '))}</div>` : ''}</div></div>`).join('')}</div></section>`;
}
corpsImages += `<section data-p="moteur"><h2>Moteur commun</h2><p class="sous">Images partagées par tous les modules · ${moteurImages.length} images</p><div class="grille">${moteurImages.map(i => carteImage(i, '../moteur/')).join('')}</div></section>`;
corpsImages += `<section data-p="icones"><h2>Icônes</h2><p class="sous">Les ${ICONES.names.length} icônes tracées du moteur (moteur/js/icons.js), à appeler par leur nom : icon('nom').</p><div class="icones">${ICONES.names.map(n => `<div class="icone" data-q="${esc(n.toLowerCase())}">${ICONES.icon(n, { size: 30 })}${esc(n)}</div>`).join('')}</div></section>
<dialog id="d"><img alt=""><p></p></dialog>`;
const scriptFiltre = `
const q=document.getElementById('q'),btns=[...document.querySelectorAll('.filtres button')];let f='';
function maj(){const t=(q?q.value:'').toLowerCase().trim();document.querySelectorAll('section[data-p]').forEach(s=>{const okP=!f||s.dataset.p===f;let n=0;s.querySelectorAll('[data-q]').forEach(c=>{const ok=okP&&(!t||c.dataset.q.includes(t));c.style.display=ok?'':'none';if(ok)n++});s.style.display=okP&&n?'':'none'})}
btns.forEach(b=>b.onclick=()=>{f=b.dataset.f;btns.forEach(x=>x.classList.toggle('ici',x===b));maj()});if(q)q.oninput=maj;
const d=document.getElementById('d');if(d){document.querySelectorAll('a.vue').forEach(a=>a.onclick=e=>{e.preventDefault();d.querySelector('img').src=a.dataset.src;d.querySelector('p').textContent=decodeURIComponent(a.dataset.src.replace(/^\\.\\.\\//,''));d.showModal()});d.onclick=()=>d.close()}`;
writeFileSync(join(SORTIE, 'images.html'), page('Images et icônes', 'images.html', corpsImages, scriptFiltre));

// ---------- activites.html ----------
const MECA = { deck: 'Cartes à classer', form: 'Fiche à remplir', choice: 'Choix', quiz: 'Quiz', matrix: 'Grille', sort: 'Tri' };
let corpsAct = `<p class="sous">${maj}. Cliquez sur une activité pour l’ouvrir.</p>
<div class="tuiles"><div class="tuile fort"><b>${exercicesTous.length}</b><span>activités</span></div>${PARCOURS.map(p => `<div class="tuile"><b>${exercicesTous.filter(e => e.parcours === p.nom).length}</b><span>${esc(p.nom)}</span></div>`).join('')}</div>
<div class="filtres"><input type="search" id="q" placeholder="Chercher une activité…"><button data-f="" class="ici">Tout</button>${PARCOURS.map(p => `<button data-f="${esc(p.nom)}">${esc(p.nom)}</button>`).join('')}</div>`;
for (const m of modules) {
  if (!m.exercices.length) continue;
  const base = `../${m.dossier}/${m.module}/`;
  corpsAct += `<section data-p="${esc(m.parcours)}"><h2>${esc(m.parcours)} · ${esc(m.module)}</h2><p class="sous">${esc(m.intro)}</p>`;
  for (const s of m.series) {
    const ex = m.exercices.filter(e => e.serieId === s.id);
    if (!ex.length) continue;
    corpsAct += `<h3>${esc(s.eyebrow || s.label)} · ${ex.length} activité${ex.length > 1 ? 's' : ''}</h3><div class="vitrine">${ex.map(e => {
      const vg = e.thumb || e.image;
      return `<a class="ex" href="${url(e.lien)}" target="_blank" data-q="${esc((e.id + ' ' + e.label + ' ' + s.label + ' ' + m.module).toLowerCase())}"><div class="vg" style="${vg ? `background-image:url('${url(base + vg)}')` : ''}"></div><div class="c"><div class="id">${esc(m.module)} · ${esc(e.id)}</div><div class="t">${esc(e.label)}</div><div class="m">${esc(s.label)}${e.mount ? ' · ' + esc(MECA[e.mount] || e.mount) : ''}</div></div></a>`;
    }).join('')}</div>`;
  }
  corpsAct += `</section>`;
}
writeFileSync(join(SORTIE, 'activites.html'), page('Activités', 'activites.html', corpsAct, scriptFiltre));

// ---------- temps.html ----------
const fmt = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
const h = ([a, b]) => nf(a) === nf(b) ? `~ ${nf(a)} h` : `${nf(a)} à ${nf(b)} h`;
const part = x => Math.round(100 * x / ((total[0] + total[1]) / 2));
const postes = [
  ['Construction des exercices, du moteur commun et allers-retours de correction', `~ ${nf(heuresMesurees)} h`, 'mesure', heuresMesurees, `Du 30 septembre au ${fmt(fin)} : ~ ${nf(heuresMesurees)} h et ${nf(demandes)} demandes de modification, d’après les versions enregistrées (${nf(versions.length)}) et l’historique des sessions de travail, pauses de plus de 20 min retirées.`],
  ['Génération des illustrations', h(gen), 'estime', (gen[0] + gen[1]) / 2, `${nf(illustrations)} illustrations retenues × 3 min = ${nf(illustrations * 3 / 60)} h si tout était bon du premier coup, plus quelques essais écartés : ${h(gen)}.`],
  ['Retouche des illustrations', h(ret), 'estime', (ret[0] + ret[1]) / 2, `Détourage, recadrage, conversion au format web, déclinaisons (vignettes, fonds, portraits copiés dans plusieurs modules) : ${nf(toutesImages.length)} fichiers au total.`],
  ['Contenu pédagogique, tests à la main, relectures', h(cont), 'estime', (cont[0] + cont[1]) / 2, 'Préparation du contenu d’après les fiches, essais dans le navigateur entre deux corrections, lecture et prise en compte des retours.']
];
const parZone = Object.entries(versionsParZone).sort((a, b) => b[1] - a[1]);
const corpsTemps = `<p class="sous">Du ${fmt(debut)} au ${fmt(fin)} ${fin.getFullYear()} · ${maj}.</p>
<div class="tuiles"><div class="tuile"><b>~ ${nf(heuresMesurees)} h</b><span>de construction et de reprises, mesurées</span></div><div class="tuile"><b>~ ${nf(demandes)}</b><span>demandes de corrections et d’ajustements</span></div><div class="tuile"><b>${nbJours} jours</b><span>de travail, du ${fmt(debut)} au ${fmt(fin)}</span></div><div class="tuile"><b>${nf(illustrations)}</b><span>illustrations retenues (~ 3 min de génération chacune)</span></div><div class="tuile fort"><b>${h(total)}</b><span>au total, soit ${nf(total[0] / 7)} à ${nf(total[1] / 7)} jours de travail de 7 h</span></div></div>
<table><thead><tr><th>Poste</th><th>Temps</th><th>Détails</th><th>Part estimée du total</th></tr></thead><tbody>
${postes.map(([p, t, k, v, d]) => `<tr><td class="poste">${esc(p)}<br><span class="pastille ${k}">${k === 'mesure' ? 'mesuré' : 'estimé'}</span></td><td class="tps">${esc(t)}</td><td>${esc(d)}</td><td style="white-space:nowrap"><span class="barre"><i style="width:${part(v)}%"></i></span>${part(v)} %</td></tr>`).join('')}
</tbody></table>
<h2>Versions enregistrées, par partie</h2><p class="sous">${nf(versions.length)} versions en tout ; une version qui touche deux parties compte dans les deux.</p>
<table><tbody>${parZone.map(([z, n]) => `<tr><td class="poste">${esc(z)}</td><td class="tps">${nf(n)}</td><td style="white-space:nowrap"><span class="barre"><i style="width:${Math.round(100 * n / parZone[0][1])}%"></i></span></td></tr>`).join('')}</tbody></table>
<h2>Ce qui a été produit</h2>
<div class="tuiles">${PARCOURS.map(p => { const ms = modules.filter(m => m.parcours === p.nom); return `<div class="tuile"><b>${ms.reduce((a, m) => a + m.exercices.length, 0)}</b><span>activités · ${esc(p.nom)} (${ms.length} module${ms.length > 1 ? 's' : ''}, ${ms.reduce((a, m) => a + m.images.length, 0)} images)</span></div>`; }).join('')}</div>
<p class="note">Ensemble des travaux depuis le début du chantier (30 septembre) : Techniques de vente, Découverte client, Management inclusif, moteur commun, outils SCORM et autres pages. Les chiffres du 30 septembre au 16 octobre viennent de l’ancien répertoire. Les sessions de travail ne sont gardées qu’un mois environ : du 17 octobre au ${fmt(new Date(premiereSession - 86400000))}, seules les versions enregistrées servent à la mesure et les demandes de cette période ne sont pas comptées ; le temps et les demandes sont donc sous-estimés. Les illustrations comptées sont celles présentes aujourd’hui dans les modules (${nf(illustrations)}, contre ${ANCIEN.illustrations} au 16 octobre).</p>`;
writeFileSync(join(SORTIE, 'temps.html'), page('Temps passé', 'temps.html', corpsTemps));

// ---------- videos.html ----------
// Chaque vidéo porte sa fiche video.json dans son dossier ; l'inventaire se
// fabrique à partir de toutes les fiches trouvées dans le dépôt.
const videos = fichiers(RACINE, p => (basename(p) === 'video.json' || basename(p) === 'interactif.json') && !/node_modules|repertoire[\\/]/.test(p))
  .map(p => { try { return { ...JSON.parse(readFileSync(p, 'utf8')), dossier: relative(RACINE, dirname(p)).replace(/\\/g, '/') }; } catch { return null; } })
  .filter(Boolean)
  .sort((a, b) => (a.parcours + a.cours + a.titre).localeCompare(b.parcours + b.cours + b.titre, 'fr'));
const coursVideos = [...new Set(videos.map(v => v.cours))];
const fdate = s => s ? new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
let corpsVideos = `<p class="sous">${maj}. Une vidéo = un dossier avec sa fiche video.json ; cette page se refait avec node outils/repertoire.mjs.</p>
<div class="tuiles"><div class="tuile fort"><b>${videos.length}</b><span>vidéo${videos.length > 1 ? 's' : ''}</span></div><div class="tuile"><b>${coursVideos.length}</b><span>cours</span></div><div class="tuile"><b>${videos.filter(v => v.voix).length}</b><span>avec voix</span></div><div class="tuile"><b>${videos.filter(v => /valid/i.test(v.etat)).length}</b><span>validées</span></div></div>
<div class="filtres"><input type="search" id="q" placeholder="Chercher une vidéo…"><button data-f="" class="ici">Tout</button>${coursVideos.map(c => `<button data-f="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
for (const c of coursVideos) {
  const vs = videos.filter(v => v.cours === c);
  corpsVideos += `<section data-p="${esc(c)}"><h2>${esc(c)}</h2><p class="sous">${esc(vs[0].parcours)} · ${vs.length} vidéo${vs.length > 1 ? 's' : ''}</p>`;
  for (const v of vs) {
    const base = `../${v.dossier}/`, f = v.fichiers || {};
    const lien = (k, t) => f[k] ? `<a href="${url(base + f[k])}" target="_blank">${t}</a>` : '';
    corpsVideos += `<div class="vitrine" style="grid-template-columns:minmax(250px,320px) 1fr;margin-bottom:22px" data-q="${esc((v.titre + ' ' + c + ' ' + v.etat).toLowerCase())}">
<a class="ex" style="align-self:start" href="${url(base + (f.video || 'index.html'))}" target="_blank"><div class="vg" style="${f.vignette ? `background-image:url('${url(base + f.vignette)}')` : ''}"></div><div class="c"><div class="id">${v.type === 'interactif' ? 'Activité interactive · ' : 'Vidéo · '}${esc(v.etat)}</div><div class="t">${esc(v.titre)}</div><div class="m">${esc(v.duree || '')}${v.scenes ? ' · ' + v.scenes + ' scènes' : ''}</div></div></a>
<table><tbody>
<tr><td class="poste">État</td><td>${esc(v.etat)}${v.etat_detail ? ' : ' + esc(v.etat_detail) : ''}</td></tr>
<tr><td class="poste">Dossier</td><td><code>${esc(v.dossier)}/</code></td></tr>
<tr><td class="poste">Créée · mise à jour</td><td>${fdate(v.creee_le)} · ${fdate(v.maj_le)}</td></tr>
<tr><td class="poste">Source</td><td>${esc(v.source || '')}</td></tr>
<tr><td class="poste">Voix</td><td>${esc(v.voix || 'Sans voix')}</td></tr>
<tr><td class="poste">Fichiers</td><td>${[lien('video', 'Vidéo'), lien('script_lisible', 'Script audio'), lien('voix', 'Voix (mp3)'), ...(f.anciennes_versions || []).map(a => `<a href="${url(base + a)}" target="_blank">${esc(a)}</a>`)].filter(Boolean).join(' · ')}</td></tr>
<tr><td class="poste">Versions</td><td>${(v.versions || []).map(x => `<b>${esc(x.nom)}</b> (${fdate(x.date)}) : ${esc(x.avis)}`).join('<br>')}</td></tr>
<tr><td class="poste">Reste à faire</td><td>${(v.reste_a_faire || []).map(esc).join('<br>') || 'Rien'}</td></tr>
<tr><td class="poste">Journal</td><td>${(v.journal || []).map(j => `${fdate(j.date)} · ${esc(j.quoi)}`).join('<br>')}</td></tr>
</tbody></table></div>`;
  }
  corpsVideos += `</section>`;
}
writeFileSync(join(SORTIE, 'videos.html'), page('Vidéos', 'videos.html', corpsVideos, scriptFiltre));

// ---------- audios.html ----------
// Tous les audios à fournir (vidéos et activités interactives), d'après les script-audio.md :
// le texte à dire, prêt à copier, et une pastille verte (fichier reçu) ou rouge (à fournir).
const audios = [];
for (const v of videos) {
  const dos = join(RACINE, v.dossier), md = join(dos, 'script-audio.md');
  if (!existsSync(md)) continue;
  const lignes = readFileSync(md, 'utf8').split(/\r?\n/).filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l));
  if (!lignes.length) continue;
  const tete = lignes[0].split('|').slice(1, -1).map(x => x.trim().toLowerCase());
  const iTexte = tete.findIndex(h => h.startsWith('texte à dire')), iFichier = tete.findIndex(h => h === 'fichier'), iEcran = tete.findIndex(h => h === 'écran' || h === 'scène');
  const rangs = lignes.slice(1).map(l => l.split('|').slice(1, -1).map(x => x.trim()));
  const net = t => t.replace(/\[[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim();
  if (iFichier >= 0) {
    for (const r of rangs) audios.push({ quoi: v.titre, type: v.type || 'video', dossier: v.dossier, fichier: r[iFichier], ecran: r[iEcran] || '', texte: net(r[iTexte]) });
  } else {
    const fichier = (v.fichiers && v.fichiers.voix) || 'audio/voix.mp3';
    audios.push({ quoi: v.titre, type: v.type || 'video', dossier: v.dossier, fichier, ecran: 'Toute la vidéo (' + rangs.length + ' scènes)', texte: rangs.map(r => net(r[iTexte])).join('\n\n') });
  }
}
for (const a of audios) { a.recu = existsSync(join(RACINE, a.dossier, a.fichier)); a.mots = a.texte.split(/\s+/).filter(Boolean).length; }
const nbRecus = audios.filter(a => a.recu).length;
let corpsAudios = `<p class="sous">${maj}. La liste se refait avec node outils/repertoire.mjs : la pastille passe au vert dès que le fichier est déposé à l’emplacement indiqué.</p>
<div class="tuiles"><div class="tuile fort"><b>${audios.length}</b><span>audios en tout</span></div><div class="tuile"><b style="color:#c2264f">${audios.length - nbRecus}</b><span>à fournir</span></div><div class="tuile"><b style="color:#0b8a7a">${nbRecus}</b><span>reçus</span></div></div>
<div class="filtres"><button data-f="" class="ici">Tout</button><button data-f="afournir">À fournir</button><button data-f="recu">Reçus</button></div>`;
audios.sort((a, b) => a.recu - b.recu);
for (const [k, a] of audios.entries()) {
  corpsAudios += `<section data-p="${a.recu ? 'recu' : 'afournir'}" class="audio"><div data-q="x">
<div class="audio-tete"><span class="statut ${a.recu ? 'ok' : 'non'}">${a.recu ? 'Reçu' : 'À fournir'}</span><div><div class="audio-quoi">${a.type === 'interactif' ? 'Activité interactive' : 'Vidéo'} · ${esc(a.quoi)}</div><div class="audio-ou">${esc(a.ecran)} · ${a.mots} mots, environ ${Math.round(a.mots / 2.9)} s · à déposer ici : <code>${esc(a.dossier + '/' + a.fichier)}</code></div></div>
<button class="copier" data-c="t${k}">Copier le texte</button></div>
<div class="audio-texte" id="t${k}">${esc(a.texte).replace(/\n\n/g, '<br><br>')}</div></div></section>`;
}
const scriptAudios = scriptFiltre + `
document.querySelectorAll('.copier').forEach(b => b.onclick = async () => { const t = document.getElementById(b.dataset.c).innerText; try { await navigator.clipboard.writeText(t); } catch (e) { const z = document.createElement('textarea'); z.value = t; document.body.appendChild(z); z.select(); document.execCommand('copy'); z.remove(); } const v = b.textContent; b.textContent = 'Copié !'; setTimeout(() => b.textContent = v, 1600); });`;
const cssAudios = `<style>.audio{background:#fff;border-radius:18px;padding:22px 26px;margin-bottom:16px;box-shadow:0 1px 3px rgba(16,20,72,.07)}.audio-tete{display:flex;align-items:center;gap:18px}.audio-tete>div{flex:1}.statut{flex:none;padding:6px 16px;border-radius:999px;font-weight:800;font-size:13px;color:#fff}.statut.ok{background:#0b8a7a}.statut.non{background:#c2264f}.audio-quoi{font-weight:700;font-size:17px}.audio-ou{font-size:13px;color:var(--gris);margin-top:3px}.copier{border:0;cursor:pointer;background:var(--bleu);color:#fff;font:inherit;font-weight:700;font-size:14px;padding:10px 18px;border-radius:999px}.audio-texte{margin-top:14px;padding:16px 18px;background:var(--pale);border-radius:12px;font-size:15px;line-height:1.55}</style>`;
writeFileSync(join(SORTIE, 'audios.html'), page('Audios à fournir', 'audios.html', cssAudios + corpsAudios, scriptAudios));

// ---------- index.html ----------
writeFileSync(join(SORTIE, 'index.html'), page('Accueil', 'index.html', `<h2 style="margin-top:8px">Répertoire interne</h2><p class="sous">${maj}. Gardé sur cet ordinateur, jamais publié. Pour le remettre à jour : node outils/repertoire.mjs</p>
<div class="accueil"><a href="images.html"><b>Images et icônes</b><span>${nf(toutesImages.length)} images et ${ICONES.names.length} icônes, classées par parcours et module, avec l’exercice qui les utilise.</span></a><a href="activites.html"><b>Activités</b><span>${exercicesTous.length} activités en vitrine, avec leur vignette ; un clic pour les ouvrir.</span></a><a href="audios.html"><b>Audios à fournir</b><span>${audios.length - nbRecus} à fournir, ${nbRecus} reçu${nbRecus > 1 ? 's' : ''} : le texte de chaque audio, prêt à copier.</span></a><a href="videos.html"><b>Vidéos et interactifs</b><span>${videos.length} vidéo${videos.length > 1 ? 's' : ''}, rangées par cours, avec état, versions, voix, script et journal.</span></a><a href="temps.html"><b>Temps passé</b><span>~ ${nf(heuresMesurees)} h mesurées, ${h(total)} au total estimé.</span></a></div>`));

console.log(`Répertoire : ${toutesImages.length} images, ${ICONES.names.length} icônes, ${exercicesTous.length} activités, ${nf(heuresMesurees)} h mesurées, ${demandes} demandes, ${versions.length} versions, ${nbJours} jours → ${SORTIE}`);
