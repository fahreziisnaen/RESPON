# Brainstorming: Perbaikan Hierarki UPT → ULTG → GI

> Dokumen perencanaan. **Belum ada kode yang diubah.**
> Keputusan: **Opsi 1 — normalisasi proper** (UPT, ULTG, GI dipisah).
> Strategi anti-rusak: struktur tree jadi *sumber kebenaran*, array flat lama (`lokasi`, `uptUltg`) tetap **di-derive otomatis** untuk kompatibilitas.

---

## 1. Kondisi Saat Ini (yang bermasalah)

**Data Master (flat, tanpa relasi):**
- `lokasi: string[]` → daftar GI, contoh `["GI Gununganyar", "GI Babadan"]` — **tidak tahu induk ULTG-nya**
- `uptUltg: string[]` → gabungan, contoh `["UPT Surabaya - ULTG Surabaya Selatan"]` — **UPT & ULTG menyatu dalam 1 string**

**User:**
- admin_gi: `gi` (daftar GI, koma) + `ultg` (gabungan "UPT - ULTG")
- admin_ultg: `ultg` (gabungan "UPT - ULTG")

**Penyimpanan:**
- `lokasi`, `uptUltg`, dll → tabel `master_data` (category, value, sort_order)
- `manuverTemplates`, `infoBanner` → tabel `settings` (JSON di kolom value)

**Akibat:** relasi GI→ULTG→UPT tidak ada di data. `getSubordinateGis()` terpaksa menebak dari data user → rapuh.

---

## 2. Target: Struktur Tree Ternormalisasi

```
UPT Surabaya
└── ULTG Surabaya Selatan
    ├── GI Gununganyar
    └── GI Babadan
```

**Model data baru** (disimpan sebagai 1 JSON di settings key `hierarki`):

```ts
interface Hierarki {
  upt:  string[]                              // ["UPT Surabaya", "UPT Malang"]
  ultg: { nama: string; upt: string }[]       // { nama: "ULTG Surabaya Selatan", upt: "UPT Surabaya" }
  gi:   { nama: string; ultg: string }[]      // { nama: "GI Gununganyar", ultg: "ULTG Surabaya Selatan" }
}
```

Catatan: `gi[].ultg` & `ultg[].upt` menyimpan **nama** induknya (bukan id) agar sederhana & terbaca. Nama ULTG/UPT wajib unik.

---

## 3. Kunci Anti-Rusak: Derive Array Lama dari Tree

Field lama TIDAK dihapus — dihasilkan otomatis dari tree saat API mengirim data master:

```
lokasi   = hierarki.gi.map(g => g.nama)
uptUltg  = hierarki.ultg.map(u => `${u.upt} - ${u.nama}`)
```

→ Bentuk data **sama persis** seperti sekarang (`string[]`, format "UPT - ULTG" tetap).
→ Semua konsumen lama (form, dropdown, tag penerima, user management) **tetap jalan tanpa diubah.**

---

## 4. Langkah Migrasi (Bertahap)

### FASE 0 — Persiapan (tanpa risiko)
- Tambah tipe `Hierarki` di `types/index.ts`, tambah `hierarki?: Hierarki` (opsional) di `DataMaster`.
- Belum ada perubahan perilaku.

### FASE 1 — Backend: storage + migrasi data + derive

**a. Migrasi otomatis sekali jalan** (di `initDB`, idempotent — hanya jika `hierarki` belum ada):
1. **UPT & ULTG** → diambil dari `uptUltg` lama (pecah "UPT X - ULTG Y"):
   - `upt` = kumpulan unik bagian sebelum " - "
   - `ultg` = `{ nama: "ULTG Y", upt: "UPT X" }`
2. **GI** → diambil dari `lokasi` lama, TAPI induk ULTG-nya **belum diketahui** (data lama tak menyimpannya).
   - **Pre-fill cerdas:** tebak GI→ULTG dari **data user admin_gi** (yang punya `gi` + `ultg`). Mana yang cocok, langsung terisi.
   - GI yang tak tertebak → `ultg: ""` (kosong) → harus dilengkapi admin secara manual.
3. Simpan hasil ke settings key `hierarki`.

**b. GET `/api/settings/data_master`:**
- Jika `hierarki` ada → kirim `hierarki` + **derive** `lokasi` & `uptUltg` darinya.
- Jika belum ada (fallback) → kirim `lokasi`/`uptUltg` dari `master_data` seperti sekarang.

**c. PUT `/api/settings/data_master`:**
- Simpan `hierarki` ke settings key (mirip cara `infoBanner`/`manuver_templates`).

**d. `getSubordinateGis()` ditulis ulang:**
- Jika `hierarki` ada → cari `ultg` milik user, kumpulkan `gi[]` yang `ultg`-nya cocok (lookup langsung, akurat).
- Jika belum ada → fallback ke logika user lama (tidak breaking).

> Setelah Fase 1: aplikasi tetap jalan normal, data master terbaca dari tree via derive. Admin belum punya UI tree, tapi tidak ada yang rusak.

