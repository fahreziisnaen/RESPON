import { useState, useCallback, useEffect, useMemo } from 'react'
import {
  AlertTriangle, FileText, Database, Settings2, LogOut,
  History, Users, Zap, ChevronRight, ChevronLeft, Menu, X,
  LayoutGrid, ChevronDown, Clock, CheckCircle2, WifiOff, User, TrendingUp, ExternalLink, FileCheck2,
} from 'lucide-react'
import { DeklarasiForm } from './components/DeklarasiForm'
import { LaporanForm } from './components/LaporanForm'
import { RiwayatPage } from './components/RiwayatPage'
import { ManuverForm } from './components/ManuverForm'
import { ManuverTemplatePage } from './components/ManuverTemplatePage'
import { DataMasterPage } from './components/DataMasterPage'
import { GatewaySettingsModal } from './components/GatewaySettingsModal'
import { UserManagementPage } from './components/UserManagementPage'
import { RecipientSelector } from './components/RecipientSelector'
import { LoginPage } from './components/LoginPage'
import { AkunPage } from './components/AkunPage'
import { JurnalGangguanPage } from './components/JurnalGangguanPage'
import { LaporanBebanPage } from './components/LaporanBebanPage'
import { LaporanPekerjaanPage } from './components/LaporanPekerjaanPage'
import { TrendingPage } from './components/TrendingPage'
import { TemuanPage } from './components/TemuanPage'
import { BriefingPdkbPage } from './components/BriefingPdkbPage'
import { ReportPage } from './components/ReportPage'
import { AliranDayaPage } from './components/AliranDayaPage'
import { mergeThresholds } from './lib/reports/thresholds'
import { useWaGateway } from './hooks/useWaGateway'
import { useAuth } from './hooks/useAuth'
import { useSettings } from './hooks/useSettings'
import { authHeaders } from './lib/gangguan-api'
import type {
  GatewayRecipient, SendOutcome, DeklarasiFormData, HistoryType,
  JurnalGangguanFormData, LaporanPekerjaanFormData, JurnalBebanFormData, ManuverFormData, LaporanFormData, TemuanFormData, BriefingPdkbFormData,
} from './types'

type PageType = 'dashboard' | 'deklarasi' | 'laporan' | 'manuver' | 'riwayat' | 'akun' | 'jurnal_gangguan' | 'laporan_beban' | 'laporan_pekerjaan' | 'temuan' | 'briefing_pdkb' | 'report' | 'user_management' | 'data_master' | 'manuver_template' | 'trending' | 'aliran_daya'

const PAGE_META: Record<PageType, { title: string; subtitle: string; icon: React.ElementType; color: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Selamat datang di RESPON', icon: LayoutGrid, color: 'text-pln-blue' },
  deklarasi: { title: 'Deklarasi Gangguan ULTG', subtitle: 'Buat laporan deklarasi gangguan baru', icon: AlertTriangle, color: 'text-red-500' },
  laporan: { title: 'Laporan Gangguan ULTG', subtitle: 'Generate laporan gangguan lengkap', icon: FileText, color: 'text-pln-blue' },
  manuver: { title: 'Jurnal Manuver GI', subtitle: 'Catat jurnal pembebasan / penormalan', icon: Zap, color: 'text-amber-500' },
  riwayat: { title: 'Riwayat ULTG & GI', subtitle: 'Kelola riwayat semua laporan yang tersimpan', icon: Database, color: 'text-purple-600' },
  akun: { title: 'Akun Saya', subtitle: 'Profil dan pengaturan akun', icon: User, color: 'text-pln-blue' },
  jurnal_gangguan: { title: 'Jurnal Gangguan GI', subtitle: 'Catatan jurnal kejadian gangguan GI', icon: History, color: 'text-red-600' },
  laporan_beban: { title: 'Jurnal Beban GI', subtitle: 'Jurnal beban gardu induk', icon: Database, color: 'text-emerald-600' },
  laporan_pekerjaan: { title: 'Laporan Progress Pekerjaan ULTG & GI', subtitle: 'Laporan proses pekerjaan harian/kritikal', icon: FileText, color: 'text-indigo-600' },
  user_management: { title: 'Manajemen User', subtitle: 'Kelola akun pengguna sistem', icon: Users, color: 'text-purple-600' },
  data_master: { title: 'Data Master', subtitle: 'Kelola pilihan dropdown seluruh form', icon: Database, color: 'text-pln-blue' },
  manuver_template: { title: 'Template Manuver', subtitle: 'Kelola template langkah manuver GI', icon: Zap, color: 'text-amber-500' },
  trending: { title: 'Trending', subtitle: 'Tren aktivitas & beban gardu induk', icon: TrendingUp, color: 'text-emerald-600' },
  aliran_daya: { title: 'Aliran Daya GI', subtitle: 'Visualisasi arah aliran daya berdasarkan jurnal beban terakhir', icon: Zap, color: 'text-sky-600' },
  temuan: { title: 'Temuan Anomali / Alarm GI', subtitle: 'Laporan temuan anomali dan tindak lanjut', icon: AlertTriangle, color: 'text-red-500' },
  briefing_pdkb: { title: 'Laporan Briefing PDKB', subtitle: 'Laporan tailgate session / briefing pekerjaan PDKB', icon: FileCheck2, color: 'text-sky-600' },
  report: { title: 'Generate Laporan', subtitle: 'Laporan beban GI (PDF) & flyer progress pekerjaan (gambar)', icon: FileText, color: 'text-emerald-600' },
}

const PDKB_PAGE_META_OVERRIDE: Partial<Record<PageType, { title: string; subtitle: string; icon: React.ElementType; color: string }>> = {
  laporan_pekerjaan: { title: 'Laporan Progress Pekerjaan PDKB', subtitle: 'Laporan progress pekerjaan PDKB harian/kritikal se-UPT', icon: FileText, color: 'text-indigo-600' },
  temuan: { title: 'Temuan Anomali / Inspeksi PDKB', subtitle: 'Laporan temuan anomali dan hasil inspeksi PDKB se-UPT', icon: AlertTriangle, color: 'text-red-500' },
  riwayat: { title: 'Riwayat Report PDKB', subtitle: 'Riwayat laporan PDKB & riwayat kirim WA Anda', icon: Database, color: 'text-purple-600' },
  trending: { title: 'Trending PDKB', subtitle: 'Tren aktivitas pelaporan PDKB Anda', icon: TrendingUp, color: 'text-emerald-600' },
  report: { title: 'Generate Laporan', subtitle: 'Generate flyer progress pekerjaan PDKB dari laporan Anda', icon: FileText, color: 'text-emerald-600' },
}

