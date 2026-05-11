import { BarChart2 } from 'lucide-react'

export function LaporanBebanPage() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center px-4">
      <div className="h-16 w-16 rounded-3xl bg-emerald-50 flex items-center justify-center mb-4">
        <BarChart2 className="h-8 w-8 text-emerald-600" />
      </div>
      <h2 className="text-lg font-bold text-gray-800">Laporan Beban</h2>
      <p className="text-sm text-gray-400 mt-2 max-w-xs leading-relaxed">
        Fitur ini sedang dalam pengembangan. Segera hadir.
      </p>
    </div>
  )
}