### FASE 2 — Frontend: UI kelola hierarki di Data Master

- Tambah section baru di `DataMasterPage`: **"Hierarki UPT → ULTG → GI"**
  - Kelola daftar UPT
  - Kelola ULTG (pilih induk UPT)
  - Kelola GI (pilih induk ULTG)
- **Ganti** section lama `lokasi` (GI) & `uptUltg` di DataMaster dengan section hierarki ini
  (karena keduanya sekarang di-derive — mengedit flat array akan bentrok).
- Category lain (jenisGangguan, dispatcher, indikasi, dll) → **tetap apa adanya**.

### FASE 3 — Pemanfaatan (fitur baru)
- `getSubordinateGis` sudah akurat → admin_ultg dapat daftar GI yang benar.
- Fitur report admin_ultg pakai daftar GI dari hierarki.
- (Opsional jangka panjang) konsumen lain dipindah baca tree langsung & derive dihapus.

---

## 5. Daftar File yang Tersentuh (perkiraan)

| File | Perubahan | Fase |
|------|-----------|------|
| `src/types/index.ts` | tambah `Hierarki`, `hierarki?` di DataMaster | 0 |
| `api/server.mjs` | migrasi initDB, GET/PUT data_master derive, `getSubordinateGis` | 1 |
| `src/lib/data-master.ts` | default `hierarki` kosong | 1 |
| `src/components/DataMasterPage.tsx` | UI hierarki, ganti section lokasi & uptUltg | 2 |
| `src/components/UserManagementPage.tsx` | (tetap) baca `uptUltg`/`lokasi` derive — idealnya nanti baca tree | 3 |

Konsumen yang **TIDAK diubah** (karena baca array derive): DeklarasiForm, LaporanForm, JurnalBebanPage, JurnalGangguanPage, LaporanPekerjaanPage, TemuanPage, GatewaySettingsModal (tag), TrendingPage, RecipientSelector.

---

## 6. Risiko & Mitigasi

| Risiko | Mitigasi |
|--------|----------|
| GI lama tak punya induk ULTG | Pre-fill dari data user; sisanya admin lengkapi manual. Beri penanda GI yang ULTG-nya kosong. |
| Nama ULTG/UPT tidak unik | Validasi unik saat input di UI hierarki. |
| Derive salah format | Pertahankan format gabungan persis `"UPT - ULTG"` (pakai separator " - " yang sama). |
| Edit flat array lama bentrok | Section lokasi & uptUltg lama dihapus dari DataMaster di Fase 2. |
| Migrasi jalan dobel | Idempotent: hanya migrasi jika key `hierarki` belum ada. |
| Gagal di tengah | Tree disimpan 1 JSON (atomic). Data lama (`master_data`) tidak dihapus → bisa rollback. |

---

## 7. Pertanyaan untuk Diputuskan

1. **Penyimpanan tree:** settings key `hierarki` (JSON) — setuju? (paling simpel, ikut pola `infoBanner`)
2. **Pre-fill GI→ULTG dari data user** saat migrasi — mau diaktifkan? (mempercepat, tapi tetap perlu review admin)
3. **Field `ultg` di user:** tetap simpan format gabungan "UPT - ULTG" (kompatibel), atau ikut dinormalisasi nanti?
4. **UI hierarki:** model tampilan — accordion UPT > ULTG > GI, atau 3 list bertingkat (pilih UPT → muncul ULTG-nya → dst)?
5. Apakah `master_data` lama untuk `lokasi` & `uptUltg` **dihapus** setelah migrasi, atau dibiarkan sebagai cadangan?

---

## 7b. Rancangan Detail FASE 1 (Backend)

### 7b.1 Tipe data (types/index.ts) — KUNCI: COMPOSITE (UPT+ULTG)
```ts
export interface UltgNode { nama: string; upt: string }              // ULTG, induk UPT
export interface GiNode   { nama: string; upt: string; ultg: string } // GI simpan referensi PENUH (upt+ultg)
export interface Hierarki {
  upt:  string[]
  ultg: UltgNode[]
  gi:   GiNode[]
}
// DataMaster: tambah  hierarki?: Hierarki
```

**Aturan kunci (DIKOREKSI):** nama ULTG **boleh sama di UPT berbeda**. Kunci unik ULTG = kombinasi **(UPT + ULTG)**, persis format gabungan "UPT - ULTG" yang sudah dipakai. Maka:
- GI menyimpan `upt` + `ultg` sekaligus → referensi tak ambigu.
- Konstrain: **nama UPT unik**, dan **nama ULTG unik DI DALAM satu UPT** (bukan global). Divalidasi di UI Fase 2.
- **Rename** UPT/ULTG → butuh cascade update referensi anak. Disediakan **command/migrasi khusus** saat fitur rename dibuat (disepakati: update DB via command OK).

### 7b.2 Penyimpanan
- settings key `hierarki` (JSON), pola sama seperti `info_banner` / `manuver_templates`.

