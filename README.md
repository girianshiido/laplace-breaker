# Laplace Breaker

Jeu de résolution d’équations différentielles du premier ordre par transformée de Laplace, conçu pour les étudiants de BTS. Les cinq exercices de la version 0.1 couvrent les conditions initiales positives, nulles et négatives, les coefficients directeurs non unitaires, la décomposition en éléments simples et la simplification d’une solution constante.

Les blocs de l’équation se sélectionnent à la souris, au clavier ou au toucher. La barre d’opérations permet d’appliquer la même transformation aux deux membres. Le formulaire, les indices et l’historique sont accessibles pendant la résolution. La vérification finale contrôle séparément l’équation différentielle et la condition initiale, en calcul exact. La résolution rédigée peut être imprimée ou exportée en LaTeX.

Les options permettent de travailler en \(s\) ou en \(p\) et d’expliciter l’échelon unité \(U(t)\) ou de rester sur le demi-axe positif. La progression et les réglages sont conservés dans le navigateur. Après mise en cache, la PWA fonctionne hors ligne. À l’installation, la commande **Installer** disparaît et **Mise à jour** se met en évidence dès qu’une nouvelle version est prête.

## Développement

Node.js 22 ou supérieur.

```sh
npm install
npm run build
npm test
npm run serve
```

Ouvrir http://127.0.0.1:5196/laplace-breaker/. Pour les essais navigateur, installer Chromium avec `npx playwright install chromium`, puis lancer `npm run test:browser` pendant que le serveur tourne.

Le dossier `docs/` contient la version statique produite par `npm run build`. Sur GitHub Pages, sélectionner `main` et `/docs` comme source de publication. Les chemins relatifs permettent de servir le jeu à la racine d’un domaine ou dans le sous-répertoire du dépôt.
