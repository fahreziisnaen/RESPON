# RESPON — Rekap Evaluasi Sistem & Pelaporan Operasional

> **Terintegrasi untuk Operasi yang Andal**

Aplikasi web PWA untuk operasional pelaporan gangguan, manuver, beban, dan pekerjaan ULTG & GI. Mendukung generate pesan WhatsApp berformat baku, pengiriman bulk via WA Gateway, manajemen riwayat laporan, dan visualisasi tren aktivitas & beban GI.

---

## Fitur

| Modul | Keterangan |
|---|---|
| **Deklarasi Gangguan ULTG** | Generate pesan WA deklarasi dengan format baku: penghantar, indikasi, relay, fault locator, per GI |
| **Laporan Gangguan ULTG** | Generate laporan lengkap multi-seksi: kronologi, indikasi, relay, tindakan, normalisasi |
| **Jurnal Manuver GI** | Generate jurnal pembebasan / penormalan berdasarkan template langkah per GI |
| **Jurnal Gangguan GI** | Catat kejadian gangguan di gardu induk: counter PMT, LA, annunciator, relay, fault locator |
| **Jurnal Beban GI** | Catat beban tegangan busbar, arus penghantar, daya trafo, dan suhu trafo (OTI / WTI HV / WTI LV) |
| **Laporan Progress Pekerjaan** | Laporan pekerjaan harian / kritikal dengan foto grid, cuaca, dan bidang (Harpro/Hargi/Harjar/K3) |
| **Riwayat Laporan** | Lihat, salin, edit, dan hapus riwayat semua jenis laporan; filter per tipe dan lokasi |
| **Kirim via Gateway** | Pilih penerima (alias / grup / kontak) dan kirim pesan + foto bulk dengan progress real-time |
| **Data Master** | Kelola daftar dropdown: jenis gangguan, lokasi GI, dispatcher, relay, TTD, CC, UPT/ULTG, dll. |
| **Template Manuver** | Buat dan kelola template langkah manuver + arus nominal per GI |
| **Trending** | Visualisasi tren aktivitas laporan dan tren beban GI (busbar, penghantar, trafo, suhu) dengan filter rentang tanggal custom |
| **Manajemen User** | Admin: tambah, edit, hapus user beserta foto profil, role, dan penugasan GI |
| **Konfigurasi Gateway** | Simpan URL, API key, instance WA Gateway; tersimpan di server (bukan di `.env`) |
| **PWA** | Dapat di-install sebagai aplikasi di HP / desktop, auto-update via Workbox |
| **Responsif** | Sidebar layout desktop, mobile-first dashboard dengan bottom tab bar dan FAB |

---

## Stack

| Layer | Teknologi |
|---|---|
| Frontend | React 18 + TypeScript 5 + Vite 5 |
| Styling | TailwindCSS 3 + Poppins / Inter font |
| Form | react-hook-form + zod |
| Icons | lucide-react |
| Date | date-fns 3 |
| PWA | vite-plugin-pwa + Workbox 7 |
| Backend API | Express.js (Node 20) |
| Database | MySQL 8.0 (mysql2) |
| File Upload | multer |
| Web server | nginx 1.25 Alpine |
| Container | Docker + Docker Compose |

---

## Arsitektur

```
Browser
  │
  ├─ GET /           → nginx → dist/ (SPA React)
  ├─ POST /api/*     → nginx → api:8080 (Express)
  ├─ GET /api/uploads/* → nginx → volume file statis
  └─ GET /health     → nginx → 200 OK

Docker Compose (4 service)
  ├─ respon-app     (nginx Alpine, port host: 8081)
  ├─ respon-api     (node:20-alpine, internal 8080)
  │    └─ volume: respon_uploads:/app/uploads
  ├─ respon-mysql   (mysql:8.0, internal)
  │    └─ volume: mysql_data:/var/lib/mysql
  └─ respon-adminer (port host: 8082) — DB admin GUI
```

Semua data disimpan di MySQL dan persisten di Docker volume `mysql_data`. File upload (avatar, foto) tersimpan di volume `respon_uploads`.

---

## Role Pengguna

