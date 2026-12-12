# Kairos

Application multi-appareils de suivi du temps (**Windows 11** et **Android**), auto-hébergeable et **chiffrée de bout en bout (AES-256-GCM)**.

Kairos collecte localement le temps passé par application sur PC, smartphone et tablette, déduplique automatiquement les usages simultanés entre appareils et consolide les statistiques dans une interface unifiée.

---

## Fonctionnalités

- **Multi-appareils unifié** : suivi natif sur Windows 11 (fenêtre active, titres et détection d'inactivité) et sur Android (`UsageStatsManager`), avec déduplication des sessions simultanées.
- **Chiffrement Zero-Knowledge (E2EE)** : les noms d'applications, titres de fenêtres, règles, objectifs et catégories sont chiffrés en **AES-256-GCM** directement sur l'appareil avant synchronisation. Le serveur ne reçoit que des horodatages et des données chiffrées opaques.
- **Tableau de bord & chronologie** : répartition par catégorie et par appareil, frise chronologique détaillée, comparaison avec la veille et minuteur de session de travail (Focus).
- **Calendrier & historique** : vue mensuelle du respect des objectifs et des règles horaires.
- **Objectifs & règles horaires** : objectifs configurables par appareil (PC, téléphone, tablette) et alertes d'usage trop tôt / trop tard.
- **Exports** : génération de rapports en **PDF**, **Markdown** et **CSV** avec sélection des sections et graphiques.
- **Appairage rapide** : connexion des appareils par QR code (`kairos://pair`) et mises à jour intégrées.

---

## Architecture

```text
Kairos/
├── packages/
│   └── shared/          # Types, chiffrement AES-256-GCM, déduplication et rapports
├── apps/
│   ├── api/             # API Next.js (Vercel) + PostgreSQL (Drizzle ORM)
│   ├── ui/              # Interface React + Tailwind embarquée sur PC et Android
│   ├── desktop/         # Client natif Windows 11 (Tauri v2 / Rust / SQLite)
│   ├── installer/       # Installeur Windows personnalisé (Tauri v2 / Rust)
│   └── android/         # Client natif Android (Kotlin / WorkManager / APK & AAB)
└── .github/workflows/   # CI et compilation automatique des releases (.exe, .apk, .aab)
```

---

## Auto-hébergement rapide

### 1. Base de données & API

Déployez `apps/api` sur Vercel (ou tout hébergeur Node.js compatible Next.js) avec une base PostgreSQL et deux variables d'environnement :

- `DATABASE_URL` : chaîne de connexion PostgreSQL
- `KAIROS_SETUP_SECRET` : secret utilisé une seule fois lors de l'initialisation du coffre

Poussez ensuite le schéma de base de données :

```bash
pnpm install
pnpm db:push
```

### 2. Compilation des applications

Créez un tag `vX.Y.Z` ou lancez le workflow **Kairos Release** depuis GitHub Actions pour générer automatiquement :

- `Kairos_X.Y.Z_x64-setup.exe` (installeur Windows 11)
- `kairos-android.apk` (installation directe Android)
- `kairos-playstore.aab` (Android App Bundle)

Secrets optionnels dans GitHub Actions pour la signature des builds :
- **Android** : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
- **Windows** : `WINDOWS_CERT_BASE64`, `WINDOWS_CERT_PASSWORD`

---

## Développement local

```bash
pnpm test                         # Tests unitaires (shared + api)
pnpm typecheck                    # Vérification TypeScript
pnpm build                        # Build de production (shared + api + ui)
pnpm dev:api                      # API locale sur http://localhost:3001
pnpm --filter @kairos/ui dev      # Interface locale sur http://localhost:1420
```

---

[lmrtg.eu.org](https://lmrtg.eu.org) · Crédit © Louis MRTG
