# Publier la nouvelle page d'accueil

Le site est hébergé par GitHub Pages, dépôt `slahmaid/KOBG`. Rien n'est en ligne tant que ces étapes ne sont pas faites.

1. Attendre la fin du tirage au sort RB10 (31 décembre 2026, 23 h 59) : la nouvelle page ne l'affiche pas.
2. Sur GitHub, ouvrir `slahmaid/KOBG`, puis **Add file > Upload files**.
3. Ouvrir le dossier `A-PUBLIER`, sélectionner **tout son contenu** (`index.html`, `assets`, `css`, `js`) et le glisser dans la page. Ne pas glisser le dossier `A-PUBLIER` lui-même.
4. Écrire un message, par exemple « Nouvelle page d'accueil », puis **Commit changes**.
5. Attendre 2 à 10 minutes, puis ouvrir https://knockoutboxinggear.com/ et recharger avec Ctrl+F5.

Seul `index.html` est remplacé. Tous les autres fichiers sont nouveaux.

## À vérifier une fois en ligne

- La page s'affiche bien sur votre téléphone.
- Ajouter un gant au panier, choisir une taille, aller jusqu'à la page de commande.
- Dans Meta Events Manager > Tester les événements : PageView et AddToCart arrivent.

## Revenir à l'ancienne page

Envoyer de la même façon le fichier `_ancienne-page-accueil/index.html`.

## Pour les outils du dépôt

`_ops/build-min.js --check` et les scripts `pass*-assert.py` contrôlent l'ancienne page d'accueil : ils peuvent signaler la nouvelle comme une erreur.