| Role | Modul | Batasan |
|---|---|---|
| **superadmin** | Akses penuh: semua modul + Data Master + Template Manuver + WA Gateway + Manajemen User | Tidak ada |
| **admin_ultg** | Deklarasi Gangguan, Laporan Gangguan, Laporan Progress Pekerjaan, Riwayat (tipe ULTG), Trending | Tidak ada batasan lokasi — dapat akses semua GI |
| **admin_gi** | Jurnal Manuver, Jurnal Beban, Jurnal Gangguan, Laporan Progress Pekerjaan, Riwayat GI, Trending | **GI-scoped**: hanya dapat membuat, melihat, dan mengedit data dari GI yang ditugaskan |

### Pembatasan admin_gi (RBAC)

Admin GI hanya dapat mengakses record milik GI-nya. Pembatasan ini diterapkan di dua layer:

- **Server-side**: setiap query `SELECT` otomatis difilter berdasarkan `session.gi`; `INSERT`/`UPDATE`/`DELETE` divalidasi kepemilikan sebelum diproses — jika lokasi record bukan milik GI user, server mengembalikan `403 Forbidden`
- **Frontend**: sidebar, dashboard card, dan filter riwayat hanya menampilkan data GI yang ditugaskan

Satu user admin_gi dapat ditugaskan ke lebih dari satu GI (dipisah koma di field `gi`, contoh: `GI BABADAN,GI MASPION`).

---

## Struktur Direktori

```
.
├── src/
│   ├── App.tsx                        # Root: sidebar, routing, modal state
│   ├── main.tsx                       # Entry point + PWA registration
│   ├── components/
│   │   ├── ui/                        # Komponen UI dasar (Button, Input, Modal, Select, dll.)
│   │   ├── LoginPage.tsx              # Halaman login + brute-force protection
│   │   ├── DeklarasiForm.tsx          # Form + preview deklarasi gangguan
│   │   ├── LaporanForm.tsx            # Form + preview laporan gangguan multi-seksi
│   │   ├── ManuverForm.tsx            # Form + preview jurnal manuver
│   │   ├── JurnalGangguanPage.tsx     # Form + preview jurnal gangguan GI
│   │   ├── LaporanBebanPage.tsx       # Form + preview jurnal beban GI
│   │   ├── LaporanPekerjaanPage.tsx   # Form + preview laporan progress pekerjaan
│   │   ├── RiwayatPage.tsx            # Riwayat semua laporan + view/edit/delete
│   │   ├── AkunPage.tsx               # Profil dan pengaturan akun pengguna
│   │   ├── UserManagementPage.tsx     # CRUD user + upload avatar (admin only)
│   │   ├── DataMasterModal.tsx        # Edit data master dropdown
│   │   ├── ManuverTemplateModal.tsx   # Kelola template manuver per GI
│   │   ├── ArusNominalModal.tsx       # Edit arus nominal penghantar per GI
│   │   ├── GatewaySettingsModal.tsx   # Konfigurasi WA Gateway + daftar penerima
│   │   ├── RecipientSelector.tsx      # Pilih penerima + kirim bulk WA
│   │   ├── WhatsAppPreview.tsx        # Preview format pesan WA
│   │   └── PhotoGridModal.tsx         # Grid foto dengan drag-and-drop (sentuh & mouse)
│   ├── hooks/
│   │   ├── useAuth.ts                 # Login, session, brute-force protection
│   │   ├── useSettings.ts             # Sinkronisasi settings ke API
│   │   ├── useWaGateway.ts            # Koneksi & kirim bulk WA
│   │   └── useLocalStorage.ts         # Helper localStorage
│   ├── lib/
│   │   ├── templates.ts               # Generator teks pesan WA semua format
│   │   ├── gangguan-api.ts            # HTTP client ke /api/gangguan
│   │   ├── settings-api.ts            # HTTP client ke /api/settings
│   │   ├── users-api.ts               # HTTP client ke /api/users
│   │   ├── wa-gateway.ts              # WA Gateway client
│   │   ├── upload.ts                  # File upload (avatar, foto)
│   │   ├── photo-grid.ts              # Layout grid foto
│   │   ├── data-master.ts             # Utilitas data master
│   │   └── whatsapp.ts                # Helper format WhatsApp
│   └── types/index.ts                 # Semua TypeScript interface & type
├── api/
│   ├── server.mjs                     # Express + MySQL (semua endpoint REST)
│   ├── package.json
│   └── Dockerfile                     # Multi-stage: Node 20 builder → Node 20 Alpine
├── public/
│   ├── RESPON.png                     # Logo aplikasi
│   ├── icons/                         # Icon PNG per modul dashboard (256×256)
│   ├── favicon.svg
│   └── manifest.json
├── nginx.conf                         # SPA + reverse proxy ke api:8080
├── Dockerfile                         # Multi-stage: Node builder → nginx
├── docker-compose.yml
└── .env.example
```

