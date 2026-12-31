# Publier les nouvelles pages (accueil, listes, produits, commande, merci, compte, contact, qui sommes-nous, recherche, page introuvable, pages légales)

Le site est hébergé par GitHub Pages, dépôt `slahmaid/KOBG`. Rien n'est en ligne tant que ces étapes ne sont pas faites.

1. Attendre la fin du tirage au sort RB10 (31 décembre 2026, 23 h 59) : les nouvelles pages ne l'affichent pas.
2. Sur GitHub, ouvrir `slahmaid/KOBG`, puis **Add file > Upload files**.
3. Ouvrir le dossier `A-PUBLIER`, sélectionner **tout son contenu** (les pages `.html`, `assets`, `css`, `js`) et le glisser dans la page. Ne pas glisser le dossier `A-PUBLIER` lui-même.
4. Écrire un message, par exemple « Nouvelles pages », puis **Commit changes**.
5. Attendre 2 à 10 minutes, puis ouvrir https://knockoutboxinggear.com/ et recharger avec Ctrl+F5.

L'accueil, `gants.html`, `protecteur-corporel.html`, `commande.html`, `merci.html`, `compte.html`, `contact.html`, `a-propos.html`, `recherche.html`, `404.html`, `accessoires.html`, `catalog.html`, `admin.html`, `sitemap.xml`, `cgv.html`, `confidentialite.html`, `mentions-legales.html` et les 20 pages des produits en stock sont remplacés. Tous les autres fichiers sont nouveaux.

Les anciennes pages (produits épuisés, règlement du tirage) restent en ligne tant qu'elles ne sont pas supprimées du dépôt : la liste est dans `PAGES-A-SUPPRIMER.md`.

## À vérifier une fois en ligne

- Les pages s'affichent bien sur votre téléphone.
- Ajouter un gant au panier, choisir une taille, aller jusqu'à la page de commande.
- Dans Meta Events Manager > Tester les événements : PageView et AddToCart arrivent.

## Revenir aux anciennes pages

Envoyer de la même façon le fichier `_ancienne-page-accueil/index.html`. Pour les autres pages, reprendre le fichier du même nom dans `KOBG-main (19).zip`.

## Pour les outils du dépôt

`_ops/build-min.js --check` et les scripts `pass*-assert.py` contrôlent les anciennes pages : ils peuvent signaler les nouvelles comme des erreurs.

## Admin des commandes

La nouvelle page `admin.html` utilise `js/admin.js` et `css/admin.css`. Après la mise en ligne, `assets/admin.js` et `assets/admin.css` ne servent plus et peuvent être supprimés.

Le jour de la mise en ligne, installer aussi le script Google sans points : voir `SCRIPT-GOOGLE/LISEZ-MOI.md` (dossier gardé sur l'ordinateur, jamais envoyé sur GitHub).
