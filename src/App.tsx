import { useState, useCallback, useEffect } from 'react'
import {
  AlertTriangle, FileText, Database, Settings2, LogOut,
  History, Users, Zap, ChevronRight, ChevronLeft, Menu, X,
  LayoutGrid, Bell, ChevronDown, Plus, Clock, CheckCircle2, WifiOff, User,
} from 'lucide-react'
import { DeklarasiForm } from './components/DeklarasiForm'
import { LaporanForm } from './components/LaporanForm'
import { RiwayatPage } from './components/RiwayatPage'
import { ManuverForm } from './components/ManuverForm'
import { ManuverTemplateModal } from './components/ManuverTemplateModal'
import { DataMasterModal } from './components/DataMasterModal'
import { GatewaySettingsModal } from './components/GatewaySettingsModal'
import { UserManagementPage } from './components/UserManagementPage'
import { RecipientSelector } from './components/RecipientSelector'
import { LoginPage } from './components/LoginPage'
import { AkunPage } from './components/AkunPage'
import { JurnalGangguanPage } from './components/JurnalGangguanPage'
import { LaporanBebanPage } from './components/LaporanBebanPage'
import { LaporanPekerjaanPage } from './components/LaporanPekerjaanPage'
import { useWaGateway } from './hooks/useWaGateway'
import { useAuth } from './hooks/useAuth'
import { useSettings } from './hooks/useSettings'
import type { GatewayRecipient, SendOutcome, DeklarasiFormData, HistoryType,
  JurnalGangguanFormData, LaporanPekerjaanFormData, JurnalBebanFormData, ManuverFormData, LaporanFormData,
} from './types'

type PageType = 'dashboard' | 'deklarasi' | 'laporan' | 'manuver' | 'riwayat' | 'akun' | 'jurnal_gangguan' | 'laporan_beban' | 'laporan_pekerjaan' | 'user_management'

const PAGE_META: Record<PageType, { title: string; subtitle: string; icon: React.ElementType; color: string }> = {
  dashboard:          { title: 'Dashboard',             subtitle: 'Selamat datang di ULTG Report System',    icon: LayoutGrid,    color: 'text-pln-blue'    },
  deklarasi:          { title: 'Deklarasi Gangguan ULTG',              subtitle: 'Buat laporan deklarasi gangguan baru',        icon: AlertTriangle, color: 'text-red-500'     },
  laporan:            { title: 'Laporan Gangguan ULTG',               subtitle: 'Generate laporan gangguan lengkap',           icon: FileText,      color: 'text-pln-blue'    },
  manuver:            { title: 'Jurnal Manuver GI',                   subtitle: 'Catat jurnal pembebasan / penormalan',        icon: Zap,           color: 'text-amber-500'   },
  riwayat:            { title: 'Riwayat Report ULTG & GI',            subtitle: 'Kelola riwayat semua laporan yang tersimpan', icon: Database,      color: 'text-purple-600'  },
  akun:               { title: 'Akun Saya',                           subtitle: 'Profil dan pengaturan akun',                  icon: User,          color: 'text-pln-blue'    },
  jurnal_gangguan:    { title: 'Jurnal Gangguan GI',                  subtitle: 'Catatan jurnal kejadian gangguan GI',         icon: History,       color: 'text-red-600'     },
  laporan_beban:      { title: 'Jurnal Beban GI',                     subtitle: 'Jurnal beban gardu induk',                    icon: Database,      color: 'text-emerald-600' },
  laporan_pekerjaan:  { title: 'Laporan Progress Pekerjaan ULTG & GI', subtitle: 'Laporan proses pekerjaan harian/kritikal',  icon: FileText,      color: 'text-indigo-600'  },
  user_management:    { title: 'Manajemen User',                        subtitle: 'Kelola akun pengguna sistem',               icon: Users,         color: 'text-purple-600'  },
}

const NAV_ITEMS: { id: PageType; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard',          label: 'Dashboard',          icon: LayoutGrid    },
  { id: 'deklarasi',          label: 'Deklarasi Gangguan ULTG',              icon: AlertTriangle },
  { id: 'laporan',            label: 'Laporan Gangguan ULTG',               icon: FileText      },
  { id: 'manuver',            label: 'Jurnal Manuver GI',                   icon: Zap           },
  { id: 'jurnal_gangguan',    label: 'Jurnal Gangguan GI',                  icon: History       },
  { id: 'laporan_pekerjaan',  label: 'Laporan Progress Pekerjaan ULTG & GI', icon: FileText    },
  { id: 'laporan_beban',      label: 'Jurnal Beban GI',                     icon: Database      },
  { id: 'riwayat',            label: 'Riwayat Report ULTG & GI',            icon: Database      },
]

type RecentItem = { id: number; jenis_deklarasi: string; tanggal: string; waktu: string; lokasi: string; jenis_gangguan: string }

