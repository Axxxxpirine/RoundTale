---
name: RoundTale
description: Un carnet de parties natif, calme et partagé, conçu pour être compris d’un coup d’œil autour d’une table.
colors:
  dark-background: "#0B0C0F"
  dark-surface: "#1A1B1F"
  dark-circuit-field: "#24252A"
  dark-text: "#F5F5F7"
  dark-text-muted: "#A1A1AA"
  dark-coral: "#FF6B61"
  dark-coral-pressed: "#FF8982"
  dark-success: "#58CC78"
  dark-line: "#34353B"
  dark-line-strong: "#70727B"
  dark-error: "#FF6961"
  dark-action-text: "#171719"
  light-background: "#F7F7F5"
  light-surface: "#FFFFFF"
  light-circuit-field: "#ECECE9"
  light-text: "#111214"
  light-text-muted: "#62636A"
  light-coral: "#C03932"
  light-coral-pressed: "#A42E28"
  light-success: "#27753F"
  light-line: "#DDDCD8"
  light-line-strong: "#858580"
  light-error: "#B4231C"
  light-action-text: "#FFFFFF"
  contrast-dark-background: "#000000"
  contrast-dark-surface: "#141416"
  contrast-dark-circuit-field: "#1C1C1E"
  contrast-dark-text: "#FFFFFF"
  contrast-dark-text-muted: "#D1D1D6"
  contrast-dark-coral: "#FF7068"
  contrast-dark-coral-pressed: "#FF8B84"
  contrast-dark-success: "#72E596"
  contrast-dark-line: "#636366"
  contrast-dark-line-strong: "#AEAEB2"
  contrast-dark-error: "#FF8178"
  contrast-dark-action-text: "#171719"
  contrast-light-background: "#FFFFFF"
  contrast-light-surface: "#F2F2F2"
  contrast-light-circuit-field: "#E8E8E8"
  contrast-light-text: "#000000"
  contrast-light-text-muted: "#3A3A3C"
  contrast-light-coral: "#A92722"
  contrast-light-coral-pressed: "#841E1A"
  contrast-light-success: "#1C6E35"
  contrast-light-line: "#8E8E93"
  contrast-light-line-strong: "#48484A"
  contrast-light-error: "#981B16"
  contrast-light-action-text: "#FFFFFF"
typography:
  display:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.176
    letterSpacing: "-1.1px"
  headline:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.238
    letterSpacing: "-0.35px"
  timer:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "48px"
    fontWeight: 700
    lineHeight: 1.083
    letterSpacing: "-1.5px"
    fontFeature: "tabular-nums"
  title:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.294
    letterSpacing: "normal"
  body:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
  label:
    fontFamily: "System, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.333
    letterSpacing: "normal"
rounded:
  sm: "10px"
  field: "12px"
  md: "14px"
  lg: "16px"
  round: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  huge: "48px"
components:
  button-primary-dark:
    backgroundColor: "{colors.dark-coral}"
    textColor: "{colors.dark-action-text}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
    height: "52px"
  button-primary-light:
    backgroundColor: "{colors.light-coral}"
    textColor: "{colors.light-action-text}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
    height: "52px"
  button-secondary-dark:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-text}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
    height: "52px"
  button-secondary-light:
    backgroundColor: "{colors.light-surface}"
    textColor: "{colors.light-text}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
    height: "52px"
  search-field-light:
    backgroundColor: "{colors.light-surface}"
    textColor: "{colors.light-text}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "52px"
  table-summary-dark:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-text}"
    typography: "{typography.timer}"
    rounded: "{rounded.lg}"
    padding: "20px 20px 10px"
  table-summary-light:
    backgroundColor: "{colors.light-surface}"
    textColor: "{colors.light-text}"
    typography: "{typography.timer}"
    rounded: "{rounded.lg}"
    padding: "20px 20px 10px"
  invite-panel-light:
    backgroundColor: "{colors.light-circuit-field}"
    textColor: "{colors.light-text}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "16px"
  game-row-dark:
    backgroundColor: "{colors.dark-background}"
    textColor: "{colors.dark-text}"
    typography: "{typography.title}"
    padding: "12px 0"
    height: "84px"
  game-row-light:
    backgroundColor: "{colors.light-background}"
    textColor: "{colors.light-text}"
    typography: "{typography.title}"
    padding: "12px 0"
    height: "84px"
