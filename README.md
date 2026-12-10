# Kairos

Application personnelle multi-appareils de suivi du temps (**Lenovo Legion Windows 11**, **Samsung Galaxy S21+**, **Samsung Galaxy Tab S7+**), conçue pour la prépa, **100 % gratuite** et **chiffrée de bout en bout (E2EE AES-256-GCM)**.

---

## Architecture du Monorepo

```text
kairos/
├── packages/
│   └── shared/        # Types, crypto E2EE (AES-256-GCM v1), temps dédupliqué, rapports MD/CSV
├── apps/
│   ├── api/           # Serveur de synchro Vercel (région fra1) + Neon Postgres (eu-central-1)
│   ├── ui/            # Interface unifiée React embarquée dans PC (Tauri) + Android (APK)
│   ├── desktop/       # App Windows 11 native Tauri v2 (Rust Win32 + SQLite + Tray + Auto-Update)
│   └── android/       # App Android Kotlin (UsageStatsManager + WorkManager 15m + UI + Auto-Update)
└── .github/workflows/ # Compilation auto de l'installeur Windows .exe et de l'APK Android
```

---

## Confidentialité (Zero-Knowledge E2EE)

- Les noms d'applications, titres de fenêtres PC, catégories, règles et objectifs sont chiffrés en **AES-256-GCM** (`0x01 || IV[12] || Ciphertext || Tag[16]`) directement sur tes appareils avant d'être envoyés.
- La clé maître ne quitte jamais tes appareils (transmise entre ton Legion, ton S21+ et ta Tab S7+ par **QR code local**).
- **Vercel (`fra1`)** et **Neon Postgres (`eu-central-1`)** restent en Europe et ne stockent que des horodatages et des blocs chiffrés opaques.

---

## Déploiement & Installation (4 étapes)

### 1. Créer le dépôt GitHub et pousser le code
> **Astuce Auto-Updater** : aucune donnée personnelle ni mot de passe ne se trouve dans le code (`.env.local` est ignoré par Git). Mettre le dépôt en **Public** permet aux mises à jour en 1 clic sur PC et Android de télécharger directement les Releases GitHub sans token, et t'offre des minutes GitHub Actions illimitées.

```powershell
git init
git add .
git commit -m "feat: initial Kairos full stack (API, UI, Windows Tauri, Android APK)"
git branch -M main
git remote add origin https://github.com/<TON_USER>/<TON_REPO>.git
git push -u origin main
```

### 2. Déployer le serveur API sur Vercel (gratuit)
1. Va sur [vercel.com/new](https://vercel.com/new) → importe ton dépôt GitHub privé.
2. Choisis **Root Directory : `apps/api`**.
3. Ajoute les 2 variables d'environnement (copiées depuis ton fichier local `apps/api/.env.local`) :
   - `DATABASE_URL` (ton URL Neon Francfort)
   - `KAIROS_SETUP_SECRET` (ton secret d'initialisation)
4. Clique sur **Deploy** : tu obtiens ton URL personnelle (ex. `https://kairos-xxx.vercel.app`).

### 3. Générer ton installeur `.exe` Windows et ton `.apk` Android (1 clic sur GitHub)
1. Pousse un premier tag de version :
   ```powershell
   git tag v0.1.0
   git push origin v0.1.0
   ```
   *(Ou lance manuellement **Actions → Kairos Release → Run workflow** sur GitHub.)*
2. En quelques minutes, GitHub Actions publie dans **Releases → `v0.1.0`** :
   - **`Kairos_0.1.0_x64-setup.exe`** → installe-le sur ton Lenovo Legion !
   - **`kairos-android.apk`** → télécharge et installe-le sur ton **S21+** et ta **Tab S7+** !

*(Pour activer la signature cryptographique de l'auto-updater Windows, génère une paire de clés avec `pnpm --filter @kairos/desktop tauri signer generate` et ajoute `TAURI_SIGNING_PRIVATE_KEY` + `TAURI_SIGNING_PUBLIC_KEY` dans les Secrets GitHub du dépôt. Pour l'auto-updater Android, il fonctionne automatiquement dès la v0.1.0 !)*

### 4. Appairer tes 3 appareils
1. Lance **Kairos** sur ton **Lenovo Legion** → onglet **Créer le coffre** → entre ton URL Vercel, ton `KAIROS_SETUP_SECRET` et ton mot de passe → **sauvegarde ta clé E2EE**.
2. Va dans **Appareils & MàJ → Ajouter un appareil** → crée **Galaxy S21+** puis **Galaxy Tab S7+** : un **QR Code / lien `kairos://pair`** s'affiche.
3. Ouvre **Kairos** sur ton S21+ et ta Tab S7+ → **Appairer**, active les 2 réglages Samsung One UI proposés (*Accès aux données d'utilisation* + *Batterie : Non restreinte*). C'est terminé !

---

## Commandes de développement local

```powershell
pnpm test          # Tests unitaires (E2EE, déduplication multi-appareils, API)
pnpm typecheck     # Vérification TypeScript complète
pnpm dev:api       # Lance l'API locale sur http://localhost:3001
pnpm --filter @kairos/ui dev   # Lance l'interface Kairos sur http://localhost:1420
pnpm build         # Build de production (Shared + API + UI)
pnpm db:push       # Pousse le schéma Drizzle sur Neon Postgres
```
