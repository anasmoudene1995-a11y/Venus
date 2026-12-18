# VENUS

Application desktop Windows dédiée à l'exploitation des bilans biologiques et au suivi clinique des patients pour **Dr MOUDENE Anas** (*Anesthésiste-Réanimateur*).

---

## Maquettes validées (étape par étape)

### Étape 1 — Identité visuelle & Interface d'accueil ([`maquettes/etape1-accueil.html`](maquettes/etape1-accueil.html))
- **Barre latérale gauche** en vert olive (`#3C5C37`) : logo VENUS beige centré (`#F4EFE6`), barre de recherche, 6 services hospitaliers dépliables, et pied de barre latérale (`Dr MOUDENE Anas / Anesthésiste-Réanimateur`).
- **6 services configurés** :
  - **Urgences** (`4 Salles` : Salle 1 à Salle 4)
  - **Réanimation** (`5 Box` : Box 1 à Box 5)
  - **Étage 1** (`Chambres 11 à 18`)
  - **Étage 2** (`Chambres 21 à 28`)
  - **USI** (`Unité de soins intensifs`)
  - **Maternité**
- **Espace principal beige/ivoire** (`#F5F0E6` / `#FCF9F3`) : en-tête `Bonjour Dr ANAS`, boutons `+ Nouveau malade` et `Synchro WhatsApp` à gauche, bouton `Alertes biologiques` seul à l'extrême droite, et **Journal clinique** en corps principal.

### Étape 2 — Synchronisation avec WhatsApp personnel ([`maquettes/etape2-whatsapp.html`](maquettes/etape2-whatsapp.html))
- Connexion locale sur PC Windows au compte WhatsApp personnel via appareil lié :
  1. Affichage du **QR code** dès l'ouverture de **Synchro WhatsApp**.
  2. Une fois connecté, sélection des **discussions/groupes fournisseurs de bilans biologiques**.
  3. **File à valider** : correspondance automatique avec les malades existants ou création rapide inline (`+ Nouveau malade`).

### Étape 3 — Fiche Malade ([`maquettes/etape3-fiche-malade.html`](maquettes/etape3-fiche-malade.html))
- **Bandeau malade** : localisation, identité, **diagnostic seul**, sélecteur de statut clinique (`Critique` / `Vigilance` / `Stable`) et actions (`+ Nouveau bilan`, `+ Mise à jour d’état`, `Transférer`).
- **3 onglets** dans l'ordre :
  1. **Journal clinique** : éditeur de texte enrichi (police, taille, styles, couleurs, listes) avec bouton **`Joindre document`** (ECG, images cliniques, PDF) et frise chronologique libre (sans badges ni constantes automatiques).
  2. **Journal biologique** : tableau comparatif chronologique avec source (`WhatsApp` / `Manuel`), sans colonne évolution ni normes affichées, suivant l'ordre fixe : **NFS → Ionogramme → Marqueurs inflammatoires → Bilan de crase → Bilan hépatique → Marqueurs cardiaques** (puis *Gaz du sang*).
  3. **Imagerie** : filtres par modalité (`TDM / Scanner`, `Radiographie`, `Échographie / ETT`, `IRM`), liste des examens, lecteur de compte rendu (Conclusion mise en avant) et ajout via `+ Nouveau compte rendu`.

---

## Ressources visuelles (`assets/`)
- `assets/logo-venus-beige.png` : logo VENUS transparent beige (`#F4EFE6`) pour fonds vert olive.
- `assets/logo-venus-dark.png` : logo VENUS transparent sombre pour fonds clairs.

---

## Application web & commandes
- `npm run typecheck` : vérification stricte TypeScript (`tsc --noEmit`).
- `npm run build:server` : compilation du serveur Express TypeScript vers `dist/server/`.
- `npm run build:client` : bundle esbuild du client vers `public/app.js`.
- `npm run build:css` : génération CSS Tailwind vers `public/styles.css`.
- `npm run build` : build complet serveur + client + CSS.
- `npm run start` : lancement du serveur web local (`http://127.0.0.1:3000`).
- `npm test` : exécution de la suite de tests (`tsx --test tests/*.test.ts`).
