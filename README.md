# Enfer Fatal Studio 0.6.2 — Mobile Input Fix

[Correctif de saisie 0.6.2](CHANGELOG.md) · [Guide mobile 0.6.1](docs/Mobile-Experience-0.6.1.md). Pour tester la PWA : npm ci, npm run check, puis python -m http.server 8110 -d dist/client et ouvrir http://localhost:8110/. La prévisualisation en développement ne précache pas les ressources.

Version de test. Utiliser localhost ou HTTPS avec Web Locks et IndexedDB. Ne jamais essayer cette version sur l’origine de production. Exporter d’abord une copie EFS depuis la version actuelle ; ne pas ouvrir les deux versions sur la même origine. Le bouton Sauvegardes permet de gérer les points et de sélectionner les projets d’un fichier. Les conflits d’identifiants sont refusés. Les points ne sont pas inclus dans le fichier téléchargé. Lire [le rapport Core](docs/Core-Renaissance-0.4.0.md) et [le journal](CHANGELOG.md). Ouvrir ce dossier dans VS Code, utiliser Bash (sous Windows : WSL), installer Node 22.13+ et npm. Tester sur une copie de vos données, hors production. Ne pas pousser sur main avant validation : le workflow publie automatiquement.

Prototype d’un studio d’écriture local-first conçu pour GitHub Pages. Les projets
sont conservés dans le navigateur et peuvent être sauvegardés dans une archive
globale `.efs` ou `.zip`.

## Périmètre prévu (voir le rapport pour les vérifications réelles)

- accueil multi-projets avec progression et statistiques ;
- types de projet : manga/BD, roman, script et écriture libre, avec surcharge par page ;
- volumes et chapitres structurés dans de véritables documents DOCX ;
- pagination, sections, marges, en-têtes, pieds de page, tableaux et images gérés par SuperDoc ;
- éditeur DOCX natif : styles Titre, Sous-titre et Titre 1 à 4, polices du Studio, tailles, mise en forme, couleurs, listes et recherche ;
- feuille centrée, interface assortie au thème du Studio, véritable affichage de feuille clair/sombre, état du manuscrit et pied de page par volume ;
- guillemets, raccourcis, tiret cadratin et palette de caractères spéciaux reliés aux paramètres du Studio ;
- ajout de polices personnalisées TTF, OTF, WOFF et WOFF2 ;
- fiches de personnages avancées avec recherche, tags, images réordonnables, portrait principal, tenues et relations ;
- images importées optimisées en WebP, carrousel et visionneuse en grille, liste, image ou texte ;
- arbres narratifs sur canevas quadrillé avec huit points d’ancrage par boîte ;
- diagrammes de relations dont les bulles grandissent selon le nombre de liens et se connectent en deux clics ;
- gestion des tableaux : dossiers, ordre, duplication, apparence, bannière et historique restaurable ;
- bibliothèque générale des personnages de tous les projets ;
- objectifs en colonnes « À faire / En cours / Terminé » ;
- carnet de notes ;
- suppression confirmée des projets, personnages, pages, notes et objectifs ;
- copie de récupération automatique dans IndexedDB ;
- état `Enregistré` / `Non enregistré` ;
- avertissement du navigateur avant de quitter avec des changements non sauvegardés ;
- sauvegarde globale de tous les projets dans un fichier `.efs` non compressé ou `.zip` ;
- reprise automatique de l’espace local, gestionnaire de récupération et ouverture de fichiers du PC ;
- bouton et état de sauvegarde toujours visibles, avec raccourci configurable ;
- paramètres inclus dans la sauvegarde : format, nom, thèmes, zoom, sons et raccourcis ;
- gestion globale des polices intégrées et personnalisées ;
- cartes projet personnalisables par couleur et bannière ;
- mode focus pour l’écriture et navigation par styles de titres ;
- relecture avec commentaires ancrés et dessin libre tactile/souris, intégré au DOCX exporté ;
- correction orthographique française locale via l’interface native de SuperDoc : soulignement, propositions au clic droit, action Ignorer et dictionnaire personnel ;
- accès aux paramètres dans une fenêtre depuis l’espace d’écriture ;
- bannière visible et modifiable directement dans le tableau de bord du projet ;
- mise à l’échelle automatique des feuilles sur smartphone ;
- enregistrement automatique du DOCX dans IndexedDB ;
- export en DOCX, impression/PDF depuis le volume ouvert et export TXT ;
- import DOCX sans conversion HTML ; import ODT, TXT ou HTML converti en DOCX ;
- informations légales accessibles en permanence, politique de confidentialité et consentement du formulaire de feedback ;
- fonctionnement hors ligne progressif grâce au service worker.