---

## Deploy (Production)

### Prasyarat

- Docker Engine ≥ 24
- Docker Compose v2
- WA Gateway sudah berjalan dan dapat diakses dari server

### Langkah

**1. Clone dan buat file konfigurasi**

```bash
git clone <repo-url>
cd AlertingSystem
cp .env.example .env
```

**2. Edit `.env`**

```env
# MySQL
MYSQL_ROOT_PASSWORD=your_root_password
MYSQL_DATABASE=pln_db
MYSQL_USER=pln_user
MYSQL_PASSWORD=your_db_password

# Akun admin awal (dipakai saat tabel users masih kosong)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=password-awal-anda
# Atau gunakan hash SHA-256:
# ADMIN_PASSWORD_HASH=<hash>

# Port host (default)
APP_PORT=8081
ADMINER_PORT=8082
```

Generate hash password (opsional):

```bash
echo -n "password-anda" | sha256sum
# Salin output (tanpa spasi dan '-') ke ADMIN_PASSWORD_HASH
```

**3. Build dan jalankan**

```bash
docker compose up -d --build
```

**4. Akses aplikasi**

- Aplikasi: `http://<ip-server>:8081`
- Adminer (DB GUI): `http://<ip-server>:8082`

Login dengan akun admin awal, kemudian tambah user lain via menu **Manajemen User**.

### Update

```bash
git pull origin main
docker compose up -d --build
```

Data tetap aman di Docker volume `mysql_data` dan `respon_uploads`.

---

## Konfigurasi Awal (setelah login pertama)

### 1. WA Gateway

Klik ikon **WA Gateway** di sidebar → tab **Koneksi**:

| Field | Keterangan |
|---|---|
| URL | URL WA Gateway, contoh: `http://192.168.1.10:3000` |
| API Key | Bearer token dari WA Gateway (kosongkan jika tidak pakai) |
| Instance | Nama instance WA (kosongkan untuk default) |

Klik **Test Koneksi** untuk verifikasi, lalu **Simpan**.

### 2. Daftar Penerima

Tab **Penerima** → tambah penerima:

| Tipe | `destination` |
|---|---|
| Alias | Nama alias yang didaftarkan di gateway |
| Kontak | Nomor HP format internasional: `628123456789` |
| Grup | Group JID dari WhatsApp: `628xxx-xxxxxxx@g.us` |

### 3. Data Master

**Data Master** di sidebar → edit dropdown sesuai kondisi operasional (jenis gangguan, lokasi GI, dispatcher, TTD, CC, UPT/ULTG, dll.).

### 4. Template Manuver

Di halaman **Jurnal Manuver** → tombol **Template** → buat template langkah-langkah per GI beserta arus nominal penghantar.

### 5. Manajemen User

**Manajemen User** di sidebar (superadmin only) → tambah user dengan username, password, role, GI yang ditugaskan, dan data profil.

---

## Development Lokal

```bash
# Install dependencies frontend
npm install

# Jalankan MySQL (gunakan Docker Compose atau MySQL lokal)
docker compose up -d respon-mysql

# Jalankan API backend (terminal 1)
cd api
npm install
node server.mjs   # atau: node --watch server.mjs

# Jalankan frontend dev server (terminal 2)
npm run dev
```

Vite proxy sudah dikonfigurasi: `/api` → `localhost:8080`.

```bash
# Build production
npm run build
```

---

## Sistem Autentikasi

- **Multi-user** dengan tiga role: `superadmin`, `admin_ultg`, `admin_gi`
- **Session**: disimpan di tabel MySQL `sessions`; token Bearer dikirim di setiap request API
- **Remember me**: 30 hari (token di `localStorage`); tanpa remember me: 8 jam (`sessionStorage`)
- **Brute-force protection**: 5 percobaan gagal → lock 30 detik
- **Password**: disimpan sebagai SHA-256 hash di kolom `password_hash`
- **Semua endpoint API** memerlukan Bearer token (`Authorization: Bearer <token>`), kecuali `/api/auth/login` dan `/api/health`