const NAV_ITEMS: { id: PageType; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'deklarasi', label: 'Deklarasi Gangguan ULTG', icon: AlertTriangle },
  { id: 'laporan', label: 'Laporan Gangguan ULTG', icon: FileText },
  { id: 'manuver', label: 'Jurnal Manuver GI', icon: Zap },
  { id: 'jurnal_gangguan', label: 'Jurnal Gangguan GI', icon: History },
  { id: 'laporan_pekerjaan', label: 'Laporan Progress Pekerjaan ULTG & GI', icon: FileText },
  { id: 'laporan_beban', label: 'Jurnal Beban GI', icon: Database },
  { id: 'temuan', label: 'Temuan Anomali / Alarm GI', icon: AlertTriangle },
  { id: 'briefing_pdkb', label: 'Laporan Briefing PDKB', icon: FileCheck2 },
  { id: 'riwayat', label: 'Riwayat Report ULTG & GI', icon: Database },
  { id: 'aliran_daya', label: 'Aliran Daya', icon: Zap },
  { id: 'trending', label: 'Trending', icon: TrendingUp },
  { id: 'report', label: 'Generate Laporan', icon: FileText },
]

type RecentItem = { id: number; jenis_deklarasi: string; tanggal: string; waktu: string; lokasi: string; jenis_gangguan: string }

