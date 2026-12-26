# Enfer Fatal Studio 0.6.1 — Mobile Experience Fix
26 décembre 2026 · Candidate de test · Pas de déploiement · Android physique non validé

## Installation et retour arrière

Source : archive complète 0.6.0 Creative Universe (SHA-256 479035663d71e18d2c277fea1cfc3d5c9e34999cc0800d086e90871d39d36988). Aucun fichier du dépôt à supprimer. Le ZIP contient les sources, les tests et la documentation ; les ressources de production sont reconstruites par le workflow GitHub Pages existant. Ne pas publier le ZIP lui-même à la place du site.

Exporter un .efs et les DOCX importants depuis 0.6.0 avant essai. Décompresser dans un répertoire neuf. Node 22.13+ et Bash : npm ci, npm run check, puis python -m http.server 8110 -d dist/client. Tester sur localhost ou une origine HTTPS isolée (localhost sur le PC n’est pas le téléphone). Importer une copie. Conserver les données de l’origine principale et l’ancienne archive. En cas de problème, revenir au déploiement précédent et à la copie externe, sans effacer le stockage du navigateur. Aucun changement de schéma (15), de migration, de dépendances, de correcteur ou d’export DOCX.

## Diagnostic et corrections

- 0.6.0, écran 384 × 832 : la zone du document commençait à y=334, sous l’en-tête du Studio, la navigation, les commandes de volume et la barre du moteur. L’A4, large de 365 px, commençait à x=104 et finissait à x=469. Une règle de largeur à 100 % et une transformation à 46 % autour du centre du conteneur déplaçaient la page. Le texte de la sonde existait dans la couche peinte ; ce cas démontre un défaut de visibilité, pas une perte des frappes. Impossible d’exclure un problème IME spécifique à l’appareil d’origine.
- 0.6.1 : origine haute gauche, largeur intrinsèque, marge calculée après zoom. À 384 px, x=9 et y=92, puis y=44 en rédaction clavier ouvert sur une page non défilée. Seuil commun à la barre latérale et au document : jusqu’à 768 px ou 1024 px avec pointeur grossier.
- Toucher le projet pour la navigation, le volume pour basculer, les réglages pour le panneau du manuscrit. La barre rapide appelle les commandes SuperDoc, les points de suspension donnent accès aux outils avancés. La loupe bascule entre aperçu paginé et aide à la rédaction.
- La hauteur et le décalage de VisualViewport pilotent la surface fixe, avec repli sur innerHeight et dvh. En cas de réduction importante avec focus sur l’hôte de composition, masquage de l’en-tête et de la navigation. Correction verticale locale quand le curseur sort de la zone utile ; aucune recréation de l’éditeur pour le clavier. Les raccourcis Studio laissent passer la composition et le code 229. Un contact sur la feuille annule la temporisation de perte de focus des marges.
- Menus bornés, couleurs du thème, cibles tactiles et panneaux de diagrammes. Le cache PWA est recalculé par contenu, vérifié avant activation ; nettoyage des anciens caches du Studio à l’activation. Les sauvegardes IndexedDB restent séparées.

## Limites de conception

Le mode web s’initialise avec le moteur. Aucun basculement à chaud suffisamment fiable n’a été identifié pour conserver simultanément la même session, les repères paginés, les dessins et la sélection. La version garde le seul document SuperDoc paginé. La loupe est une vue en lecture seule de la ligne affichée, repliée à 18 px, sans insertion, conversion ni deuxième modèle. Elle ne constitue pas un mode continu intégral et ne reproduit ni typographie, ni tableaux, ni images ; elle peut être vide sur une sélection ou une ligne complexe. Écrire et sélectionner dans la page. Un zoom choisi manuellement peut nécessiter un réajustement après rotation. Les documents complexes et les autres formats de papier restent à contrôler visuellement. La mise en page et l’export ne sont pas modifiés ; pas de validation exhaustive de fidélité DOCX.

## Protocole Android à réaliser avant publication