---

# Design System: RoundTale

## Overview

**Creative North Star: “Circuit de table”**

RoundTale traite chaque partie comme un fait partagé qui circule entre les participants. Dans l’interface actuelle, cette idée ne prend plus la forme d’un diagramme radial : elle devient une surface de table compacte où format, état, chrono et joueurs suivent un ordre vertical stable. La lecture doit être immédiate, même avec le téléphone tenu d’une main pendant que les autres joueurs attendent.

Le monde visuel est celui d’un outil natif calme et fiable : surfaces neutres, police système, icônes de plateforme, alignements stricts et séparateurs fins. Le corail est le seul accent d’action et d’état actif ; le vert reste strictement sémantique. Les invitations, erreurs et confirmations sont explicites et conservent leur place lorsque le texte s’agrandit.

Le produit demeure une création originale et non officielle. Il n’emploie aucun logo Wizards, symbole de mana, cadre de carte ni chrome copié comme habillage. Les miniatures de cartes reçues de Scryfall sont du contenu factuel attaché à une sélection de commandant, jamais un décor, un arrière-plan ou une preuve d’affiliation. RoundTale est le nom public retenu ; toute diffusion publique reste conditionnée à la validation finale des stores et de la marque.

**Key Characteristics:**

- Une surface de partie compacte avec chrono centré et joueurs en rangées stables.
- Des commandants Scryfall traités comme des références nommées, avec miniature compacte lorsqu’elle aide à les identifier.
- Une palette neutre en clair, sombre et contraste élevé, avec un accent corail unique.
- Une hiérarchie entièrement composée avec la police système et des chiffres tabulaires.
- Des listes natives continues pour l’historique, les amis, les notifications et les statistiques.
- Une profondeur tonale sans ombre, texture, image générée ni art décoratif.
- Des états multijoueurs explicites : en attente, accepté, refusé, organisateur et invité.

**The Shared Instrument Rule.** Une surface de partie expose toujours les mêmes faits dans le même ordre : format et état, temps partagé, puis participants. Aucun élément décoratif ne concurrence cette lecture.

## Colors

La palette sépare nettement les surfaces neutres, le corail actif et le vert de confirmation. Les valeurs normatives des quatre apparences sont dans le frontmatter et proviennent de `src/theme/tokens.ts`.

### Primary

- **Corail d’état** (`*-coral`) : action principale, onglet actif, badge non lu et état d’une partie en direct. La variante `*-coral-pressed` est réservée à l’état pressé.

### Secondary

- **Vert confirmé** (`*-success`) : participant confirmé, gagnant, retour positif et résultat validé. Il ne devient jamais un second accent d’action.

### Neutral

- **Fond système** (`*-background`) : plan continu de l’écran et de la barre d’onglets.
- **Surface franche** (`*-surface`) : résumé de partie, champs, contrôles secondaires et avatars.
- **Champ tonal** (`*-circuit-field`) : état, date, sélection et invitation. La clé interne historique `atlas` désigne cette couleur plate ; elle n’autorise aucune texture cartographique.
- **Texte / texte atténué** (`*-text`, `*-text-muted`) : contenu principal, métadonnées et états inactifs.
- **Ligne / ligne forte** (`*-line`, `*-line-strong`) : séparateurs et contours fonctionnels.
- **Erreur** (`*-error`) : validation et actions destructives uniquement.

### Contrast élevé

