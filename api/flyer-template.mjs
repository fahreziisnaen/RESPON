// ─────────────────────────────────────────────────────────────
// Flyer render deterministik (HTML/CSS → Puppeteer screenshot).
// Layout 1024×1536 mengikuti design handoff Claude Design (Flyer PLN).
// Foto/teks/angka ditempel apa adanya — TIDAK ada AI image generation.
//
// buildFlyerHtml(p, photos, assets):
//   p      = LaporanPekerjaanFormData (+ uptUltg/bidangLaporan/dst)
//   photos = array data-URI foto ASLI (base64) — [pL, pR, thumb1, thumb2]
//   assets = { bg, logo, font } data-URI aset design (bg.png, logo, Montserrat)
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

export function buildFlyerHtml(p, photos = [], assets = {}, frames = []) {
  const items = (p.items || []).filter(i => i && String(i.pekerjaan || '').trim())
  const total = items.length
    ? Math.round(items.reduce((s, i) => s + Number(i.persentase || 0), 0) / items.length)
    : 0
  const done = total >= 100

  // Badge unit (header tengah): baris 1 = UPT (kecil), baris 2 = ULTG / PDKB JARINGAN (besar).
  const unitLines = String(p.uptUltg || '')
    .split(/\s+[-–/|·•]\s+|\n/).map(s => s.trim()).filter(Boolean)
    .slice(0, 2).map(s => s.toUpperCase())
  let uptLine = unitLines.find(l => /^UPT\b/.test(l)) || ''
  const pdkbUnit = unitLines.find(l => !/^UPT\b/.test(l)) || 'PDKB JARINGAN'
  let ultgLine = p.isPdkb ? pdkbUnit : (unitLines.find(l => /^ULTG\b/.test(l)) || '')
  if (!uptLine && !ultgLine) {
    if (unitLines.length >= 2) { uptLine = unitLines[0]; ultgLine = unitLines[1] }
    else { ultgLine = unitLines[0] || '-' }
  } else {
    const leftover = unitLines.filter(l => l !== uptLine && l !== ultgLine)
    if (!ultgLine) ultgLine = leftover.shift() || ''
    if (!uptLine) uptLine = leftover.shift() || ''
  }

  // Band kuning: BID. {bidang} bila ada, jika tidak → lokasi (GI).
  const bandText = p.bidangLaporan ? `BID. ${String(p.bidangLaporan).toUpperCase()}` : (p.lokasi || '-')

  // Footer dinamis: syukur bila 100%, doa bila masih berlangsung.
  const footerText = done
    ? 'ALHAMDULILAH PEKERJAAN AMAN DAN LANCAR.'
    : 'SEMOGA PEKERJAAN BERJALAN AMAN DAN LANCAR.'

  const dateText = fmtDateID(p.timestamp)
  const timeText = p.waktuLaporan ? `${p.waktuLaporan} WIB` : '-'
  const noteHtml = esc(p.keterangan || '-').replace(/\r?\n/g, '<br>')

  // SEMUA langkah progress (tanpa batas). done=hijau centang, else badge %.
  const stepData = items.map(i => ({
    t: esc(i.pekerjaan),
    done: Number(i.persentase || 0) >= 100,
    pct: Number(i.persentase || 0),
  }))

  // Framing per foto: {s(zoom≥1), x,y(geser, % frame)}. Default = cover tengah.
  const fr = (i) => { const f = frames[i] || {}; return { s: Number(f.s) || 1, x: Number(f.x) || 0, y: Number(f.y) || 0 } }
  const photoImg = (uri, i) => {
    if (!uri) return `<div class="ps-empty"></div>`
    const f = fr(i)
    return `<div class="ps-clip"><img class="ps" src="${uri}" alt="" data-s="${f.s}" data-x="${f.x}" data-y="${f.y}"></div>`
  }

  // Layout foto ADAPTIF per jumlah:
  //  1 → satu besar penuh di atas; 2 → dua besar; 3 → dua besar + 1 besar bawah;
  //  4 → dua besar + 2 kecil. (0 → dua slot kosong placeholder.)
  const n = photos.length
  // Sembunyikan foto pojok kanan-bawah (thumbs) bila diminta → note bisa melebar ke area itu.
  const hideThumbs = !!p.hideThumbs && n >= 3
  const noteWide = hideThumbs
  const topPhotosHtml = n === 1
    ? `<div class="photo-frame" id="pBig">${photoImg(photos[0], 0)}</div>`
    : `<div class="photo-frame" id="pL">${photoImg(photos[0], 0)}</div>
    <div class="photo-frame" id="pR">${photoImg(photos[1], 1)}</div>`
  const bottomPhotosHtml = hideThumbs
    ? ''
    : n >= 4
      ? `<div class="thumbs" id="thumbs"><div class="photo-frame">${photoImg(photos[2], 2)}</div><div class="photo-frame">${photoImg(photos[3], 3)}</div></div>`
      : n === 3
        ? `<div class="thumbs" id="thumbs"><div class="photo-frame">${photoImg(photos[2], 2)}</div></div>`
        : ''

  const bg = assets.bg || ''
  const logo = assets.logo || ''
  const danantara = assets.danantara || ''
  const font = assets.font || ''

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<style>
  ${font ? `@font-face{font-family:'Montserrat';font-style:normal;font-weight:100 900;font-display:block;src:url('${font}') format('truetype');}` : ''}
  :root{
    --head:'Montserrat','Arial Black',Arial,sans-serif;
    --sans:'Montserrat','Helvetica Neue',Helvetica,Arial,sans-serif;
    --navy:#14809c; --navy-d:#0f6a82; --blue:#2399ba;
    --yellow:#f6c321; --green:#23a94b; --card:#eaf3fb; --ink:#1d3247;
  }
  *{box-sizing:border-box;margin:0;padding:0;}
  html,body{height:100%;background:#202225;}
  body{display:flex;align-items:center;justify-content:center;overflow:hidden;font-family:var(--sans);}
  #stage{position:relative;width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;}
  #canvas{
    position:relative;width:1024px;height:1536px;overflow:hidden;
    transform-origin:center center;
    background:url('${bg}') center/cover no-repeat,#ffffff;
  }
  .navy{color:var(--navy);}

  /* ===== HEADER ===== */
  .corp{position:absolute;top:34px;left:50%;transform:translateX(-50%);
    background:var(--navy);border-radius:13px;padding:9px 22px 9px 13px;z-index:6;
    display:flex;align-items:center;gap:12px;box-shadow:0 5px 14px rgba(10,70,88,.20);}
  .corp .pin{width:38px;height:38px;flex:none;border-radius:10px;
    background:rgba(255,255,255,.14);display:flex;align-items:center;justify-content:center;}
  .corp .pin svg{width:22px;height:22px;color:#fff;}
  .corp .ct{display:flex;flex-direction:column;align-items:flex-start;gap:2px;line-height:1;}
  .corp .ct .u{color:#bfe6ef;font-family:var(--sans);font-weight:700;font-size:13px;letter-spacing:2.6px;white-space:nowrap;}
  .corp .ct b{color:#fff;font-family:var(--head);font-weight:800;font-size:23px;line-height:1;white-space:nowrap;letter-spacing:.2px;}

  .logo{position:absolute;top:30px;right:36px;z-index:5;}
  .logo img{display:block;height:56px;width:auto;}
  .logo-dn{position:absolute;top:40px;left:36px;z-index:5;}
  .logo-dn img{display:block;height:46px;width:auto;}

  .t-pre{position:absolute;top:152px;left:56px;font-family:var(--head);font-weight:800;font-size:30px;color:var(--navy);letter-spacing:.3px;white-space:nowrap;z-index:5;}
  .t-main{position:absolute;top:186px;left:56px;font-family:var(--head);font-weight:900;font-size:48px;color:var(--navy);letter-spacing:2.6px;line-height:1;white-space:nowrap;z-index:5;}

  .band-y{
    position:absolute;top:250px;left:56px;height:50px;background:var(--yellow);z-index:5;
    display:flex;align-items:center;padding:0 30px;border-radius:6px;
    clip-path:polygon(0 0,100% 0,calc(100% - 18px) 100%,0 100%);
  }
  .band-y span{font-family:var(--head);font-weight:800;font-size:33px;color:var(--navy);letter-spacing:-.3px;white-space:nowrap;}

  .hdiv{position:absolute;left:700px;top:198px;width:2px;height:108px;background:rgba(20,128,156,.28);z-index:5;}

  .dt{position:absolute;right:18px;top:202px;display:flex;flex-direction:column;gap:16px;align-items:flex-start;z-index:5;}
  .dt .row{display:flex;align-items:center;gap:13px;}
  .dt .ico{width:42px;height:42px;flex:none;color:var(--navy);}
  .dt .ico svg{width:100%;height:100%;}
  .dt .info{display:flex;flex-direction:column;line-height:1;}
  .dt .cap{font-family:var(--sans);font-weight:800;font-size:14px;letter-spacing:1.6px;color:#5d7b99;margin-bottom:4px;}
  .dt b{font-family:var(--head);font-weight:700;font-size:24px;color:var(--navy);line-height:1;white-space:nowrap;}

  /* ===== PHOTOS (cover + pan/zoom per foto) ===== */
  .photo-frame{position:absolute;background:#fff;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.28);padding:4px;z-index:1;}
  .ps-clip{position:absolute;inset:4px;overflow:hidden;border-radius:8px;}
  .photo-frame .ps{position:absolute;left:50%;top:50%;max-width:none;transform:translate(-50%,-50%);display:block;user-select:none;}
  .photo-frame .ps-empty{position:absolute;inset:4px;border-radius:8px;background:#dbe7f3;}
  #pL{left:8px;top:326px;width:448px;height:624px;z-index:1;}
  #pR{left:466px;top:326px;width:550px;height:624px;z-index:1;}
  #pBig{left:8px;top:326px;width:1008px;height:624px;z-index:1;}

  /* ===== LEFT INFO CARD ===== */
  .card-left{
    position:absolute;left:8px;top:706px;width:448px;background:var(--card);
    border-radius:24px;padding:24px 26px;z-index:3;
    box-shadow:0 14px 34px rgba(8,30,60,.30);
    display:flex;flex-direction:column;gap:13px;
  }
  .card-left.pdkb-docs{padding:19px 26px;gap:10px;}
  .irow{display:flex;gap:17px;align-items:flex-start;}
  .icol{width:54px;flex:none;display:flex;justify-content:center;padding-top:2px;}
  .icol svg{width:50px;height:50px;color:var(--navy);}
  .itxt{flex:1;min-width:0;padding-top:1px;}
  .lab{font-family:var(--head);font-weight:700;font-size:25px;color:var(--navy);letter-spacing:.2px;}
  .val{font-family:var(--sans);font-weight:500;font-size:24px;color:var(--ink);line-height:1.24;margin-top:2px;}
  .sublab{font-family:var(--head);font-weight:700;font-size:16px;color:var(--navy);letter-spacing:.2px;margin-top:7px;}
  .subval{font-family:var(--sans);font-weight:500;font-size:17px;color:var(--ink);line-height:1.2;margin-top:1px;word-break:break-word;}
  .sep{height:1px;background:#cfe0f0;}

  .pers{display:flex;flex-direction:column;gap:8px;margin-top:6px;}
  .prow{display:flex;align-items:center;gap:8px;font-family:var(--sans);font-weight:500;font-size:18px;color:var(--ink);white-space:nowrap;}
  .prow .av{width:27px;height:27px;flex:none;}
  .prow .k{width:112px;flex:none;}
  .tp{font-family:var(--head);font-weight:800;font-size:42px;color:${done ? 'var(--green)' : 'var(--navy)'};line-height:.92;margin-top:2px;}

  /* ===== PROGRESS CARD ===== */
  .card-right{
    position:absolute;left:466px;top:706px;width:550px;background:var(--card);z-index:3;
    border-radius:22px;overflow:hidden;box-shadow:0 14px 34px rgba(8,30,60,.30);
    display:flex;flex-direction:column;
  }
  .pr-head{background:var(--navy);display:flex;align-items:center;gap:18px;padding:0 28px;height:74px;flex:none;}
  .pr-head .gc{width:48px;height:48px;border-radius:50%;background:#2a9cbb;display:flex;align-items:center;justify-content:center;flex:none;}
  .pr-head .gc svg{width:30px;height:30px;color:#fff;}
  .pr-head h3{font-family:var(--head);font-weight:800;font-size:36px;color:#fff;letter-spacing:.4px;white-space:nowrap;}
  .pr-list{flex:1;display:flex;flex-direction:column;padding:0 28px;}
  .pstep{display:flex;align-items:center;gap:20px;flex:1;border-bottom:1.5px solid #d3e3f1;overflow:hidden;}
  .pstep:last-child{border-bottom:none;}
  .pnum{flex:none;border-radius:50%;background:var(--navy);display:flex;align-items:center;justify-content:center;font-family:var(--head);font-weight:800;color:#fff;}
  .ptxt{flex:1;min-width:0;font-family:var(--sans);font-weight:700;color:#13556a;line-height:1.16;word-wrap:break-word;overflow:hidden;}
  .pchk{flex:none;}
  .ppct{flex:none;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#cfe0f0;color:var(--navy);font-family:var(--head);font-weight:800;}

  /* ===== THUMBNAILS ===== */
  .thumbs{position:absolute;left:466px;display:flex;gap:12px;}
  .thumbs .photo-frame{position:relative;}

  /* ===== NOTE ===== */
  .note{position:absolute;left:14px;display:flex;gap:14px;align-items:flex-start;width:446px;}
  .note .ni{width:44px;height:44px;flex:none;color:var(--navy);}
  .note .nt b{font-family:var(--head);font-weight:800;font-size:21px;color:var(--navy);}
  .note .nt p{font-family:var(--sans);font-weight:600;font-size:18px;color:var(--ink);line-height:1.28;margin-top:2px;}

  /* ===== FOOTER (pas di dalam shape navy pojok kiri bawah bg) ===== */
  .footer{position:absolute;left:34px;top:1463px;width:546px;height:66px;
    display:flex;align-items:center;gap:12px;z-index:5;}
  .footer svg{width:37px;height:37px;color:#fff;flex:none;}
  .footer span{font-family:var(--sans);font-weight:800;font-style:italic;font-size:20px;color:#fff;letter-spacing:.2px;line-height:1.18;text-wrap:balance;}
</style>
</head>
<body>
<div id="stage">
  <div id="canvas">

    <!-- HEADER -->
    <div class="logo-dn"><img src="${danantara}" alt="Danantara Indonesia"></div>

    <div class="corp">
      <span class="pin"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-5.6 7-11a7 7 0 0 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/></svg></span>
      <div class="ct">
        ${uptLine ? `<span class="u fitline" data-max="13" data-min="9" data-maxw="360">${esc(uptLine)}</span>` : ''}
        <b class="fitline" data-max="23" data-min="14" data-maxw="360">${esc(ultgLine || '-')}</b>
      </div>
    </div>

    <div class="logo"><img src="${logo}" alt="PLN"></div>

    <div class="t-pre fitline" data-max="30" data-min="20" data-maxw="600">LAPORAN PROGRESS</div>
    <div class="t-main fitline" data-max="48" data-min="34" data-maxw="600">PEKERJAAN</div>

    <div class="band-y"><span class="fitline" data-max="33" data-min="20" data-maxw="560">${esc(bandText)}</span></div>

    <div class="hdiv"></div>
    <div class="dt">
      <div class="row">
        <span class="ico">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="2.6" fill="currentColor"/><rect x="5.2" y="9.6" width="13.6" height="9.4" rx="1" fill="#fff"/><rect x="6.6" y="2.4" width="2.4" height="4.4" rx="1.2" fill="currentColor"/><rect x="15" y="2.4" width="2.4" height="4.4" rx="1.2" fill="currentColor"/><g fill="currentColor"><rect x="7" y="11.4" width="2.5" height="2.4" rx=".4"/><rect x="10.8" y="11.4" width="2.5" height="2.4" rx=".4"/><rect x="14.5" y="11.4" width="2.5" height="2.4" rx=".4"/><rect x="7" y="15" width="2.5" height="2.4" rx=".4"/><rect x="10.8" y="15" width="2.5" height="2.4" rx=".4"/></g></svg>
        </span>
        <div class="info"><span class="cap">TANGGAL</span><b>${esc(dateText)}</b></div>
      </div>
      <div class="row">
        <span class="ico">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><circle cx="12" cy="12" r="7.4" fill="#fff"/><path d="M12 7.4v5.1l3.3 2" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
        <div class="info"><span class="cap">WAKTU</span><b>${esc(timeText)}</b></div>
      </div>
    </div>

    <!-- PHOTOS (adaptif per jumlah) -->
    ${topPhotosHtml}

    <!-- LEFT INFO CARD -->
    <div class="card-left${(p.isPdkb || p.nomorProcedure || p.nomorIk) ? ' pdkb-docs' : ''}">
      <div class="irow">
        <div class="icol"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.34 10.19l1.41-1.41 2.12 2.12c1.17-1.17 1.17-3.07 0-4.24l-3.54-3.54-1.41 1.41V1.71l-.7-.71-3.54 3.54.71.71h2.83l-1.41 1.41 1.06 1.06-2.89 2.89-4.13-4.13V5.06L4.83 2.04 2 4.87 5.03 7.9h1.41l4.13 4.13-.85.85H7.6l-5.3 5.3c-.39.39-.39 1.02 0 1.41l2.12 2.12c.39.39 1.02.39 1.41 0l5.3-5.3v-2.12l5.15-5.15 1.06 1.06z"/></svg></div>
        <div class="itxt">
          <div class="lab">PEKERJAAN :</div>
          <div class="val fitbox" data-max="24" data-min="15" data-maxh="${(p.isPdkb || p.nomorProcedure || p.nomorIk) ? '84' : '98'}">${esc(p.namaPekerjaan || '-')}</div>
        </div>
      </div>
      <div class="sep"></div>

      <div class="irow">
        <div class="icol"><svg viewBox="0 0 24 24"><path d="M6 2.5h7.2L19 8.3V20a1.6 1.6 0 0 1-1.6 1.6H6A1.6 1.6 0 0 1 4.4 20V4.1A1.6 1.6 0 0 1 6 2.5z" fill="currentColor"/><path d="M13 2.6V8h5.4" fill="none" stroke="#eaf3fb" stroke-width="1.4"/><g stroke="#fff" stroke-width="1.7" stroke-linecap="round"><line x1="7.6" y1="12" x2="15.4" y2="12"/><line x1="7.6" y1="15" x2="15.4" y2="15"/><line x1="7.6" y1="18" x2="12.4" y2="18"/></g></svg></div>
        <div class="itxt">
          <div class="lab">NO WP :</div>
          <div class="val fitline" data-max="24" data-min="15" data-maxw="320">${esc(p.nomorWP || '-')}</div>
          ${(p.isPdkb || p.nomorProcedure) ? `
          <div class="sublab">NO PROCEDURE :</div>
          <div class="subval fitbox" data-max="17" data-min="10" data-maxh="36">${esc(p.nomorProcedure || '-')}</div>` : ''}
          ${(p.isPdkb || p.nomorIk) ? `
          <div class="sublab">NO IK :</div>
          <div class="subval fitbox" data-max="17" data-min="10" data-maxh="36">${esc(p.nomorIk || '-')}</div>` : ''}
        </div>
      </div>
      <div class="sep"></div>

      <div class="irow">
        <div class="icol"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 19c0-3.4 2.8-5.6 6.2-5.6s6.2 2.2 6.2 5.6z"/><circle cx="16.6" cy="9" r="2.7"/><path d="M14.8 19c.1-2.8 1.6-4.7 4-4.7 2.2 0 3.7 1.8 3.7 4.7z"/></svg></div>
        <div class="itxt">
          <div class="lab">PERSONIL :</div>
          <div class="pers">
            <div class="prow"><span class="av">{{AV0}}</span><span class="k">P. Pekerjaan</span><span>: ${esc(p.pPekerjaan || '-')}</span></div>
            <div class="prow"><span class="av">{{AV3}}</span><span class="k">P. Supervisi</span><span>: ${esc(p.pSupervisi || '-')}</span></div>
            <div class="prow"><span class="av">{{AV1}}</span><span class="k">P. K3</span><span>: ${esc(p.pK3 || '-')}</span></div>
            <div class="prow"><span class="av">{{AV2}}</span><span class="k">Piket GI</span><span>: ${esc(p.piketGi || '-')}</span></div>
          </div>
        </div>
      </div>
      <div class="sep"></div>

      <div class="irow" style="align-items:center;">
        <div class="icol"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="14" width="3.6" height="6" rx="1"/><rect x="9.2" y="10.5" width="3.6" height="9.5" rx="1"/><rect x="15.4" y="6.5" width="3.6" height="13.5" rx="1"/><path d="M3.5 11.5l5-4 3 2 7-6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.4 3h4v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
        <div class="itxt">
          <div class="lab">TOTAL PROGRESS :</div>
          <div class="tp">${total}%</div>
        </div>
      </div>
      <div class="sep"></div>

      <div class="irow" style="align-items:center;">
        <div class="icol"><svg viewBox="0 0 24 24"><circle cx="8.4" cy="8.4" r="3.4" fill="#f4b417"/><g stroke="#f4b417" stroke-width="1.7" stroke-linecap="round"><line x1="8.4" y1="1.8" x2="8.4" y2="3.4"/><line x1="3.4" y1="3.4" x2="4.5" y2="4.5"/><line x1="1.6" y1="8.4" x2="3.2" y2="8.4"/><line x1="3.4" y1="13.4" x2="4.5" y2="12.3"/><line x1="13.4" y1="3.4" x2="12.3" y2="4.5"/></g><path d="M8 20a4.2 4.2 0 0 1 0-8.4 5.4 5.4 0 0 1 10.3 1.3A3.6 3.6 0 0 1 18 20H8z" fill="currentColor"/></svg></div>
        <div class="itxt">
          <div class="lab">KONDISI CUACA :</div>
          <div class="val">${esc(p.cuaca || '-')}</div>
        </div>
      </div>
    </div>

    <!-- PROGRESS CARD -->
    <div class="card-right" id="cardRight">
      <div class="pr-head">
        <span class="gc"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.74 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.7.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.5.42h3.84c.25 0 .45-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.27.12.56.02.7-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg></span>
        <h3 class="fitline" data-max="31" data-min="20" data-maxw="400">PROGRESS PEKERJAAN</h3>
      </div>
      <div class="pr-list" id="prList"></div>
    </div>

    <!-- THUMBNAILS / foto bawah (adaptif) -->
    ${bottomPhotosHtml}

    <!-- NOTE -->
    <div class="note" id="note">
      <span class="ni"><svg viewBox="0 0 24 24"><rect x="4.5" y="4" width="15" height="18" rx="2.4" fill="currentColor"/><rect x="8.4" y="2.4" width="7.2" height="4" rx="1.4" fill="currentColor"/><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M7.4 11l1.4 1.4 2.2-2.4"/><line x1="12.6" y1="11.2" x2="16.4" y2="11.2"/><path d="M7.4 15.6l1.4 1.4 2.2-2.4"/><line x1="12.6" y1="15.8" x2="16.4" y2="15.8"/></g></svg></span>
      <div class="nt">
        <b>NOTE :</b>
        <p>${noteHtml}</p>
      </div>
    </div>

    <!-- FOOTER -->
    <div class="footer">
      <svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V5l8-3z" fill="#fff"/><path d="M8.3 12l2.6 2.6 4.8-5" stroke="#0d3f72" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>${esc(footerText)}</span>
    </div>

  </div>
</div>

<script>
  function avatar(helmet){
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#cfe2f4"/><path d="M5.2 13.4a6.8 6.8 0 0 1 13.6 0V15H5.2z" fill="#0d3f72"/><circle cx="12" cy="9.6" r="3.5" fill="#f0c8a0"/><path d="M7.8 8.6a4.2 4.2 0 0 1 8.4 0 .55.55 0 0 1-.55.55H8.35A.55.55 0 0 1 7.8 8.6z" fill="'+helmet+'"/></svg>';
  }
  document.body.innerHTML = document.body.innerHTML
    .replace('{{AV0}}', avatar('#e8392c'))
    .replace('{{AV3}}', avatar('#f4b417'))
    .replace('{{AV1}}', avatar('#2f7fd1'))
    .replace('{{AV2}}', avatar('#f2f4f7'));

  // Langkah progress dari data laporan
  const steps = ${JSON.stringify(stepData)};
  const NOTE_WIDE = ${noteWide ? 'true' : 'false'};   // note melebar ke area foto yg disembunyikan

  function buildProgress(){
    const card = document.getElementById('cardRight');
    const list = document.getElementById('prList');
    const lc = document.querySelector('.card-left');
    const n = Math.max(1, steps.length);   // tampilkan SEMUA langkah, auto-menyesuaikan
    const headerH = 74;
    const targetH = lc.offsetHeight;
    card.style.height = targetH + 'px';
    const rowH = (targetH - headerH) / n;
    const numSize = Math.max(22, Math.min(54, rowH * 0.66));
    const fontSize = Math.max(13, Math.min(29, rowH * 0.40));
    const numFont  = Math.max(13, Math.min(28, numSize * 0.50));

    list.innerHTML = steps.map(function(s,i){
      const right = s.done
        ? '<svg class="pchk" style="width:'+numSize+'px;height:'+numSize+'px;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#23a94b"/><path d="M6.4 12.3l3.6 3.6 7.1-7.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<span class="ppct" style="width:'+numSize+'px;height:'+numSize+'px;font-size:'+(numFont*0.78)+'px;">'+s.pct+'%</span>';
      return '<div class="pstep">'
        + '<span class="pnum" style="width:'+numSize+'px;height:'+numSize+'px;font-size:'+numFont+'px;">'+(i+1)+'</span>'
        + '<span class="ptxt" style="font-size:'+fontSize+'px;">'+s.t+'</span>'
        + right
        + '</div>';
    }).join('');

    // Auto-size semua ptxt agar muat dalam row height
    requestAnimationFrame(function() {
      list.querySelectorAll('.ptxt').forEach(function(el) {
        var step = el.closest('.pstep');
        if (step) fitPtxt(el, step.offsetHeight);
      });
    });

    const cardBottom = lc.offsetTop + targetH;
    const thumbs = document.getElementById('thumbs');
    if (thumbs) {
      const ty = cardBottom + 12;
      const FOOTER_TOP = 1452;           // batas atas shape footer navy (bg)
      let th = Math.max(78, Math.min(200, FOOTER_TOP - ty));
      thumbs.style.top = ty + 'px';
      const frames = thumbs.querySelectorAll('.photo-frame');
      const cnt = frames.length || 1;
      const tw = cnt <= 1 ? 550 : (550 - 12 * (cnt - 1)) / cnt;   // 1 besar / 2 kecil
      frames.forEach(function(f){ f.style.width = tw + 'px'; f.style.height = th + 'px'; });
    }
    // NOTE: posisikan di bawah kartu kiri lalu AUTO-FIT font agar tak terpotong footer.
    const note = document.getElementById('note');
    if (note) {
      const ny = cardBottom + 12;
      note.style.top = ny + 'px';
      const NOTE_BOTTOM = 1450;                 // batas atas shape footer navy
      const avail = NOTE_BOTTOM - ny;
      const pEl = note.querySelector('.nt p');
      const nt = note.querySelector('.nt');
      if (NOTE_WIDE && nt && pEl) {
        // Foto pojok kanan-bawah disembunyikan → note jadi 2 KOLOM. Isi kolom kiri
        // dulu (column-fill:auto), lanjutannya mengalir ke kolom kanan (area foto tadi).
        note.style.width = '1002px';
        nt.style.columnCount = '2';
        nt.style.columnGap = '28px';
        nt.style.columnFill = 'auto';
        nt.style.height = Math.max(0, avail) + 'px';
        if (avail > 0) {
          let fs = 18; pEl.style.fontSize = fs + 'px'; let g = 0;
          // kecilkan font sampai isi muat 2 kolom (tak meluap ke kolom ke-3)
          while (fs > 9 && nt.scrollWidth > nt.clientWidth + 1 && g < 120) { fs -= 0.5; pEl.style.fontSize = fs + 'px'; g++; }
        }
      } else if (pEl && avail > 0) {
        let fs = 18; pEl.style.fontSize = fs + 'px'; let g = 0;
        while (fs > 9 && note.offsetHeight > avail && g < 80) { fs -= 0.5; pEl.style.fontSize = fs + 'px'; g++; }
      }
    }
  }

  function fitLine(el){
    const max=+el.dataset.max, min=+el.dataset.min||10, maxw=+el.dataset.maxw;
    let s=max; el.style.fontSize=s+'px'; let g=0;
    while(s>min && el.scrollWidth>maxw && g<240){ s-=0.5; el.style.fontSize=s+'px'; g++; }
  }
  function fitBox(el){
    const max=+el.dataset.max, min=+el.dataset.min||10, maxh=+el.dataset.maxh;
    let s=max; el.style.fontSize=s+'px'; let g=0;
    while(s>min && el.scrollHeight>maxh && g<240){ s-=0.5; el.style.fontSize=s+'px'; g++; }
  }
  function fitAll(){
    document.querySelectorAll('.fitline').forEach(fitLine);
    document.querySelectorAll('.fitbox').forEach(fitBox);
  }

  function fitStage(){
    const c = document.getElementById('canvas');
    const s = Math.min(window.innerWidth/1024, window.innerHeight/1536);
    c.style.transform = 'scale('+s+')';
  }

  // Auto-size progress text agar muat dalam row height
  function fitPtxt(el, maxH) {
    if (!el || maxH <= 0) return;
    let fs = parseFloat(el.style.fontSize) || 13;
    el.style.fontSize = fs + 'px';
    let g = 0;
    // small step: check if content exceeds maxH, shrink until fits or hits min
    while (fs > 9 && el.scrollHeight > maxH && g < 80) {
      fs = Math.max(9, fs - 0.5);
      el.style.fontSize = fs + 'px';
      g++;
    }
  }

  // Terapkan framing (cover + zoom + geser) tiap foto sesuai data-s/x/y.
  function applyFrames(){
    document.querySelectorAll('.ps-clip').forEach(function(clip){
      var img=clip.querySelector('img.ps'); if(!img) return;
      var iw=img.naturalWidth, ih=img.naturalHeight, fw=clip.clientWidth, fh=clip.clientHeight;
      if(!iw||!ih||!fw||!fh) return;
      var s=parseFloat(img.getAttribute('data-s'))||1;
      var x=parseFloat(img.getAttribute('data-x'))||0;
      var y=parseFloat(img.getAttribute('data-y'))||0;
      var base=Math.max(fw/iw, fh/ih), k=base*s;
      img.style.width=(iw*k/fw*100)+'%';
      img.style.height=(ih*k/fh*100)+'%';
      img.style.left=(50+x)+'%';
      img.style.top=(50+y)+'%';
    });
  }
  document.querySelectorAll('img.ps').forEach(function(im){ im.addEventListener('load', applyFrames); });
  function run(){ fitAll(); buildProgress(); applyFrames(); fitStage(); window.__flyerReady = true; }
  window.__run = run;
  window.addEventListener('resize', fitStage);
  if(document.fonts && document.fonts.ready){ document.fonts.ready.then(run); }
  window.addEventListener('load', run);
  run();
</script>
</body>
</html>`
}
