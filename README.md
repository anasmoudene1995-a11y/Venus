# VENUS

Application desktop/web dédiée à l'exploitation des bilans biologiques et au suivi clinique des patients (**Dr MOUDENE Anas** et équipe médicale, *Anesthésie-Réanimation*).

---

## Interface & Parcours validés

### Authentification & Identité visuelle
- **Écran d'ouverture** : logo VENUS dans son cadre beige + mention `Venus 0.0.1` à gauche ; carte **Accès rapide** (session mémorisée localement), connexion standard ou création de compte à droite.
- **Barre latérale gauche** en vert olive (`#3C5C37`), **pliable et dépliable**, avec logo VENUS beige centré, mention **`By Dr MOUDENE Anas`**, recherche instantanée de malade, **6 services hospitaliers** et accès aux **Archives**.
- **6 services configurés** :
  - **Urgences** (`4 Salles` : Salle 1 à Salle 4)
  - **Réanimation** (`5 Box` : Box 1 à Box 5)
  - **Étage 1** (`Chambres 11 à 18`)
  - **Étage 2** (`Chambres 21 à 28`)
  - **USI** (`Unité de soins intensifs`)
  - **Maternité**

### Accueil & Navigation
- En-tête personnalisé (`Bonjour Dr ...`) avec **3 cadrans d'action** : **Nouveau malade**, **Synchro WhatsApp**, et **Staff Médical**, ainsi qu'une rubrique dédiée **Alertes** en haut à droite.
- Bouton bien visible **`Retour à l’accueil`** sur les vues secondaires.

### Synchronisation WhatsApp personnelle
- Connexion persistante sur le poste local via appareil lié :
  1. Affichage du **QR code** à la première connexion.
  2. Sélection des **discussions/groupes fournisseurs de bilans biologiques** (discussion dédiée « VENUS » recommandée).
  3. **File à valider** : correspondance automatique avec les malades existants ou création rapide inline (`+ Créer un nouveau malade`).

### Fiche Malade (3 onglets)
1. **Journal clinique** : affichage chronologique des **avis en premier**, puis éditeur de texte enrichi en bas avec bouton **`Joindre document`** (ECG, images cliniques, PDF), sélection obligatoire de l'identité du médecin signataire et modification/suppression réservée à l'auteur de la session.
2. **Journal biologique** : tableau comparatif chronologique (`WhatsApp` / `Manuel`), sans colonne évolution ni normes affichées, suivant l'ordre fixe : **NFS → Ionogramme → Marqueurs inflammatoires → Bilan de crase → Bilan hépatique → Marqueurs cardiaques** (puis *Gaz du sang*).
3. **Imagerie** : filtres par modalité (`TDM / Scanner`, `Radiographie`, `Échographie / ETT`, `IRM`), lecteur de compte rendu (Conclusion mise en avant) et ajout via `+ Nouveau compte rendu`.

### Staff Médical (Agent IA Evidence-Based Medicine)
- Configuration individuelle par compte utilisateur (fournisseur au choix : **DeepSeek**, **Google Gemini**, **OpenAI**, **Anthropic**, **Autre modèle** + clé API chiffrée AES-256-GCM côté serveur).
- Prompt système EBM orienté **SFAR / SRLF / ESC / Surviving Sepsis Campaign**, pièce jointe images/PDF et copie en un clic dans le Journal clinique.

---

## Ressources visuelles (`assets/`)
- `assets/logo-venus-beige.png` : logo VENUS transparent beige (`#F4EFE6`) pour fonds vert olive.
- `assets/logo-venus-dark.png` : logo VENUS transparent sombre pour fonds clairs.

---

## Application web & commandes
- `npm run typecheck` : vérification stricte TypeScript (`tsc --noEmit && tsc -p tsconfig.server.json --noEmit`).
- `npm run build:server` : compilation du serveur Express TypeScript vers `dist/server/`.
- `npm run build:client` : bundle esbuild du client vers `public/app.js`.
- `npm run build:css` : génération CSS Tailwind vers `public/styles.css`.
- `npm run build` : build complet serveur + client + CSS.
- `npm run start` : lancement du serveur web local (`http://127.0.0.1:3000`).
- `npm test` : exécution de la suite de tests (`tsx --test tests/*.test.ts`).