`src/theme/useTheme.ts` suit le contraste de texte du système et résout une palette claire ou sombre dédiée. Les composants consomment les rôles du thème ; ils ne corrigent pas localement le contraste avec des valeurs brutes.

**The One Coral Rule.** Le corail indique l’action ou l’état actif. Il ne colore ni surface décorative, ni illustration, ni résultat positif.

**The Semantic Role Rule.** Un écran consomme `background`, `surface`, `atlas`, `text`, `textMuted`, `coral`, `success`, `line`, `lineStrong` ou `error`, puis laisse le thème résoudre l’apparence.

## Typography

**Display Font:** police système — San Francisco sur iOS, Roboto sur Android.

**Body Font:** police système — San Francisco sur iOS, Roboto sur Android.

**Timer Font:** police système avec chiffres tabulaires.

**Character:** Une seule voix typographique garde l’interface familière et rapide. Le poids, l’échelle et l’alignement différencient les rôles ; aucune police éditoriale, condensée ou monospace de marque n’est chargée.

### Hierarchy

- **Display** (700, 34/40) : titre principal d’un écran de premier niveau.
- **Headline** (700, 21/26) : en-tête de section.
- **Timer** (700, 48/52) : durée partagée centrée, avec chiffres tabulaires et approche serrée.
- **Title** (600–700, 17/22) : action principale, format de partie et nom prioritaire.
- **Body** (400, 15/21) : explication et contenu secondaire.
- **Label** (600–800, 10–13) : état, date, participant et métadonnée.

La mise à l’échelle native reste active avec des plafonds par contexte. À partir d’un facteur de police de 1,25–1,35 selon la surface, les lignes horizontales deviennent verticales et les rangées gagnent de la hauteur. Les valeurs essentielles ne sont jamais rasterisées.

**The One Native Voice Rule.** Toute l’interface utilise la police système. Les chiffres tabulaires servent aux durées, dates et métriques qui doivent rester stables.

## Layout

Le produit est phone-first. `Screen` applique la zone sûre supérieure, un défilement natif, 20 unités de marge horizontale, 32 unités de respiration basse et 64 unités de réserve sous le contenu défilant. Le rythme partagé suit 4 / 8 / 12 / 16 / 24 / 32 / 48.

La surface de partie occupe toute la largeur disponible. Son en-tête aligne le format et une pilule d’état de 32 ; le chrono utilise une zone centrée de 24 unités verticales ; un séparateur ouvre ensuite des rangées de joueurs de 58 minimum. À grande taille de texte, l’en-tête se replie en colonne et les rangées passent à 72 minimum.

Sur iPad, la disposition suit la largeur utile de la fenêtre. En paysage, l’historique affiche le détail à côté de la liste dès 960 points disponibles pour le contenu. La barre latérale apparaît à partir de 1 180 points si la hauteur atteint 500 points et le facteur de texte reste inférieur à 1,35. Les commandes de fenêtre conservent leur marge haute. La table de jeu garde toute la largeur et chaque fiche peut pivoter indépendamment.

La bannière publicitaire se place sous la navigation principale avec 12 points de séparation. Elle quitte l’écran pendant les changements de largeur, sur les petites fenêtres et pendant la partie. Les erreurs de synchronisation disposent d’une zone distincte au-dessus de la navigation.

Les informations denses utilisent des rangées et des séparateurs fins, jamais une grille de cartes. Les rangées d’historique mesurent au moins 84, ou 104 avec grand texte. Les invitations empilent leurs deux actions sous 430 de largeur ou avec grand texte afin d’éviter toute césure dans les libellés.

Les onglets regroupent quatre destinations stables : Accueil, Parties, Amis et Profil. « Nouvelle partie » reste dans le contenu et ne devient jamais un cinquième onglet.

La bannière hors connexion précède la pile de navigation dans le flux vertical : elle réserve sa propre hauteur, absorbe la zone sûre haute et ne recouvre aucun écran. Son fond reprend `text`, son contenu `background`, puis la `StatusBar` inverse son style pendant cet état afin de rester contrastée sur ce fond.

