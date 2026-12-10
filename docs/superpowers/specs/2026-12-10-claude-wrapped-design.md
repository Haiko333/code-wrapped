# Claude Code Wrapped — design

Date : 2026-12-10 · Auteur : h41k0 (avec Claude) · Statut : à valider

## Intention

Un « Wrapped » annuel de son usage de Claude Code, façon Spotify Wrapped : **fun et informatif**,
**facile à poster sur les réseaux**, et **gardé pour soi** comme bilan. Il doit marcher **chaque année
sans réécriture**, et chaque édition se compare à la précédente.

C'est un plugin Claude Code **public**, publié dans un repo GitHub qui est lui-même un marketplace
(`/plugin marketplace add Haiko333/claude-wrapped` puis `/plugin install claude-wrapped@claude-wrapped`).
Inspiration : https://github.com/raoufb3n/claude-code-wrapped (on reprend l'idée et la lecture des logs,
pas son code ni son look copié de Spotify).

## Objectifs

- `/wrapped [année]` produit, pour l'année donnée (par défaut l'année en cours) :
  - une **page « stories » interactive** autonome (un seul fichier HTML, sans serveur) : tap / flèches
    pour avancer, chiffres qui défilent, transitions, slide récap finale ;
  - un export **PNG** de chaque slide en story 1080×1920 et en post 1080×1080 ;
  - un export **vidéo** verticale des stories qui défilent, prête pour Instagram / TikTok / LinkedIn.
- Un **instantané annuel** `~/.claude/wrapped/<année>.json` est sauvegardé à chaque génération ; l'édition
  suivante le relit pour afficher les écarts (« +180 % de sessions », « nouveau projet n°1 »…).
- La rétention des logs couvre l'année : le plugin s'assure que `cleanupPeriodDays` ≥ 400.

## Non-objectifs

- Pas de serveur, pas de compte, rien d'envoyé en ligne. Tout est local.
- Pas d'outil à installer sur la machine : **pas de Chrome headless ni de ffmpeg requis** (le serveur de
  l'auteur n'en a pas). Tous les exports se font dans le navigateur qui ouvre la page.
- Pas de publication automatique sur les réseaux ni d'hébergement de la page (éventuellement plus tard).
- Pas de CLI `npx` séparée pour l'instant : le plugin suffit.

## Anti-objectifs (échec même si ça « marche »)

- Un look qui recopie Spotify (son vert, ses polices, ses gabarits, son logo) → on garde l'énergie, pas l'identité.
- Des chiffres inventés par le modèle : **tous les chiffres viennent du script**, Claude n'écrit que les textes.
- Des fuites sur les images publiques (noms de projets, branches, chemins).
- Un outil qui ne marche qu'une année ou que sur la config de l'auteur (chemins ou noms codés en dur).

## Contraintes

- Plugin Claude Code standard : `.claude-plugin/marketplace.json` à la racine du repo, plugin dans
  `plugins/claude-wrapped/` (manifest, skill `wrapped`, scripts, hook).
- Node.js ≥ 18, **zéro dépendance npm**.
- Sources : `~/.claude/projects/**/*.jsonl` (sous-agents compris) et `~/.claude/history.jsonl`.
  Respecter `CLAUDE_CONFIG_DIR` s'il est défini.
