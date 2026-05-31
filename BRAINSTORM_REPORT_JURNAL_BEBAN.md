# Brainstorming: Menu Report — Jurnal Beban

> Dokumen pencatatan brainstorming. Belum ada kode yang diubah.
> Fokus tahap ini: **Report untuk Jurnal Beban GI**, export **PDF** dengan **preview** sebelum generate/download.

---

## 1. Analisa Data Jurnal Beban (yang tersimpan saat ini)

Sumber: `JurnalBebanFormData` → tabel `gangguan` (`type = 'laporan_beban'`).

**Identitas record:**
- `lokasi` — GI
- `tanggal` — tanggal pengisian
- `jam` / sesi — **Pagi (10:00)** atau **Malam (19:00)**
- `created_at` — waktu simpan (dari DB)
- `cuaca`, `instalasi` (Aman/—)
- `piketGi`, `noHp` — petugas piket

**Data teknis (array, bisa banyak item per record):**

| Bagian | Field | Satuan |
|--------|-------|--------|
| **Tegangan Busbar** | nama, v1, v2, v3 | kV |
| **Beban Penghantar** | nama, arus, daya, mvar, persen | A / MW / MVAR / % |
| **Beban Trafo** | nama, arus, daya, mvar, persen, tegSekunder | A / MW / MVAR / % / kV |
| **Suhu Trafo** | nama, suhu1 (OTI), suhu2 (WTI HV), suhu3 (WTI LV) | °C |

**Keterangan pekerjaan:** `pekHariIni[]`, `pekBesok[]`

**Catatan penting:**
- 1 record = 1 GI, 1 tanggal, 1 sesi (pagi/malam).
- Sudah ada endpoint `/api/trending/beban` yang agregasi data per rentang tanggal → bisa jadi acuan/sumber untuk report.
- `persen` (% beban) sudah dihitung & disimpan → memudahkan deteksi overload.

---

## 2. Ide Report yang Bisa Dikeluarkan

### A. Rekap Beban Harian per GI (snapshot 1 hari)
- Satu GI, satu tanggal — tampilkan sesi **Pagi & Malam berdampingan**.
- Isi: tegangan busbar, beban penghantar, beban trafo, suhu trafo, petugas piket.
- **Manfaat:** arsip harian rapi, pengganti foto WA, bisa diprint untuk dokumentasi piket.

### B. Rekap Beban Bulanan per GI (tabel harian)
- Satu GI, rentang 1 bulan.
- Baris = tanggal (+sesi), kolom = nilai per aset.
- **Manfaat:** evaluasi tren beban sebulan, bahan laporan ke ULTG/UPT.

### C. Rekap Beban Penghantar
- Fokus per penghantar: arus / daya / **% beban** lintas tanggal.
- Tandai penghantar yang **% beban tinggi** (mis. >80%).
- **Manfaat:** identifikasi penghantar mendekati kapasitas.

### D. Rekap Beban Trafo
- Arus / daya / % beban + suhu (OTI/WTI) per trafo lintas waktu.
- Tandai trafo **overload** (% tinggi) atau **suhu tinggi**.
- **Manfaat:** monitor kesehatan trafo, antisipasi gangguan.

### E. Rekap Tegangan Busbar
- V1/V2/V3 per tanggal/sesi, cek terhadap batas normal (mis. nominal ±5%).
- Tandai tegangan di luar rentang.
- **Manfaat:** kualitas tegangan, deteksi under/over voltage.

### F. Rekap Suhu Trafo
- OTI / WTI HV / WTI LV per trafo dari waktu ke waktu.
- **Manfaat:** deteksi tren kenaikan suhu (indikasi anomali).

### G. Laporan Beban Puncak (Peak)
- Nilai tertinggi beban penghantar/trafo dalam periode + kapan terjadinya.
- **Manfaat:** bahan analisa kapasitas & perencanaan.

### H. Laporan Anomali / Eksepsi
- Daftar entri yang **melewati ambang**: % beban > X, suhu > Y, tegangan di luar range.
- **Manfaat:** langsung sorot yang perlu perhatian tanpa baca semua data.

### I. Rekap Kelengkapan Pengisian (Compliance)
- Per GI: berapa sesi terisi vs seharusnya (2/hari) dalam periode.
- **Manfaat:** kontrol kedisiplinan piket mengisi jurnal.

### J. Perbandingan Antar GI
- Beberapa GI dalam satu periode disandingkan (beban/tegangan/suhu).
- **Manfaat:** pandangan level ULTG/UPT (lintas GI).

---

## 3. Parameter / Filter Sebelum Generate

- **Periode:** preset (Harian / Mingguan / Bulanan) atau rentang tanggal manual.
- **GI:** satu / beberapa / semua (mengikuti hak akses role — admin_gi hanya GI-nya).
- **Sesi:** Pagi / Malam / Keduanya.
- **Aset spesifik** (opsional): penghantar/trafo tertentu.
- **Ambang batas** (untuk report anomali): % beban, suhu, toleransi tegangan.

---

## 4. Komponen Halaman PDF (usulan)

**Header:**
- Logo PLN + judul report
- Jenis report, Periode, GI
- Dicetak oleh (nama user) + tanggal/jam cetak

**Body:**
- Tabel data sesuai jenis report
- Ringkasan statistik (Min / Max / Rata-rata) bila relevan
- Penanda visual untuk nilai anomali (mis. cetak tebal/warna)

**Footer:**
- Nomor halaman
- (Opsional) kolom tanda tangan / mengetahui

---

## 5. Pertimbangan Teknis (untuk dibahas)

- **Sumber data:** `GET /api/gangguan?type=laporan_beban` + filter tanggal & lokasi (perlu cek apakah endpoint sudah dukung filter, atau tambah parameter).
- **Pembuatan PDF:**
  - Opsi 1: **Client-side** (mis. jsPDF + autoTable, atau html-to-pdf) — preview = render HTML, lalu convert.
  - Opsi 2: **Server-side** (mis. Puppeteer) — hasil lebih presisi tapi lebih berat.
- **Preview:** render tampilan report sebagai HTML dulu (persis seperti PDF), baru tombol "Download PDF".
- **Akses menu:** siapa yang boleh? (superadmin, admin_gi untuk GI-nya, admin_ultg untuk GI bawahannya).

---

## 6. Pertanyaan untuk Diputuskan

1. **Prioritas report mana dulu** yang paling dibutuhkan? (saran mulai dari **A. Harian per GI** + **B. Bulanan per GI** karena paling umum dipakai)
2. Format tabel bulanan: 1 baris per (tanggal+sesi), atau pisah 2 kolom Pagi/Malam?
3. Perlu **grafik** di PDF (tren beban/suhu), atau cukup tabel dulu?
4. Ambang anomali (%, suhu, tegangan) — angka pastinya berapa? Apakah perlu bisa diatur di Data Master?
5. PDF client-side atau server-side?
6. Apakah report ini perlu menyertakan keterangan pekerjaan & petugas piket, atau murni data teknis?

---

## 7. Keputusan (diisi saat brainstorming berlanjut)

- _(belum ada)_