**The Shared Facts First Rule.** Sur une partie active, l’état et le temps précèdent toujours les actions. Les participants viennent immédiatement après dans un ordre stable.

## Elevation & Depth

Le système est plat. Aucune ombre ni élévation n’est utilisée dans les composants livrés. La profondeur provient uniquement de l’alternance `background` / `surface` / `circuit-field`, des séparateurs hairline et d’un contour unique lorsqu’un état doit être borné.

Il n’existe actuellement aucune animation décorative. Le chrono se met à jour comme une valeur fonctionnelle ; les transitions d’état reposent sur le retour natif du bouton et sur le changement de couleur ou de contenu.

**The Flat Trust Rule.** Une limite fonctionnelle se montre par un ton, un filet ou une forme native, jamais par une ombre portée, un verre décoratif ou une carte flottante.

## Shapes

Les contrôles bornés utilisent 10 pour les petits conteneurs, 12 pour les champs compacts, 14 pour les actions et recherches, et 16 pour les grands panneaux. Le rayon maximal crée les pilules ; les avatars, marqueurs de confirmation et badges sont de vrais cercles.

Les rangées denses restent ouvertes et continues. Les surfaces arrondies sont réservées aux ensembles qui possèdent une frontière claire : résumé de partie, invitation, durée de profil, champ ou bouton.

**The Bounded Curve Rule.** Les rayons clarifient la frontière d’un contrôle ou d’un état. Une rangée continue conserve ses séparateurs et ne devient pas une carte arrondie isolée.

## Components

### Buttons

- **Shape:** contrôle tactile de hauteur minimale 52, rayon 14, bord de 1, padding horizontal 18 et vertical 12.
- **Primary:** fond corail, texte `actionText`, icône native optionnelle de 22 et libellé système 17/700.
- **Alignment:** le contenu reçoit 30 de padding symétrique ; l’icône ou l’indicateur occupe un logement de 24 positionné hors flux à gauche. Le libellé reste donc centré sur toute la largeur, avec ou sans icône.
- **Compact:** deux boutons côte à côte (Pause/Reprendre et Terminer, Refuser/Accepter) passent l’icône en ligne avant le libellé, avec un écart de 8 et un padding horizontal de 12 ; le libellé tient sur une ligne et peut réduire jusqu’à 75 % plutôt que de se couper au milieu d’un mot.
- **Pressed / Disabled / Loading:** l’état pressé descend à 0,82 d’opacité ; l’état désactivé emploie `surface`, `textMuted` et `line` ; le chargement remplace l’icône par l’indicateur natif.
- **Secondary / Danger:** le secondaire utilise `surface`, `text` et `line`; le danger remplace le corail par `error` sans introduire une nouvelle forme.

### Chips

- **Format:** pilule de 48 minimum, bord de 1 et padding horizontal 14 ; le choix actif utilise le champ tonal `atlas`, un contour de forte emphase `teal` et le texte principal.
- **Participant:** pilule compacte avec padding 12 × 8, utilisée seulement pour résumer une sélection.
- **State:** les puces expriment sélection ou statut ; elles ne servent pas de décoration.

### Rows / Containers

- **Game row:** rangée continue d’au moins 84, padding vertical 12, séparateur supérieur hairline, repère de date 52 × 52 avec rayon 12, format 17/700, durée tabulaire 13 et chevron de plateforme. Une partie active annonce « En cours » ou « En pause », jamais « Sans résultat ».
- **Person row:** hauteur minimale 72, avatar 42, nom 16/700, pseudonyme 13 et actions tactiles de 48.
- **Notification row:** hauteur minimale 96, padding vertical 16 et icône tonale 42 × 42.
- **Result hero:** surface tonale centrée d’au moins 190, uniquement bordée en haut et en bas.

### Inputs / Fields

