# Mise en ligne de la salle de projection Anatole

C'est la même méthode que pour BLYND : GitHub garde le code, Cloudflare l'héberge et se met à jour tout seul à chaque dépôt. Compte environ 20 minutes. L'adresse finale sera du type `https://anatole-projection.pages.dev` : pas besoin de nom de domaine.

Tu peux réutiliser ton compte Cloudflare et ton compte GitHub actuels, ou ceux d'Anatole Studio si vous en avez.

---

## 1. Mettre le code sur GitHub

1. Sur GitHub, clique sur **+** en haut à droite, puis **New repository**.
2. Nom : `anatole-projection`. Choisis **Private**, puis clique sur **Create repository**.
3. Sur la page du dépôt vide, clique sur le lien **uploading an existing file**.
4. Dézippe `anatole-projection.zip`, ouvre le dossier, sélectionne **tout son contenu** et glisse-le dans la page GitHub :
   - les dossiers `functions` et `public`,
   - les fichiers `package.json`, `README.md`, `MISE-EN-LIGNE.md`, `schema.sql`.

   Glisse bien le contenu, pas le dossier `anatole-projection` lui-même.
5. Clique sur le bouton vert **Commit changes**.
6. Vérifie que `functions` et `public` apparaissent directement à la racine du dépôt.

## 2. Créer la base de données (D1)

1. Dans Cloudflare, menu de gauche : **Storage & Databases** > **D1 SQL Database**.
2. **Create Database**, nom : `anatole-projection`, puis **Create**.

Rien d'autre à faire : les tables se créeront toutes seules.

## 3. Créer le stockage des vidéos (R2)

1. Menu de gauche : **R2 Object Storage** > **Create bucket**.
2. Nom : `anatole-videos`. Pour l'emplacement, tu peux choisir l'indice **Western Europe (WEUR)** pour garder les vidéos près de vos clients.
3. **Create bucket**. Ne le rends pas public : la plateforme s'occupe de la diffusion.

## 4. Créer le site (Pages)

1. Menu de gauche : **Workers & Pages** > **Create** > onglet **Pages** > **Import an existing Git repository** (ou **Connect to Git**).
2. Choisis le dépôt `anatole-projection`.
   - S'il n'apparaît pas, clique sur le lien pour configurer l'accès GitHub, et ajoute ce dépôt aux dépôts autorisés pour Cloudflare.
3. **Project name** : `anatole-projection`. C'est lui qui donne l'adresse `anatole-projection.pages.dev`. Si le nom est déjà pris, Cloudflare ajoutera un suffixe.
4. Réglages de build :
   - **Framework preset** : None
   - **Build command** : laisser vide
   - **Build output directory** : `public`
5. **Save and Deploy**. Le premier déploiement fonctionne, mais le site n'est pas encore relié à la base et au stockage : c'est l'étape suivante.

## 5. Relier la base, le stockage et le mot de passe

Dans le projet `anatole-projection` > **Settings** :

**Bindings** > **Add** :

| Type | Variable name | Valeur |
|---|---|---|
| D1 database | `DB` | `anatole-projection` |
| R2 bucket | `MEDIA` | `anatole-videos` |

**Variables and Secrets** > **Add**, avec le type **Secret** :

| Nom | Valeur |
|---|---|
| `ADMIN_PASSWORD` | le mot de passe du back-office, choisi par toi |
| `SESSION_SECRET` | une longue suite de caractères aléatoires (40 ou plus), par exemple générée par ton gestionnaire de mots de passe |

Les noms doivent être écrits exactement ainsi, en majuscules. Ne mets jamais ces valeurs dans une conversation ou un document.

## 6. Relancer le déploiement

Les liaisons ne s'appliquent qu'aux nouveaux déploiements :

1. Onglet **Deployments**.
2. Sur le déploiement le plus récent, clique sur **⋯** > **Retry deployment**.
3. Attends qu'il passe à **Success**.

## 7. Premier essai

1. Ouvre `https://anatole-projection.pages.dev/admin` et connecte-toi.
2. Onglet **Réglages** : renseigne l'e-mail de contact (il active le bouton « Nous écrire » chez les clients) et vérifie la signature.
3. Onglet **Vidéos** : glisse un showreel dans la page et attends la fin de l'envoi.
4. Ouvre la vidéo, clique sur **Nouveau lien client**, remplis le client et le message, puis **Créer le lien**.
5. Copie le lien et ouvre-le dans une **fenêtre de navigation privée** pour voir exactement ce que verra le client. Dans ta fenêtre habituelle, tu es reconnu comme studio : la page affiche « Aperçu studio » et ta visite n'est pas comptée.

---

## Au quotidien

- **Envoyer une vidéo à un client** : fiche de la vidéo > **Nouveau lien client** > **Copier le message**, puis colle-le dans ton e-mail.
- **Un lien par personne** : tu sais ainsi précisément qui a regardé, et tu peux couper un accès sans toucher aux autres.
- **Suivre** : chaque lien affiche « Pas encore ouvert », « Ouvert, pas lancé », « Regardée à 45 % » ou « Regardée en entier ». L'onglet **Activité** liste toutes les visites.
- **Changer la vignette** : dans la fiche, mets la vidéo sur l'image voulue puis **Utiliser l'image affichée**, ou importe une image.

## Bien exporter les vidéos

- **MP4**, vidéo **H.264**, son **AAC** : lisible partout, y compris sur iPhone.
- **1080p à 10–15 Mb/s** : très belle image, environ 100 Mo par minute.
- Coche **« Optimiser pour le Web »** (Fast Start) à l'export : la lecture démarre plus vite.
- Les fichiers **ProRes** ou non compressés ne sont pas lisibles dans un navigateur : la plateforme les refuse avec un message.

## Coûts

- **R2** : 10 Go de stockage gratuits par mois, puis 0,015 $ par Go et par mois, sans frais de bande passante, même si beaucoup de clients regardent.
- **Pages, Functions et D1** : l'offre gratuite de Cloudflare suffit largement pour cet usage.

## Plus tard, si tu veux

- **Un nom de domaine** (par exemple `projection.studio-anatole.com`) : onglet **Custom domains** du projet. Les liens déjà envoyés en `.pages.dev` continueront de fonctionner.
- **Changer le mot de passe** : modifie le secret `ADMIN_PASSWORD`, puis relance un déploiement. Toutes les sessions sont déconnectées.

## En cas de souci

- **« Configuration incomplète »** sur le back-office : une liaison (`DB`, `MEDIA`) ou un secret manque, ou le déploiement n'a pas été relancé après l'étape 5.
- **Le site ne change pas après un dépôt sur GitHub** : onglet **Deployments**, le plus récent doit dater de maintenant et être en **Success**.
- **L'envoi d'une vidéo échoue** : bouton **Réessayer** sur la carte. Garde l'onglet ouvert pendant l'envoi.
