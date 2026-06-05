import { format, parseISO } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import type { LaporanPekerjaanFormData } from '../../types'

/**
 * Flyer visual Laporan Progress Pekerjaan — dirender di layar (versi web) dan
 * di-screenshot jadi PNG di server untuk dikirim ke WhatsApp.
 * Semua gaya pakai inline-style + ikon SVG (BUKAN emoji) agar hasil clone
 * berdiri sendiri tanpa Tailwind dan tetap tampil di chromium server (tanpa font emoji).
 */

const BLUE = '#0b4da2'
const BLUE_DARK = '#073a7a'
const BLUE_LIGHT = '#e8f1fb'
const GOLD = '#f5b301'
const GREEN = '#16a34a'
const INK = '#1f2937'
const MUTED = '#6b7280'

const fmtTanggal = (s: string) => {
  try { return format(parseISO(s), 'EEEE, d MMMM yyyy', { locale: idLocale }) } catch { return s }
}

// ── Ikon SVG (stroke, currentColor) ──────────────────────────────
function Svg({ d, size = 20, color = INK, fill }: { d: string | string[]; size?: number; color?: string; fill?: string }) {
  const paths = Array.isArray(d) ? d : [d]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ?? 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
      {paths.map((p, i) => <path key={i} d={p} />)}
    </svg>
  )
}
const IC = {
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.1 2.1-2.3-.6-.6-2.3z',
  doc: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M16 13H8', 'M16 17H8', 'M10 9H8'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  users: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  trend: ['M22 7 13.5 15.5 8.5 10.5 2 17', 'M16 7h6v6'],
  cloud: 'M17.5 19a4.5 4.5 0 0 0 0-9 6 6 0 0 0-11.6 1.5A4 4 0 0 0 6 19z',
  calendar: ['M21 4H3v18h18V4z', 'M8 2v4', 'M16 2v4', 'M3 10h18'],
  pin: ['M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z', 'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  clipboard: ['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2', 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z', 'M8 12h8', 'M8 16h6'],
  note: ['M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', 'M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z'],
  check: 'M20 6 9 17l-5-5',
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4'],
  alert: ['M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z', 'M12 9v4', 'M12 17h.01'],
}

/** Logo PLN sederhana (kotak kuning + petir merah) sebagai SVG inline. */
function PlnLogo() {
  return (
    <svg width="46" height="58" viewBox="0 0 46 58" style={{ display: 'block' }}>
      <rect x="1" y="1" width="44" height="56" rx="6" fill="#fdb913" stroke="#e6a800" strokeWidth="1" />
      <path d="M26 7 L13 32 L21 32 L18 51 L33 24 L24 24 Z" fill="#e2231a" stroke="#b71c12" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  )
}

const ChipIcon = ({ icon, bg, color }: { icon: keyof typeof IC; bg: string; color: string }) => (
  <div style={{ width: 36, height: 36, borderRadius: 10, background: bg, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <Svg d={IC[icon]} color={color} size={19} />
  </div>
)

function InfoRow({ icon, bg, color, label, children }: { icon: keyof typeof IC; bg: string; color: string; label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '11px 0', borderBottom: '1px solid #eef2f7' }}>
      <ChipIcon icon={icon} bg={bg} color={color} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.5, color: MUTED, textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: 14.5, color: INK, fontWeight: 600, marginTop: 2, lineHeight: 1.35 }}>{children}</div>
      </div>
    </div>
  )
}

interface Props { form: LaporanPekerjaanFormData }

