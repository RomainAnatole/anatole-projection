# Mise en ligne de la salle de projection Anatole

GitHub garde le code, Cloudflare l'héberge et se met à jour tout seul à chaque dépôt. Le projet est un **Worker** : c'est ce que Cloudflare propose aujourd'hui avec « Create application > From Git repository ». L'adresse finale sera du type `https://anatole-projection.<ton-sous-domaine>.workers.dev` : pas besoin de nom de domaine.

La base D1 `anatole-projection` et le stockage R2 `anatole-videos` doivent déjà exister dans ton compte Cloudflare (Storage & databases).

---

## 1. Mettre le code sur GitHub

1. Dézippe `anatole-projection.zip` et ouvre le dossier.
2. Dans ton dépôt GitHub `anatole-projection` : **Add file** > **Upload files**.
3. Sélectionne **tout le contenu** du dossier et glisse-le dans la page : les dossiers `functions`, `public`, `src` et les fichiers `wrangler.jsonc`, `package.json`, `README.md`, `MISE-EN-LIGNE.md`, `schema.sql`. Les fichiers déjà présents seront remplacés.
4. **Commit changes**.

## 2. Indiquer l'identifiant de la base

1. Dans Cloudflare : **Storage & databases** > **D1** > `anatole-projection`. Copie le **Database ID** (une suite de lettres et de chiffres avec des tirets).
2. Sur GitHub, ouvre le fichier `wrangler.jsonc`, clique sur le crayon (**Edit**).
3. Remplace `COLLER-ICI-LE-DATABASE-ID` par l'identifiant copié, en gardant les guillemets autour.
4. **Commit changes**.

## 3. Créer le projet dans Cloudflare

1. **Workers & Pages** > **Create application** > **From Git repository**.
2. Choisis ton compte GitHub puis le dépôt `anatole-projection`. S'il n'apparaît pas, autorise Cloudflare à accéder à ce dépôt quand c'est proposé.
3. Réglages :
   - **Project name** : `anatole-projection`, exactement (il doit correspondre au nom dans `wrangler.jsonc`).
   - **Build command** : laisser vide.
   - **Deploy command** : `npx wrangler deploy` (la valeur proposée).
4. **Deploy**, puis attends que le déploiement réussisse.

La base et le stockage sont reliés automatiquement grâce à `wrangler.jsonc` : il n'y a rien à ajouter dans **Bindings**.

## 4. Ajouter les deux secrets

Dans le projet > **Settings** > **Variables and Secrets** > **Add**, avec le type **Secret** :

| Nom | Valeur |
|---|---|
| `ADMIN_PASSWORD` | le mot de passe du back-office, choisi par toi |
| `SESSION_SECRET` | une longue suite de caractères aléatoires (40 ou plus), par exemple générée par ton gestionnaire de mots de passe |

Les noms doivent être écrits exactement ainsi. Valide avec **Deploy** : la nouvelle version part tout de suite, et les déploiements suivants depuis GitHub gardent ces secrets.

## 5. Premier essai

1. Sur la page du projet, repère son adresse en `.workers.dev` et ouvre-la en ajoutant `/admin` à la fin.
2. Connecte-toi avec ton mot de passe.
3. Onglet **Réglages** : renseigne l'e-mail de contact (il active le bouton « Nous écrire » chez les clients) et vérifie la signature.
4. Onglet **Vidéos** : glisse un showreel dans la page et attends la fin de l'envoi.
5. Ouvre la vidéo, **Nouveau lien client**, remplis le client et le message, puis **Créer le lien**.
6. Ouvre le lien dans une **fenêtre de navigation privée** pour voir exactement ce que verra le client. Dans ta fenêtre habituelle, tu es reconnu comme studio : la page affiche « Aperçu studio » et ta visite n'est pas comptée.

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
- **Workers et D1** : l'offre gratuite de Cloudflare suffit largement pour cet usage.

## Plus tard, si tu veux

- **Un nom de domaine** (par exemple `projection.studio-anatole.com`) : **Settings** > **Domains & Routes** du projet. Les liens déjà envoyés en `.workers.dev` continueront de fonctionner.
- **Changer le mot de passe** : modifie le secret `ADMIN_PASSWORD`. Toutes les sessions du back-office sont déconnectées.

## En cas de souci

- **Le déploiement échoue** : ouvre-le dans **Deployments** et regarde les dernières lignes du journal. Les causes les plus fréquentes : le nom du projet n'est pas exactement `anatole-projection`, l'identifiant de la base n'a pas été collé dans `wrangler.jsonc`, ou le bucket ne s'appelle pas exactement `anatole-videos`.
- **« Configuration incomplète »** sur le back-office : un des deux secrets manque, ou son nom est mal écrit.
- **L'envoi d'une vidéo échoue** : bouton **Réessayer** sur la carte. Garde l'onglet ouvert pendant l'envoi.