- `~/.claude` peut être synchronisé entre plusieurs machines (Syncthing chez l'auteur) : les logs des
  machines se cumulent, il faut **dédoublonner** les réponses (un même `message.id`/`requestId` réparti
  sur plusieurs lignes ou fichiers est compté une fois).
- Page responsive, lisible en `prefers-reduced-motion` (pas de mouvement, contenu intact).

## Approches envisagées

| | Approche | Pour | Contre |
|---|---|---|---|
| A | Images PNG seulement (comme le repo de référence) | Simple, prêt à poster | Pauvre comme bilan perso ; demande Chrome headless |
| **B** | **Page stories animée + exports PNG et vidéo dans le navigateur** | Couvre « poster » et « garder » ; aucun outil système | Plus de travail (rendu, animation, enregistrement) |
| C | B publiée en ligne avec un lien | Lien vivant à partager | Stats envoyées à un service ; noms de projets exposés |

**Choix : B.** C pourra devenir une option plus tard.

## Décisions prises

### Données et stats (calculées par le script)

Fenêtre : du 1er janvier au 31 décembre de l'année demandée (heure locale).

Déroulé des slides :

1. **Intro** — « Ton année <année> avec Claude Code », jours actifs.
2. **Tokens brûlés** — total (input + output + cache write + cache read), avec une équivalence fun
   (ex. « soit N × Guerre et Paix »). Le détail par type est dans le JSON.
3. **Ce que ça aurait coûté** — coût API équivalent en $ (fictif pour un abonnement).
4. **Code écrit** — lignes ajoutées / supprimées, fichiers touchés.
5. **Top 5 projets** (façon « top artistes ») — masqués en mode public.
6. **Modèle de l'année** — modèle principal + répartition.
7. **Boîte à outils** — outil n°1 et compteurs, top skills, top serveurs MCP, agents lancés.
8. **Rythme** — heure de pointe, jour préféré, carte de chaleur annuelle, tag « nocturne » si beaucoup d'activité après 2 h.
9. **Plus longue série** de jours actifs d'affilée.
10. **Personnalité dev** — un profil fun déduit des stats (ex. « L'Architecte nocturne », « Le Délégateur fou »).
11. **Tes prompts** — nombre de prompts tapés, slash command préférée, mot fétiche (depuis `history.jsonl`).
12. **Vs l'année dernière** — écarts sur les chiffres clés ; slide absente s'il n'y a pas d'instantané N-1.
13. **Récap** — carte résumé, celle qu'on poste.

Champs disponibles constatés dans les logs (Claude Code récent) : `message.usage` (dont
`cache_creation_input_tokens`, `cache_read_input_tokens`, `output_tokens_details.thinking_tokens`),
`message.model`, `timestamp`, `cwd`, `gitBranch`, `tool_use` (nom des outils, `Skill`, `Agent`, `mcp__*`),
`attributionSkill`, `attributionMcpServer`, entrées `cost-state` (`totalCostUSD`, `totalLinesAdded`,
`totalLinesRemoved`, `modelUsage`). Les vieux logs peuvent ne pas avoir tous ces champs : chaque stat
manquante dégrade proprement (la slide disparaît ou affiche « n/d »), elle ne plante pas.

### Rôle de Claude dans `/wrapped`

1. Le skill lance le script de stats → `stats.json`.
2. Claude lit `stats.json` et écrit `captions.json` : la phrase d'accroche de chaque slide et le profil
   « personnalité » (nom + description). Ton : drôle, bienveillant, dans la langue de la session.
3. Le script de rendu assemble `stats.json` + `captions.json` en une page HTML.
4. Si `captions.json` manque ou est invalide, le rendu utilise des textes par défaut (gabarits dans le script).

### Couverture partielle *(appel de Claude, à valider)*

- `stats.json` porte la période réellement couverte (premier et dernier jour avec des logs). Si elle commence
  après le 1er janvier, l'intro l'affiche (« depuis le 23 octobre »). Jamais d'extrapolation.
- La slide 12 précise si les deux années n'ont pas la même couverture.

### Instantané annuel et comparaison

- `~/.claude/wrapped/<année>.json` : le sous-ensemble de stats utile à la comparaison, la période couverte
  et un numéro de version de schéma.
- *(appel de Claude)* Garde anti-écrasement : une régénération ne remplace l'instantané que si elle couvre au
  moins autant de jours et de tokens ; sinon elle le garde et le signale (`--force` pour passer outre).
- L'édition N lit `<N-1>.json` si présent pour la slide 12 et les « vs » ailleurs.
- Les sorties (HTML) vont dans `~/.claude/wrapped/<année>/` par défaut (option `--out`).
- *(appel de Claude)* En fin de `/wrapped`, le skill affiche le chemin de la page et tente de l'ouvrir
  (`xdg-open` / `open` / `start`) seulement si un affichage est disponible ; sur un serveur sans écran, il
  dit simplement où la trouver (chez l'auteur, Syncthing l'amène sur le PC).

### Rétention des logs

- Un hook `SessionStart` léger vérifie `cleanupPeriodDays` dans les settings utilisateur ; s'il est
  absent ou < 400, il affiche une fois par session une ligne d'avertissement expliquant comment le régler.
- `/wrapped` fait le même contrôle et **propose** de régler `cleanupPeriodDays: 400` (avec confirmation,
  jamais modifié en silence).

### Look : direction « Pop »

Retenue sur maquette parmi trois (Id-Web sobre, Pop, Terminal) :
- une palette vive **différente par slide** (couples comme orange/lime, violet/rose, bleu électrique/jaune) ;
- typo d'affiche très grasse et énorme pour les chiffres ; phrases fun en Figtree dans une bulle blanche
  légèrement penchée ;
- formes (blobs, cercles) qui bougent doucement, chiffres qui défilent jusqu'à leur valeur ;
- **palette et polices propres**, aucun élément de marque Spotify ni Anthropic (pas de logo Claude). Polices
  sous licence OFL embarquées en woff2 dans le plugin, avec leur licence.
- Barre de progression en haut des stories (segments), navigation tap gauche/droite et flèches, pause à l'appui.

### Exports dans la page

- **PNG** : bouton « Images » → chaque slide en 1080×1920 et 1080×1080 (le format post recompose la slide,
  ce n'est pas un recadrage).
- **Vidéo** : bouton « Vidéo » → enregistrement des stories qui défilent en vertical 1080×1920 via
  `MediaRecorder` (MP4 si le navigateur le permet, sinon WebM).
- **Mode public** (interrupteur dans la page, actif par défaut pour les exports). La page perso reste complète.
  *(appel de Claude, à valider)* En mode public :
  - Top 5 projets → « Projet A, B, C… » avec leurs volumes (la slide reste) ;
  - branches, chemins et « mot fétiche » masqués ;
  - noms de skills, serveurs MCP, agents et slash commands **gardés** (ce sont surtout des outils publics) ;
  - les textes de Claude (`captions.json`) **ne citent jamais de nom propre** (projet, client, branche) :
    les noms ne s'affichent que dans les champs de données, que le masquage contrôle. Une seule variante de textes.

### Langues

- **Français et anglais** dès la v1 : titres fixes des slides, boutons, gabarits de textes par défaut et
  équivalences fun existent dans les deux langues (tables de libellés `fr` / `en`).
- La langue suit celle de la session Claude Code (Claude la passe au script) ; option `--lang fr|en` pour
  forcer ; anglais par défaut hors session si rien n'est détecté.
- La mise en page tient compte des mots plus longs dans la typo d'affiche (taille adaptée au texte).

### Options de `/wrapped`

`[année]`, `--out DIR`, `--lang fr|en`, `--force`, `--demo` (données fictives pour tester et pour le README), `--json` (stats seules).

## Laissé au builder

- Architecture de rendu : un seul moteur qui dessine les slides pour l'écran, le PNG et la vidéo
  (piste naturelle : rendu `<canvas>` piloté par une fonction `draw(slide, t)`), ou autre solution tant que
  les trois sorties restent cohérentes et sans outil système.
- Source du coût : `cost-state.totalCostUSD` des logs si fiable, sinon table de prix par modèle (à dater et
  documenter).
- Règles exactes du profil « personnalité » (seuils), équivalences fun, choix précis des polices et des
  couples de couleurs (contraste AA sur les textes).
- Structure interne des scripts, tests (au minimum : parsing, dédoublonnage, bornes d'année, série,
  dégradation sur champs manquants).
- README (installation, captures avec `--demo`, conseil de rétention), licence (MIT).