export function PekerjaanFlyer({ form }: Props) {
  const items = form.items.filter(i => i.pekerjaan.trim())
  const totalProgress = items.length
    ? Math.round(items.reduce((s, i) => s + Number(i.persentase || 0), 0) / items.length)
    : 0
  const selesai = totalProgress >= 100

  const photos = form.photoUrls.slice(0, 4)
  const hero = photos.slice(0, 2)
  const thumbs = photos.slice(2)

  const headerRight = [form.uptUltg, form.bidangLaporan ? `BID. ${form.bidangLaporan.toUpperCase()}` : ''].filter(Boolean)

  return (
    <div id="flyer-root" style={{
      width: 1024, background: '#fff', fontFamily: 'Arial, Helvetica, sans-serif',
      color: INK, overflow: 'hidden',
    }}>
      {/* ── Header ── */}
      <div style={{ background: `linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DARK} 100%)`, padding: '22px 30px 26px', color: '#fff' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {/* Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ background: '#fff', borderRadius: 10, padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <PlnLogo />
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 900, letterSpacing: 1, lineHeight: 1 }}>PLN</div>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 0.5, opacity: 0.9, marginTop: 3 }}>UIT JAWA TIMUR</div>
            </div>
          </div>
          {/* UPT/ULTG/Bidang */}
          <div style={{ textAlign: 'right' }}>
            {headerRight.map((t, i) => (
              <div key={i} style={{ fontSize: i === 0 ? 14 : 12.5, fontWeight: i === 0 ? 800 : 600, opacity: i === 0 ? 1 : 0.92, marginTop: i ? 2 : 0, textTransform: 'uppercase' }}>{t}</div>
            ))}
          </div>
        </div>

        {/* Title + date */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, marginTop: 20 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'inline-block', background: GOLD, color: BLUE_DARK, fontSize: 11.5, fontWeight: 900, letterSpacing: 1, padding: '3px 10px', borderRadius: 5, textTransform: 'uppercase' }}>
              Laporan Progress Pekerjaan{form.tipe === 'kritikal' ? ' — Kritikal' : ''}
            </div>
            <div style={{ fontSize: 27, fontWeight: 900, lineHeight: 1.18, marginTop: 10, textTransform: 'uppercase' }}>
              {form.namaPekerjaan || 'Nama Pekerjaan Belum Diisi'}
            </div>
            {form.lokasi && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: GOLD, marginTop: 8, textTransform: 'uppercase' }}>
                <Svg d={IC.pin} color={GOLD} size={17} /> {form.lokasi}
              </div>
            )}
          </div>
          <div style={{ background: 'rgba(255,255,255,0.13)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 12, padding: '12px 16px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 7, fontSize: 13.5, fontWeight: 800 }}>
              <Svg d={IC.calendar} color="#fff" size={16} /> {fmtTanggal(form.timestamp)}
            </div>
            {form.waktuLaporan && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 7, fontSize: 13, fontWeight: 700, opacity: 0.92, marginTop: 6 }}>
                <Svg d={IC.clock} color="#fff" size={16} /> Jam {form.waktuLaporan} WIB
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Foto ── */}
      {photos.length > 0 && (
        <div style={{ padding: '14px 30px 0' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {hero.map((url, i) => (
              <div key={i} style={{ flex: 1, height: 230, borderRadius: 12, overflow: 'hidden', background: '#eef2f7' }}>
                <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </div>
            ))}
          </div>
          {thumbs.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              {thumbs.map((url, i) => (
                <div key={i} style={{ flex: 1, height: 120, borderRadius: 10, overflow: 'hidden', background: '#eef2f7' }}>
                  <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Body ── */}
      <div style={{ display: 'flex', gap: 22, padding: '18px 30px 24px' }}>
        {/* Kiri — info */}
        <div style={{ width: 420, flexShrink: 0 }}>
          <InfoRow icon="wrench" bg="#dbeafe" color={BLUE} label="Pekerjaan">{form.namaPekerjaan || '—'}</InfoRow>
          <InfoRow icon="doc" bg="#e0e7ff" color="#4f46e5" label="No. Working Permit">{form.nomorWP || '—'}</InfoRow>
          <InfoRow icon="clock" bg="#fef3c7" color="#b45309" label="Jam">{form.waktuLaporan ? `${form.waktuLaporan} WIB` : '—'}</InfoRow>
          <InfoRow icon="users" bg="#dcfce7" color={GREEN} label="Personil">
            <div style={{ display: 'grid', gap: 2 }}>
              <span>P. Pekerjaan : <b>{form.pPekerjaan || '—'}</b></span>
              <span>P. K3 : <b>{form.pK3 || '—'}</b></span>
              <span>Piket GI : <b>{form.piketGi || '—'}</b></span>
            </div>
          </InfoRow>

          {/* Total progress */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '14px 0 12px', borderBottom: '1px solid #eef2f7' }}>
            <ChipIcon icon="trend" bg={selesai ? '#dcfce7' : '#dbeafe'} color={selesai ? GREEN : BLUE} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.5, color: MUTED, textTransform: 'uppercase' }}>Total Progress</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                <div style={{ fontSize: 30, fontWeight: 900, color: selesai ? GREEN : BLUE, lineHeight: 1 }}>{totalProgress}%</div>
                <div style={{ flex: 1, height: 10, borderRadius: 6, background: '#eef2f7', overflow: 'hidden' }}>
                  <div style={{ width: `${totalProgress}%`, height: '100%', background: selesai ? GREEN : BLUE, borderRadius: 6 }} />
                </div>
              </div>
            </div>
          </div>

          <InfoRow icon="cloud" bg="#e0f2fe" color="#0284c7" label="Kondisi Cuaca">{form.cuaca || '—'}</InfoRow>
          {form.keterangan && (
            <div style={{ marginTop: 12, background: BLUE_LIGHT, border: '1px solid #cfe0f3', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, letterSpacing: 0.5, color: BLUE, textTransform: 'uppercase', marginBottom: 5 }}>
                <Svg d={IC.note} color={BLUE} size={14} /> Catatan
              </div>
              <div style={{ fontSize: 13.5, color: INK, lineHeight: 1.4 }}>{form.keterangan}</div>
            </div>
          )}
        </div>

        {/* Kanan — progress checklist */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ background: `linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DARK} 100%)`, color: '#fff', borderRadius: 12, padding: '11px 16px', display: 'flex', alignItems: 'center', gap: 9, fontWeight: 900, fontSize: 15.5, letterSpacing: 0.5, textTransform: 'uppercase' }}>
            <Svg d={IC.clipboard} color="#fff" size={19} /> Progress Pekerjaan
          </div>
          <div style={{ marginTop: 10 }}>
            {items.length === 0 && (
              <div style={{ fontSize: 13, color: MUTED, padding: 16, textAlign: 'center' }}>Belum ada langkah pekerjaan.</div>
            )}
            {items.map((it, idx) => {
              const done = String(it.persentase) === '100'
              return (
                <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, background: idx % 2 ? '#f8fafc' : '#fff', border: '1px solid #eef2f7', marginBottom: 6 }}>
                  <div style={{ width: 26, height: 26, borderRadius: '50%', background: BLUE, color: '#fff', fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</div>
                  <div style={{ flex: 1, fontSize: 14, fontWeight: 600, color: INK, lineHeight: 1.3 }}>{it.pekerjaan}</div>
                  {done ? (
                    <div style={{ width: 26, height: 26, borderRadius: '50%', background: GREEN, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Svg d={IC.check} color="#fff" size={16} />
                    </div>
                  ) : (
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: BLUE, background: BLUE_LIGHT, borderRadius: 20, padding: '4px 10px', flexShrink: 0 }}>{it.persentase ? `${it.persentase}%` : '0%'}</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div style={{ background: selesai ? `linear-gradient(135deg, ${GREEN} 0%, #0f7a37 100%)` : `linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DARK} 100%)`, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '13px 20px', fontSize: 15, fontWeight: 800, letterSpacing: 0.5 }}>
        <Svg d={selesai ? IC.shield : IC.alert} color="#fff" size={20} />
        {selesai ? 'ALHAMDULILLAH PEKERJAAN AMAN DAN LANCAR' : 'PEKERJAAN BERLANGSUNG — UTAMAKAN K3'}
      </div>
    </div>
  )
}