1. Sur une copie de projet, Chrome puis PWA installée : ouvrir/fermer Gboard, accepter et refuser ses suggestions, saisir des accents, écrire sur plusieurs pages, déplacer les poignées de sélection, copier/coller, annuler et rétablir, tester le correcteur. Vérifier la dernière ligne et le curseur, y compris après rotation clavier ouvert et avec clavier flottant.
2. Alterner aperçu et loupe, thèmes, volumes, focus et dessin ; vérifier les menus et le clavier sur les marges. Essayer tableaux, images, sections, en-têtes et pieds de page, sauts manuels, puis comparer le DOCX exporté à l’original.
3. Vérifier personnages, encyclopédie, notes, diagrammes, chronologies, galerie, objectifs, sauvegardes et paramètres aux petites largeurs. Quitter hors ligne, rouvrir, vérifier les volumes et exporter une copie EFS. Ne pas utiliser un manuscrit unique pour cette recette.

## Rapport d’essais — 26 décembre 2026

**Automatisés.** TypeScript OK, lint 0 erreur et un avertissement existant img. Build statique réussi (avertissements CSS de minification sur ::highlight de SuperDoc). 50/50 tests Node réussis sur le dernier build, dont EFS, migration, récupération, styles, plages et volumes. Cache 1944ad7e59429ac3f2e0, 36 ressources.

**Émulation.** Python Playwright, Chromium headless 143.0.7499.0, profil tactile is_mobile, échelle 1, données jetables. Après build, lancer CHROMIUM=/chemin/chromium python tests/mobile.py puis tests/mobile-input.py avec la même variable. Captures dans le dossier parent par défaut. Les deux scénarios passent sur le dernier build.

| Portrait | Paysage | Largeur du papier en portrait | Clavier simulé ouvert et fermé |
|---|---|---:|---|
|320 × 640|640 × 320|302|OK|
|360 × 760|760 × 360|341|OK|
|384 × 832|832 × 384|365|OK|
|412 × 915|915 × 412|389|OK|
|480 × 920|920 × 480|460|OK|
|768 × 1024|1024 × 768|746|OK|

Mesures : largeur du document HTML, centrage de l’A4 à moins de 3 px, maintien du moteur, du focus et du curseur sur 24 configurations (hauteur réduite à 55 % puis restaurée). À 384 px : composition CDP « été », accents, retours, suppression, déplacement et sélection au clavier, commandes tactiles, annuler/rétablir, changement de volume et retour au texte. Thèmes via attribut CSS pour les captures. Test séparé avec hauteur VisualViewport simulée à 360 px sans réduction du viewport de mise en page : 24 paragraphes ajoutés, curseur à y=267, loupe et restauration OK. Copie tactile explicite de la sélection « Éclair de lune » et collage « – été » vérifiés. La copie native Ctrl+C a parfois renvoyé un presse-papiers vide lors des essais intermédiaires ; elle a fonctionné au dernier passage. La commande sous « … » copie uniquement le texte brut et requiert l’accès au presse-papiers.

**Régression Chromium sur build intermédiaire avant ajout du bouton de copie et derniers ajustements CSS des panneaux.** tests/browser.py avec PROOF=1 BOLD=1 RECOVERY=1 : correction du mot gras sans décaler les voisins, sauvegarde et restauration, verrou multi-onglet OK. tests/experience.py : mode hors ligne, installation simulée, activation différée, refus d’installation interrompue, recherche, thèmes et volumes OK. tests/creative.py : manipulation et export de diagramme, personnages, chronologie, liens encyclopédiques et notes OK, parcours tactile partiel. Pas de nouvelle recette exhaustive de chaque module sur le build final, notamment galerie, objectifs et paramètres sur petit écran.

**Appareil physique : aucun.** Ni Gboard, ni ses suggestions et poignées de sélection, ni l’installation Android réelle ne sont validés. Les captures jointes sont celles de Chromium, sans clavier système dessiné : [manuscrit](Manuscrit.png), [zone visible réduite](Redaction.png), [aperçu clair](Apercu.png), [panneau](Panneau.png).