export default function App() {
  const { isAuthenticated, isAdmin, isAdminGi, session, error: authError, loading: authLoading, login, logout, setError: setAuthError, patchSession } = useAuth()
  const { gatewayConfig, recipients, dataMaster, syncError, clearSyncError, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings(session?.token)
  const giList = isAdminGi && session?.gi ? session.gi.split(',').map(s => s.trim()).filter(Boolean) : undefined

  const [currentPage, setCurrentPage]     = useState<PageType>('dashboard')
  const [editingId, setEditingId]         = useState<number | null>(null)
  const [editingData, setEditingData]     = useState<DeklarasiFormData | null>(null)
  const [editingRecord, setEditingRecord] = useState<{ id: number; type: HistoryType; data: unknown } | null>(null)
  const [sidebarOpen, setSidebarOpen]     = useState(false)
  const [userMenuOpen, setUserMenuOpen]   = useState(false)
  const [fabOpen, setFabOpen]             = useState(false)
  const [clockStr, setClockStr]           = useState('')
  const [recentList, setRecentList]       = useState<RecentItem[]>([])
  const [pendingMessage, setPendingMessage]   = useState('')
  const [pendingImageUrl, setPendingImageUrl] = useState<string | undefined>(undefined)

  const [dmOpen, setDmOpen]                           = useState(false)
  const [gwSettingsOpen, setGwSettingsOpen]           = useState(false)
  const [manuverTemplateOpen, setManuverTemplateOpen] = useState(false)
  const [recipientOpen, setRecipientOpen]             = useState(false)

  const {
    config, gatewayOnline, checking, isConfigured,
    updateConfig, updateRecipients: updateGwRecipients, sendBulk,
  } = useWaGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  // Real-time clock
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      const p = (n: number) => n.toString().padStart(2, '0')
      setClockStr(`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} WIB`)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  // Fetch recent gangguan for mobile dashboard
  useEffect(() => {
    if (!isAuthenticated) return
    fetch('/api/gangguan')
      .then(r => r.ok ? r.json() : [])
      .then(data => setRecentList(Array.isArray(data) ? data.slice(0, 3) : []))
      .catch(() => {})
  }, [isAuthenticated])

  const navigate = useCallback((page: PageType) => {
    setCurrentPage(page)
    setSidebarOpen(false)
    setUserMenuOpen(false)
    setFabOpen(false)
    window.scrollTo({ top: 0 })
  }, [])

  const handleEditGangguan = useCallback((id: number, data: DeklarasiFormData) => {
    setEditingId(id); setEditingData(data); setCurrentPage('deklarasi'); window.scrollTo({ top: 0 })
  }, [])

  const handleEditRecord = useCallback((id: number, type: HistoryType, data: unknown) => {
    setEditingRecord({ id, type, data })
    const pageMap: Partial<Record<HistoryType, PageType>> = {
      jurnal_gangguan:   'jurnal_gangguan',
      laporan:           'laporan',
      laporan_pekerjaan: 'laporan_pekerjaan',
      laporan_beban:     'laporan_beban',
      manuver:           'manuver',
    }
    const page = pageMap[type]
    if (page) { setCurrentPage(page); window.scrollTo({ top: 0 }) }
  }, [])

  const handleEditComplete = useCallback(() => {
    setEditingId(null); setEditingData(null); setEditingRecord(null)
  }, [])

  const openRecipientSelector = useCallback((message: string, imageUrl?: string) => {
    setPendingMessage(message)
    setPendingImageUrl(imageUrl)
    if (!isConfigured || gatewayOnline !== true) setGwSettingsOpen(true)
    else setRecipientOpen(true)
  }, [isConfigured, gatewayOnline])

  const handleSendBulk = useCallback(
    (selected: GatewayRecipient[], message: string, onUpdate: (o: SendOutcome[]) => void, imageUrl?: string) =>
      sendBulk(selected, message, onUpdate, imageUrl),
    [sendBulk],
  )

  if (!isAuthenticated) {
    return <LoginPage error={authError} loading={authLoading} onLogin={login} onClearError={() => setAuthError('')} />
  }

  const isDashboard = currentPage === 'dashboard'
  const pageMeta    = PAGE_META[currentPage]

  const systemStatus = !isConfigured
    ? { label: 'Gateway Belum Dikonfigurasi', dot: 'bg-gray-400',          text: 'text-gray-500'    }
    : checking
    ? { label: 'Memeriksa...',                dot: 'bg-amber-400 animate-pulse', text: 'text-amber-600' }
    : gatewayOnline === true
    ? { label: 'Sistem Normal',               dot: 'bg-emerald-400',       text: 'text-emerald-600' }
    : { label: 'Gateway Offline',             dot: 'bg-red-400',           text: 'text-red-500'     }

  const nameStr = session?.full_name?.trim() || session?.username || ''
  const initials = nameStr.includes(' ')
    ? nameStr.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : nameStr.slice(0, 2).toUpperCase()

  const gwDot = !isConfigured ? 'bg-gray-400' : checking ? 'bg-amber-400' : gatewayOnline === true ? 'bg-emerald-400' : 'bg-red-400'

  // Dashboard card data
  const mainCards = [
    { id: 'deklarasi'          as PageType, title: 'Deklarasi Gangguan ULTG',              desc: 'Buat deklarasi gangguan baru dan kirim notifikasi via WhatsApp.',          btn: 'Buat Deklarasi', sub: 'Form deklarasi cepat',     icon: AlertTriangle, iBg: 'bg-pln-blue-100', iColor: 'text-pln-blue',    bCls: 'bg-pln-blue hover:bg-pln-blue-dark text-white',   onClick: () => navigate('deklarasi')          },
    { id: 'laporan'            as PageType, title: 'Laporan Gangguan ULTG',               desc: 'Generate laporan gangguan lengkap multi-seksi dengan kronologi.',          btn: 'Buat Laporan',   sub: 'Laporan multi-seksi',      icon: FileText,      iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white',  onClick: () => navigate('laporan')            },
    { id: 'manuver'            as PageType, title: 'Jurnal Manuver GI',                   desc: 'Catat jurnal pembebasan dan penormalan tegangan peralatan.',               btn: 'Buat Jurnal',    sub: 'Pembebasan / penormalan',  icon: Zap,           iBg: 'bg-amber-100',  iColor: 'text-amber-600',   bCls: 'bg-amber-500 hover:bg-amber-600 text-white',      onClick: () => navigate('manuver')            },
    { id: 'jurnal_gangguan'    as PageType, title: 'Jurnal Gangguan GI',                  desc: 'Catat jurnal kejadian gangguan di gardu induk lengkap dengan data relay.',  btn: 'Buat Jurnal',    sub: 'Counter PMT & relay',      icon: History,       iBg: 'bg-red-100',    iColor: 'text-red-600',     bCls: 'bg-red-600 hover:bg-red-700 text-white',          onClick: () => navigate('jurnal_gangguan')    },
    { id: 'laporan_pekerjaan'  as PageType, title: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan proses pekerjaan per bidang harian dan kritikal.',               btn: 'Buat Laporan',   sub: 'Harpro/Hargi/Harjar/K3',   icon: FileText,      iBg: 'bg-indigo-100',  iColor: 'text-indigo-600',  bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white',   onClick: () => navigate('laporan_pekerjaan')  },
    { id: 'laporan_beban'      as PageType, title: 'Jurnal Beban GI',                     desc: 'Jurnal beban tegangan busbar, penghantar, trafo, dan suhu trafo GI.',      btn: 'Buat Jurnal',    sub: 'Tegangan & beban GI',      icon: Database,      iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('laporan_beban')      },
    { id: 'riwayat'            as PageType, title: 'Riwayat Report ULTG & GI',            desc: 'Lihat dan kelola riwayat semua laporan yang tersimpan.',                   btn: 'Lihat Riwayat',  sub: 'Arsip laporan',            icon: Database,      iBg: 'bg-purple-100',  iColor: 'text-purple-600',  bCls: 'bg-purple-600 hover:bg-purple-700 text-white',   onClick: () => navigate('riwayat')            },
  ]

  const giCards = isAdminGi ? [
    { id: 'manuver'            as PageType, title: 'Jurnal Manuver GI',                    desc: 'Catat jurnal pembebasan dan penormalan tegangan.',            btn: 'Buat Jurnal',  sub: 'Pembebasan / penormalan',  icon: Zap,       iBg: 'bg-amber-100',   iColor: 'text-amber-600',   bCls: 'bg-amber-500 hover:bg-amber-600 text-white',     onClick: () => navigate('manuver')            },
    { id: 'laporan_beban'      as PageType, title: 'Jurnal Beban GI',                      desc: 'Jurnal beban tegangan busbar, penghantar, trafo, dan suhu.', btn: 'Buat Jurnal',  sub: 'Tegangan & beban GI',      icon: Database,  iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('laporan_beban')      },
    { id: 'jurnal_gangguan'    as PageType, title: 'Jurnal Gangguan GI',                   desc: 'Catat jurnal kejadian gangguan di gardu induk.',             btn: 'Buat Jurnal',  sub: 'Counter PMT & relay',      icon: History,   iBg: 'bg-red-100',     iColor: 'text-red-600',     bCls: 'bg-red-600 hover:bg-red-700 text-white',         onClick: () => navigate('jurnal_gangguan')    },
    { id: 'laporan_pekerjaan'  as PageType, title: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan proses pekerjaan harian dan kritikal GI.',           btn: 'Buat Laporan', sub: 'Harian / kritikal',        icon: FileText,  iBg: 'bg-indigo-100',  iColor: 'text-indigo-600',  bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white',   onClick: () => navigate('laporan_pekerjaan')  },
    { id: 'riwayat'            as PageType, title: 'Riwayat GI',                           desc: 'Lihat dan kelola riwayat catatan GI yang tersimpan.',        btn: 'Lihat Riwayat', sub: 'Arsip catatan GI',         icon: Database,  iBg: 'bg-purple-100',  iColor: 'text-purple-600',  bCls: 'bg-purple-600 hover:bg-purple-700 text-white',   onClick: () => navigate('riwayat')            },
  ] : []

  const adminCards = isAdmin ? [
    { title: 'Data Master',      desc: 'Kelola data master: jenis gangguan, lokasi, dispatcher, dan lainnya.', btn: 'Kelola Data',     sub: 'Konfigurasi formulir',  icon: Database,  iBg: 'bg-indigo-100', iColor: 'text-indigo-600', bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white', onClick: () => setDmOpen(true)             },
    { title: 'Manajemen User',   desc: 'Tambah, edit, dan kelola akun pengguna beserta foto profil.',          btn: 'Kelola User',     sub: 'Admin only',            icon: Users,     iBg: 'bg-teal-100',   iColor: 'text-teal-600',   bCls: 'bg-teal-600 hover:bg-teal-700 text-white',     onClick: () => navigate('user_management') },
    { title: 'Template Manuver', desc: 'Buat dan kelola template langkah-langkah manuver per gardu induk.',   btn: 'Kelola Template', sub: 'Template per GI',       icon: Zap,       iBg: 'bg-orange-100', iColor: 'text-orange-500', bCls: 'bg-orange-500 hover:bg-orange-600 text-white', onClick: () => setManuverTemplateOpen(true) },
    { title: 'WA Gateway',       desc: 'Konfigurasi koneksi WhatsApp Gateway dan kelola daftar penerima.',    btn: 'Pengaturan',      sub: systemStatus.label,      icon: Settings2, iBg: 'bg-green-100',  iColor: 'text-green-600',  bCls: 'bg-gray-800 hover:bg-gray-900 text-white',     onClick: () => setGwSettingsOpen(true)     },
  ] : []

  return (
    <div className="min-h-screen bg-pln-surface font-sans">

      {/* Sidebar overlay */}
      {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* ── Sidebar ──────────────────────────────────────────────── */}
      <aside className={[
        'fixed inset-y-0 left-0 z-50 w-64 bg-pln-navy flex flex-col',
        'transition-transform duration-300 ease-in-out',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      ].join(' ')}>

        {/* Logo */}
        <div className="flex items-center justify-between px-5 h-20 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-white flex items-center justify-center flex-shrink-0 shadow-card p-1">
              <img src="/logo-harpro.png" className="h-full w-full object-contain" alt="logo" />
            </div>
            <div>
              <p className="text-white font-extrabold text-sm leading-none tracking-wide">Report ULTG SBS</p>
              <p className="text-pln-yellow font-bold text-[10px] leading-none mt-0.5 tracking-widest">UPT SURABAYA</p>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)}
            className="lg:hidden h-7 w-7 flex items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          <p className="text-white/40 text-[10px] font-semibold uppercase tracking-widest px-3 pb-2">Menu Utama</p>
          {(isAdminGi ? [
            { id: 'manuver'            as PageType, label: 'Jurnal Manuver GI',                    icon: Zap      },
            { id: 'laporan_beban'      as PageType, label: 'Jurnal Beban GI',                      icon: Database },
            { id: 'jurnal_gangguan'    as PageType, label: 'Jurnal Gangguan GI',                   icon: History  },
            { id: 'laporan_pekerjaan'  as PageType, label: 'Laporan Progress Pekerjaan ULTG & GI', icon: FileText },
            { id: 'riwayat'            as PageType, label: 'Riwayat GI',                           icon: Database },
          ] : NAV_ITEMS.filter(item => {
            if (item.id === 'laporan_beban' && !isAdmin) return false
            if ((item.id === 'manuver' || item.id === 'jurnal_gangguan') && !isAdmin) return false
            return true
          })).map(item => {
            const active = currentPage === item.id
            return (
              <button key={item.id} type="button" onClick={() => navigate(item.id)}
                className={[
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                  active ? 'bg-pln-blue text-white shadow-blue' : 'text-white/70 hover:bg-white/10 hover:text-white',
                ].join(' ')}>
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {active && <ChevronRight className="h-3.5 w-3.5 opacity-60 flex-shrink-0" />}
              </button>
            )
          })}

          {isAdminGi && (
            <div className="pt-3 px-3 pb-1">
              <p className="text-white/40 text-[10px] font-semibold uppercase tracking-widest">
                GI: {session?.gi ? session.gi.split(',').map(s => s.trim()).filter(Boolean).join(' · ') : '—'}
              </p>
            </div>
          )}

          {isAdmin && (<>
            <div className="pt-4 pb-2">
              <p className="text-white/40 text-[10px] font-semibold uppercase tracking-widest px-3">Administrasi</p>
            </div>
            {[
              { label: 'Data Master',      icon: Database,  onClick: () => { setDmOpen(true);             setSidebarOpen(false) } },
              { label: 'Template Manuver', icon: Zap,       onClick: () => { setManuverTemplateOpen(true); setSidebarOpen(false) } },
              { label: 'WA Gateway',       icon: Settings2, onClick: () => { setGwSettingsOpen(true);      setSidebarOpen(false) }, dot: gwDot },
              { label: 'Manajemen User',   icon: Users,     onClick: () => navigate('user_management') },
            ].map(item => (
              <button key={item.label} type="button" onClick={item.onClick}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white transition-all duration-150">
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.dot && <span className={['h-2 w-2 rounded-full flex-shrink-0', item.dot].join(' ')} />}
              </button>
            ))}
          </>)}
        </nav>

        {/* User */}
        <div className="border-t border-white/10 p-3 flex-shrink-0">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl">
            <div className="h-9 w-9 rounded-xl bg-pln-yellow flex items-center justify-center flex-shrink-0 overflow-hidden">
              {session?.avatar
                ? <img src={session.avatar} alt="" className="h-full w-full object-cover" />
                : <span className="text-pln-navy font-bold text-xs uppercase">{initials}</span>}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-semibold truncate">{session?.full_name || session?.username}</p>
              <p className="text-white/50 text-[10px] truncate">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s:string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : 'Admin ULTG')}</p>
            </div>
            <button type="button" onClick={logout} title="Logout"
              className="h-7 w-7 flex items-center justify-center rounded-lg text-white/50 hover:bg-red-500/20 hover:text-red-300 transition-colors">
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main ─────────────────────────────────────────────────── */}
      <div className="lg:ml-64 flex flex-col min-h-screen">

        {/* Mobile top bar */}
        <header className="lg:hidden sticky top-0 z-30 bg-pln-blue h-14 flex-shrink-0 flex items-center px-4 gap-3">
          {isDashboard ? (
            <>
              <button type="button" onClick={() => setSidebarOpen(true)}
                className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 flex-shrink-0">
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-white flex items-center justify-center flex-shrink-0 p-0.5">
                  <img src="/logo-harpro.png" className="h-full w-full object-contain" alt="logo" />
                </div>
                <div className="min-w-0">
                  <p className="text-white font-extrabold text-sm leading-none">Report ULTG SBS</p>
                  <p className="text-pln-yellow text-[9px] uppercase tracking-widest mt-0.5">UPT Surabaya</p>
                </div>
              </div>
            </>
          ) : (
            <>
              <button type="button" onClick={() => navigate('dashboard')}
                className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 flex-shrink-0">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <p className="flex-1 text-white font-semibold text-sm truncate">{pageMeta.title}</p>
            </>
          )}
          <button type="button" className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white/70 flex-shrink-0">
            <Bell className="h-4 w-4" />
          </button>
        </header>

        {/* Desktop top header */}
        <header className="hidden lg:flex sticky top-0 z-30 bg-white border-b border-pln-border shadow-header h-16 flex-shrink-0 items-center px-8 gap-6">
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-bold text-gray-900 leading-none">{pageMeta.title}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{pageMeta.subtitle}</p>
          </div>

          {/* Status */}
          <div className={['flex items-center gap-1.5 text-xs font-semibold flex-shrink-0', systemStatus.text].join(' ')}>
            <span className={['h-2 w-2 rounded-full', systemStatus.dot].join(' ')} />
            {systemStatus.label}
          </div>

          <div className="h-4 w-px bg-pln-border flex-shrink-0" />

          {/* Clock */}
          <div className="flex items-center gap-1.5 text-xs text-gray-500 flex-shrink-0">
            <Clock className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">{clockStr}</span>
          </div>

          {/* Bell */}
          <button type="button" className="h-8 w-8 flex items-center justify-center rounded-xl text-gray-400 hover:bg-pln-surface hover:text-gray-600 transition-colors flex-shrink-0">
            <Bell className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-pln-border flex-shrink-0" />

          {/* User dropdown */}
          <div className="relative flex-shrink-0">
            <button type="button" onClick={() => setUserMenuOpen(v => !v)}
              className="flex items-center gap-2.5 h-9 px-3 rounded-xl hover:bg-pln-surface transition-colors">
              <div className="h-7 w-7 rounded-lg bg-pln-yellow flex items-center justify-center flex-shrink-0 overflow-hidden">
                {session?.avatar
                  ? <img src={session.avatar} alt="" className="h-full w-full object-cover" />
                  : <span className="text-pln-navy font-bold text-[10px] uppercase">{initials}</span>}
              </div>
              <div className="text-left">
                <p className="text-xs font-semibold text-gray-800 leading-none">{session?.full_name || session?.username}</p>
                <p className="text-[10px] text-gray-400 leading-none mt-0.5">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s:string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : 'Admin ULTG')}</p>
              </div>
              <ChevronDown className={['h-3.5 w-3.5 text-gray-400 transition-transform duration-200', userMenuOpen ? 'rotate-180' : ''].join(' ')} />
            </button>

            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                <div className="absolute top-full right-0 mt-1.5 w-52 bg-white rounded-xl border border-pln-border shadow-card-md overflow-hidden animate-scale-in z-50">
                  <div className="px-4 py-3 border-b border-pln-border">
                    <p className="text-sm font-semibold text-gray-900">{session?.full_name || session?.username}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s:string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : 'Admin ULTG')}</p>
                  </div>
                  <button type="button" onClick={() => { logout(); setUserMenuOpen(false) }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors">
                    <LogOut className="h-4 w-4" />
                    Keluar dari Sistem
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {/* ── Dashboard ────────────────────────────────────────────── */}
        {isDashboard && (<>

          {/* Mobile dashboard */}
          <div className="lg:hidden">

            {/* Hero — explicit bg-pln-blue, seamless with sticky top bar */}
            <div className="bg-pln-blue px-4 pt-4 pb-12">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-white/70 text-sm">Selamat datang,</p>
                  <p className="text-white font-extrabold text-xl leading-tight mt-0.5">
                    {session?.full_name || session?.username}
                  </p>
                </div>
                {/* Status badge */}
                <div className={[
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold flex-shrink-0 mt-1',
                  gatewayOnline === true ? 'bg-emerald-500 text-white' : 'bg-white/20 text-white/80',
                ].join(' ')}>
                  {gatewayOnline === true
                    ? <CheckCircle2 className="h-3.5 w-3.5" />
                    : <WifiOff className="h-3 w-3" />}
                  {gatewayOnline === true ? 'Sistem Normal' : 'Offline'}
                </div>
              </div>
            </div>

            {/* Card panel — fills rest of screen, pb-24 clears tab bar */}
            <div className="bg-pln-surface -mt-6 rounded-t-3xl px-4 pt-5 pb-24">
              <div className="grid grid-cols-2 gap-3">
                {(isAdminGi ? giCards : mainCards.filter(c => {
                  if (c.id === 'laporan_beban' && !isAdmin) return false
                  if ((c.id === 'manuver' || c.id === 'jurnal_gangguan') && !isAdmin) return false
                  return true
                })).map((card, i) => (
                  <button key={i} type="button" onClick={card.onClick}
                    className="bg-white rounded-2xl border border-pln-border shadow-card p-4 flex items-center gap-3 text-left active:scale-[0.97] transition-all duration-150">
                    {'id' in card
                      ? <img src={`/icons/${card.id}.png`} alt="" className="h-12 w-12 rounded-2xl object-cover object-top flex-shrink-0" />
                      : <div className={['h-12 w-12 rounded-2xl flex items-center justify-center flex-shrink-0', card.iBg].join(' ')}>
                          <card.icon className={['h-6 w-6', card.iColor].join(' ')} />
                        </div>
                    }
                    <p className="text-xs font-bold text-gray-800 leading-snug line-clamp-2">{card.title}</p>
                  </button>
                ))}
              </div>

              {/* Recent gangguan */}
              {recentList.length > 0 && (
                <div className="mt-5">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-bold text-gray-800">Gangguan Terakhir</p>
                    <button type="button" onClick={() => navigate('riwayat')}
                      className="text-xs text-pln-blue font-semibold">Lihat Semua</button>
                  </div>
                  <div className="space-y-2.5">
                    {recentList.map(g => (
                      <button key={g.id} type="button" onClick={() => navigate('riwayat')}
                        className="w-full bg-white rounded-2xl border border-pln-border shadow-card p-3.5 flex items-center gap-3 text-left active:scale-[0.98] transition-all duration-150">
                        {/* Icon */}
                        <div className="h-11 w-11 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
                          <AlertTriangle className="h-5 w-5 text-amber-500" />
                        </div>
                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-gray-900 truncate">
                            {g.lokasi || g.jenis_deklarasi || '—'}
                          </p>
                          <p className="text-xs text-gray-500 truncate mt-0.5">
                            {g.jenis_gangguan || g.jenis_deklarasi || '—'}
                          </p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            {g.waktu ? `${g.waktu} WIB` : ''}{g.waktu && g.tanggal ? ' · ' : ''}{g.tanggal || ''}
                          </p>
                        </div>
                        {/* Badge */}
                        <span className="flex-shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-50 text-red-500 border border-red-100 whitespace-nowrap">
                          {g.jenis_deklarasi || 'Gangguan'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Desktop dashboard */}
          <div className="hidden lg:block p-8">
            <div className="mb-6">
              <p className="text-[11px] text-gray-400 uppercase tracking-widest mb-0.5">PLN · UPT Surabaya · ULTG SBS</p>
              <h2 className="text-xl font-bold text-gray-900">
                Selamat datang, <span className="text-pln-blue">{session?.full_name || session?.username}</span>
              </h2>
            </div>

            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">Menu Operasional</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {(isAdminGi ? giCards : [...mainCards.filter(c => {
                if (c.id === 'laporan_beban' && !isAdmin) return false
                if ((c.id === 'manuver' || c.id === 'jurnal_gangguan') && !isAdmin) return false
                return true
              }), ...adminCards]).map((card, i) => (
                <div key={i} className="card-hover p-6 flex flex-col items-center text-center group">
                  {'id' in card
                    ? <img src={`/icons/${card.id}.png`} alt="" className="h-20 w-20 rounded-3xl object-cover object-top mb-5 flex-shrink-0" />
                    : <div className="relative flex items-center justify-center h-20 w-20 mb-5 flex-shrink-0">
                        <div className={['absolute inset-0 rounded-full opacity-25', card.iBg].join(' ')} />
                        <div className={['h-14 w-14 rounded-full flex items-center justify-center', card.iBg].join(' ')}>
                          <card.icon className={['h-7 w-7', card.iColor].join(' ')} />
                        </div>
                      </div>
                  }
                  <h3 className="text-sm font-bold text-gray-900 mb-2">{card.title}</h3>
                  <p className="text-xs text-gray-400 leading-relaxed flex-1 mb-4">{card.desc}</p>
                  <button type="button" onClick={card.onClick}
                    className={['w-full h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all duration-150 group-hover:shadow-md', card.bCls].join(' ')}>
                    {card.btn} <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <p className="text-[10px] text-gray-400 mt-2">{card.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </>)}

        {/* ── Sub-pages ─────────────────────────────────────────────── */}
        {!isDashboard && (
          <div className="flex-1 p-4 lg:p-8 pb-24 lg:pb-8 animate-scale-in">
            {/* Desktop breadcrumb */}
            <div className="hidden lg:flex items-center gap-2 mb-5">
              <button type="button" onClick={() => navigate('dashboard')}
                className="text-xs text-gray-400 hover:text-pln-blue transition-colors">Dashboard</button>
              <ChevronRight className="h-3 w-3 text-gray-300 flex-shrink-0" />
              <span className="text-xs text-gray-600 font-medium">{pageMeta.title}</span>
              {isAdmin && currentPage === 'manuver' && (
                <button type="button" onClick={() => setManuverTemplateOpen(true)}
                  className="ml-auto flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-pln-surface hover:border-pln-blue hover:text-pln-blue transition-colors shadow-card">
                  <Zap className="h-3.5 w-3.5" /> Template
                </button>
              )}
            </div>
            {/* Mobile page title row */}
            <div className="lg:hidden flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 min-w-0">
                <pageMeta.icon className={['h-4 w-4 flex-shrink-0', pageMeta.color].join(' ')} />
                <span className="text-sm font-bold text-gray-900 truncate">{pageMeta.title}</span>
              </div>
              {isAdmin && currentPage === 'manuver' && (
                <button type="button" onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600">
                  <Zap className="h-3.5 w-3.5" /> Template
                </button>
              )}
            </div>

            {currentPage === 'deklarasi' && (
              <DeklarasiForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector}
                editingId={editingId} editingData={editingData} onEditComplete={handleEditComplete} />
            )}
            {currentPage === 'laporan' && (
              <LaporanForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector}
                editingId={editingRecord?.type === 'laporan' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'laporan' ? editingRecord.data as LaporanFormData : undefined}
                onEditComplete={handleEditComplete} />
            )}
            {currentPage === 'manuver' && (
              <ManuverForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector}
                lockedGis={giList}
                editingId={editingRecord?.type === 'manuver' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'manuver' ? editingRecord.data as ManuverFormData : undefined}
                onEditComplete={handleEditComplete} />
            )}
            {currentPage === 'riwayat' && (
              <RiwayatPage
                onEditDeklarasi={handleEditGangguan}
                onEditRecord={handleEditRecord}
                allowedTypes={
                  isAdminGi
                    ? ['manuver', 'jurnal_gangguan', 'laporan_beban', 'laporan_pekerjaan']
                    : !isAdmin
                    ? ['deklarasi', 'laporan', 'laporan_pekerjaan']
                    : undefined
                }
                allowedLokasi={isAdminGi ? giList : undefined}
              />
            )}

            {currentPage === 'jurnal_gangguan' && (
              <JurnalGangguanPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={giList}
                editingId={editingRecord?.type === 'jurnal_gangguan' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'jurnal_gangguan' ? editingRecord.data as JurnalGangguanFormData : undefined}
                onEditComplete={handleEditComplete}
              />
            )}
            {currentPage === 'laporan_beban' && (
              <LaporanBebanPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={giList}
                editingId={editingRecord?.type === 'laporan_beban' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'laporan_beban' ? editingRecord.data as JurnalBebanFormData : undefined}
                onEditComplete={handleEditComplete}
              />
            )}

            {currentPage === 'laporan_pekerjaan' && (
              <LaporanPekerjaanPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={giList}
                showBidang={!isAdminGi}
                editingId={editingRecord?.type === 'laporan_pekerjaan' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'laporan_pekerjaan' ? editingRecord.data as LaporanPekerjaanFormData : undefined}
                onEditComplete={handleEditComplete}
              />
            )}

            {currentPage === 'user_management' && (
              <UserManagementPage
                token={session?.token ?? ''}
                currentUserId={session?.userId ?? 0}
              />
            )}

            {currentPage === 'akun' && session && (
              <AkunPage
                session={session}
                isAdmin={isAdmin}
                isAdminGi={isAdminGi}
                gwDot={gwDot}
                onLogout={logout}
                onPatchSession={patchSession}
                onOpenDm={() => setDmOpen(true)}
                onOpenUserMgmt={() => navigate('user_management')}
                onOpenManuverTemplate={() => setManuverTemplateOpen(true)}
                onOpenGwSettings={() => setGwSettingsOpen(true)}
              />
            )}
          </div>
        )}

        {/* Desktop footer */}
        <footer className="mt-auto hidden lg:flex items-center justify-center px-8 py-3 border-t border-pln-border bg-white flex-shrink-0">
          <p className="text-[11px] text-gray-300 tracking-wide">
            PLN &middot; UPT Surabaya &middot; ULTG Surabaya Selatan &nbsp;&mdash;&nbsp; &copy; {new Date().getFullYear()}
          </p>
        </footer>
      </div>

      {/* ── FAB backdrop + popup ─────────────────────────────────── */}
      {fabOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setFabOpen(false)} />
      )}
      {fabOpen && (
        <div className="lg:hidden fixed bottom-20 inset-x-0 z-50 px-4 animate-slide-up">
          <div className="bg-white rounded-2xl border border-pln-border shadow-card-lg overflow-hidden">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-4 py-3 border-b border-pln-border">
              Buat Baru
            </p>
            {(isAdminGi ? [
              { label: 'Jurnal Manuver GI',                    desc: 'Catat pembebasan / penormalan',        icon: Zap,      bg: 'bg-amber-100',   color: 'text-amber-600',   page: 'manuver'           as PageType },
              { label: 'Jurnal Beban GI',                      desc: 'Jurnal beban tegangan & trafo GI',     icon: Database, bg: 'bg-emerald-100', color: 'text-emerald-600', page: 'laporan_beban'     as PageType },
              { label: 'Jurnal Gangguan GI',                   desc: 'Catat kejadian gangguan di GI',        icon: History,  bg: 'bg-red-100',     color: 'text-red-600',     page: 'jurnal_gangguan'   as PageType },
              { label: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan pekerjaan harian/kritikal GI', icon: FileText, bg: 'bg-indigo-100',  color: 'text-indigo-600',  page: 'laporan_pekerjaan' as PageType },
            ] : [
              { label: 'Deklarasi Gangguan ULTG',              desc: 'Laporkan gangguan baru via WhatsApp',       icon: AlertTriangle, bg: 'bg-pln-blue-100', color: 'text-pln-blue',    page: 'deklarasi'          as PageType },
              { label: 'Laporan Gangguan ULTG',                desc: 'Generate laporan multi-seksi lengkap',    icon: FileText,      bg: 'bg-emerald-100',  color: 'text-emerald-600', page: 'laporan'            as PageType },
              { label: 'Jurnal Manuver GI',                    desc: 'Catat pembebasan / penormalan',           icon: Zap,           bg: 'bg-amber-100',    color: 'text-amber-600',   page: 'manuver'            as PageType },
              { label: 'Jurnal Gangguan GI',                   desc: 'Catat kejadian gangguan di gardu induk',  icon: History,       bg: 'bg-red-100',      color: 'text-red-600',     page: 'jurnal_gangguan'    as PageType },
              { label: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan proses pekerjaan harian/kritikal', icon: FileText,    bg: 'bg-indigo-100',   color: 'text-indigo-600',  page: 'laporan_pekerjaan'  as PageType },
            ].filter(item => isAdmin || (item.page !== 'manuver' && item.page !== 'jurnal_gangguan'))
            ).map(item => (
              <button key={item.label} type="button" onClick={() => navigate(item.page)}
                className="w-full flex items-center gap-4 px-4 py-3.5 border-b border-pln-border last:border-0 hover:bg-pln-surface active:bg-pln-surface transition-colors">
                <div className={['h-11 w-11 rounded-2xl flex items-center justify-center flex-shrink-0', item.bg].join(' ')}>
                  <item.icon className={['h-5 w-5', item.color].join(' ')} />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <p className="text-sm font-bold text-gray-800">{item.label}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{item.desc}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Mobile bottom tab bar ────────────────────────────────── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-pln-border shadow-nav pb-safe">
        <div className="flex items-center h-16">

          {/* Beranda */}
          <button type="button" onClick={() => navigate('dashboard')}
            className="flex-1 flex flex-col items-center justify-center h-full gap-0.5 relative">
            {currentPage === 'dashboard' && <span className="absolute top-0 inset-x-0 h-0.5 bg-pln-blue rounded-b-full" />}
            <LayoutGrid className={['h-5 w-5 transition-colors', currentPage === 'dashboard' ? 'text-pln-blue' : 'text-gray-400'].join(' ')} />
            <span className={['text-[10px] font-semibold transition-colors', currentPage === 'dashboard' ? 'text-pln-blue' : 'text-gray-400'].join(' ')}>
              Beranda
            </span>
          </button>

          {/* FAB */}
          <div className="flex-none flex items-center justify-center px-6 -mt-5">
            <button type="button" onClick={() => setFabOpen(v => !v)}
              className={[
                'h-14 w-14 rounded-full flex items-center justify-center shadow-yellow transition-all duration-200 active:scale-95',
                fabOpen ? 'bg-gray-800' : 'bg-pln-yellow',
              ].join(' ')}>
              <Plus className={[
                'h-7 w-7 transition-all duration-200',
                fabOpen ? 'text-white rotate-45' : 'text-pln-navy rotate-0',
              ].join(' ')} />
            </button>
          </div>

          {/* Akun */}
          <button type="button" onClick={() => navigate('akun')}
            className="flex-1 flex flex-col items-center justify-center h-full gap-0.5 relative">
            {currentPage === 'akun' && <span className="absolute top-0 inset-x-0 h-0.5 bg-pln-blue rounded-b-full" />}
            <User className={['h-5 w-5 transition-colors', currentPage === 'akun' ? 'text-pln-blue' : 'text-gray-400'].join(' ')} />
            <span className={['text-[10px] font-semibold transition-colors', currentPage === 'akun' ? 'text-pln-blue' : 'text-gray-400'].join(' ')}>
              Akun
            </span>
          </button>
        </div>
      </nav>

      {/* ── Sync error toast ─────────────────────────────────── */}
      {syncError && (
        <div className="fixed bottom-20 lg:bottom-6 inset-x-4 lg:inset-x-auto lg:right-6 lg:left-auto lg:max-w-sm z-[60] animate-slide-up">
          <div className="bg-red-600 text-white rounded-2xl shadow-card-lg px-4 py-3 flex items-start gap-3">
            <WifiOff className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold">Gagal Sinkronisasi ke Server</p>
              <p className="text-[11px] text-white/80 mt-0.5 leading-snug">{syncError}</p>
              <p className="text-[11px] text-white/60 mt-1">Data tersimpan lokal. Akan otomatis tersimpan ke server saat koneksi pulih.</p>
            </div>
            <button type="button" onClick={clearSyncError}
              className="h-5 w-5 flex items-center justify-center text-white/70 hover:text-white flex-shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Modals ───────────────────────────────────────────────── */}
      <ManuverTemplateModal open={manuverTemplateOpen} onClose={() => setManuverTemplateOpen(false)}
        data={dataMaster} onSave={updateDataMaster} />
      <DataMasterModal open={dmOpen} onClose={() => setDmOpen(false)}
        data={dataMaster} onSave={updateDataMaster} />
      <GatewaySettingsModal open={gwSettingsOpen} onClose={() => setGwSettingsOpen(false)}
        config={config} recipients={recipients} gatewayOnline={gatewayOnline} checking={checking}
        onSaveConfig={updateConfig} onSaveRecipients={updateGwRecipients} />
      <RecipientSelector open={recipientOpen} onClose={() => setRecipientOpen(false)}
        message={pendingMessage} imageUrl={pendingImageUrl} recipients={recipients} gatewayOnline={gatewayOnline}
        onSendBulk={handleSendBulk}
        onOpenSettings={() => { setRecipientOpen(false); setGwSettingsOpen(true) }} />
    </div>
  )
}
