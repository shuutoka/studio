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
