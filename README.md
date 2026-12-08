# Anatole Studio · Salle de projection

Plateforme privée pour envoyer des vidéos (showreels, projets) aux clients d'Anatole Studio, sans YouTube ni Vimeo.

- **Back-office** (`/admin`) protégé par mot de passe : dépôt des vidéos (même lourdes, envoi en morceaux), vignette, liens clients, suivi.
- **Un lien personnel par client** (`/v/<code>`) : message personnalisé, date d'expiration en option, téléchargement autorisé ou non, désactivable en un clic.
- **Page client** à la charte Anatole avec un lecteur vidéo sur mesure (raccourcis clavier, plein écran, écran de fin avec contact).
- **Suivi** : ouvertures, part de la vidéo regardée, temps de lecture, appareil et pays. Les visites du studio connecté ne sont pas comptées.

Le guide pas à pas de mise en ligne est dans [MISE-EN-LIGNE.md](MISE-EN-LIGNE.md).

## Architecture

Tout tourne sur Cloudflare, dans un seul projet **Workers** (déployé depuis GitHub) :

| Élément | Service | Rôle |
|---|---|---|
| Site | Workers (fichiers statiques) | Page client, back-office, fichiers du dossier `public/` |
| API | Worker (`src/worker.js`) | Connexion, vidéos, envoi, liens, lecture en streaming, suivi (code dans `functions/`) |
| `DB` | D1 (SQLite) | Vidéos, liens, visionnages, réglages |
| `MEDIA` | R2 | Fichiers vidéo et vignettes (pas de frais de bande passante) |

La configuration (nom, base, stockage) est dans `wrangler.jsonc` : Cloudflare la lit à chaque déploiement, il n'y a pas de liaison à créer dans le tableau de bord. Le même code fonctionne aussi tel quel en projet Pages (dossier `functions/`).

Les tables se créent toutes seules au premier appel de l'API (détail dans `schema.sql`).

```
wrangler.jsonc              configuration Cloudflare (nom, base D1, stockage R2, fichiers statiques)
src/worker.js               point d'entrée : aiguille vers l'API, les liens clients ou les fichiers
functions/api/[[path]].js   API complète (back-office + espace client)
functions/v/[token].js      sert la page d'un lien client (+ aperçu pour les messageries)
public/watch.html           page client
public/assets/watch.js      lecteur vidéo et suivi de visionnage
public/assets/watch.css     styles de la page client
public/assets/brand.css     base commune : couleurs, police, boutons
public/assets/logo.svg      logo Anatole Studio (icon.svg, favicon.svg : le A et la vague)
public/assets/fonts/        Albert Sans (proche de GT Walsheim, utilisée si GT Walsheim n'est pas installée)
public/admin/               back-office (index.html, admin.js, admin.css)
public/index.html           page d'accueil neutre (l'espace est privé)
public/_headers             sécurité, non-indexation, cache
schema.sql                  description des tables
```

## Réglages Cloudflare

Dans `wrangler.jsonc` : `database_id` de la base D1 `anatole-projection`, et le bucket R2 `anatole-videos`.

Dans le projet Workers > **Settings** > **Variables and Secrets** (type Secret) :

| Nom | Valeur |
|---|---|
| `ADMIN_PASSWORD` | mot de passe du back-office |
| `SESSION_SECRET` | longue chaîne aléatoire (40 caractères ou plus) |

Déploiement : commande `npx wrangler deploy` (celle proposée par défaut), pas de commande de build.

## Développement local

```
npm install
npm run dev
```

Créer d'abord un fichier `.dev.vars` (jamais envoyé sur GitHub) :

```
ADMIN_PASSWORD=un-mot-de-passe-local
SESSION_SECRET=une-longue-chaine-aleatoire-pour-le-local
```

Puis ouvrir http://localhost:8788/admin. La base et les fichiers locaux sont stockés dans `.wrangler/`.

## Bon à savoir

- **Le lien est la clé d'accès** : quiconque l'a peut regarder. Un lien se désactive, s'expire ou se supprime en un clic. Le studio peut toujours télécharger depuis le back-office ; le client seulement si c'est autorisé sur son lien. Comme sur toute plateforme, rien n'empêche techniquement de filmer l'écran.
- **Envoi des vidéos** : le fichier part en morceaux de 20 Mo, trois à la fois, avec reprise automatique en cas de coupure. Jusqu'à 20 Go par vidéo. Garder l'onglet ouvert pendant l'envoi.
- **Format** : MP4 (H.264 + AAC) recommandé. Un fichier que le navigateur du studio ne sait pas lire (ProRes, par exemple) est refusé avec un message.
- **Lecture** : le fichier est servi en streaming depuis R2 avec reprise à n'importe quel point (requêtes « range »). Pas de transcodage : la qualité est celle du fichier déposé.
- **Suivi** : la page envoie la progression toutes les 10 secondes pendant la lecture, et à la fermeture. « Regardée à X % » correspond à la part de la vidéo réellement vue (les passages sautés ne comptent pas).
- **Changer `ADMIN_PASSWORD`** déconnecte toutes les sessions du back-office.
