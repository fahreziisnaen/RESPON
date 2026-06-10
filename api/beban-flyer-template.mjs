// Template flyer "Rekap Beban" — DETERMINISTIK (HTML/CSS + Puppeteer screenshot).
// Recreate dari desain Claude Design (Flyer Beban.html). Ukuran 1024×1536, root #canvas.
// Semua angka/teks diisi dari data rekap proyek; tidak ada AI image generation.

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// Angka MW besar: 1 desimal pakai titik → "2610.9"
const mw1 = (v) => (Number(v) || 0).toFixed(1)
// Persen gaya Indonesia (koma) → "72,6%"
const pct = (v) => {
  const n = Number(v) || 0
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1)
  return s.replace('.', ',') + '%'
}
// Daya bertanda, koma desimal → "-136 MW" / "-42,5 MW"
const dayaMW = (v) => {
  const n = Number(v) || 0
  const sign = n > 0 ? '+' : ''
  const body = Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',')
  return `${sign}${body} MW`
}

// Nama bay multi-baris: pecah setelah "… kV", lalu tambahkan "(GI)".
const descLines = (nama, gi) => {
  const safe = esc(nama).replace(/(\bkVA?)\s+/i, '$1<br>')
  return `${safe}<br>(${esc(gi)})`
}

// Rekomendasi: tebalkan klausa sebelum " — ".
const recHtml = (text) => {
  const t = String(text ?? '')
  const i = t.indexOf(' — ')
  if (i >= 0) return `<b>${esc(t.slice(0, i))}</b> — ${esc(t.slice(i + 3))}`
  return esc(t)
}

const WARN_SVG = `<svg class="warn" viewBox="0 0 44 44"><path d="M22 6L40 37H4L22 6z" fill="#ffce00"/><rect x="20" y="17" width="4" height="11" rx="2" fill="#5b4500"/><circle cx="22" cy="32" r="2.3" fill="#5b4500"/></svg>`

/**
 * @param {object} d  data flyer (lihat src/lib/beban-flyer.ts → BebanFlyerData)
 * @param {object} assets { bg, logo, respon, font } data-URI base64
 */