export default function App() {
  const { isAuthenticated, isAdmin, isAdminGi, isAdminPdkb, session, error: authError, loading: authLoading, login, login2fa, logout, setError: setAuthError, patchSession } = useAuth()
  const { gatewayConfig, recipients, dataMaster, syncError, clearSyncError, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings(session?.token)
  const giList   = isAdminGi && session?.gi   ? session.gi.split(',').map(s => s.trim()).filter(Boolean)   : undefined
  const pdkbFullUnit = isAdminPdkb && session?.ultg ? session.ultg.split(',')[0].trim() : undefined
  const pdkbUpt  = pdkbFullUnit ? pdkbFullUnit.split(' - ')[0].trim() : undefined
  const pdkbSubUnit = pdkbFullUnit && pdkbFullUnit.includes(' - ')
    ? pdkbFullUnit.split(' - ').slice(1).join(' - ').trim()
    : (isAdminPdkb ? 'PDKB JARINGAN' : undefined)
  const ultgList = !isAdmin && !isAdminGi && !isAdminPdkb && session?.ultg ? session.ultg.split(',').map(s => s.trim()).filter(Boolean) : undefined
  // GI yang berada di bawah ULTG (admin_ultg) atau UPT (admin_pdkb)
  const subordinateGiList = !isAdmin && !isAdminGi && session?.subordinateGis
    ? session.subordinateGis.split(',').map(s => s.trim()).filter(Boolean)
    : undefined
  const pdkbUltgsForRecipient = useMemo(() => {
    if (!isAdminPdkb || !pdkbUpt) return undefined
    const ultgsInUpt = (dataMaster.hierarki?.ultg ?? [])
      .filter(u => u.upt === pdkbUpt)
      .map(u => `${u.upt} - ${u.nama}`)
    const items = [pdkbFullUnit, pdkbUpt, `${pdkbUpt} - PDKB JARINGAN`, ...ultgsInUpt].filter((x): x is string => Boolean(x))
    return [...new Set(items)]
  }, [isAdminPdkb, pdkbFullUnit, pdkbUpt, dataMaster.hierarki])
  // GI yang boleh diakses untuk Report (sesuai role)
  const reportGiOptions = isAdmin ? (dataMaster.lokasi ?? [])
    : isAdminGi ? (giList ?? [])
    : (subordinateGiList ?? [])
  const reportLockedGi = isAdminGi && giList?.length === 1 ? giList[0] : undefined
  // Nama ULTG & UPT untuk cover laporan Rekap/Detail (derive dari hierarki + scope user)
  const reportUltgName = useMemo(() => {
    if (ultgList && ultgList.length) return ultgList.join(', ')
    const all = dataMaster.hierarki?.ultg?.map(u => u.nama) ?? []
    return all.join(', ')
  }, [ultgList, dataMaster.hierarki])
  const reportUptName = useMemo(() => {
    const h = dataMaster.hierarki
    if (!h?.ultg) return (h?.upt ?? []).join(', ')
    const upts = (ultgList && ultgList.length)
      ? [...new Set(h.ultg.filter(u => ultgList.includes(u.nama)).map(u => u.upt))]
      : (h.upt ?? [])
    return upts.join(', ')
  }, [ultgList, dataMaster.hierarki])

  const [currentPage, setCurrentPage] = useState<PageType>(
    () => (sessionStorage.getItem('pln_current_page') as PageType) ?? 'dashboard'
  )
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingData, setEditingData] = useState<DeklarasiFormData | null>(null)
  const [editingRecord, setEditingRecord] = useState<{ id: number; type: HistoryType; data: unknown } | null>(null)
  // Preset Generate Laporan: dipakai saat redirect dari Jurnal Beban / Laporan Progress
  // (preselect kategori + record/tanggal). Sekali pakai → dikonsumsi ReportPage saat mount.
  const [reportPreset, setReportPreset] = useState<{ token: number; category: 'beban' | 'pekerjaan'; pekerjaanId?: number; tanggal?: string } | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [clockStr, setClockStr] = useState('')
  const [recentList, setRecentList] = useState<RecentItem[]>([])
  const [pendingMessage, setPendingMessage] = useState('')
  const [pendingImageUrl, setPendingImageUrl] = useState<string | undefined>(undefined)
  const [pendingVideoUrl, setPendingVideoUrl] = useState<string | undefined>(undefined)
  const [pendingDocumentUrl, setPendingDocumentUrl] = useState<string | undefined>(undefined)
  const [pendingFileName, setPendingFileName] = useState<string | undefined>(undefined)

  const [gwSettingsOpen, setGwSettingsOpen] = useState(false)
  const [recipientOpen, setRecipientOpen] = useState(false)

  const {
    config, gatewayOnline, checking, isConfigured, recheckGateway,
    updateConfig, updateRecipients: updateGwRecipients, sendBulk,
  } = useWaGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  // Reset to dashboard + scroll top on every login
  // setTimeout allows mobile keyboard to fully dismiss before scrolling
  useEffect(() => {
    if (isAuthenticated) {
      // Sesi dipulihkan (refresh): sessionStorage masih ada → pertahankan halaman
      // Login baru (setelah logout): sessionStorage sudah kosong → mulai dari dashboard
      const saved = sessionStorage.getItem('pln_current_page') as PageType | null
      if (!saved) {
        setCurrentPage('dashboard')
        sessionStorage.setItem('pln_current_page', 'dashboard')
      }
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'instant' }), 300)
    } else {
      sessionStorage.removeItem('pln_current_page')
    }
  }, [isAuthenticated])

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
    fetch('/api/gangguan', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : [])
      .then(data => setRecentList(Array.isArray(data) ? data.slice(0, 3) : []))
      .catch(() => { })
  }, [isAuthenticated])

  const navigate = useCallback((page: PageType) => {
    setCurrentPage(page)
    sessionStorage.setItem('pln_current_page', page)
    setSidebarOpen(false)
    setUserMenuOpen(false)
    window.scrollTo({ top: 0 })
    // Push history entry so Android back button triggers popstate instead of exiting
    if (page !== 'dashboard') {
      window.history.pushState({ page }, '')
    }
  }, [])

  // Redirect dari Jurnal Beban / Laporan Progress → Generate Laporan dengan preselect.
  const handleGenerateFlyer = useCallback((preset: { category: 'beban' | 'pekerjaan'; pekerjaanId?: number; tanggal?: string }) => {
    setReportPreset({ token: Date.now(), ...preset })
    navigate('report')
  }, [navigate])

  // Pastikan admin_pdkb tidak terjebak di halaman di luar wewenangnya (mis. sisa sessionStorage)
  useEffect(() => {
    if (!isAuthenticated || !isAdminPdkb) return
    const allowed: PageType[] = ['dashboard', 'laporan_pekerjaan', 'temuan', 'briefing_pdkb', 'riwayat', 'trending', 'report', 'akun']
    if (!allowed.includes(currentPage)) {
      setCurrentPage('dashboard')
      sessionStorage.setItem('pln_current_page', 'dashboard')
    }
  }, [isAuthenticated, isAdminPdkb, currentPage])

  // Handle Android hardware back button via popstate
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const prev = (e.state as { page?: PageType } | null)?.page
      if (currentPage !== 'dashboard') {
        setCurrentPage('dashboard')
        sessionStorage.setItem('pln_current_page', 'dashboard')
        window.scrollTo({ top: 0 })
      } else if (prev) {
        setCurrentPage(prev)
        sessionStorage.setItem('pln_current_page', prev)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [currentPage])

  const handleEditGangguan = useCallback((id: number, data: DeklarasiFormData) => {
    setEditingId(id); setEditingData(data); setCurrentPage('deklarasi'); window.scrollTo({ top: 0 })
  }, [])

  const handleEditRecord = useCallback((id: number, type: HistoryType, data: unknown) => {
    // Normalize laporan_beban: pekHariIni/pekBesok may be string (old data) or string[]
    let normalizedData = data
    if (type === 'laporan_beban' && data && typeof data === 'object') {
      const d = data as Record<string, unknown>
      normalizedData = {
        ...d,
        pekHariIni: Array.isArray(d.pekHariIni) ? d.pekHariIni : [String(d.pekHariIni ?? '')],
        pekBesok: Array.isArray(d.pekBesok) ? d.pekBesok : [String(d.pekBesok ?? '')],
      }
    }
    setEditingRecord({ id, type, data: normalizedData })
    const pageMap: Partial<Record<HistoryType, PageType>> = {
      jurnal_gangguan: 'jurnal_gangguan',
      laporan: 'laporan',
      laporan_pekerjaan: 'laporan_pekerjaan',
      laporan_beban: 'laporan_beban',
      manuver: 'manuver',
      temuan: 'temuan',
      briefing_pdkb: 'briefing_pdkb',
    }
    const page = pageMap[type]
    if (page) { setCurrentPage(page); window.scrollTo({ top: 0 }) }
  }, [])

  const handleEditComplete = useCallback(() => {
    setEditingId(null); setEditingData(null); setEditingRecord(null)
  }, [])

  const openRecipientSelector = useCallback(async (message: string, imageUrl?: string, videoUrl?: string, documentUrl?: string, fileName?: string) => {
    setPendingMessage(message)
    setPendingImageUrl(imageUrl)
    setPendingVideoUrl(videoUrl)
    setPendingDocumentUrl(documentUrl)
    setPendingFileName(fileName)
    if (!isConfigured) {
      if (isAdmin) setGwSettingsOpen(true)
      else setRecipientOpen(true)
      return
    }
    if (gatewayOnline !== true) {
      await recheckGateway()
    }
    setRecipientOpen(true)
  }, [isConfigured, gatewayOnline, isAdmin, recheckGateway])

  const handleSendBulk = useCallback(
    (selected: GatewayRecipient[], message: string, onUpdate: (o: SendOutcome[]) => void, imageUrl?: string, videoUrl?: string, captionOn?: 'image' | 'video', documentUrl?: string, fileName?: string) =>
      sendBulk(selected, message, onUpdate, imageUrl, videoUrl, captionOn, documentUrl, fileName),
    [sendBulk],
  )

  if (!isAuthenticated) {
    return <LoginPage error={authError} loading={authLoading} onLogin={login} onLogin2fa={login2fa} onClearError={() => setAuthError('')} />
  }

  const isDashboard = currentPage === 'dashboard'
  const pageMeta = (isAdminPdkb && PDKB_PAGE_META_OVERRIDE[currentPage]) || PAGE_META[currentPage]

  const systemStatus = !isConfigured
    ? { label: 'Gateway Belum Dikonfigurasi', dot: 'bg-gray-400', text: 'text-gray-500' }
    : checking
      ? { label: 'Memeriksa...', dot: 'bg-amber-400 animate-pulse', text: 'text-amber-600' }
      : gatewayOnline === true
        ? { label: 'Sistem Normal', dot: 'bg-emerald-400', text: 'text-emerald-600' }
        : { label: 'Gateway Offline', dot: 'bg-red-400', text: 'text-red-500' }

  const nameStr = session?.full_name?.trim() || session?.username || ''
  const initials = nameStr.includes(' ')
    ? nameStr.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : nameStr.slice(0, 2).toUpperCase()

  const gwDot = !isConfigured ? 'bg-gray-400' : checking ? 'bg-amber-400' : gatewayOnline === true ? 'bg-emerald-400' : 'bg-red-400'

  // Dashboard card data
  const mainCards = [
    { id: 'deklarasi' as PageType, title: 'Deklarasi Gangguan ULTG', desc: 'Buat deklarasi gangguan baru dan kirim notifikasi via WhatsApp.', btn: 'Buat Deklarasi', sub: 'Form deklarasi cepat', icon: AlertTriangle, iBg: 'bg-pln-blue-100', iColor: 'text-pln-blue', bCls: 'bg-pln-blue hover:bg-pln-blue-dark text-white', onClick: () => navigate('deklarasi') },
    { id: 'laporan' as PageType, title: 'Laporan Gangguan ULTG', desc: 'Generate laporan gangguan lengkap multi-seksi dengan kronologi.', btn: 'Buat Laporan', sub: 'Laporan multi-seksi', icon: FileText, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('laporan') },
    { id: 'manuver' as PageType, title: 'Jurnal Manuver GI', desc: 'Catat jurnal pembebasan dan penormalan tegangan peralatan.', btn: 'Buat Jurnal', sub: 'Pembebasan / penormalan', icon: Zap, iBg: 'bg-amber-100', iColor: 'text-amber-600', bCls: 'bg-amber-500 hover:bg-amber-600 text-white', onClick: () => navigate('manuver') },
    { id: 'jurnal_gangguan' as PageType, title: 'Jurnal Gangguan GI', desc: 'Catat jurnal kejadian gangguan di gardu induk lengkap dengan data relay.', btn: 'Buat Jurnal', sub: 'Counter PMT & relay', icon: History, iBg: 'bg-red-100', iColor: 'text-red-600', bCls: 'bg-red-600 hover:bg-red-700 text-white', onClick: () => navigate('jurnal_gangguan') },
    { id: 'laporan_pekerjaan' as PageType, title: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan proses pekerjaan per bidang harian dan kritikal.', btn: 'Buat Laporan', sub: 'Harpro/Hargi/Harjar/K3', icon: FileText, iBg: 'bg-indigo-100', iColor: 'text-indigo-600', bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white', onClick: () => navigate('laporan_pekerjaan') },
    { id: 'laporan_beban' as PageType, title: 'Jurnal Beban GI', desc: 'Jurnal beban tegangan busbar, penghantar, trafo, dan suhu trafo GI.', btn: 'Buat Jurnal', sub: 'Tegangan & beban GI', icon: Database, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('laporan_beban') },
    { id: 'temuan' as PageType, title: 'Temuan Anomali / Alarm GI', desc: 'Laporan temuan anomali dan tindak lanjut perbaikan.', btn: 'Buat Laporan', sub: 'Temuan & tindak lanjut', icon: AlertTriangle, iBg: 'bg-red-100', iColor: 'text-red-500', bCls: 'bg-red-500 hover:bg-red-600 text-white', onClick: () => navigate('temuan') },
    { id: 'briefing_pdkb' as PageType, title: 'Laporan Briefing PDKB', desc: 'Laporan tailgate session / briefing pekerjaan PDKB sebelum pelaksanaan.', btn: 'Buat Briefing', sub: 'Procedure, IK & Personil', icon: FileCheck2, iBg: 'bg-sky-100', iColor: 'text-sky-600', bCls: 'bg-sky-600 hover:bg-sky-700 text-white', onClick: () => navigate('briefing_pdkb') },
    { id: 'report' as PageType, title: 'Generate Laporan', desc: 'Laporan mingguan & bulanan beban GI dalam PDF profesional.', btn: 'Buat Report', sub: 'PDF mingguan & bulanan', icon: FileText, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('report') },
    { id: 'aliran_daya' as PageType, title: 'Aliran Daya GI', desc: 'Visualisasi arah aliran daya berdasarkan jurnal beban terakhir per GI.', btn: 'Lihat Aliran', sub: 'Flow daya real-time', icon: Zap, iBg: 'bg-sky-100', iColor: 'text-sky-600', bCls: 'bg-sky-500 hover:bg-sky-600 text-white', onClick: () => navigate('aliran_daya') },
    { id: 'riwayat' as PageType, title: 'Riwayat Report ULTG & GI', desc: 'Lihat dan kelola riwayat semua laporan yang tersimpan.', btn: 'Lihat Riwayat', sub: 'Arsip laporan', icon: Database, iBg: 'bg-purple-100', iColor: 'text-purple-600', bCls: 'bg-purple-600 hover:bg-purple-700 text-white', onClick: () => navigate('riwayat') },
    { id: 'trending' as PageType, title: 'Trending', desc: 'Tren aktivitas dan beban gardu induk — busbar, penghantar, trafo & suhu.', btn: 'Lihat Trending', sub: 'Grafik mingguan & bulanan', icon: TrendingUp, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('trending') },
  ]

  const giCards = isAdminGi ? [
    { id: 'manuver' as PageType, title: 'Jurnal Manuver GI', desc: 'Catat jurnal pembebasan dan penormalan tegangan.', btn: 'Buat Jurnal', sub: 'Pembebasan / penormalan', icon: Zap, iBg: 'bg-amber-100', iColor: 'text-amber-600', bCls: 'bg-amber-500 hover:bg-amber-600 text-white', onClick: () => navigate('manuver') },
    { id: 'laporan_beban' as PageType, title: 'Jurnal Beban GI', desc: 'Jurnal beban tegangan busbar, penghantar, trafo, dan suhu.', btn: 'Buat Jurnal', sub: 'Tegangan & beban GI', icon: Database, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('laporan_beban') },
    { id: 'jurnal_gangguan' as PageType, title: 'Jurnal Gangguan GI', desc: 'Catat jurnal kejadian gangguan di gardu induk.', btn: 'Buat Jurnal', sub: 'Counter PMT & relay', icon: History, iBg: 'bg-red-100', iColor: 'text-red-600', bCls: 'bg-red-600 hover:bg-red-700 text-white', onClick: () => navigate('jurnal_gangguan') },
    { id: 'laporan_pekerjaan' as PageType, title: 'Laporan Progress Pekerjaan ULTG & GI', desc: 'Laporan proses pekerjaan harian dan kritikal GI.', btn: 'Buat Laporan', sub: 'Harian / kritikal', icon: FileText, iBg: 'bg-indigo-100', iColor: 'text-indigo-600', bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white', onClick: () => navigate('laporan_pekerjaan') },
    { id: 'temuan' as PageType, title: 'Temuan Anomali / Alarm GI', desc: 'Laporan temuan anomali dan tindak lanjut perbaikan.', btn: 'Buat Laporan', sub: 'Temuan & tindak lanjut', icon: AlertTriangle, iBg: 'bg-red-100', iColor: 'text-red-500', bCls: 'bg-red-500 hover:bg-red-600 text-white', onClick: () => navigate('temuan') },
    { id: 'report' as PageType, title: 'Generate Laporan', desc: 'Laporan mingguan & bulanan beban GI dalam PDF profesional.', btn: 'Buat Report', sub: 'PDF mingguan & bulanan', icon: FileText, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('report') },
    { id: 'aliran_daya' as PageType, title: 'Aliran Daya GI', desc: 'Visualisasi arah aliran daya berdasarkan jurnal beban terakhir.', btn: 'Lihat Aliran', sub: 'Flow daya real-time', icon: Zap, iBg: 'bg-sky-100', iColor: 'text-sky-600', bCls: 'bg-sky-500 hover:bg-sky-600 text-white', onClick: () => navigate('aliran_daya') },
    { id: 'riwayat' as PageType, title: 'Riwayat GI', desc: 'Lihat dan kelola riwayat catatan GI yang tersimpan.', btn: 'Lihat Riwayat', sub: 'Arsip catatan GI', icon: Database, iBg: 'bg-purple-100', iColor: 'text-purple-600', bCls: 'bg-purple-600 hover:bg-purple-700 text-white', onClick: () => navigate('riwayat') },
    { id: 'trending' as PageType, title: 'Trending', desc: 'Tren beban GI — busbar, penghantar, trafo & suhu trafo.', btn: 'Lihat Trending', sub: 'Grafik mingguan & bulanan', icon: TrendingUp, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('trending') },
  ] : []

  const pdkbCards = isAdminPdkb ? [
    { id: 'laporan_pekerjaan' as PageType, title: 'Laporan Progress Pekerjaan PDKB', desc: 'Laporan progress pekerjaan PDKB harian dan kritikal lintas GI se-UPT.', btn: 'Buat Laporan', sub: 'WP, Procedure, IK & Progress', icon: FileText, iBg: 'bg-indigo-100', iColor: 'text-indigo-600', bCls: 'bg-indigo-600 hover:bg-indigo-700 text-white', onClick: () => navigate('laporan_pekerjaan') },
    { id: 'temuan' as PageType, title: 'Temuan Anomali / Inspeksi PDKB', desc: 'Laporan temuan anomali, hasil inspeksi PDKB, dan tindak lanjut.', btn: 'Buat Laporan', sub: 'Temuan & tindak lanjut', icon: AlertTriangle, iBg: 'bg-red-100', iColor: 'text-red-500', bCls: 'bg-red-500 hover:bg-red-600 text-white', onClick: () => navigate('temuan') },
    { id: 'briefing_pdkb' as PageType, title: 'Laporan Briefing PDKB', desc: 'Laporan tailgate session / briefing pekerjaan PDKB beserta procedure & personil.', btn: 'Buat Briefing', sub: 'Tailgate Session PDKB', icon: FileCheck2, iBg: 'bg-sky-100', iColor: 'text-sky-600', bCls: 'bg-sky-600 hover:bg-sky-700 text-white', onClick: () => navigate('briefing_pdkb') },
    { id: 'report' as PageType, title: 'Generate Laporan', desc: 'Generate flyer progress pekerjaan PDKB dari laporan yang Anda buat.', btn: 'Generate Flyer', sub: 'Flyer progress PDKB', icon: FileText, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('report') },
    { id: 'riwayat' as PageType, title: 'Riwayat Report & Kirim WA', desc: 'Lihat dan kelola riwayat laporan PDKB serta riwayat kirim WA Anda.', btn: 'Lihat Riwayat', sub: 'Arsip laporan Anda', icon: Database, iBg: 'bg-purple-100', iColor: 'text-purple-600', bCls: 'bg-purple-600 hover:bg-purple-700 text-white', onClick: () => navigate('riwayat') },
    { id: 'trending' as PageType, title: 'Trending PDKB', desc: 'Grafik tren aktivitas laporan progress, temuan inspeksi & briefing PDKB Anda.', btn: 'Lihat Trending', sub: 'Tren aktivitas Anda', icon: TrendingUp, iBg: 'bg-emerald-100', iColor: 'text-emerald-600', bCls: 'bg-emerald-600 hover:bg-emerald-700 text-white', onClick: () => navigate('trending') },
  ] : []

  const roleCards = isAdminGi ? giCards
    : isAdminPdkb ? pdkbCards
    : mainCards.filter(c => {
      if (c.id === 'laporan_beban' && !isAdmin) return false
      if ((c.id === 'manuver' || c.id === 'jurnal_gangguan') && !isAdmin) return false
      if ((c.id === 'temuan' || c.id === 'briefing_pdkb') && !isAdmin) return false
      return true
    })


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
            <div className="h-11 w-11 rounded-xl bg-white flex items-center justify-center flex-shrink-0 shadow-card p-0.5 overflow-hidden">
              <img src="/RESPON.png" className="h-full w-full object-cover rounded-lg" alt="logo" />
            </div>
            <div>
              <p className="text-white font-extrabold text-sm leading-none tracking-wide">RESPON</p>
              <p className="text-pln-yellow font-bold text-[10px] leading-none mt-0.5 tracking-widest">Rekap Evaluasi Sistem & Pelaporan Operasional</p>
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
            { id: 'dashboard' as PageType, label: 'Dashboard', icon: LayoutGrid },
            { id: 'manuver' as PageType, label: 'Jurnal Manuver GI', icon: Zap },
            { id: 'laporan_beban' as PageType, label: 'Jurnal Beban GI', icon: Database },
            { id: 'jurnal_gangguan' as PageType, label: 'Jurnal Gangguan GI', icon: History },
            { id: 'laporan_pekerjaan' as PageType, label: 'Laporan Progress Pekerjaan ULTG & GI', icon: FileText },
            { id: 'temuan' as PageType, label: 'Temuan Anomali / Alarm GI', icon: AlertTriangle },
            { id: 'aliran_daya' as PageType, label: 'Aliran Daya', icon: Zap },
            { id: 'riwayat' as PageType, label: 'Riwayat GI', icon: Database },
            { id: 'trending' as PageType, label: 'Trending', icon: TrendingUp },
            { id: 'report' as PageType, label: 'Generate Laporan', icon: FileText },
          ] : isAdminPdkb ? [
            { id: 'dashboard' as PageType, label: 'Dashboard', icon: LayoutGrid },
            { id: 'laporan_pekerjaan' as PageType, label: 'Laporan Progress Pekerjaan PDKB', icon: FileText },
            { id: 'temuan' as PageType, label: 'Temuan Anomali / Inspeksi PDKB', icon: AlertTriangle },
            { id: 'briefing_pdkb' as PageType, label: 'Laporan Briefing PDKB', icon: FileCheck2 },
            { id: 'report' as PageType, label: 'Generate Laporan', icon: FileText },
            { id: 'riwayat' as PageType, label: 'Riwayat Report & WA', icon: Database },
            { id: 'trending' as PageType, label: 'Trending', icon: TrendingUp },
          ] : NAV_ITEMS.filter(item => {
            if (item.id === 'laporan_beban' && !isAdmin) return false
            if ((item.id === 'manuver' || item.id === 'jurnal_gangguan') && !isAdmin) return false
            if ((item.id === 'temuan' || item.id === 'briefing_pdkb') && !isAdmin) return false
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
          {isAdminPdkb && (
            <div className="pt-3 px-3 pb-1">
              <p className="text-white/40 text-[10px] font-semibold uppercase tracking-widest">
                {pdkbFullUnit || 'PDKB'}
              </p>
            </div>
          )}

          {isAdmin && (<>
            <div className="pt-4 pb-2">
              <p className="text-white/40 text-[10px] font-semibold uppercase tracking-widest px-3">Administrasi</p>
            </div>
            {[
              { label: 'Data Master', icon: Database, onClick: () => navigate('data_master') },
              { label: 'Template Manuver', icon: Zap, onClick: () => navigate('manuver_template') },
              { label: 'WA Gateway', icon: Settings2, onClick: () => { setGwSettingsOpen(true); setSidebarOpen(false) }, dot: gwDot },
              { label: 'Manajemen User', icon: Users, onClick: () => navigate('user_management') },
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
              <p className="text-white/50 text-[10px] truncate">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : isAdminPdkb ? `Admin PDKB · ${pdkbFullUnit || '—'}` : 'Admin ULTG')}</p>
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
        <header className="lg:hidden sticky top-0 z-30 bg-pln-navy h-14 flex-shrink-0 flex items-center px-4 gap-3">
          {isDashboard ? (
            <>
              <button type="button" onClick={() => setSidebarOpen(true)}
                className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 flex-shrink-0">
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <div className="h-9 w-9 rounded-xl overflow-hidden flex-shrink-0 ring-1 ring-white/20 shadow-md">
                  <img src="/RESPON.png" className="h-full w-full object-cover" alt="logo" />
                </div>
                <div className="min-w-0">
                  <p className="text-white font-extrabold text-sm leading-none tracking-widest">RESPON</p>
                  <p className="text-pln-yellow text-[9px] uppercase tracking-widest mt-0.5 leading-none">Rekap Evaluasi Sistem & Pelaporan Operasional</p>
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
                <p className="text-[10px] text-gray-400 leading-none mt-0.5">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : isAdminPdkb ? `Admin PDKB · ${pdkbFullUnit || '—'}` : 'Admin ULTG')}</p>
              </div>
              <ChevronDown className={['h-3.5 w-3.5 text-gray-400 transition-transform duration-200', userMenuOpen ? 'rotate-180' : ''].join(' ')} />
            </button>

            {userMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                <div className="absolute top-full right-0 mt-1.5 w-52 bg-white rounded-xl border border-pln-border shadow-card-md overflow-hidden animate-scale-in z-50">
                  <div className="px-4 py-3 border-b border-pln-border">
                    <p className="text-sm font-semibold text-gray-900">{session?.full_name || session?.username}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{session?.jabatan || (isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session?.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : isAdminPdkb ? `Admin PDKB · ${pdkbFullUnit || '—'}` : 'Admin ULTG')}</p>
                  </div>
                  <button type="button" onClick={() => { navigate('akun'); setUserMenuOpen(false) }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-gray-700 hover:bg-pln-surface transition-colors">
                    <User className="h-4 w-4" />
                    Profil Akun
                  </button>
                  <div className="h-px bg-pln-border mx-4" />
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
          <div className="lg:hidden bg-pln-navy">

            {/* Hero — solid navy, seamless with sticky top bar */}
            <div className="bg-pln-navy px-4 pt-4 pb-12">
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

              {/* Info Banner */}
              {dataMaster?.infoBanner?.aktif && dataMaster.infoBanner.judul && (() => {
                const b = dataMaster.infoBanner
                const inner = (
                  <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-3 mb-4 active:scale-[0.98] transition-all duration-150">
                    <div className="h-9 w-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                      <span className="text-lg">⚠️</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-amber-900 truncate">{b.judul}</p>
                      {b.deskripsi && <p className="text-xs text-amber-700 truncate">{b.deskripsi}</p>}
                    </div>
                    {b.url && <ExternalLink className="h-4 w-4 text-amber-500 flex-shrink-0" />}
                  </div>
                )
                return b.url
                  ? <a href={b.url} target="_blank" rel="noopener noreferrer">{inner}</a>
                  : <div>{inner}</div>
              })()}

              <div className="grid grid-cols-2 gap-3">
                {roleCards.map((card, i) => (
                  <button key={i} type="button" onClick={card.onClick}
                    className="bg-white rounded-2xl border border-pln-border shadow-card p-4 flex items-center gap-3 text-left active:scale-[0.97] transition-all duration-150">
                    <div className="flex-shrink-0 p-[2.5px] rounded-2xl" style={{ background: 'linear-gradient(145deg,rgba(255,255,255,0.45) 0%,rgba(0,0,0,0.3) 100%)', boxShadow: '0 4px 10px rgba(0,0,0,0.28),0 1px 3px rgba(0,0,0,0.18),inset 0 1px 0 rgba(255,255,255,0.12)' }}>
                      <img src={`/icons/${card.id}.png?v=2`} alt="" className="h-12 w-12 rounded-[13px] object-cover object-top block" />
                    </div>
                    <p className="text-xs font-bold text-gray-800 leading-snug line-clamp-2">{card.title}</p>
                  </button>
                ))}
              </div>

              {/* Recent gangguan */}
              {recentList.length > 0 && (
                <div className="mt-5">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-bold text-gray-800">Aktivitas Terakhir</p>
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
              <p className="text-[11px] text-gray-400 uppercase tracking-widest mb-0.5">RESPON · Rekap Evaluasi Sistem & Pelaporan Operasional</p>
              <h2 className="text-xl font-bold text-gray-900">
                Selamat datang, <span className="text-pln-blue">{session?.full_name || session?.username}</span>
              </h2>
            </div>

            {/* Info Banner desktop */}
            {dataMaster?.infoBanner?.aktif && dataMaster.infoBanner.judul && (() => {
              const b = dataMaster.infoBanner
              const inner = (
                <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 mb-6 hover:bg-amber-100 transition-colors">
                  <div className="h-9 w-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                    <span className="text-lg">⚠️</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-amber-900">{b.judul}</p>
                    {b.deskripsi && <p className="text-xs text-amber-700">{b.deskripsi}</p>}
                  </div>
                  {b.url && <ExternalLink className="h-4 w-4 text-amber-500 flex-shrink-0" />}
                </div>
              )
              return b.url
                ? <a href={b.url} target="_blank" rel="noopener noreferrer">{inner}</a>
                : <div>{inner}</div>
            })()}

            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">Menu Operasional</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              {roleCards.map((card, i) => (
                <div key={i} className="card-hover p-6 flex flex-col items-center text-center group">
                  <div className="flex-shrink-0 p-[3px] rounded-3xl mb-5" style={{ background: 'linear-gradient(145deg,rgba(255,255,255,0.45) 0%,rgba(0,0,0,0.3) 100%)', boxShadow: '0 6px 16px rgba(0,0,0,0.28),0 2px 5px rgba(0,0,0,0.18),inset 0 1px 0 rgba(255,255,255,0.12)' }}>
                    <img src={`/icons/${card.id}.png?v=2`} alt="" className="h-20 w-20 rounded-[calc(1.5rem-3px)] object-cover object-top block" />
                  </div>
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
                <button type="button" onClick={() => navigate('manuver_template')}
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
                <button type="button" onClick={() => navigate('manuver_template')}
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
                  isAdminPdkb
                    ? ['laporan_pekerjaan', 'temuan', 'briefing_pdkb']
                    : isAdminGi
                      ? ['manuver', 'jurnal_gangguan', 'laporan_beban', 'laporan_pekerjaan', 'temuan']
                      : !isAdmin
                        ? ['deklarasi', 'laporan', 'laporan_pekerjaan', 'temuan']
                        : undefined
                }
                allowedLokasi={isAdminGi ? (giList ?? []) : isAdminPdkb ? undefined : !isAdmin ? (subordinateGiList ?? []) : undefined}
                allowedUltg={!isAdmin && !isAdminGi && !isAdminPdkb ? (ultgList ?? []) : undefined}
                gatewayConfig={config}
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
                onGenerateFlyer={isAdminGi ? undefined : handleGenerateFlyer}
              />
            )}

            {currentPage === 'laporan_pekerjaan' && (
              <LaporanPekerjaanPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={isAdminGi ? giList : isAdminPdkb ? subordinateGiList : undefined}
                showBidang={!isAdminGi && !isAdminPdkb}
                isPdkb={isAdminPdkb || (editingRecord?.type === 'laporan_pekerjaan' && Boolean((editingRecord.data as LaporanPekerjaanFormData)?.isPdkb))}
                defaultUpt={isAdminPdkb ? pdkbFullUnit : undefined}
                editingId={editingRecord?.type === 'laporan_pekerjaan' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'laporan_pekerjaan' ? editingRecord.data as LaporanPekerjaanFormData : undefined}
                onEditComplete={handleEditComplete}
                onGenerateFlyer={handleGenerateFlyer}
              />
            )}

            {currentPage === 'temuan' && (
              <TemuanPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={isAdminGi ? giList : isAdminPdkb ? subordinateGiList : undefined}
                defaultUptUltg={isAdminPdkb ? pdkbFullUnit : undefined}
                editingId={editingRecord?.type === 'temuan' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'temuan' ? editingRecord.data as TemuanFormData : undefined}
                onEditComplete={handleEditComplete}
              />
            )}

            {currentPage === 'briefing_pdkb' && (
              <BriefingPdkbPage
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                lockedGis={isAdminPdkb ? subordinateGiList : undefined}
                defaultUpt={isAdminPdkb ? pdkbUpt : undefined}
                defaultSubUnit={isAdminPdkb ? pdkbSubUnit : undefined}
                editingId={editingRecord?.type === 'briefing_pdkb' ? editingRecord.id : undefined}
                editingData={editingRecord?.type === 'briefing_pdkb' ? editingRecord.data as BriefingPdkbFormData : undefined}
                onEditComplete={handleEditComplete}
              />
            )}

            {currentPage === 'report' && (
              <ReportPage giOptions={reportGiOptions} lockedGi={reportLockedGi}
                scopeName={isAdmin ? 'Semua GI' : isAdminPdkb ? `PDKB ${pdkbUpt || ''}`.trim() : (ultgList && ultgList.length ? ultgList.join(' · ') : 'GI Saya')}
                uptName={reportUptName} ultgName={reportUltgName}
                giMeta={dataMaster.hierarki?.gi ?? []}
                isAdminGi={isAdminGi}
                isAdminPdkb={isAdminPdkb}
                thresholds={mergeThresholds(dataMaster.reportThresholds)}
                gatewayOnline={gatewayOnline} gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                preset={reportPreset}
                onPresetApplied={() => setReportPreset(null)} />
            )}

            {currentPage === 'user_management' && (
              <UserManagementPage
                token={session?.token ?? ''}
                currentUserId={session?.userId ?? 0}
              />
            )}

            {currentPage === 'data_master' && (
              <DataMasterPage data={dataMaster} onSave={updateDataMaster} token={session?.token} />
            )}

            {currentPage === 'manuver_template' && (
              <ManuverTemplatePage data={dataMaster} onSave={updateDataMaster} />
            )}

            {currentPage === 'trending' && (
              <TrendingPage
                dataMaster={dataMaster}
                lockedGis={isAdminGi ? (giList ?? []) : !isAdmin ? (subordinateGiList ?? []) : undefined}
                allowAllInScope={!isAdmin && !isAdminGi}
                allowedActivityTypes={isAdminPdkb ? ['laporan_pekerjaan', 'temuan', 'briefing_pdkb'] : undefined}
                hideBebanTab={isAdminPdkb}
              />
            )}

            {currentPage === 'aliran_daya' && (
              <AliranDayaPage lockedGis={isAdminGi ? (giList ?? []) : !isAdmin ? (subordinateGiList ?? []) : undefined} />
            )}

            {currentPage === 'akun' && session && (
              <AkunPage
                session={session}
                isAdmin={isAdmin}
                isAdminGi={isAdminGi}
                gwDot={gwDot}
                onLogout={logout}
                onPatchSession={patchSession}
                onOpenDm={() => navigate('data_master')}
                onOpenUserMgmt={() => navigate('user_management')}
                onOpenManuverTemplate={() => navigate('manuver_template')}
                onOpenGwSettings={() => setGwSettingsOpen(true)}
              />
            )}
          </div>
        )}

        {/* Desktop footer */}
        <footer className="mt-auto hidden lg:flex items-center justify-center px-8 py-3 border-t border-pln-border bg-white flex-shrink-0">
          <p className="text-[11px] text-gray-300 tracking-wide">
            RESPON &nbsp;&mdash;&nbsp; Terintegrasi untuk Operasi yang Andal &nbsp;&mdash;&nbsp; &copy; {new Date().getFullYear()}
          </p>
        </footer>
      </div>

      {/* ── Mobile bottom tab bar ────────────────────────────────── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-pln-border shadow-nav pb-safe">
        <div className="flex items-stretch h-16">
          {([
            { page: 'dashboard' as PageType, label: 'Beranda', icon: LayoutGrid },
            { page: 'riwayat' as PageType, label: 'Riwayat', icon: Database },
            { page: 'trending' as PageType, label: 'Trending', icon: TrendingUp },
            { page: 'akun' as PageType, label: 'Akun', icon: User },
          ]).map(tab => {
            const active = currentPage === tab.page
            const Icon = tab.icon
            return (
              <button key={tab.page} type="button" onClick={() => navigate(tab.page)}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 relative transition-colors active:bg-pln-surface">
                {active && <span className="absolute top-0 inset-x-0 h-0.5 bg-pln-blue rounded-b-full" />}
                <Icon className={['h-5 w-5 transition-colors', active ? 'text-pln-blue' : 'text-gray-400'].join(' ')} />
                <span className={['text-[10px] font-semibold transition-colors', active ? 'text-pln-blue' : 'text-gray-400'].join(' ')}>
                  {tab.label}
                </span>
              </button>
            )
          })}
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
      <GatewaySettingsModal open={gwSettingsOpen} onClose={() => setGwSettingsOpen(false)}
        config={config} recipients={recipients} dataMaster={dataMaster} gatewayOnline={gatewayOnline} checking={checking}
        token={session?.token}
        onSaveConfig={updateConfig} onSaveRecipients={updateGwRecipients} />
      <RecipientSelector open={recipientOpen} onClose={() => setRecipientOpen(false)}
        message={pendingMessage} imageUrl={pendingImageUrl} videoUrl={pendingVideoUrl}
        documentUrl={pendingDocumentUrl} fileName={pendingFileName}
        recipients={recipients} gatewayOnline={gatewayOnline}
        userGi={giList} userUltg={isAdminPdkb ? pdkbUltgsForRecipient : ultgList} userSubordinateGis={subordinateGiList} isAdmin={isAdmin}
        retryingConnection={checking}
        onRetryConnection={recheckGateway}
        onSendBulk={handleSendBulk}
        onOpenSettings={() => { setRecipientOpen(false); setGwSettingsOpen(true) }} />
    </div>
  )
}