La copie IndexedDB sert uniquement à récupérer le travail sur le même appareil.
Une archive ZIP téléchargée reste la sauvegarde de référence.

## Reprendre ou changer d’espace

Cliquer sur Sauvegardes dans la barre du haut, hors mode focus. Choisir un fichier externe pour l’examiner ; cocher des projets et choisir Ajouter ou confirmer un remplacement global. Une sélection ne fusionne pas deux versions du même projet. Pour retrouver le choix initial, Fermer l’espace sans l’effacer. La réouverture automatique concerne le contenu de l’espace, pas nécessairement son onglet actif.

## Lancer le projet

Prérequis : Node.js 22.13 ou plus récent.

```bash
npm ci
npm run dev
```

## Vérifier la version de production

```bash
npm run check
```

Le site statique est généré dans `dist/client`.

## Licence

Le Studio conserve sa licence AGPL-3.0. Attention : une dépendance du moteur DOCX est propriétaire. Voir THIRD_PARTY_NOTICES.md avant toute diffusion.
Le fournisseur de correction utilise `Typo.js` et un dictionnaire Hunspell
français copié localement pendant le build. Il analyse uniquement les segments
transmis par SuperDoc et renvoie leurs positions UTF-16 exactes, avec une borne
de fin exclusive. Les propositions contenant un espace ou de la ponctuation
sont refusées. SuperDoc reste seul responsable du soulignement et de
l’application d’une proposition. Le
calcul du dictionnaire est isolé dans un processus Web sans accès à l’éditeur ;
aucun passage du manuscrit n’est envoyé à un service externe.

## Publier sur GitHub Pages

1. Créer un dépôt GitHub et y envoyer le contenu de ce dossier.
2. Ouvrir **Settings → Pages** dans le dépôt.
3. Choisir **GitHub Actions** comme source de publication.
4. Envoyer une modification sur la branche `main` ou démarrer manuellement le
   workflow **Publier sur GitHub Pages**.

Le workflow vise studio.lotaku.fr. Pour un sous-chemin, revoir CUSTOM_DOMAIN, CNAME, le manifeste et les chemins générés, puis tester séparément.

## Informations légales

Les mentions affichées par l’application sont centralisées dans
`lib/legal.ts`. La configuration fournie correspond à une publication gratuite
et non professionnelle sous le pseudonyme **Shuutoka**, hébergée par GitHub
Pages avec un nom de domaine enregistré chez OVH. Une version directement
consultable est générée à l’adresse `/legal/`.

Avant publication, adaptez ce fichier si le statut de l’éditeur change. En cas
d’utilisation professionnelle ou commerciale, il faudra notamment remplacer le
pseudonyme par l’identité légale complète et ajouter les informations
d’immatriculation, de contact et de TVA applicables.

## Contenu d’une sauvegarde

```text
enfer-fatal-studio.efs
├── manifest.json
├── studio.json
└── media/
    ├── images, tenues et médias des tableaux
    ├── polices personnalisées
    └── documents DOCX natifs des volumes
```

Le fichier `.efs` est une archive ZIP non compressée portant une extension propre
au Studio. Le format porte un numéro de version afin de permettre les migrations
futures. Cette version écrit EFS v14. Le lecteur historique .efstudio.zip et la conversion HTML sont conservés. Une archive incomplète peut être refusée. Ne jamais écraser l’original.
