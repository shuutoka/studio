# 0.6.2 — Mobile Input Fix · 26 décembre 2026

Correctif ciblé pour 0.6.1. Aucun fichier à supprimer, aucune migration, dépendances inchangées.

- Reproduction en Chromium tactile avec émulation de composition IME : « Bonjour été test » donnait «  été  ». Le gestionnaire compositionend de docx-engine 0.22.0 rejette les validations composées de lettres ASCII avec certains séparateurs, tandis que les accents suivent le chemin ordinaire.
- En session mobile active, le Studio affiche la préédition séparément et transmet les validations ignorées à la voie insertText du moteur. Il ne réinsère pas les résultats accentués ni les compositions annulées. Pas de modification directe du DOCX. La barre de préédition n'est pas enregistrée : valider le mot avant de quitter.
- Revoir impérativement ce contournement lors d’une mise à niveau du moteur. Exécuter tests/android-ime.py après compilation avec Playwright et CHROMIUM défini. Tester sur une copie avec le clavier réel (Gboard ou Samsung, suggestions activées et désactivées) avant déploiement général. La simulation ne valide pas les séquences propres à chaque clavier.

# 0.6.1 — Mobile Experience Fix · 26 décembre 2026

Candidate mobile basée sur 0.6.0. Aucun fichier à supprimer. Ni migration, ni changement du format EFS, des dépendances ou du moteur DOCX.

- En-tête tactile projet / volume, panneau des outils du manuscrit, navigation inférieure et barre de mise en forme rapide.
- Prise en compte du clavier via VisualViewport, recentrage de la page, suivi vertical du curseur, loupe de ligne facultative. Pas de mode continu éditable.
- Ajustements des menus, contrôle des marges tactiles, garde IME et rotation du téléphone. Cache PWA reconstruit par contenu.
- Tests et limites : [rapport mobile](docs/Mobile-Experience-0.6.1.md). Essais sur téléphone physique encore nécessaires.

# 0.6.0 — Creative Universe · 17 décembre 2026

Version candidate basée sur 0.5.0. Pas de suppression. Aucune dépendance ajoutée ou retirée. Lire docs/Creative-Universe-0.6.0.md avant import.

- Atelier SVG partagé : dix modes, transformations, liens, modèles, dossiers, export, tactile.
- Temps : pistes, périodes, calendrier, ordre du récit, alertes facultatives.
- Fiches et notes : états, classement, modèles, relations inverses, images réutilisées, objectifs chiffrés.
- Données : projet 14, EFS 15, copie avant migration locale, rejet des connexions illisibles.
- Validation : tests/universe.test.mjs et tests/creative.py. Pas de changement du moteur DOCX.

# 0.5.0 — Studio Experience • 16 décembre 2026

À partir de Core 0.4.0, sans suppression ni conversion EFS. SuperDoc maintenu.

- Accueil et accès direct à l’écriture, sélecteur, onglets universels, historique, favoris locaux, palette Ctrl+K et recherche dans les volumes.
- Signets, comparaison avec une référence texte, Focus allégé, adaptation tactile et au clavier, plan redimensionnable.
- Installation, cache des ressources vérifié, mises à jour différables et point local avant activation depuis le Studio.
- Partage EFS via le système si compatible, stockage persistant sur demande, enregistrement opportuniste, miniatures différées.
- Nouvelle dépendance directe de compilation : sharp. Voir docs/Studio-Experience-0.5.0.md pour les limites et vérifications.

# 0.4.0 — Core Renaissance • 16 décembre 2026

Version complète cumulative à partir de la 0.2.0. Contrôle séparé 0.3.0 ci-dessous. Pas de suppression dans cette MAJ. Dépendances d’exécution et de développement du Studio inchangées ; prototypes séparés non livrés dans le site. Même configuration GitHub Pages et mêmes conditions de diffusion à vérifier.

- Adaptateur Studio Document Engine, analyse à l’import, séparation des métriques et de l’écriture DOCX, réutilisation des sessions, vérification imbriquée des DOCX, protection supplémentaire des médias partagés entre projets.
- Suggestions françaises, annulation de requêtes obsolètes et geste tactile. Pas de nouveau moteur activé.
- Ajouts : components/studio/{document-adapter.ts,recovery-panel.tsx}, lib/{document-engine.ts,recovery.ts,migrations/portable.ts}, tests/compat020.mjs, experiments/{canvas.py,corpus.py,trial.mjs}, docs/Core-Renaissance-0.4.0.md.
- Modifiés depuis la 0.2.0 : README.md, CHANGELOG.md, package.json, package-lock.json, public/sw.js, components/studio/{legal-information,studio-app-v3,superdoc-writing-editor,writing-document-controls,writing-export-button,writing-import-button,writing-workspace}.tsx, lib/{project-file,studio-db,writing-proofing}.ts, tests/{browser.py,rendered-html.test.mjs,storage.test.mjs,ui-components.test.mjs}.

