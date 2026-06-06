// ─────────────────────────────────────────────────────────────
// Flyer render deterministik (HTML/CSS → Puppeteer screenshot).
// TIDAK memakai AI image generation. Foto, teks, angka, dan layout
// 100% identik dengan data — flyer = hasil render template tetap.
//
// buildFlyerHtml(p, photos):
//   p      = LaporanPekerjaanFormData (+ uptUltg/bidangLaporan/dst)
//   photos = array data-URI foto ASLI (sudah di-embed base64 oleh server)
// ─────────────────────────────────────────────────────────────

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember']

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function fmtDateID(ts) {
  if (!ts) return '-'
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(ts)) ? `${ts}T12:00:00` : ts
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(ts)
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// ── Ikon SVG inline (server chromium tidak punya font emoji) ──
const ICONS = {
  pln: `<svg viewBox="0 0 24 24" fill="none"><path d="M13 2L4.5 13.5H11L9.5 22L19.5 9.5H12.5L13 2Z" fill="#fbbf24" stroke="#dc2626" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  wrench: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8 6.2 21l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.1-2.1 2.7-2.5z"/></svg>`,
  doc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg>`,
  users: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="4"/><path d="M5 19a4 4 0 0 1 .5-8 6 6 0 0 1 11.6 1.5A3.5 3.5 0 0 1 17 19z" fill="currentColor" stroke="none" opacity="0.9"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H1a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 2.6 7a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H7a1.7 1.7 0 0 0 1-1.5V1a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V7a1.7 1.7 0 0 0 1.5 1H23a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`,
  note: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>`,
}

export function buildFlyerHtml(p, photos = []) {
  const items = (p.items || []).filter(i => i && String(i.pekerjaan || '').trim())
  const total = items.length
    ? Math.round(items.reduce((s, i) => s + Number(i.persentase || 0), 0) / items.length)
    : 0
  const done = total >= 100

  // Unit box (kanan atas): pecah uptUltg jadi baris + tambah BID.
  const unitLines = String(p.uptUltg || '')
    .split(/\s+[-–/|·•]\s+|\n/).map(s => s.trim()).filter(Boolean)
    .map(s => s.toUpperCase())
  if (p.bidangLaporan) unitLines.push(`BID. ${String(p.bidangLaporan).toUpperCase()}`)

  const heroPhotos = photos.slice(0, 2)
  const galleryPhotos = photos.slice(2, 5)

  // ── Bagian-bagian dinamis ──
  const unitHtml = unitLines.length
    ? unitLines.map(l => `<div>${esc(l)}</div>`).join('')
    : '<div>-</div>'

  const heroHtml = heroPhotos.length
    ? `<div class="hero">${heroPhotos.map(src => `<div class="hero-cell"><img src="${src}"></div>`).join('')}</div>`
    : ''

  const checklistHtml = items.length
    ? items.map((i, idx) => {
        const pct = Number(i.persentase || 0)
        const ok = pct >= 100
        const right = ok
          ? `<span class="chk-done">${ICONS.check}</span>`
          : `<span class="chk-pct">${pct}%</span>`
        return `<div class="chk-row">
          <span class="chk-num">${idx + 1}</span>
          <span class="chk-txt">${esc(i.pekerjaan)}</span>
          ${right}
        </div>`
      }).join('')
    : '<div class="chk-empty">Belum ada rincian pekerjaan.</div>'

  const galleryHtml = galleryPhotos.length
    ? `<div class="gallery">${galleryPhotos.map(src => `<div class="gal-cell"><img src="${src}"></div>`).join('')}</div>`
    : ''

  const infoRow = (icon, label, value, opts = '') =>
    `<div class="info-row ${opts}">
      <span class="info-ic">${icon}</span>
      <span class="info-body"><span class="info-label">${esc(label)}</span><span class="info-val">${value}</span></span>
    </div>`

  const personil =
    `P. Pekerjaan : <b>${esc(p.pPekerjaan || '-')}</b><br>` +
    `P. K3 : <b>${esc(p.pK3 || '-')}</b><br>` +
    `Piket GI : <b>${esc(p.piketGi || '-')}</b>`

  const footerText = done ? 'ALHAMDULILLAH PEKERJAAN AMAN DAN LANCAR.' : 'PEKERJAAN BERLANGSUNG — UTAMAKAN K3.'

  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  :root{
    --blue:#0a55a8; --blue-d:#073a73; --navy:#0b2e5c; --navy-band:#0a3d7a;
    --yellow:#f7a823; --yellow-l:#f6c343; --green:#1ea54c; --ink:#1e293b;
    --line:#e2e8f0; --surf:#f1f5f9; --mut:#64748b;
  }
  html,body{ font-family:'Liberation Sans','Arial','Helvetica',sans-serif; color:var(--ink); -webkit-font-smoothing:antialiased; }
  .flyer{ width:820px; background:#fff; padding:22px 24px 0; }

  /* Header */
  .topbar{ display:flex; align-items:stretch; justify-content:space-between; gap:16px; }
  .brand{ display:flex; align-items:center; gap:10px; }
  .brand .logo{ width:46px; height:46px; }
  .brand .logo svg{ width:100%; height:100%; }
  .brand .wm b{ display:block; font-size:26px; font-weight:800; color:var(--blue); letter-spacing:1px; line-height:1; }
  .brand .wm span{ display:block; font-size:11px; font-weight:700; color:var(--mut); letter-spacing:2px; margin-top:2px; }
  .unitbox{ background:var(--navy-band); color:#fff; border-radius:10px; padding:10px 18px;
    text-align:right; font-size:13px; font-weight:700; letter-spacing:.5px; line-height:1.5; display:flex; flex-direction:column; justify-content:center; }

  /* Title */
  .titlerow{ display:flex; align-items:flex-start; justify-content:space-between; gap:18px; margin-top:16px; }
  .titleblock{ flex:1; min-width:0; }
  .kicker{ font-size:13px; font-weight:800; color:var(--navy); letter-spacing:1.5px; text-transform:uppercase; }
  .headline{ font-size:30px; font-weight:800; color:var(--navy); line-height:1.08; text-transform:uppercase; margin:4px 0 8px; }
  .banner{ display:inline-block; background:linear-gradient(90deg,var(--yellow),var(--yellow-l)); color:#fff;
    font-size:18px; font-weight:800; letter-spacing:.5px; padding:6px 16px; border-radius:6px; text-transform:uppercase; }
  .datetime{ flex-shrink:0; display:flex; flex-direction:column; gap:8px; padding-top:4px; }
  .dt{ display:flex; align-items:center; gap:8px; font-size:13px; font-weight:700; color:var(--ink); white-space:nowrap; }
  .dt .dt-ic{ width:30px; height:30px; border-radius:8px; background:var(--surf); color:var(--blue); display:flex; align-items:center; justify-content:center; }
  .dt .dt-ic svg{ width:17px; height:17px; }
  .dt small{ display:block; font-size:10px; color:var(--mut); font-weight:700; text-transform:uppercase; letter-spacing:.5px; }

  /* Hero photos */
  .hero{ display:flex; gap:10px; margin-top:16px; height:230px; }
  .hero-cell{ flex:1; border-radius:10px; overflow:hidden; background:var(--surf); border:1px solid var(--line); }
  .hero-cell:first-child:last-child{ flex:1; }
  .hero-cell img{ width:100%; height:100%; object-fit:cover; display:block; }

  /* Body grid */
  .grid{ display:flex; gap:14px; margin-top:14px; align-items:flex-start; }
  .col{ flex:1; min-width:0; display:flex; flex-direction:column; gap:12px; }
  .card{ border:1px solid var(--line); border-radius:12px; background:#fff; overflow:hidden; }

  /* Info card */
  .info{ padding:6px 14px; }
  .info-row{ display:flex; align-items:center; gap:12px; padding:9px 0; border-bottom:1px solid var(--surf); }
  .info-row:last-child{ border-bottom:none; }
  .info-ic{ width:40px; height:40px; flex-shrink:0; border-radius:50%; background:var(--blue); color:#fff; display:flex; align-items:center; justify-content:center; }
  .info-ic svg{ width:21px; height:21px; }
  .info-body{ min-width:0; }
  .info-label{ display:block; font-size:10px; font-weight:800; color:var(--blue); letter-spacing:1px; text-transform:uppercase; }
  .info-val{ display:block; font-size:14px; font-weight:600; color:var(--ink); line-height:1.3; margin-top:1px; word-break:break-word; }
  .info-row.big .info-ic{ background:var(--green); }
  .info-row.big .info-val{ font-size:30px; font-weight:800; color:var(--green); line-height:1; }
  .info-row.big.progress-on .info-ic{ background:var(--blue); }
  .info-row.big.progress-on .info-val{ color:var(--blue); }

  /* Progress card */
  .progress .cardhead{ background:linear-gradient(90deg,var(--blue),var(--blue-d)); color:#fff; padding:11px 16px; display:flex; align-items:center; gap:10px; font-size:15px; font-weight:800; letter-spacing:.5px; text-transform:uppercase; }
  .progress .cardhead svg{ width:19px; height:19px; }
  .chk-list{ padding:8px 14px; }
  .chk-row{ display:flex; align-items:center; gap:11px; padding:8px 0; border-bottom:1px solid var(--surf); }
  .chk-row:last-child{ border-bottom:none; }
  .chk-num{ width:26px; height:26px; flex-shrink:0; border-radius:50%; background:var(--blue); color:#fff; font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center; }
  .chk-txt{ flex:1; min-width:0; font-size:13.5px; font-weight:600; color:var(--ink); line-height:1.25; }
  .chk-done{ width:24px; height:24px; flex-shrink:0; border-radius:50%; background:var(--green); color:#fff; display:flex; align-items:center; justify-content:center; }
  .chk-done svg{ width:15px; height:15px; }
  .chk-pct{ flex-shrink:0; font-size:12px; font-weight:800; color:var(--blue); background:var(--surf); padding:3px 9px; border-radius:20px; }
  .chk-empty{ padding:14px; font-size:13px; color:var(--mut); }

  /* Note */
  .note{ display:flex; gap:11px; padding:13px 14px; align-items:flex-start; background:#f8fafc; }
  .note-ic{ width:34px; height:34px; flex-shrink:0; border-radius:8px; background:var(--navy-band); color:#fff; display:flex; align-items:center; justify-content:center; }
  .note-ic svg{ width:18px; height:18px; }
  .note-body{ min-width:0; }
  .note-label{ font-size:10px; font-weight:800; color:var(--navy); letter-spacing:1px; text-transform:uppercase; }
  .note-txt{ font-size:13px; color:var(--ink); line-height:1.35; margin-top:2px; word-break:break-word; }

  /* Gallery */
  .gallery{ display:flex; gap:8px; }
  .gal-cell{ flex:1; height:96px; border-radius:9px; overflow:hidden; border:1px solid var(--line); background:var(--surf); }
  .gal-cell img{ width:100%; height:100%; object-fit:cover; display:block; }

  /* Footer */
  .footer{ margin:16px -24px 0; background:linear-gradient(90deg,var(--navy-band),var(--blue-d)); color:#fff;
    padding:15px 24px; display:flex; align-items:center; justify-content:center; gap:12px; }
  .footer svg{ width:24px; height:24px; flex-shrink:0; }
  .footer span{ font-size:17px; font-weight:800; letter-spacing:.5px; text-transform:uppercase; }
</style></head>
<body>
  <div class="flyer">
    <div class="topbar">
      <div class="brand">
        <div class="logo">${ICONS.pln}</div>
        <div class="wm"><b>PLN</b><span>UIT JAWA TIMUR</span></div>
      </div>
      <div class="unitbox">${unitHtml}</div>
    </div>

    <div class="titlerow">
      <div class="titleblock">
        <div class="kicker">Laporan Progress Pekerjaan</div>
        <div class="headline">${esc(p.namaPekerjaan || '-')}</div>
        <div class="banner">${esc(p.lokasi || '-')}</div>
      </div>
      <div class="datetime">
        <div class="dt"><span class="dt-ic">${ICONS.calendar}</span><span><small>Tanggal</small>${esc(fmtDateID(p.timestamp))}</span></div>
        <div class="dt"><span class="dt-ic">${ICONS.clock}</span><span><small>Jam</small>${esc(p.waktuLaporan || '-')}${p.waktuLaporan ? ' WIB' : ''}</span></div>
      </div>
    </div>

    ${heroHtml}

    <div class="grid">
      <div class="col">
        <div class="card info">
          ${infoRow(ICONS.wrench, 'Pekerjaan', `<span>${esc(p.namaPekerjaan || '-')}</span>`)}
          ${infoRow(ICONS.doc, 'No WP', `<span>${esc(p.nomorWP || '-')}</span>`)}
          ${infoRow(ICONS.clock, 'Jam', `<span>${esc(p.waktuLaporan || '-')}${p.waktuLaporan ? ' WIB' : ''}</span>`)}
          ${infoRow(ICONS.users, 'Personil', `<span style="font-weight:600">${personil}</span>`)}
          ${infoRow(ICONS.chart, 'Total Progress', `${total}%`, `big ${done ? '' : 'progress-on'}`)}
          ${infoRow(ICONS.cloud, 'Kondisi Cuaca', `<span>${esc(p.cuaca || '-')}</span>`)}
        </div>
        <div class="card note">
          <span class="note-ic">${ICONS.note}</span>
          <span class="note-body"><span class="note-label">Note</span><div class="note-txt">${esc(p.keterangan || '-')}</div></span>
        </div>
      </div>

      <div class="col">
        <div class="card progress">
          <div class="cardhead">${ICONS.gear}<span>Progress Pekerjaan</span></div>
          <div class="chk-list">${checklistHtml}</div>
        </div>
        ${galleryHtml}
      </div>
    </div>

    <div class="footer">${ICONS.shield}<span>${esc(footerText)}</span></div>
  </div>
</body></html>`
}