### 7b.3 Migrasi otomatis di `initDB` (idempotent — hanya jika key `hierarki` belum ada)
```
1. Ambil uptUltg lama (master_data category='uptUltg'):
   - pecah tiap item "UPT X - ULTG Y" pakai split(' - ')
   - upt[]  = kumpulan unik bagian X
   - ultg[] = { nama: "ULTG Y", upt: "UPT X" }  (dedupe per nama)
2. Ambil GI lama (master_data category='lokasi') → daftar nama GI
3. Pre-fill GI→ULTG dari user:
   - SELECT gi, ultg FROM users WHERE role='admin_gi' AND ultg<>''
   - user.ultg = "UPT X - ULTG Y" → upt=X, ultg=Y; tiap GI di user.gi → map[GI]={upt:X, ultg:Y}
4. gi[] = giList.map(nama => ({ nama, upt: map[nama]?.upt ?? '', ultg: map[nama]?.ultg ?? '' }))
5. Simpan { upt, ultg, gi } ke settings 'hierarki' (INSERT)
```
GI yang tak tertebak → `ultg: ''` (perlu dilengkapi admin nanti).

> **Kondisi data saat migrasi (per 2026-05):** hanya ada **1 UPT (UPT Surabaya)** & **1 ULTG (ULTG Surabaya Selatan)**.
> → Penyederhanaan: karena cuma 1 ULTG, **semua GI langsung di-assign ke ULTG tunggal itu** — pre-fill 100% akurat, nol GI kosong, nol kerja manual. Logika nebak-dari-user jadi opsional/fallback saja.

### 7b.4 GET /api/settings/data_master
```
baca hierarki dari settings
jika ADA:
  result.hierarki = hierarki
  result.lokasi   = hierarki.gi.map(g => g.nama)                  // DERIVE (override master_data)
  result.uptUltg  = hierarki.ultg.map(u => `${u.upt} - ${u.nama}`) // DERIVE
jika BELUM ada (fallback):
  lokasi & uptUltg dari master_data seperti sekarang
```

### 7b.5 PUT /api/settings/data_master
- Tambah: jika `data.hierarki !== undefined` → simpan ke settings 'hierarki'.
- `master_data` untuk lokasi/uptUltg **tetap ditulis** (jadi cadangan, diabaikan saat read karena derive menang). Sesuai keputusan #5.

### 7b.6 getSubordinateGis() ditulis ulang
```
if role != 'admin_ultg' or !ultg: return ''
baca hierarki
jika ADA:
  keys = ultg.split(',').map(s => s.trim())   // tiap item = "UPT X - ULTG Y"
  return hierarki.gi
    .filter(g => keys.includes(`${g.upt} - ${g.ultg}`))
    .map(g => g.nama).join(',')
jika BELUM ada:
  fallback ke logika user lama (tidak breaking)
```
Cocokkan pakai kombinasi penuh `"${g.upt} - ${g.ultg}"` vs user.ultg → anti-ambigu walau nama ULTG kembar di UPT lain.

### 7b.7 Edge case
- String gabungan rusak / tanpa " - " → tangani aman (skip / treat sebagai UPT saja).
- Nama ULTG sama di 2 UPT → **tidak ambigu** karena kunci = (UPT+ULTG). Validasi: ULTG unik dalam satu UPT saja.
- Migrasi dobel → idempotent (cek key dulu).
- Rollback → master_data lama utuh; cukup hapus key `hierarki` untuk kembali ke perilaku lama.

### 7b.8 Hasil akhir Fase 1
Aplikasi jalan normal; data master dibaca dari tree via derive; `getSubordinateGis` akurat. **Belum ada UI** (Fase 2), tapi nol kerusakan.

---

## 8. Keputusan

- Arsitektur: **Opsi 1 (normalisasi) + derive array lama untuk kompat** ✅ (disepakati)

**Keputusan final:**
1. **Storage tree:** JSON di settings key `hierarki` — bukan tabel SQL. ✅
2. **Pre-fill GI→ULTG dari data user** saat migrasi: **Ya**, lalu admin review. GI tanpa ULTG diberi penanda. ✅
3. **Kunci ULTG = COMPOSITE (UPT + ULTG)**, bukan nama global. Nama ULTG boleh kembar antar UPT. Field `ultg` user tetap format gabungan "UPT - ULTG" (kompatibel). ✅
4. **UI hierarki:** accordion bertingkat UPT > ULTG > GI. Validasi: UPT unik; ULTG unik dalam UPT-nya. ✅
5. **`master_data` lama (`lokasi`, `uptUltg`):** disimpan sebagai cadangan dulu; dihapus di Fase 3 setelah stabil. ✅
6. **Rename UPT/ULTG:** ditangani lewat command/migrasi cascade saat fitur rename dibuat (update DB via command disepakati OK). ✅

**Prinsip pemandu:** fondasi benar (berelasi) + aman bertahap + tanpa kompleksitas tak terpakai.
