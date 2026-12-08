# Tests E2E locaux

Le parcours iOS à deux comptes utilise Maestro contre un development build et Firebase Emulator Suite. Il couvre la demande d’amitié, son acceptation, une partie partagée avec un invité, pause/reprise, redémarrage de l’app pendant le chrono, invitation de partie, résultat, deux notes et les statistiques du gagnant.

## Préparation unique

1. Installer Maestro CLI en suivant la documentation officielle.
2. Démarrer un simulateur iPhone.
3. Installer le development build une première fois avec `npm run ios`.
4. Arrêter les serveurs Expo et Firebase déjà ouverts.

## Exécution

```sh
npm run test:e2e:ios
```

Le script démarre des émulateurs Firebase vides (Auth et Firestore), crée deux comptes vérifiés, démarre Metro avec Firebase local, exécute le scénario puis arrête ses processus. Les rapports sont écrits dans `.maestro/results/` et ne sont pas versionnés.

L’identifiant iOS est lu dans `app.json` (`ch.joey.roundtale`). La variable `E2E_APP_ID` permet de le remplacer pour tester un autre development build.

Les règles Firestore, seule protection côté serveur sur le forfait Spark, sont testées séparément : chaque scénario rejoue une écriture de l’app (pseudo, amis, invitations, corrections, notes, suppression et anonymisation du compte) et la tentative d’abus correspondante :

```sh
npm run test:rules
```

## Limite du hors-ligne iOS

Maestro ne peut pas couper le réseau d’un iOS Simulator : la commande de mode avion n’y a aucun effet. Le repli sur le cache Scryfall est couvert par les tests unitaires. La bannière hors connexion et la reprise des écritures Firestore restent à vérifier sur appareil physique ou avec une configuration réseau macOS dédiée. Le parcours automatisé vérifie néanmoins la persistance en changeant plusieurs fois de session utilisateur pendant une partie active.
