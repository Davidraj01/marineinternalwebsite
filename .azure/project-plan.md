# Project Plan

**Status**: Approved
**Created**: 2026-12-12
**Mode**: AUGMENT

---

## 1. Project Overview

**Goal**: Build a responsive MBCT marine-life website with a species homepage and a protected bulk media library. The React frontend sends multiple image/video files and per-file metadata to a Python API; the API stores media in the existing Cloudinary account and records each asset in the existing PostgreSQL `species_media` table. Files and database credentials remain server-side.

**App Type**: SPA + API

**API Login**: Yes

**Mode**: AUGMENT

**Deployment Plan**: No deployment plan found

---

## 2. Backend - Azure Functions

| Component | Technology |
|-----------|------------|
| **Language** | Python |
| **Runtime** | CPython |
| **Framework** | Azure Functions |
| **Package Manager** | pip |
| **Test Runner** | pytest |
| **Mocking Library** | unittest.mock |
| **Test Command** | `python -m pytest` |
| **Orchestration** | docker-compose |

---

## 3. Frontend - Web App

| Component | Technology |
|-----------|------------|
| **Language** | TypeScript |
| **Framework** | React + Vite |
| **Package Manager** | npm |
| **Test Runner** | vitest |
| **Mocking Library** | vi.mock |
| **Test Command** | npm test |

---

## 4. Services Required

| Azure Service | Role in App | Environment Variable | Default Value (Local) | Classification |
|---------------|-------------|----------------------|------------------------|----------------|
| Azure Static Web Apps | Host the public homepage and protected media-library UI | `VITE_API_BASE_URL` | `/api` | Essential |
| Azure Functions | Validate uploads, call Cloudinary, and insert media metadata into PostgreSQL | `DATABASE_URL` | No default; configure locally | Essential |
| Azure Blob Storage | Azure Functions host storage (`AzureWebJobsStorage`) | `AzureWebJobsStorage` | `UseDevelopmentStorage=true` | Essential |
| PostgreSQL (existing) | Existing species and `species_media` relational data | `DATABASE_URL` | No default; configure locally | Essential |
| Cloudinary (existing external service) | Store and deliver uploaded image and video assets | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No defaults; configure server-side | Essential |

> The existing Python scripts indicate Cloudinary uploads followed by `species_media` inserts. The API will preserve that division: media bytes go to Cloudinary; URLs and metadata go to PostgreSQL. Never expose database or Cloudinary secrets in frontend code. Process each selected file independently and return its outcome; validate type/size and metadata, and clean up an uploaded Cloudinary asset if its database insert fails.

---

## 5. Prerequisites

### Run

| Tool | Service(s) | Installed | Version |
|------|------------|-----------|---------|
| Python 3.11–3.13 | backend | ❓ | Python 3.14.11 detected; compatible Functions interpreter not confirmed |
| pip | backend | ✅ | 26.3 (under workspace venv Python 3.14) |
| Azure Functions Core Tools | backend | ❓ | Not confirmed |
| Node.js | frontend | ✅ | v22.17.0 |
| npm | frontend | ✅ | 10.9.2 |

### Debug

| Tool | Service(s) | Installed | Version |
|------|------------|-----------|---------|
| Chrome | frontend | ✅ | Executable found |
| Docker | backend (Azure Storage emulator) | ❓ | Runtime not confirmed |
| Docker Compose | backend (Azure Storage emulator) | ❓ | Compose provider not confirmed |
| `ms-azuretools.vscode-azurefunctions` | backend | ❓ | Extension not confirmed |
| `ms-python.python` | backend | ❓ | Extension not confirmed |
| `ms-python.debugpy` | backend | ❓ | Extension not confirmed |

> Verify all ❓ tools before development. The detected Python 3.14 environment is not assumed compatible with Azure Functions; install/select a supported CPython version and use that interpreter for the backend virtual environment.

---

## 6. Design System & UI

**Component Library**: Fluent UI v9
**Style Direction**: Ocean editorial and conservation-led: calm light surfaces, readable marine-blue text, teal actions, real species imagery, and compact, clear upload feedback. The management screen emphasizes accessible forms, file-level progress, and explicit success/failure states.
**Typography**: Segoe UI Variable, Segoe UI, system-ui

