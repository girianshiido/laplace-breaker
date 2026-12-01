# Laplace Breaker

Jeu de résolution d’équations différentielles du premier et du second ordre par transformée de Laplace, conçu pour les étudiants de BTS. La version 0.11.2 propose un entraînement de 36 calculs de transformées et 32 équations à résoudre, réparties en six parcours. Les signaux retardés introduisent la translation, la vérification des raccordements et les commandes par morceaux. Le parcours **Applications** présente des circuits RC et RLC et un système mécanique amorti. Chaque parcours se termine par un défi de synthèse. Une résolution validée rapporte de une à trois étoiles selon les indices et les erreurs, et le meilleur score est conservé entre les tentatives.

[Jouer sur GitHub Pages](https://girianshiido.github.io/laplace-breaker/)

Les blocs de l’équation se sélectionnent à la souris, au clavier ou au toucher. La barre d’opérations permet d’appliquer la même transformation aux deux membres. Le formulaire, les indices et l’historique sont accessibles pendant la résolution. La vérification finale contrôle séparément l’équation différentielle et les conditions initiales, en calcul exact. La résolution rédigée peut être imprimée ou exportée en LaTeX.

Les options permettent de travailler en \(s\) ou en \(p\) et d’expliciter l’échelon unité \(U(t)\) ou de rester sur le demi-axe positif. La progression et les réglages sont conservés dans le navigateur. Après mise en cache, la PWA fonctionne hors ligne. À l’installation, la commande **Installer** disparaît et **Mise à jour** se met en évidence dès qu’une nouvelle version est prête.

Le parcours **Transformées** propose dix-huit calculs directs et dix-huit inverses. Le formulaire accompagne la saisie et le moteur accepte les écritures équivalentes. L’atelier pas à pas permet de scinder la somme, de sortir les coefficients et de vérifier chaque bloc. L’atelier d’identification permet aussi de décomposer les fractions à deux pôles simples, à pôle double ou à facteur quadratique avant d’inverser chaque terme. Le niveau **Résonance trigonométrique** traite le carré du facteur quadratique et son original en \(t\sin(\omega t)\). La translation prolonge le parcours avec des échelons, des rampes et des impulsions rectangulaires retardés. L’académie comprend aussi des exercices de construction sur la dérivée seconde et la translation. Le laboratoire de premier ordre règle le second membre, les pôles, les coefficients, les données initiales et la longueur de série. Les modes guidé, autonome et expert modulent le guidage et les constructions demandées. Le tableau de maîtrise est enregistré localement.

Sur l’équation, glisse un terme de l’autre côté du signe égal pour le transposer. Saisis un coefficient directement, ou maintiens l’appui pour viser une sous-expression. Pour factoriser, touche les termes de la même somme successivement. L’atelier d’identification permet de développer le numérateur puis de résoudre le système par substitution.

Le moteur de résolution des systèmes est repris d’[Equation Breaker](https://github.com/girianshiido/equation-breaker), sous licence MIT.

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