- **Style:** hauteur minimale 52, fond `surface`, bord `line`, rayon 12 ou 14 et texte système 16.
- **Search:** icône 21 à gauche, saisie extensible et action 48 à droite.
- **Error / Feedback:** message de 13 immédiatement sous le champ, avec région live lorsque l’action est asynchrone.

### Date, Time & Duration

- **Native controls:** la date et l’heure utilisent le sélecteur compact iOS et le dialogue natif Android. Le libellé textuel reste visible en permanence et sert aussi de nom accessible.
- **Responsive rows:** sous 360 de largeur ou à partir d’un facteur de police de 1,35, libellé et valeur s’empilent dans une rangée d’au moins 76 ; la valeur reste alignée à droite sans sortir du conteneur.
- **Duration:** les heures et minutes conservent chacune un libellé visible, une valeur tabulaire et une validation commune de 1 minute à 24 heures.

### History Filters

- **Entry point:** un seul bouton de 52 ouvre une page modale native et affiche le nombre de filtres actifs. L’historique reste une liste, pas une grille de contrôles persistants.
- **Choices:** format, joueur, commandant, victoire personnelle et période utilisent des groupes radio en pilules de 44 minimum, capables de revenir sur plusieurs lignes.
- **Modal actions:** Annuler, titre et Effacer restent bornés dans l’en-tête ; le CTA bas annonce le nombre de résultats avant d’appliquer le brouillon.

### Correction History

- **Placement:** l’historique suit les faits et la notation de la partie terminée. Chaque entrée montre date/heure, numéro de révision et champs corrigés, sans exposer les anciennes valeurs privées.
- **Semantics:** le changement initial de résultat ne crée pas artificiellement une correction. Toute modification ultérieure incrémente la révision et les participants enregistrés reçoivent une notification.
- **Accessibility:** le titre, l’explication et chaque révision restent textuels ; la version et la date n’utilisent jamais la couleur comme seule distinction.

### Commander Search & Selection

- **Scope:** la section apparaît seulement pour Commander et Brawl. Brawl accepte une sélection. Commander commence toujours à `0/1` ; après le premier choix, l’action explicite « Ajouter un second commandant » révèle exceptionnellement un second emplacement pour Partner ou Background et fait passer le compteur à `1/2`. Le champ disparaît lorsque la limite visible est atteinte.
- **Search:** la saisie démarre à deux caractères avec un debounce de 450 ms. Le chargement place un indicateur natif à droite du champ sans déplacer le texte.
- **Results:** jusqu’à cinq résultats non déjà sélectionnés sont présentés en rangées continues de 56 minimum, avec miniature de 36, nom sur deux lignes et action d’ajout de 22. Une sélection devient une rangée tonale de 56 avec miniature de 32 et action de retrait.
- **States:** l’échec colore le contour et affiche un message avec action « Réessayer » ; l’absence de résultat et l’utilisation d’un cache Scryfall périmé sont deux messages distincts en région live. Un cache frais peut répondre sans avertissement.
- **Persistence:** la sélection conserve l’identifiant Scryfall, le nom imprimé et une URL d’image HTTPS optionnelle. Un changement de format normalise immédiatement la liste à la nouvelle limite.

### Commander Thumbnail

- **Role:** `CommanderThumbnail` est un contenu de référence associé au nom d’une carte ; il ne sert jamais de texture, de fond, de hero ou d’ornement autonome.
- **Shape:** portrait au ratio 1,395, rayon 5 et tailles contextuelles de 24, 32, 36 ou 44. Si l’URL manque ou échoue, un rectangle `atlas` bordé par `line` montre l’initiale du nom.
- **Placement:** la partie active garde la composition la plus compacte et affiche les noms sous le statut du joueur ; le détail associe miniature de 24 et nom dans chaque rangée de participant ; la création utilise 32 pour la sélection et 36 pour les résultats ; les statistiques utilisent 44 pour le commandant favori.
- **Accessibility:** l’image elle-même est cachée aux lecteurs d’écran ; le nom reste la source textuelle et entre dans le libellé accessible du participant ou de la statistique.

