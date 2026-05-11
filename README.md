# PLN Report System — ULTG Surabaya Selatan

Aplikasi web PWA untuk operasional pelaporan gangguan dan manuver ULTG SBS. Mendukung generate pesan WhatsApp, laporan terstruktur, jurnal manuver, dan pengiriman bulk via [Phillip WA Gateway](https://github.com/fahreziisnaen/Phillip-WA-Gateway).

---

## Fitur

| Modul | Keterangan |
|---|---|
| **Deklarasi Gangguan** | Generate pesan WA deklarasi dengan format baku: penghantar, indikasi, relay, fault locator, per GI |
| **Laporan Gangguan** | Generate laporan lengkap multi-seksi: kronologi, indikasi, tindakan, status |
| **Jurnal Manuver** | Generate jurnal pembebasan / penormalan berdasarkan template langkah-langkah |
| **Riwayat Gangguan** | Lihat, edit, hapus, dan ekspor riwayat semua deklarasi gangguan |
| **Kirim via Gateway** | Pilih penerima (alias / grup / kontak) dan kirim bulk dengan progress real-time |
| **Manajemen User** | Admin dapat tambah / edit / hapus user, lengkap dengan foto profil |
| **Data Master** | Kelola daftar dropdown: jenis gangguan, lokasi, dispatcher, relay, TTD, CC, dll. |
| **Template Manuver** | Buat dan kelola template langkah manuver per GI |
| **Konfigurasi Gateway** | Simpan URL, API key, dan instance WA; tersimpan di server |
| **PWA** | Dapat di-install sebagai aplikasi di HP / desktop |
| **Responsif** | Sidebar layout desktop, mobile-first dashboard dengan profil card |

---

## Stack

| Layer | Teknologi |
|---|---|
| Frontend | React 18 + TypeScript 5 + Vite 5 |
| Styling | TailwindCSS 3 + Poppins font |
| Form | react-hook-form + zod |
| Icons | lucide-react |
| PWA | vite-plugin-pwa + Workbox |
| Backend API | Express.js (Node 20) |
| Database | SQLite via better-sqlite3 |
| Web server | nginx Alpine |
| Container | Docker + Docker Compose |

---

## Arsitektur

```
Browser
  │
  ├─ GET /          → nginx → dist/ (SPA React)
  ├─ GET /api/*     → nginx → api:3001 (Express)
  └─ GET /health    → nginx → 200 OK

Docker Compose
  ├─ app  (nginx Alpine, port 8081)
  └─ api  (node:20-alpine, internal port 3001)
       └─ volume: pln_data:/app/data/app.db
```

Semua data (settings, gangguan, users, sessions) disimpan dalam satu file SQLite `app.db` di Docker volume — persisten lintas browser dan device.

---

## Struktur Direktori

```
.
├── src/
│   ├── components/
│   │   ├── DeklarasiForm.tsx      # Form + preview deklarasi gangguan
│   │   ├── LaporanForm.tsx        # Form + preview laporan gangguan
│   │   ├── ManuverForm.tsx        # Form + preview jurnal manuver
│   │   ├── RiwayatGangguan.tsx    # Tabel riwayat + view/edit modal
│   │   ├── UserManagementModal.tsx # CRUD user + upload foto profil
│   │   ├── DataMasterModal.tsx    # Edit data master
│   │   ├── ManuverTemplateModal.tsx # Kelola template manuver
│   │   ├── GatewaySettingsModal.tsx # Konfigurasi WA gateway
│   │   ├── RecipientSelector.tsx  # Pilih penerima + kirim bulk
│   │   └── LoginPage.tsx          # Halaman login
│   ├── hooks/
│   │   ├── useAuth.ts             # Login, session, brute-force protection
│   │   ├── useSettings.ts         # Sinkronisasi settings ke API
│   │   └── usePhillipGateway.ts   # Koneksi & kirim bulk WA
│   ├── lib/
│   │   ├── templates.ts           # Generator teks pesan WA
│   │   ├── settings-api.ts        # HTTP client ke /api/settings
│   │   ├── users-api.ts           # HTTP client ke /api/users
│   │   └── phillip-gateway.ts     # Phillip WA Gateway client
│   ├── types/index.ts             # TypeScript interfaces
│   └── App.tsx                    # Root: layout sidebar + routing
├── api/
│   ├── index.mjs                  # Express server + SQLite (semua endpoint)
│   ├── package.json
│   └── Dockerfile
├── public/
│   └── logo-harpro.png
├── nginx.conf                     # SPA + reverse proxy ke api:3001
├── Dockerfile                     # Multi-stage: Node builder → nginx
├── docker-compose.yml
└── .env.example
```

---

## Deploy (Production)

### Prasyarat

- Docker Engine ≥ 24
- Docker Compose v2
- Phillip WA Gateway sudah berjalan dan dapat diakses dari server ini

### Langkah

**1. Clone dan buat file konfigurasi**

```bash
git clone <repo-url>
cd AlertingSystem
cp .env.example .env
```

**2. Edit `.env`**

```env
# Akun admin awal (hanya dipakai saat database kosong / pertama kali deploy)
PLN_USERNAME=admin
PLN_PASSWORD_HASH=   # sha256 dari password (lihat di bawah)

# Port host (default 8081)
APP_PORT=8081
```

Generate hash password:

```bash
echo -n "password-anda" | sha256sum
# Salin output (tanpa spasi dan '-') ke PLN_PASSWORD_HASH
```

**3. Build dan jalankan**

```bash
docker compose up -d --build
```

**4. Akses aplikasi**

Buka `http://<ip-server>:8081`, login dengan akun admin awal.

Setelah login, tambah user lain via menu **Manajemen User** (Admin only).

### Update

```bash
git pull origin main
docker compose up -d --build
```

Data tidak hilang karena tersimpan di Docker volume `pln_data`.

---

## Konfigurasi Awal (setelah login pertama)

### 1. WA Gateway

Klik ikon **WA Gateway** di sidebar → tab **Koneksi**:

| Field | Keterangan |
|---|---|
| URL | URL Phillip WA Gateway, contoh: `http://192.168.1.10:3000` |
| API Key | Bearer token dari Phillip gateway (kosongkan jika tidak pakai) |
| Instance | Nama instance WA, contoh: `wa1` (kosongkan untuk default) |

Klik **Test Koneksi** untuk verifikasi, lalu **Simpan**.

### 2. Daftar Penerima

Tab **Penerima** di modal Gateway → tambah penerima:

| Tipe | `destination` |
|---|---|
| Alias | Nama alias yang didaftarkan di gateway |
| Kontak | Nomor HP format internasional: `628123456789` |
| Grup | Group JID dari WhatsApp: `628xxx-xxxxxxx@g.us` |

### 3. Data Master

Klik **Data Master** di sidebar → edit daftar dropdown sesuai kondisi operasional (jenis gangguan, lokasi GI, dispatcher, TTD, CC, dll.).

### 4. Template Manuver

Di halaman **Jurnal Manuver** → tombol **Template** → buat template langkah manuver per GI.

### 5. Manajemen User

Klik **Manajemen User** di sidebar (Admin only) → tambah user dengan username, password, role, dan informasi profil (nama, jabatan, NIP, no. HP, foto).

---

## Development Lokal

```bash
# Install dependencies frontend
npm install

# Jalankan API backend (terminal 1)
cd api && npm install && node index.mjs

# Jalankan frontend dev server (terminal 2)
npm run dev
```

Vite proxy sudah dikonfigurasi: `/api` → `localhost:3001`.

```bash
# Build production
npm run build
```

---

## Sistem Autentikasi

- **Multi-user** dengan dua role: `admin` dan `user`
- **Admin** dapat akses semua fitur termasuk Data Master, Manajemen User, Template Manuver, WA Gateway
- **User** hanya dapat akses fitur generate pesan dan riwayat
- **Session**: 8 jam (sessionStorage) atau 30 hari (remember me, localStorage)
- **Brute-force protection**: 5 percobaan gagal → lock 30 detik
- Password disimpan sebagai SHA-256 hash

---

## Backup Database

Data tersimpan di Docker volume `pln_data` dalam file `app.db`.

**Backup:**

```bash
docker run --rm \
  -v pln_data:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/pln_backup_$(date +%Y%m%d).tar.gz -C /data .
```

**Restore:**

```bash
docker compose down
docker run --rm \
  -v pln_data:/data \
  -v $(pwd):/backup \
  alpine tar xzf /backup/pln_backup_YYYYMMDD.tar.gz -C /data
docker compose up -d
```

---

## Troubleshooting

**Container `app` gagal start**

API belum healthy. Cek log:
```bash
docker compose logs api
```

**Gateway tidak bisa konek**

- Jangan gunakan `localhost` sebagai URL gateway — gunakan IP server atau hostname
- Dari dalam container, host machine dapat diakses via `host.docker.internal`
- Klik **Test Koneksi** untuk melihat detail error

**Konfigurasi hilang setelah `docker compose down`**

Pastikan tidak menggunakan flag `--volumes`:
```bash
docker compose down      # aman, data tetap ada
docker compose down -v   # HAPUS semua data — hanya untuk reset total
```

**Reset password admin darurat**

```bash
# Ganti password admin menjadi 'admin123'
docker compose exec api node -e "
  const Database = require('better-sqlite3');
  const { createHash } = require('crypto');
  const db = new Database('/app/data/app.db');
  const hash = createHash('sha256').update('admin123').digest('hex');
  db.prepare(\"UPDATE users SET password_hash=? WHERE username='admin'\").run(hash);
  console.log('Password reset OK');
"
```

---

## Lisensi

Internal use — PLN UPT Surabaya · ULTG Surabaya Selatan.
