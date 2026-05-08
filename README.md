# PLN WA Gangguan — UP2B Jawa Timur

Aplikasi web PWA untuk generate dan mengirim pesan WhatsApp laporan gangguan transmisi PLN UP2B Jawa Timur. Mendukung dua jenis laporan: **Deklarasi Gangguan** dan **Laporan Gangguan**, dengan integrasi langsung ke [Phillip WA Gateway](https://github.com/fahreziisnaen/Phillip-WA-Gateway) untuk pengiriman bulk ke grup/kontak.

---

## Fitur

- **Deklarasi Gangguan** — Generate pesan deklarasi dengan format baku: penghantar, indikasi, relay, fault locator, per GI
- **Laporan Gangguan** — Generate laporan lengkap multi-seksi dengan kronologi, indikasi, tindakan, dan status
- **Preview WhatsApp** — Render pesan dengan formatting WA (`*bold*`, `_italic_`) sebelum dikirim
- **Kirim via Gateway** — Pilih penerima (alias/grup/kontak) dan kirim bulk dengan progress real-time per penerima
- **Data Master** — Kelola daftar dropdown (jenis gangguan, lokasi, dispatcher, dll.) tersimpan di server
- **Konfigurasi Gateway** — Simpan URL, API key, dan instance WA; tersimpan di server, sync ke semua browser
- **Autentikasi** — Login dengan username/password; session 8 jam (sessionStorage) atau 30 hari (remember me)
- **PWA** — Dapat di-install sebagai app di HP/desktop, bekerja offline untuk generate pesan
- **Responsif** — Mobile-first, dioptimalkan untuk penggunaan di lapangan

---

## Stack

| Layer | Teknologi |
|---|---|
| Frontend | React 18 + TypeScript 5 + Vite 5 |
| Styling | TailwindCSS 3 |
| Form | react-hook-form + zod |
| Tanggal | date-fns (locale Indonesia) |
| PWA | vite-plugin-pwa + Workbox |
| Backend API | Express.js (Node 20) |
| Penyimpanan | JSON file di Docker volume |
| Web server | nginx 1.25 Alpine |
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
  ├─ app  (nginx:1.25-alpine, port 8081)
  └─ api  (node:20-alpine, internal port 3001)
       └─ volume: pln_data:/app/data/settings.json
```

Konfigurasi gateway, daftar penerima, dan data master disimpan di `settings.json` dalam Docker volume — persisten lintas browser dan device.

---

## Struktur Direktori

```
.
├── src/
│   ├── components/        # UI komponen (form, modal, preview)
│   ├── hooks/
│   │   ├── useAuth.ts     # Login, session, brute-force protection
│   │   ├── useSettings.ts # Sinkronisasi settings ke API + localStorage
│   │   └── usePhillipGateway.ts  # Koneksi & send bulk WA
│   ├── lib/
│   │   ├── templates.ts   # Generator teks pesan WA
│   │   ├── settings-api.ts # HTTP client ke /api/settings
│   │   └── phillip-gateway.ts   # Phillip WA Gateway API client
│   └── types/index.ts     # TypeScript interfaces
├── api/
│   ├── index.mjs          # Express server (GET/PUT /api/settings/:key)
│   ├── package.json
│   └── Dockerfile
├── nginx.conf             # SPA + reverse proxy ke api:3001
├── Dockerfile             # Multi-stage: Node builder → nginx
├── docker-compose.yml
├── .env.example           # Template konfigurasi
└── docker-entrypoint.sh   # Inject runtime auth config ke bundle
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

```bash
nano .env
```

```env
PLN_USERNAME=admin
PLN_PASSWORD=password-anda-yang-kuat

# Opsional: ganti port host (default 8081)
APP_PORT=8081
```

> Gunakan `PLN_PASSWORD_HASH` jika tidak ingin password plaintext di file:
> ```bash
> echo -n "password-anda" | sha256sum
> # Salin output (tanpa trailing space dan '-'), taruh di PLN_PASSWORD_HASH=
> ```

**3. Build dan jalankan**

```bash
docker compose up -d --build
```

**4. Akses aplikasi**

Buka `http://<ip-server>:8081`

### Update

```bash
git pull origin main
docker compose up -d --build
```

Data konfigurasi tidak hilang karena tersimpan di Docker volume `pln_data`.

---

## Konfigurasi Awal (setelah login)

### 1. Gateway WA

Klik tombol **Gateway** di header → tab **Koneksi**:

| Field | Keterangan |
|---|---|
| URL | URL Phillip WA Gateway, contoh: `http://192.168.1.10:3000` |
| API Key | Bearer token dari Phillip gateway |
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

Klik **Data Master** di header → edit daftar dropdown sesuai kebutuhan operasional.

---

## Development Lokal

```bash
# Install dependencies
npm install

# Jalankan API backend (terminal 1)
cd api && npm install && node index.mjs

# Jalankan frontend dev server (terminal 2)
npm run dev
```

Vite sudah dikonfigurasi proxy `/api` → `localhost:3001`, sehingga frontend dan backend berjalan terpisah tapi terintegrasi.

```bash
# Build production
npm run build
```

---

## Ganti Password

Edit `.env`, ubah `PLN_PASSWORD`, lalu restart container (tidak perlu rebuild):

```bash
nano .env
docker compose restart app
```

---

## Backup Data

Data tersimpan di Docker volume `pln_data`. Untuk backup:

```bash
docker run --rm -v pln_data:/data -v $(pwd):/backup alpine \
  tar czf /backup/pln_data_backup.tar.gz -C /data .
```

Untuk restore:

```bash
docker run --rm -v pln_data:/data -v $(pwd):/backup alpine \
  tar xzf /backup/pln_data_backup.tar.gz -C /data
```

---

## Troubleshooting

**Container `app` gagal start dengan `service_healthy` error**

API belum ready. Cek log:
```bash
docker compose logs api
```

**Gateway tidak bisa konek**

- Pastikan URL gateway dapat diakses dari dalam container Docker (bukan `localhost` — gunakan IP server)
- Cek API key sudah benar
- Klik **Test Koneksi** untuk detail error

**Konfigurasi hilang setelah update**

Pastikan volume `pln_data` tidak ikut dihapus:
```bash
# JANGAN gunakan --volumes saat down
docker compose down   # aman
docker compose down -v  # HAPUS data — jangan dipakai kecuali reset total
```

**Reset password darurat**

```bash
docker compose exec app sh -c "echo 'window.__PLN_CONFIG__ = {username:\"admin\",passwordHash:\"$(echo -n 'admin123' | sha256sum | cut -d' ' -f1)\"}' > /usr/share/nginx/html/runtime-config.js"
```

---

## Lisensi

Internal use — PLN UP2B Jawa Timur.
