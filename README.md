# RESPON — Rekap Evaluasi Sistem & Pelaporan Operasional

> **Terintegrasi untuk Operasi yang Andal**

Aplikasi web **PWA** untuk operasi & pelaporan gardu induk (GI) PLN Jawa Timur (UPT / ULTG / GI): jurnal harian (manuver, beban, gangguan), laporan progress & temuan anomali, **generate laporan PDF** profesional, **flyer otomatis**, tren beban, visualisasi aliran daya, dan **pengiriman langsung ke WhatsApp** lewat gateway — mobile-first dalam satu antarmuka.

---

## Daftar Isi

- [Fitur](#fitur)
- [Stack](#stack)
- [Arsitektur](#arsitektur)
- [Role Pengguna](#role-pengguna)
- [Struktur Direktori](#struktur-direktori)
- [Deploy (Production)](#deploy-production)
- [Konfigurasi Awal](#konfigurasi-awal-setelah-login-pertama)
- [Development Lokal](#development-lokal)
- [Integrasi WhatsApp Gateway](#integrasi-whatsapp-gateway)
- [Autentikasi](#autentikasi)
- [Backup & Restore](#backup--restore-database)
- [Troubleshooting](#troubleshooting)
- [Endpoint API](#endpoint-api)

---

## Fitur

| Modul | Keterangan |
|---|---|
| **Deklarasi & Laporan Gangguan ULTG** | Generate pesan/laporan WA format baku: penghantar, indikasi, relay, fault locator, kronologi, tindakan, normalisasi. |
| **Jurnal Manuver GI** | **Pembebasan**, **Penormalan**, & **Perpanjangan Waktu** (surat ke Dispatcher UP2B; prefill dari Pembebasan; daftar progress pekerjaan dengan persentase yang bisa **digeser urutannya**). |
| **Jurnal Beban GI** | Tegangan busbar, beban penghantar/trafo, suhu trafo (OTI / WTI HV / WTI LV). Kirim WA memakai format harian + **lampiran PDF otomatis**. |
| **Jurnal Gangguan GI** | Counter PMT & LA, indikasi relay proteksi, annunciator, fault locator, kondisi cuaca. |
| **Laporan Progress Pekerjaan** | Pekerjaan harian/kritikal dengan persentase, **grid foto**, **video**, keterangan (modal teks panjang), bidang (Harpro/Hargi/Harjar/K3LKam). |
| **Temuan Anomali / Alarm** | Temuan + tindak lanjut (checklist), foto, video, keterangan. |
| **Generate Laporan** | **PDF Harian / Mingguan / Bulanan** (per-GI · rekap semua GI · detail semua GI) via Puppeteer; **Flyer Beban** & **Flyer Progress** (render deterministik HTML→PNG); video **MP4 SLD**. |
| **Trending** | Grafik tren beban GI (busbar, penghantar, trafo, suhu) sesi pagi/malam, rentang tanggal custom. |
| **Aliran Daya GI** | Visualisasi arah aliran daya dari jurnal beban terakhir per GI (node draggable). |
| **Riwayat** | Arsip semua laporan (lihat/salin/edit/hapus) + **Riwayat Kirim WA** dengan **Tarik/hapus pesan (revoke) per item**. |
| **Kirim via Gateway** | Pilih penerima (alias / grup / kontak); kirim teks + **foto + video + PDF + MP4** bulk dengan progress real-time. |
| **Data Master** | Hierarki UPT–ULTG–GI, jenis gangguan, dispatcher, relay, TTD, CC, threshold laporan, template manuver, arus nominal — **namespaced per-UPT**. |
| **Manajemen User** | CRUD user + foto profil, role, dan penugasan GI (superadmin). |
| **PWA & Responsif** | Installable (auto-update via Workbox); sidebar desktop, dashboard mobile-first + bottom tab/FAB. |

---

## Stack

| Layer | Teknologi |
|---|---|
| Frontend | React 18 + TypeScript 5 + Vite 5 |
| Styling | TailwindCSS 3 |
| Form | react-hook-form + zod |
| Grafik | recharts |
| Icons / Date | lucide-react · date-fns 3 |
| PWA | vite-plugin-pwa + Workbox 7 |
| Backend API | Express 4 (Node 20) |
| Database | MySQL 8.0 (mysql2) |
| Upload | multer |
| Render | **puppeteer-core + Chromium** (PDF & flyer) · **ffmpeg** (MP4 SLD) |
| Web server | nginx 1.25 Alpine (serve build + reverse proxy) |
| Container | Docker + Docker Compose |

---

## Arsitektur

```
Browser / PWA (React + Vite)
  │  same-origin
  ├─ GET /              → nginx → dist/ (SPA)
  ├─ /api/*             → nginx → api:8080 (Express)
  └─ /api/uploads/*     → nginx → media statis

Docker Compose (4 service)
  ├─ respon-app     nginx Alpine — port host 8081, proxy /api
  ├─ respon-api     node:20-alpine (internal 8080)
  │     • REST + Auth (token Bearer)
  │     • Puppeteer + Chromium → PDF & Flyer (PNG)
  │     • ffmpeg → MP4 SLD
  │     • Proxy /api/proxy/* ─────► WhatsApp Gateway (Baileys, repo terpisah)
  │     • /api/wa-sent (riwayat + tarik) ─► /send-message · /revoke-message
  │     • uploads → host bind-mount (lihat docker-compose.yml)
  ├─ respon-mysql   mysql:8.0 (tz +07:00), volume mysql_data
  └─ respon-adminer DB GUI — port host 8082
```

- **Backend** = satu file [api/server.mjs](api/server.mjs): REST, autentikasi, render PDF/flyer/MP4, dan **proxy** ke gateway (agar bebas CORS & API key tak bocor ke browser).
- **Skema DB dibuat otomatis** saat `api` start (`initDB()`), tanpa file `.sql`; migrasi kolom idempotent (cek `information_schema` dulu).
- **WhatsApp Gateway** adalah proyek terpisah (Baileys + Express + BullMQ/Redis). RESPON tidak pernah kirim WA langsung.

---

## Role Pengguna

| Role | Cakupan data | Modul utama |
|---|---|---|
| **superadmin** | Semua UPT/ULTG/GI | Akses penuh + Data Master + Template Manuver + Gateway + Manajemen User; lihat semua riwayat. |
| **admin_ultg** | **ULTG-nya + GI di bawahnya** (`subordinateGis`) | Deklarasi & Laporan Gangguan, Laporan Progress, Generate Laporan, Aliran Daya, Trending, Riwayat. **Riwayat Kirim WA** mencakup semua GI bawahannya. |
| **admin_gi** | **GI yang ditugaskan** (`gi`) | Jurnal Manuver/Beban/Gangguan GI, Laporan Progress, Temuan, Generate Laporan, Aliran Daya, Trending, Riwayat. **Tanpa Flyer Beban** (artefak level ULTG); Riwayat WA hanya kiriman sendiri. |

### Pembatasan akses (RBAC)

- **Server-side**: query `SELECT` difilter otomatis (admin_gi → `session.gi`; admin_ultg → `subordinateGis` dari hierarki Data Master). `INSERT/UPDATE/DELETE` divalidasi kepemilikan (`checkGiOwnership`) → `403 Forbidden` bila lokasi bukan miliknya.
- **Frontend**: sidebar, kartu dashboard, dan filter riwayat hanya menampilkan data yang relevan dengan peran.
- Satu admin_gi dapat ditugaskan ke beberapa GI (dipisah koma: `GI BABADAN,GI MASPION`).

---

## Struktur Direktori

```
.
├── src/
│   ├── App.tsx                        # Shell: sidebar, routing, gating peran, modal state
│   ├── main.tsx                       # Entry point + registrasi PWA
│   ├── components/
│   │   ├── ui/                        # Komponen dasar (Button, Input, Modal, Select, PhotoFramer, …)
│   │   ├── LoginPage.tsx              # Login + brute-force protection
│   │   ├── DeklarasiForm.tsx          # Deklarasi gangguan ULTG
│   │   ├── LaporanForm.tsx            # Laporan gangguan multi-seksi
│   │   ├── ManuverForm.tsx            # Jurnal Manuver (Pembebasan/Penormalan/Perpanjangan Waktu)
│   │   ├── JurnalGangguanPage.tsx     # Jurnal Gangguan GI
│   │   ├── LaporanBebanPage.tsx       # Jurnal Beban GI
│   │   ├── LaporanPekerjaanPage.tsx   # Laporan Progress Pekerjaan
│   │   ├── TemuanPage.tsx             # Temuan Anomali / Alarm
│   │   ├── ReportPage.tsx             # Generate Laporan (PDF + flyer)
│   │   ├── report/                    # Dokumen PDF (Daily/Rekap/Detail/Cover) + flyer progress
│   │   ├── TrendingPage.tsx           # Grafik tren beban
│   │   ├── AliranDayaPage.tsx         # Visualisasi aliran daya
│   │   ├── RiwayatPage.tsx            # Arsip catatan + Riwayat Kirim WA
│   │   ├── WaSentHistoryPage.tsx      # Riwayat kirim + tarik (revoke) per item
│   │   ├── RecipientSelector.tsx      # Pilih penerima + kirim bulk (teks/foto/video/PDF/MP4)
│   │   ├── WhatsAppPreview.tsx        # Preview format pesan WA
│   │   ├── GatewaySettingsModal.tsx   # Konfigurasi gateway + daftar penerima
│   │   ├── PhotoGridModal.tsx         # Grid foto (drag sentuh & mouse)
│   │   ├── DataMasterPage.tsx /Modal  # Data master per-UPT
│   │   ├── ManuverTemplatePage.tsx /Modal · ArusNominalModal.tsx
│   │   ├── UserManagementPage.tsx     # CRUD user (superadmin)
│   │   └── AkunPage.tsx               # Profil & akun
│   ├── hooks/                         # useAuth, useWaGateway, useSettings, useFormDraft, useLocalStorage
│   ├── lib/
│   │   ├── templates.ts               # Generator teks pesan WA semua format
│   │   ├── reports/                   # compute, narrative, recommendation, rekap, daily, pdf, format, thresholds, beban-flyer-data, form-to-record
│   │   ├── beban-flyer.ts · ai-flyer.ts · photo-grid.ts
│   │   ├── wa-gateway.ts              # Klien gateway (proxy + riwayat/tarik)
│   │   └── *-api.ts                   # Klien REST (gangguan, report, settings, users, data-master)
│   └── types/index.ts                 # Tipe domain bersama
├── api/
│   ├── server.mjs                     # Express + MySQL + Puppeteer + ffmpeg + proxy (semua endpoint)
│   ├── flyer-template.mjs             # Template HTML Flyer Progress
│   ├── beban-flyer-template.mjs       # Template HTML Flyer Rekap Beban
│   ├── assets/                        # Logo (Danantara, dll.) untuk render
│   └── Dockerfile                     # Node 20 + Chromium + ffmpeg
├── public/                            # manifest.json, icon-192/512, RESPON.png, icons/, favicon
├── nginx.conf                         # SPA + reverse proxy ke api:8080
├── Dockerfile                         # Multi-stage: build Vite → nginx
├── docker-compose.yml
└── .env.example
```

---

## Deploy (Production)

### Prasyarat
- Docker Engine ≥ 24 & Docker Compose v2
- WhatsApp Gateway berjalan & dapat diakses dari server (opsional, untuk fitur kirim WA)

### Langkah

```bash
git clone <repo-url>
cd AlertingSystem
cp .env.example .env
```

Edit `.env`:

```ini
# Login admin (di-seed saat tabel users kosong)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=password-awal-anda          # otomatis di-hash SHA-256
# ADMIN_PASSWORD_HASH=<hash>                # opsi B: isi hash langsung

# MySQL
MYSQL_ROOT_PASSWORD=root-password-rahasia
MYSQL_DATABASE=pln_db
MYSQL_USER=pln_user
MYSQL_PASSWORD=password-rahasia

# Port host
APP_PORT=8081
ADMINER_PORT=8082
MYSQL_HOST_PORT=3307
```

Generate hash (opsional): `echo -n "password-anda" | sha256sum`

Build & jalankan:

```bash
docker compose up -d --build
```

| Layanan | URL / Port | Keterangan |
|---|---|---|
| **app** (UI) | `http://<server>:8081` | nginx serve build + proxy `/api` |
| **api** | internal `:8080` | tidak diekspos |
| **mysql** | `<server>:3307` | MySQL 8.0 (tz `+07:00`) |
| **adminer** | `http://<server>:8082` | DB browser |

Rebuild satu layanan saja:

```bash
docker compose up -d --build app   # frontend
docker compose up -d --build api   # backend
```

### Update

```bash
git pull origin main
docker compose up -d --build
```

Data aman di volume `mysql_data` + folder uploads (bind-mount host).

---

## Konfigurasi Awal (setelah login pertama)

1. **WA Gateway** — sidebar → **Gateway** → tab Koneksi: isi **URL** (base URL, tanpa `/send-message`), **API Key**, **Instance** → **Test Koneksi** → **Simpan**.
2. **Penerima** — tab Penerima: tambah Alias / Kontak (`628xxxxxxxxxx`) / Grup (`628xxx-xxxxxxx@g.us`).
3. **Data Master** — atur hierarki UPT–ULTG–GI, dropdown, threshold, TTD/CC sesuai kondisi (per-UPT).
4. **Template Manuver** — buat langkah manuver + arus nominal penghantar per GI.
5. **Manajemen User** (superadmin) — tambah user: username, password, role, GI yang ditugaskan, profil.

---

## Development Lokal

```bash
npm install
docker compose up -d mysql            # atau MySQL lokal

cd api && npm install && node --watch server.mjs   # API (terminal 1)
npm run dev                                         # Frontend (terminal 2, Vite)
```

Cek tipe / build produksi: `npm run build` (tsc + vite). Cek backend: `node --check api/server.mjs`. Belum ada unit test — gunakan keduanya sebagai gate sebelum deploy.

---

## Integrasi WhatsApp Gateway

- Semua kirim WA lewat **proxy backend** (`/api/proxy/*`); tiap request membawa `{url, apiKey, from}` instance gateway.
- Satu pengiriman bisa memuat **teks, foto (grid), video, dokumen (PDF), dan MP4 SLD**; media mana yang membawa caption dipilih di UI.
- **Riwayat Kirim + Tarik** (`/api/wa-sent`): tiap kiriman tercatat dengan rincian per item → bisa **ditarik (revoke) satu-satu** dalam batas ~2 hari (WhatsApp delete-for-everyone).
- Batas upload media **10 MB** (multer + validasi frontend). Foto & video bisa langsung dari **kamera** (tombol Rekam/Kamera).

> **⚠️ Anti-ban.** Gateway memakai Baileys (client tak resmi) — kirim massal/cepat dapat memicu WhatsApp **men-logout** nomor (perlu scan QR ulang). Laju kirim direm di gateway (BullMQ limiter, default **1 pesan / 4 detik**: env `QUEUE_CONCURRENCY`, `QUEUE_RATE_MAX`, `QUEUE_RATE_DURATION_MS`) + jeda/jitter di RESPON. Jaga HP utama tetap online dan jangan pakai nomor sama di WhatsApp Web lain.

---

## Autentikasi

- Tiga role: `superadmin`, `admin_ultg`, `admin_gi`.
- **Session** di tabel `sessions`; token Bearer di setiap request API.
- **Remember me** 30 hari (`localStorage`); tanpa: 8 jam (`sessionStorage`).
- **Brute-force protection**: 5 gagal → lock 30 detik.
- Password sebagai **SHA-256** hash. Semua endpoint perlu `Authorization: Bearer <token>` kecuali `/api/auth/login`, `/api/auth/login-2fa`, & `/api/health`.
- **2FA / Two-Factor Authentication (TOTP)**: User dapat mengaktifkan 2FA secara mandiri di menu Profil/Akun dengan memindai QR Code via Google Authenticator atau Microsoft Authenticator (RFC 6238). Superadmin dapat me-reset 2FA pengguna dari Manajemen User jika perangkat hilang.

---

## Backup & Restore Database

```bash
# Backup DB
docker compose exec respon-mysql mysqldump -u pln_user -pPASSWORD pln_db > backup_$(date +%Y%m%d).sql

# Restore DB
docker compose exec -T respon-mysql mysql -u pln_user -pPASSWORD pln_db < backup_YYYYMMDD.sql
```

**Media/uploads** disimpan di **host bind-mount** (lihat `volumes` pada service `api` di [docker-compose.yml](docker-compose.yml)) — backup cukup `tar`/copy folder host tersebut. Skema DB dibuat ulang otomatis saat start.

---

## Troubleshooting

**`respon-app` tak bisa akses API** — cek health: `docker compose ps`, `docker compose logs respon-api respon-mysql`.

**Gateway tidak konek** — jangan pakai `localhost` (Docker tak menjangkau host); pakai `http://host.docker.internal:<port>` (sudah disetel via `extra_hosts`) atau IP jaringan. URL = **base URL saja** (tanpa `/send-message`). Klik **Test Koneksi**.

**WhatsApp gagal kirim / nomor "Disconnected" minta scan QR** — sesi WA gateway **logout** (umumnya karena pola kirim massal/anti-spam, HP utama offline lama, atau sesi ganda). Scan QR ulang untuk pulih; lihat log gateway `[wa:<instance>]` (`Logged out` / `Session replaced (440)`). Rem laju kirim (lihat [Anti-ban](#integrasi-whatsapp-gateway)).

**Data hilang setelah `docker compose down`** — jangan pakai `-v`: `docker compose down` aman; `down -v` MENGHAPUS volume (reset total).

**Reset password admin darurat**
```bash
HASH=$(echo -n "admin123" | sha256sum | cut -d' ' -f1)
docker compose exec respon-mysql mysql -u pln_user -pPASSWORD pln_db \
  -e "UPDATE users SET password_hash='$HASH' WHERE username='admin';"
```

**Port 8081 dipakai** — ubah `APP_PORT` di `.env`, lalu `docker compose up -d`.

---

## Endpoint API

Prefix `/api`. **A** = perlu login (`requireAnyAuth`), **S** = superadmin (`requireAdmin`), **—** = publik.

| Grup | Endpoint | Auth |
|---|---|---|
| Health | `GET /health` | — |
| Auth | `POST /auth/login` · `POST /auth/logout` | — / A |
| Upload | `POST /upload` · `DELETE /uploads/:filename` | A |
| Render | `POST /reports/pdf` · `POST /sld/mp4` · `POST /flyer/beban/render` · `POST /flyer/render` | A |
| Catatan | `GET/POST /gangguan` · `GET/PUT/DELETE /gangguan/:id` | A (+ filter GI) |
| Beban | `GET /reports/beban` · `GET /beban/latest` | A |
| Trending | `GET /trending/activity` · `GET /trending/beban` | A |
| Data Master | `GET/PUT /settings/data_master` · `POST /settings/data_master/copy` | A / S |
| Settings | `GET /settings/:key` · `PUT /settings/sld_layout` · `PUT /settings/:key` | A / A / S |
| User | `GET/POST /users` · `POST /users/import` · `PUT/DELETE /users/:id` | S |
| WA Proxy | `POST /proxy/test · /proxy/send · /proxy/send-image · /proxy/send-video · /proxy/send-document` | A |
| WA Riwayat | `POST /wa-sent` · `GET /wa-sent` · `POST /wa-sent/:id/revoke` | A |

> Tabel `gangguan` menyimpan semua jenis catatan via kolom `type`: `deklarasi`, `laporan`, `jurnal_gangguan`, `laporan_beban`, `laporan_pekerjaan`, `manuver`, `temuan`.

---

## Lisensi

Internal — PLN UPT/ULTG Jawa Timur. Logo & aset pihak ketiga tunduk pada lisensi masing-masing.