### Navigation

- **Top level:** Accueil, Parties, Amis et Profil sont quatre destinations Expo Router Tabs. Le texte atténué marque le repos et le corail l’onglet actif.
- **Iconography:** symboles SF sur iOS et noms Material correspondants sur Android via `expo-symbols`; aucun pictogramme raster ou glyphe fantasy.
- **Hierarchy:** les piles, gestes de retour et zones sûres restent ceux de la plateforme.
- **Escape guarantee:** chaque route secondaire affiche une sortie dans la barre native. Elle remonte la pile lorsqu’elle existe ; après un lien direct ou un remplacement, elle rejoint un parent stable — Parties pour une partie, Profil pour les réglages, Accueil pour les notifications et Connexion pour l’identité. Les feuilles conservent Annuler ou Fermer et le geste système. Un écran introuvable propose aussi une action vers l’accueil.

### Table Summary

- **Surface:** panneau `surface` pleine largeur, rayon 16, padding horizontal 20, haut 20 et bas 10.
- **Header:** format 18/700 à gauche et pilule d’état de 32 à droite ; à grande taille de texte, les deux éléments s’empilent.
- **Readout:** libellé centré 13/600 puis chrono 48/52 tabulaire, padding vertical 24.
- **Participants:** en-tête de 48 puis rangées de 58, avatar 36, nom 16/600, état 12/500, noms des commandants 12/16 lorsqu’ils existent et point de confirmation de 10.
- **Accessibility:** le panneau annonce format, état, durée et noms. Chaque joueur possède un libellé de participation explicite qui ne dépend pas de la couleur.

### Live Game Tracker

- **Summary:** une surface `surface` compacte garde format, état, chrono, annulation et réinitialisation avant les compteurs. Elle ne répète pas la liste descriptive des participants pendant une partie active.
- **Player grid:** deux colonnes sur téléphone standard et une colonne avec grande taille de texte ou largeur étroite. Chaque panneau expose le nom, la vie en 52/58 tabulaire, deux cibles −/+ de 56, puis un accès aux compteurs secondaires. Les panneaux sont des contrôles bornés, sans ombre ni arrière-plan de carte.
- **Fast input:** un appui modifie la vie de 1, un maintien de 10, et le total ouvre une saisie directe. Chaque action crée une entrée d’annulation atomique ; les dégâts de commandant modifient simultanément la vie et leur propre cumul.
- **Counter sheet:** une feuille `pageSheet` iOS ou un bottom sheet Android regroupe par joueur la vie, le poison, l’énergie, l’expérience, la taxe par commandant, les dégâts reçus par source, puis Monarque, Initiative, Bénédiction de la cité et jour/nuit. Les cibles tactiles livrées gardent 48 sur les deux plateformes. Une Bénédiction accordée reste acquise ; seuls l’annulation atomique ou la réinitialisation peuvent revenir dessus.
- **Rules feedback:** les seuils normaux de défaite colorent la valeur ou le contour avec `error` et affichent un avertissement non chromatique. Ils n’achèvent jamais automatiquement la partie, afin de préserver les effets de carte, variantes et règles maison.
- **Operating state:** l’écran reste éveillé tant que la surface active est montée. Seul l’organisateur modifie les compteurs ; les autres participants voient un état synchronisé en lecture seule.

### Invitation Panel

- **Surface:** fond `atlas`, contour unique `teal`, rayon 16 et padding 16.
- **Copy:** titre 20/800, explication 14/20 et erreur 13/600.
- **Actions:** refus secondaire et acceptation primaire. Elles s’empilent sous 430 de largeur ou avec grand texte pour garantir des libellés non tronqués.
- **State:** les deux actions sont bloquées pendant l’envoi ; l’indicateur remplace l’icône de l’action principale et toute erreur reste dans le panneau.

### Private Rating