export function buildBebanFlyerHtml(d, assets = {}) {
  const al = d.aliran || { masuk: 0, keluar: 0, trafo: 0 }
  const t = d.tertinggi || {}
  const recs = (d.recommendations || []).slice(0, 2)

  const recItems = recs.map((text, i) => `
        <div class="rec-item">
          <div class="rec-ic ${i === 0 ? 'amber' : 'blue'}">
            ${i === 0
              ? `<svg viewBox="0 0 30 30"><path d="M15 4L28 26H2L15 4z" fill="#fff"/><rect x="13.3" y="12" width="3.4" height="8" rx="1.7" fill="#f5a623"/><circle cx="15" cy="23" r="1.8" fill="#f5a623"/></svg>`
              : `<svg viewBox="0 0 30 30"><rect x="4" y="16" width="5" height="9" rx="1.2" fill="#fff"/><rect x="12.5" y="10" width="5" height="15" rx="1.2" fill="#fff"/><rect x="21" y="5" width="5" height="20" rx="1.2" fill="#fff"/></svg>`}
          </div>
          <div class="rec-txt">${recHtml(text)}</div>
        </div>`).join('\n        <hr class="rec-sep">\n')

  // Kartu TERTINGGI — penghantar / trafo / suhu (sembunyikan bila data tak ada)
  const pen = t.penghantar
  const trf = t.trafo
  const suh = t.suhu
  const penCard = pen ? `
          <div class="hcard blue">
            <div class="hc-head">
              <div class="hc-ic"><svg viewBox="0 0 54 64" fill="none" stroke="#138a96" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M27 4v56"/><path d="M14 60l13-44 13 44"/><path d="M18 46h18M21 34h12M23 24h8"/><path d="M14 60l8-8M40 60l-8-8M27 38l-9 8M27 38l9 8"/><path d="M6 16h12M36 16h12" stroke-width="2.4"/><path d="M9 16v5M15 16v5M39 16v5M45 16v5"/></svg></div>
              <div class="hc-name">PENGHANTAR</div>
            </div>
            <div class="hc-desc">${descLines(pen.nama, pen.gi)}</div>
            <hr class="hc-rule">
            <div class="hc-foot">
              <div class="hc-val"><span class="big">${pct(pen.persen)}</span><span class="sub">/ ${dayaMW(pen.daya)}</span></div>
              ${pen.warn ? WARN_SVG : ''}
            </div>
          </div>` : ''
  const trfCard = trf ? `
          <div class="hcard red">
            <div class="hc-head">
              <div class="hc-ic"><svg viewBox="0 0 54 64" fill="none" stroke="#e22a2f" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><rect x="13" y="20" width="28" height="30" rx="2"/><path d="M18 20v-4a4 4 0 018 0v4M28 20v-4a4 4 0 018 0v4"/><circle cx="22" cy="14" r="2.4" fill="#e22a2f" stroke="none"/><circle cx="32" cy="14" r="2.4" fill="#e22a2f" stroke="none"/><path d="M18 27h18M18 33h18M18 39h18M18 45h18"/><path d="M13 50l-4 6M41 50l4 6"/></svg></div>
              <div class="hc-name">TRAFO</div>
            </div>
            <div class="hc-desc">${descLines(trf.nama, trf.gi)}</div>
            <hr class="hc-rule">
            <div class="hc-foot">
              <div class="hc-val"><span class="big">${pct(trf.persen)}</span><span class="sub">/ ${dayaMW(trf.daya)}</span></div>
              ${trf.warn ? WARN_SVG : ''}
            </div>
          </div>` : ''
  const suhCard = suh ? `
          <div class="hcard amber">
            <div class="hc-head">
              <div class="hc-ic"><svg viewBox="0 0 54 64" fill="none" stroke="#f39d12" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M22 36V14a5 5 0 0110 0v22a9 9 0 11-10 0z"/><circle cx="27" cy="46" r="5" fill="#f39d12" stroke="none"/><path d="M27 46V24" stroke-width="2.4"/><path d="M32 20h4M32 26h4M32 32h4"/></svg></div>
              <div class="hc-name">SUHU TRAFO</div>
            </div>
            <div class="hc-desc">${descLines(suh.nama, suh.gi)}</div>
            <hr class="hc-rule">
            <div class="hc-foot">
              <div class="hc-val"><span class="big">${esc(String(Math.round(suh.value)))}°C</span><span class="lbl">${esc(suh.metric)}</span></div>
            </div>
          </div>` : ''

  const fontFace = assets.font
    ? `@font-face{font-family:'MontserratEmb';src:url('${assets.font}') format('truetype');font-weight:100 900;font-display:block;}`
    : ''
  const montStack = assets.font ? `'MontserratEmb','Montserrat',sans-serif` : `'Montserrat',sans-serif`

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800;900&family=Open+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  ${fontFace}
  :root{
    --navy:#0a4a52;--blue:#138a96;--blue-deep:#0c6f7c;
    --blue-banner1:#14909d;--blue-banner2:#0b6571;
    --yellow:#ffce00;--green:#1ba84f;--green-text:#1ba84f;
    --amber:#f5a623;--amber-text:#f39d12;--red:#e22a2f;
    --ink:#1f2d3d;--muted:#3c4a5a;
  }
  *{box-sizing:border-box;margin:0;padding:0;}
  html,body{background:#5a6470;font-family:'Open Sans','Segoe UI','Liberation Sans',Arial,sans-serif;}
  #canvas{
    position:relative;width:1024px;height:1536px;
    background:#ffffff url('${assets.bg || ''}') center/cover no-repeat;
    overflow:hidden;
  }
  .content{padding:40px 56px 0;display:flex;flex-direction:column;transform-origin:top center;}
  .logo-row{display:flex;align-items:center;justify-content:space-between;width:100%;}
  .logo-danantara{height:48px;display:block;}
  .logo{height:50px;display:block;}
  .header-row{display:block;margin-top:14px;}
  .head-left{width:470px;}
  .head-map{position:absolute;top:104px;right:44px;width:440px;display:flex;align-items:flex-start;justify-content:center;z-index:0;}
  .head-map img{width:100%;height:auto;display:block;}
  .title-wrap{margin-top:6px;}
  .t-rekap{font-family:${montStack};font-weight:900;font-size:60px;line-height:.92;letter-spacing:-1px;color:var(--navy);}
  .t-ultg{font-family:${montStack};font-weight:800;font-size:33px;line-height:1;letter-spacing:-.5px;color:var(--blue);margin-top:4px;}
  .t-upt{font-family:${montStack};font-weight:700;font-size:19px;line-height:1;letter-spacing:.3px;color:var(--blue-deep);margin-top:6px;}
  .infobar{margin-top:18px;align-self:flex-start;display:flex;align-items:stretch;gap:0;background:#fff;border:1.5px solid #e3e9f2;border-radius:18px;padding:13px 22px;box-shadow:0 10px 30px rgba(12,80,90,.07);}
  .info-cell{display:flex;align-items:center;gap:13px;padding:0 22px;}
  .info-cell:first-child{padding-left:4px;}
  .info-divider{width:1.5px;background:#dde6e7;margin:4px 0;}
  .info-ic{width:48px;height:48px;border-radius:12px;background:var(--blue-deep);display:flex;align-items:center;justify-content:center;flex:none;}
  .info-ic svg{width:27px;height:27px;}
  .info-big{font-family:${montStack};font-weight:800;font-size:24px;color:var(--navy);line-height:1.05;}
  .info-sub{font-weight:600;font-size:16px;color:#5a6678;margin-top:2px;}
  .section{width:100%;position:relative;z-index:2;}
  .section.status{margin-top:46px;}
  .section.high{margin-top:14px;}
  .section.rec{margin-top:24px;}
  .sec-head{display:flex;align-items:center;position:relative;z-index:3;}
  .sec-banner{display:inline-flex;align-items:center;gap:14px;background:linear-gradient(100deg,var(--blue-banner1),var(--blue-banner2));padding:11px 26px 11px 13px;border-radius:13px;box-shadow:0 8px 18px rgba(20,50,120,.18);}
  .sec-badge{width:38px;height:38px;border-radius:9px;background:rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center;flex:none;}
  .sec-badge svg{width:22px;height:22px;}
  .sec-title{font-family:${montStack};font-weight:800;font-size:27px;color:#fff;letter-spacing:.3px;}
  .sec-line{flex:1;height:2px;background:#bcdde0;margin-left:4px;position:relative;}
  .sec-line::before{content:"";position:absolute;left:14px;top:-3px;width:14px;height:8px;border-radius:4px;background:var(--blue-banner1);}
  .sec-dot{width:11px;height:11px;border-radius:50%;border:3px solid var(--blue);background:#fff;margin-left:-1px;flex:none;}
  .panel{background:rgba(247,249,253,.82);border:1.5px solid #e7edf6;border-radius:22px;margin-top:-20px;padding:38px 26px 24px;}
  .flow-cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;}
  .fcol{border-radius:18px;padding:30px 26px 30px;display:flex;flex-direction:column;align-items:center;text-align:center;border:1.5px solid;}
  .fcol.in{background:#eef6ee;border-color:#cfe6d3;}
  .fcol.out{background:#fdf1f1;border-color:#f3d4d4;}
  .fcol.trafo{background:#eaf6f7;border-color:#cce8eb;}
  .fcol-ic{width:66px;height:66px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin-bottom:16px;}
  .fcol.in .fcol-ic{background:#1ba84f;}
  .fcol.out .fcol-ic{background:#e22a2f;}
  .fcol.trafo .fcol-ic{background:var(--blue-deep);}
  .fcol-ic svg{width:36px;height:36px;}
  .fcol-name{font-family:${montStack};font-weight:800;font-size:23px;letter-spacing:.2px;margin-bottom:14px;}
  .fcol.in .fcol-name{color:var(--green-text);}
  .fcol.out .fcol-name{color:var(--red);}
  .fcol.trafo .fcol-name{color:var(--blue);}
  .fcol-val{font-family:${montStack};font-weight:900;font-size:46px;line-height:1;color:var(--navy);}
  .fcol-unit{font-family:${montStack};font-weight:700;font-size:23px;color:var(--navy);margin-left:4px;}
  .fcol.in .fcol-val,.fcol.in .fcol-unit{color:var(--green-text);}
  .fcol.out .fcol-val,.fcol.out .fcol-unit{color:var(--red);}
  .fcol.trafo .fcol-val,.fcol.trafo .fcol-unit{color:var(--blue);}
  .fcol-sub{font-weight:600;font-size:18px;color:#5a6678;margin-top:12px;}
  .high-cards{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;}
  .hcard{border-radius:16px;padding:24px 22px 26px;}
  .hcard.blue{background:#eaf6f7;}
  .hcard.red{background:#fdf2f2;}
  .hcard.amber{background:#fef8ee;}
  .hc-head{display:flex;align-items:center;gap:14px;margin-bottom:14px;}
  .hc-ic{width:54px;height:62px;flex:none;display:flex;align-items:center;justify-content:center;}
  .hc-name{font-family:${montStack};font-weight:800;font-size:23px;}
  .blue .hc-name{color:var(--blue);}
  .red .hc-name{color:var(--red);}
  .amber .hc-name{color:var(--amber-text);}
  .hc-desc{font-size:17px;font-weight:600;color:#3a4757;line-height:1.4;min-height:70px;}
  .hc-rule{border:none;border-top:1.5px dashed #cfd8e6;margin:8px 0 14px;}
  .hc-foot{display:flex;align-items:flex-end;justify-content:space-between;}
  .hc-val{font-family:${montStack};font-weight:800;}
  .hc-val .big{font-size:42px;line-height:1;}
  .hc-val .sub{font-size:22px;display:block;margin-top:4px;}
  .blue .hc-val{color:var(--blue);}
  .red .hc-val{color:var(--red);}
  .amber .hc-val .big{color:var(--amber-text);}
  .amber .hc-val .lbl{font-size:18px;font-weight:700;color:var(--amber-text);display:block;margin-top:4px;}
  .warn{width:42px;height:42px;flex:none;}
  .rec-panel{background:rgba(247,249,253,.85);border:1.5px solid #e7edf6;border-radius:22px;margin-top:-20px;padding:30px 36px 22px;}
  .rec-item{display:flex;align-items:flex-start;gap:20px;}
  .rec-ic{width:50px;height:50px;border-radius:13px;flex:none;display:flex;align-items:center;justify-content:center;}
  .rec-ic.amber{background:var(--amber);}
  .rec-ic.blue{background:var(--blue-deep);}
  .rec-txt{font-size:18px;color:#3a4757;font-weight:500;line-height:1.4;padding-top:2px;}
  .rec-txt b{font-weight:800;color:var(--navy);}
  .rec-sep{border:none;border-top:1.5px dashed #cfd8e6;margin:11px 0;}
  .footer{position:absolute;bottom:22px;left:0;width:1024px;padding:0 50px 0 18px;display:flex;align-items:center;justify-content:space-between;height:62px;}
  .foot-left{display:flex;align-items:center;gap:12px;}
  .respon-logo{width:54px;height:54px;border-radius:12px;flex:none;display:block;box-shadow:0 3px 10px rgba(0,0,0,.22);}
  .foot-left span{font-family:${montStack};font-weight:600;font-size:21px;color:#fff;}
  .foot-right{display:flex;align-items:center;gap:18px;}
  .foot-note{font-family:${montStack};font-weight:800;font-size:19px;color:var(--navy);letter-spacing:.3px;}
  .foot-vbar{width:2px;height:34px;background:#9fb0cc;}
</style>
</head>
<body>
  <div id="canvas">
    <div class="content">

    <div class="logo-row">
      ${assets.danantara ? `<img class="logo-danantara" src="${assets.danantara}" alt="Danantara Indonesia">` : '<span></span>'}
      <img class="logo" src="${assets.logo || ''}" alt="PLN">
    </div>

    <div class="header-row">
      <div class="head-left">
        <div class="title-wrap">
          <div class="t-rekap">REKAP BEBAN</div>
          <div class="t-ultg">${esc(d.subtitle || '')}</div>
          ${d.upt ? `<div class="t-upt">${esc(d.upt)}</div>` : ''}
        </div>

        <div class="infobar">
          <div class="info-cell">
            <div class="info-ic"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><line x1="3" y1="9.5" x2="21" y2="9.5"/><line x1="8" y1="2.5" x2="8" y2="6"/><line x1="16" y1="2.5" x2="16" y2="6"/><circle cx="8" cy="14" r="1.1" fill="#fff" stroke="none"/><circle cx="12" cy="14" r="1.1" fill="#fff" stroke="none"/><circle cx="16" cy="14" r="1.1" fill="#fff" stroke="none"/><circle cx="8" cy="17.6" r="1.1" fill="#fff" stroke="none"/><circle cx="12" cy="17.6" r="1.1" fill="#fff" stroke="none"/></svg></div>
            <div>
              <div class="info-big">${esc(d.tanggalText || '')}</div>
              <div class="info-sub">${esc(d.waktuText || '')}</div>
            </div>
          </div>
          <div class="info-divider"></div>
          <div class="info-cell">
            <div class="info-ic"><svg viewBox="0 0 24 24"><rect x="3" y="13" width="4" height="7" rx="1" fill="#fff"/><rect x="10" y="8" width="4" height="12" rx="1" fill="#fff"/><rect x="17" y="4" width="4" height="16" rx="1" fill="#fff"/></svg></div>
            <div>
              <div class="info-big">${esc(String(d.giCount ?? 0))} GI</div>
              <div class="info-sub">${esc(String(d.dataCount ?? 0))} DATA</div>
            </div>
          </div>
        </div>
      </div>
      ${assets.peta ? `<div class="head-map"><img src="${assets.peta}" alt="Peta ULTG"></div>` : ''}
    </div>

    <!-- ALIRAN DAYA -->
    <div class="section status">
      <div class="sec-head">
        <div class="sec-banner">
          <div class="sec-badge"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10H13l0-8z" fill="#fff" stroke="none"/></svg></div>
          <div class="sec-title">ALIRAN DAYA</div>
        </div>
        <div class="sec-line"></div>
        <div class="sec-dot"></div>
      </div>
      <div class="panel">
        <div class="flow-cols">
          <div class="fcol in">
            <div class="fcol-ic"><svg viewBox="0 0 36 36" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6v18"/><path d="M10 16l8 8 8-8"/><path d="M7 29h22"/></svg></div>
            <div class="fcol-name">TOTAL MASUK</div>
            <div><span class="fcol-val">${mw1(al.masuk)}</span><span class="fcol-unit">MW</span></div>
            <div class="fcol-sub">dari transmisi</div>
          </div>
          <div class="fcol out">
            <div class="fcol-ic"><svg viewBox="0 0 36 36" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 30V12"/><path d="M10 20l8-8 8 8"/><path d="M7 7h22"/></svg></div>
            <div class="fcol-name">TOTAL KELUAR</div>
            <div><span class="fcol-val">${mw1(al.keluar)}</span><span class="fcol-unit">MW</span></div>
            <div class="fcol-sub">ke transmisi</div>
          </div>
          <div class="fcol trafo">
            <div class="fcol-ic"><svg viewBox="0 0 36 36" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><rect x="9" y="12" width="18" height="19" rx="2"/><path d="M13 12V9a3 3 0 016 0M19 12V9a3 3 0 016 0"/><path d="M13 18h10M13 23h10M13 28h10"/></svg></div>
            <div class="fcol-name">TOTAL TRAFO</div>
            <div><span class="fcol-val">${mw1(al.trafo)}</span><span class="fcol-unit">MW</span></div>
            <div class="fcol-sub">ke distribusi</div>
          </div>
        </div>
      </div>
    </div>

    <!-- TERTINGGI HARI INI -->
    <div class="section high">
      <div class="sec-head">
        <div class="sec-banner">
          <div class="sec-badge"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/></svg></div>
          <div class="sec-title">TERTINGGI HARI INI</div>
        </div>
        <div class="sec-line"></div>
        <div class="sec-dot"></div>
      </div>
      <div class="panel" style="padding-top:46px;">
        <div class="high-cards">${penCard}${trfCard}${suhCard}
        </div>
      </div>
    </div>

    <!-- REKOMENDASI -->
    <div class="section rec">
      <div class="sec-head">
        <div class="sec-banner">
          <div class="sec-badge"><svg viewBox="0 0 24 24" fill="#fff"><path d="M9 21h6v-1.5H9V21zm3-19a7 7 0 00-4 12.7V17h8v-2.3A7 7 0 0012 2z"/></svg></div>
          <div class="sec-title">REKOMENDASI</div>
        </div>
        <div class="sec-line"></div>
        <div class="sec-dot"></div>
      </div>
      <div class="rec-panel">
        ${recItems || '<div class="rec-txt">Seluruh GI dalam rentang normal. Lanjutkan monitoring rutin.</div>'}
      </div>
    </div>

    </div>

    <!-- FOOTER -->
    <div class="footer">
      <div class="foot-left">
        <img class="respon-logo" src="${assets.respon || ''}" alt="RESPON">
        <span>Generated by RESPON</span>
      </div>
      <div class="foot-right">
        ${d.lampiran ? `<span class="foot-note">${esc(d.lampiran)}</span><span class="foot-vbar"></span>` : ''}
        <svg width="118" height="56" viewBox="0 0 118 56" fill="none" stroke="#138a96" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
          <path d="M14 54V10M9 54l5-30 5 30M11 44h6M10 36h8M12 26h4"/>
          <path d="M14 10l-4 3M14 10l4 3"/>
          <path d="M55 54V6M48 54l7-44 7 44M51 46h8M50 38h10M52 28h6M53 18h4"/>
          <path d="M55 6l-5 3M55 6l5 3"/>
          <path d="M98 54V14M91 54l7-32 7 32M94 46h8M93 38h10M95 30h6"/>
          <path d="M98 14l-5 3M98 14l5 3M84 22h28"/>
        </svg>
      </div>
    </div>
  </div>

  <script>
    // Safety-net: bila konten melebihi area (akan menabrak footer), skala turun sedikit.
    window.__run = function(){
      var content = document.querySelector('.content');
      if(!content) return;
      content.style.transform='';
      var rect = content.getBoundingClientRect();
      var limit = 1438; // px — batas atas footer
      if(rect.height > limit){
        var scale = limit / rect.height;
        content.style.transform = 'scale('+scale+')';
      }
    };
  </script>
</body>
</html>`
}
