# Composants tiers

## Creative Universe 0.6.0

Atelier SVG, calendrier, dispositions et références développés dans le dépôt. Aucune nouvelle bibliothèque intégrée, aucun changement des dépendances antérieures. Les notices suivantes restent applicables.

## SuperDoc

L’espace d’écriture utilise **SuperDoc**, le moteur DOCX développé par les
contributeurs du projet SuperDoc.

- Source : <https://github.com/superdoc/docx-editor>
- Licence : GNU Affero General Public License, version 3 (`AGPL-3.0`)
- Paquets utilisés : `superdoc` et `@superdoc/react`

SuperDoc est exécuté localement dans le navigateur. Le Studio ne configure ni
service d’intelligence artificielle ni service de collaboration SuperDoc.

Le Studio conserve LICENSE (AGPL v3). Les enveloppes superdoc 2.23.0 et
@superdoc/react 2.18.0 déclarent AGPL-3.0. Préserver les notices et fournir
le source correspondant à la version proposée, scripts de construction inclus.

### Exception à examiner avant diffusion : @superdoc/docx-engine 0.22.0

Copyright © 2026 Harbour Enterprises, Inc., d/b/a SuperDoc. All rights reserved.

Cette dépendance distincte est propriétaire, non couverte par la licence du Studio.
Consulter NOTICE.md et DOCX-ENGINE-LICENSE.md dans node_modules/@superdoc/docx-engine
après npm ci et <https://docs.superdoc.dev/resources/docx-engine-license>.
Ne pas redistribuer le moteur isolément. Faire confirmer les conditions de diffusion
du bundle et la compatibilité des obligations auprès de legal@superdoc.dev.
La télémétrie d’ouverture est désactivée. Cette archive source n’inclut pas le moteur.

## Typo.js et dictionnaire Hunspell français

La correction orthographique locale utilise **Typo.js**, conformément au modèle
de fournisseur `proofing` documenté par SuperDoc, et le dictionnaire français
du projet `wooorm/dictionaries`. Les fichiers `.aff` et `.dic` sont copiés dans
le site statique pendant la compilation et restent exécutés uniquement dans le navigateur.

- Typo.js : licence BSD-3-Clause ;
- dictionnaire français : licence MPL-2.0.

Le build copie la licence du dictionnaire dans proofing/fr-LICENSE.txt.
Vérifier et joindre les notices BSD de Typo.js et celles des autres composants
effectivement diffusés avant publication. Voir docs/dependances-apres.csv pour
le relevé du verrou npm et vendor/ pour la notice shadcn. Ce relevé ne remplace
pas un dossier complet de redistribution.