---

## Backup & Restore Database

### Backup

```bash
docker compose exec respon-mysql mysqldump \
  -u pln_user -p your_db_password \
  pln_db > backup_$(date +%Y%m%d).sql
```

Backup file upload:

```bash
docker run --rm \
  -v respon_uploads:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/uploads_$(date +%Y%m%d).tar.gz -C /data .
```

### Restore

```bash
# Restore database
docker compose exec -T respon-mysql mysql \
  -u pln_user -p your_db_password \
  pln_db < backup_YYYYMMDD.sql

# Restore file upload
docker compose down
docker run --rm \
  -v respon_uploads:/data \
  -v $(pwd):/backup \
  alpine tar xzf /backup/uploads_YYYYMMDD.tar.gz -C /data
docker compose up -d
```

---

## Troubleshooting

**Container `respon-app` tidak bisa akses API**

Cek apakah container `respon-api` dan `respon-mysql` sudah healthy:
```bash
docker compose ps
docker compose logs respon-api
docker compose logs respon-mysql
```

**Gateway tidak bisa konek**

- Jangan gunakan `localhost` sebagai URL gateway — server Docker tidak dapat menjangkau `localhost` host machine
- Jika WA Gateway berjalan di host yang sama dengan Docker, gunakan `http://host.docker.internal:<port>` (sudah dikonfigurasi di `docker-compose.yml` via `extra_hosts`)
- Gunakan IP jaringan jika gateway di mesin lain: `http://192.168.x.x:<port>`
- URL harus berupa **base URL saja** — tanpa `/send-message` di akhir
- Klik **Test Koneksi** di modal WA Gateway untuk memverifikasi koneksi dari server

**Data WA Gateway / penerima hilang setelah update**

Pastikan semua request API menyertakan header `Authorization: Bearer <token>`. Sejak versi ini, seluruh endpoint termasuk `/api/settings/:key` memerlukan autentikasi. Hard-refresh browser (Ctrl+Shift+R) atau buka di tab incognito jika mengalami masalah cache.

**Data hilang setelah `docker compose down`**

Pastikan tidak menggunakan flag `--volumes`:
```bash
docker compose down      # aman, data tetap ada di volume
docker compose down -v   # HAPUS semua volume — hanya untuk reset total
```

**Reset password admin darurat**

```bash
HASH=$(echo -n "admin123" | sha256sum | cut -d' ' -f1)
docker compose exec respon-mysql mysql \
  -u pln_user -pyour_db_password pln_db \
  -e "UPDATE users SET password_hash='$HASH' WHERE username='admin';"
```

**Port 8081 sudah dipakai**

Edit `APP_PORT` di `.env`, lalu jalankan ulang:
```bash
docker compose up -d
```

---

## Endpoint API (Ringkasan)

Semua endpoint memerlukan `Authorization: Bearer <token>`, kecuali yang disebutkan.

| Grup | Endpoint | Auth |
|---|---|---|
| **Auth** | `POST /api/auth/login`, `POST /api/auth/logout` | Login: tidak perlu |
| **Health** | `GET /api/health` | Tidak perlu |
| **Upload** | `POST /api/upload`, `DELETE /api/uploads/:filename` | Required |
| **Laporan** | `GET/POST /api/gangguan`, `GET/PUT/DELETE /api/gangguan/:id` | Required + GI filter |
| **Settings** | `GET /api/settings/:key`, `PUT /api/settings/:key` | Required (PUT: superadmin) |
| **Data Master** | `GET/PUT /api/settings/data_master` | Required (PUT: superadmin) |
| **User** | `GET/POST /api/users`, `PUT/DELETE /api/users/:id` | Superadmin only |
| **Trending** | `GET /api/trending/activity`, `GET /api/trending/beban` | Required + GI filter |
| **WA Proxy** | `POST /api/proxy/test`, `/proxy/send`, `/proxy/send-image` | Required |

---

## Lisensi

Internal use — PLN UP2 Surabaya.