### Color Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `primary` | `#087F8C` | Marine teal for primary actions, active navigation, and links |
| `accent`  | `#F5A623` | Warm highlight for conservation calls to action and upload attention |
| `surface` | `#F7FBFC` | Page canvas and quiet background regions |
| `text`    | `#17324D` | High-contrast headings, upload labels, and body copy |
| `muted`   | `#607789` | Captions, file details, and secondary labels |
| `border`  | `#D8E6EA` | Card, table, navigation, and input borders |

### Pages

| Page | Route | Purpose | Layout |
|------|-------|---------|--------|
| Home | `/` | Introduce MBCT and feature the marine species represented in the existing media collection | `header,nav,hero,grid,card-list,footer` |
| Media Library | `/admin/media` | Sign in to browse media and bulk-upload images/videos with species and attribution metadata | `header,nav,main,form,table,actions` |

### Sample Content

Home — featured species from existing media:
| Species | Media | Caption / habitat |
|---------|-------|-------------------|
| Indo-Pacific Bottlenose Dolphin | `dolphin.jpg` · image | Swimming near the surface |
| Bottlenose Dolphin | `dolphin_compressed.mp4` · video | Swimming near the sea surface |
| Olive Ridley Turtle | `olive_ridley.mp4` · video | Marine-life video in the local collection |
| Sea Turtle | `Sea_Turtle.jpg` · image | Local sea-turtle photograph |

Media Library — existing `species_media` record:
| Species ID | Type | Caption | Photographer | License |
|------------|------|---------|--------------|---------|
| 3 | image | Indo-Pacific bottlenose dolphin swimming near the surface | username_from_pixabay | Pixabay Content License |
| 3 | video | Bottlenose dolphin swimming near the sea surface | Unknown (Pixabay) | Pixabay Content License |

Media Library — upload form: Species ID: `3` · Media type: inferred from file · Caption: required per file · Photographer: optional · License: optional · Source URL: optional

> Bulk upload accepts multiple files, displays per-file progress, and reports successes and failures individually. Empty-library, loading, and retryable API-error states are included in the UI.

---

## 7. Project Structure

```
Mbct Platform/
├── .azure/
│   └── project-plan.md
├── services/
│   ├── mbct-api/
│   │   ├── host.json
│   │   ├── requirements.txt
│   │   ├── function_app.py
│   │   ├── src/
│   │   │   ├── config.py
│   │   │   ├── media_service.py
│   │   │   └── repositories/species_media.py
│   │   └── tests/
│   └── mbct-web/
│       ├── package.json
│       ├── vite.config.ts
│       └── src/
│           ├── api/
│           ├── components/
│           ├── pages/
│           └── data/
├── media/
│   ├── images/
│   └── videos/
├── .env.example
└── package.json
```

---

## 8. Route Definitions

| # | Method | Path | Description | Request Body | Response Body | Status Codes |
|---|--------|------|-------------|-------------|--------------|-------------|
| 1 | GET | `/` | Public MBCT homepage | — | Rendered React application | 200 |
| 2 | GET | `/api/media` | List media records for the library | Optional pagination and species filters | `{ items, nextCursor }` | 200, 400, 500 |
| 3 | POST | `/api/media/bulk` | Upload multiple image/video files; each is stored in Cloudinary and recorded in `species_media` | `multipart/form-data`: files plus per-file species ID, caption, photographer, license, source URL | `{ results: [{ fileName, status, mediaId, fileUrl, error }] }` | 200, 207, 400, 401, 413, 422, 500 |

---

## 9. Next Steps

1. Approve this revised plan to scaffold the frontend and API
2. Verify/select a supported Python interpreter and confirm PostgreSQL/Cloudinary connection settings locally; secrets remain in server-side configuration
3. Run **azure-project-integrate** to validate the existing `species_media` schema, wire real API data, and smoke-test bulk uploads
4. Run **azure-debug-plan** → **azure-debug-generate** for Azurite and VS Code debugging
5. Run the **azure-deploy** agent when ready for Azure hosting and infrastructure