# 0.3.0 — Core Renaissance • point de contrôle • 16 décembre 2026

Depuis 0.2.0 : reprise automatique de l’espace, verrou Web Locks, points automatiques conditionnels (30 s, 10 derniers), copies et points manuels, déduplication SHA-256, lecture ZIP avec CRC, vérification des versions, aperçu et fusion sélective sans écrasement, téléchargement par projet, contrôles d’écriture. Pas de suppression de fichier ni de changement du verrou de dépendances hors version.

Recette : npm run check ; puis avec Playwright Python et Chromium installés, RECOVERY=1 AUTO=1 python tests/browser.py. Pour tester la lecture réelle des exports 0.2.0 : placer les sources 0.2.0 avec dépendances dans ../legacy020 puis node tests/compat020.mjs. Les scénarios v1/v8 et efstudio.zip sont synthétiques. Ne pas considérer les tests comme une certification de toutes les archives.

Limites : IndexedDB 4 et EFS 14 conservés ; la copie courante et les médias restent des écritures distinctes ; le point de retour atomique et les dix points automatiques ne remplacent pas un fichier externe. Pas de confirmation du disque par le navigateur. Les points manuels sont à nettoyer soi-même. Au-delà de 512 Mio décompressés ou 30 000 entrées, archive refusée. Seule la conversion des structures connues est couverte. Conserver les originaux hors navigateur. SuperDoc reste requis.

# 0.2.0 — Technical Renaissance • 15 décembre 2026

Depuis le ZIP 0.1.0 : contrôle des sauvegardes, point de retour avant remplacement, remontée des erreurs d’écriture, métadonnées après vidage des sessions, retrait de code mort, télémétrie de démarrage désactivée, nettoyage du cache limité au Studio. Contrôles de build renforcés et tests de stockage et de navigation. Voir [le rapport](docs/Renaissance-0.2.0.md).

Archive complète : extraire dans un nouveau dossier. Aucune suppression dans ce dossier. Pour appliquer sur le dépôt existant, créer une branche hors main, vérifier le diff et les changements locaux ; retirer uniquement les sept fichiers ci-dessous s’ils correspondent à la référence. Garder .git et les sauvegardes hors de cette opération.

## Supprimés

- `.github/workflows/txt.txt`
- `.openai/txt.txt`
- `components/studio/rich-text-editor.tsx`
- `components/ui/card.tsx`
- `components/ui/input-otp.tsx`
- `drizzle.config.ts`
- `types/nspell.d.ts`

## Modifiés

- `.github/workflows/deploy-pages.yml`
- `README.md`
- `THIRD_PARTY_NOTICES.md`
- `app/globals.css`
- `components/studio/legal-information.tsx`
- `components/studio/studio-app-v3.tsx`
- `components/studio/studio-app.tsx`
- `components/studio/superdoc-writing-editor.tsx`
- `components/studio/writing-workspace.tsx`
- `components/ui/sidebar.tsx`
- `lib/legal.ts`
- `lib/project-file.ts`
- `lib/studio-db.ts`
- `lib/studio.ts`
- `lib/writing-document.ts`
- `lib/writing-editor-registry.ts`
- `lib/writing-export.ts`
- `package-lock.json`
- `package.json`
- `public/sw.js`
- `tests/ui-components.test.mjs`

## Ajoutés

- `CHANGELOG.md`
- `docs/Renaissance-0.2.0.md`
- `docs/dependances-apres.csv`
- `docs/dependances-avant.csv`
- `lib/migrations/legacy-html-docx.ts`
- `scripts/audit-lock.mjs`
- `tests/browser.py`
- `tests/storage.test.mjs`

## Dépendances

Retraits directs (certaines peuvent subsister indirectement) : @base-ui/react, @hookform/resolvers, @shadcn/react, cmdk, date-fns, drizzle-orm, embla-carousel-react, input-otp, react-day-picker, react-hook-form, react-resizable-panels, recharts, vaul, zod, drizzle-kit.

Ajouts directs de développement : jsdom 27.4.0 (déjà transitif), fake-indexeddb 6.2.4. Aucun nouveau fournisseur distant. Playwright Python est facultatif hors npm. Comparaison exhaustive des chemins verrouillés sous docs/.