- **Eligibility:** la notation n’apparaît qu’après une partie terminée pour le participant de compte organisateur ou accepté. Les invités, invitations en attente et participants détachés n’y accèdent pas.
- **Control:** cinq cibles radio de 52 affichent des étoiles de 32. La première note de 1 à 5 devient immuable dans l’interface ; pendant l’envoi, toutes les cibles sont désactivées, puis un succès poli ou une erreur explicite reste sous le contrôle.
- **Privacy:** une note individuelle n’est jamais affichée à un autre participant. Les documents de notes et la somme d’agrégat sont privés et inaccessibles au client ; seule la fonction transactionnelle autoritative les écrit.
- **Aggregate:** les membres voient toujours le nombre de notes. La moyenne arrondie au dixième reste `null` et annoncée comme masquée sous deux notes, puis devient visible à partir de deux. L’interface distante prend le compteur et la moyenne renvoyés par le serveur, sans reconstruire les notes des autres joueurs.

### Offline Banner

- **Surface:** bandeau global en flux, fond `text`, contenu `background`, hauteur minimale 52, padding horizontal 16 et zone sûre haute plus 8. Il centre une icône hors connexion de 18 et un libellé de 13/700.
- **Behavior:** il apparaît seulement lorsque `NetInfo` signale `isConnected === false`, ne capture aucun toucher et annonce l’état comme alerte assertive.
- **System chrome:** en mode hors connexion, la `StatusBar` choisit des glyphes sombres dans le thème sombre et clairs dans le thème clair, soit le contraste requis par le fond inversé du bandeau. En ligne, elle revient au contraste du fond normal de l’application.

## Do's and Don'ts

### Do:

- **Do** consommer les rôles de `src/theme/tokens.ts` afin que clair, sombre et contraste élevé changent ensemble.
- **Do** garder format, état, temps et participants dans le même ordre sur chaque résumé de partie.
- **Do** conserver la police système, les chiffres tabulaires pour les mesures et les icônes de plateforme.
- **Do** empiler les groupes d’actions lorsque la largeur ou la taille de texte ne permet plus des libellés propres.
- **Do** honorer lecteurs d’écran, zones sûres, réduction des animations et cibles de 44 pt iOS / 48 dp Android.
- **Do** garder l’historique, les personnes, les réglages et les notifications en rangées natives continues.
- **Do** garder les miniatures Scryfall petites, accompagnées du nom imprimé et strictement liées à une sélection de commandant.
- **Do** afficher séparément chargement, erreur avec reprise, absence de résultat et cache hors ligne dans la recherche de commandant.
- **Do** réserver les notes individuelles et la somme au stockage privé autoritatif, puis masquer la moyenne tant que deux notes ne sont pas réunies.
- **Do** laisser la bannière hors connexion prendre sa place dans le flux et synchroniser le contraste de la barre d’état avec son fond inversé.

### Don't:

- **Don't** réintroduire l’ancien diagramme radial, une texture topographique, des coordonnées, une rose des vents ou des assets d’ambiance dans la surface de partie actuelle.
- **Don't** charger une police de marque ; la voix livrée est entièrement système.
- **Don't** utiliser le corail comme décoration, le vert comme CTA concurrent ou l’alias interne `teal` comme accent coloré.
- **Don't** ajouter ombres, verre décoratif, double bordure, grille bento ou pile de cartes autour des listes natives.
- **Don't** laisser un libellé de bouton se couper, une date sortir de sa rangée ou une action perdre son centrage optique.
- **Don't** utiliser de logo Wizards, symbole de mana, cadre de carte, interface copiée, art fantasy ou claim d’affiliation ; une miniature Scryfall factuelle ne devient jamais un habillage décoratif.
- **Don't** exposer une note individuelle, une somme de notes ou une moyenne calculée avec moins de deux réponses.
- **Don't** transformer une action en cinquième onglet, remplacer le retour système ou placer un contrôle sous une zone sûre.
