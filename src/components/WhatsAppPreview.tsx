import React, { useState } from 'react'
import {
  MessageSquare, Copy, Check, Send, ExternalLink,
  Wifi, WifiOff, AlertCircle, Loader2,
} from 'lucide-react'
import { parseInlineMarkdown, copyToClipboard, getWhatsAppUrl } from '../lib/whatsapp'
import { Button } from './ui/Button'

/** Renders WA message text with blockquote (>) and inline markdown support */
function MessageBody({ text }: { text: string }) {
  const lines = text.split('\n')
  const nodes: React.ReactNode[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (line === '') {
      nodes.push(<div key={`sp-${i}`} className="h-[6px]" />)
      continue
    }

    if (line.startsWith('>')) {
      const content = line.replace(/^>\s?/, '')
      nodes.push(
        <div key={i} className="flex items-stretch gap-[7px] my-[1.5px]">
          {/* WA blockquote bar — 4px, rounded ends, slightly darker than bubble */}
          <div
            className="flex-shrink-0 rounded-[2px]"
            style={{ width: '4px', background: '#5a9e6b', minHeight: '1em' }}
          />
          <span
            className="text-[13px] leading-[1.5] text-gray-700"
            dangerouslySetInnerHTML={{ __html: parseInlineMarkdown(content) }}
          />
        </div>,
      )
      continue
    }

    nodes.push(
      <div
        key={i}
        className="text-[13px] leading-[1.55] text-gray-800"
        dangerouslySetInnerHTML={{ __html: parseInlineMarkdown(line) }}
      />,
    )
  }

  return <>{nodes}</>
}

interface WhatsAppPreviewProps {
  message: string
  title: string
  phoneNumber?: string
  imageUrl?: string
  // Gateway integration
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: () => void
  errorMsg?: string
  busy?: boolean
}

export const WhatsAppPreview: React.FC<WhatsAppPreviewProps> = ({
  message,
  title,
  phoneNumber,
  imageUrl,
  gatewayOnline,
  gatewayConfigured,
  onSendViaGateway,
  errorMsg,
  busy = false,
}) => {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    const ok = await copyToClipboard(message)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  const handleOpenWA = () => {
    window.open(getWhatsAppUrl(message, phoneNumber), '_blank', 'noopener,noreferrer')
  }

  const isEmpty = !message.trim()

  const now = new Date()
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

  // Determine gateway button state
  const gwReady = gatewayConfigured && gatewayOnline === true
  const gwLabel = !gatewayConfigured
    ? 'Konfigurasi Gateway dulu'
    : gatewayOnline === false
    ? 'Gateway offline'
    : gatewayOnline === null
    ? 'Mengecek gateway...'
    : 'Kirim via Gateway — Pilih Kontak / Grup'

  return (
    <div className="flex flex-col h-full">
      {/* Header — matches card-section-header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-pln-border bg-pln-surface/60 rounded-t-2xl">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-wa-dark" />
          <span className="text-sm font-semibold text-gray-700">{title}</span>
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={handleCopy}
            className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-pln-surface transition-colors text-gray-500"
            title="Salin pesan"
          >
            {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Chat Bubble Area */}
      <div className="p-4 flex flex-col gap-3">
      <div
        className="rounded-xl overflow-hidden shadow-md"
        style={{ background: '#ECE5DD', minHeight: '280px' }}
      >
        {/* WA Header */}
        <div className="flex items-center gap-3 px-4 py-3" style={{ background: '#075E54' }}>
          <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
            PLN
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-white text-sm font-semibold leading-tight">ULTG SBS</div>
            <div className="text-white/70 text-xs">Dispatch Group</div>
          </div>
          {/* Gateway status dot in header */}
          {gatewayConfigured && (
            <div title={gwLabel}>
              {gatewayOnline === true
                ? <Wifi className="h-3.5 w-3.5 text-green-400" />
                : gatewayOnline === false
                ? <WifiOff className="h-3.5 w-3.5 text-red-400" />
                : <AlertCircle className="h-3.5 w-3.5 text-yellow-400" />}
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="p-3 overflow-y-auto" style={{ maxHeight: '380px' }}>
          {isEmpty && !imageUrl ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <MessageSquare className="h-12 w-12 text-gray-300 mb-3" />
              <p className="text-sm text-gray-400">Preview pesan akan muncul di sini</p>
              <p className="text-xs text-gray-300 mt-1">Isi form lalu klik Generate</p>
            </div>
          ) : (
            <div className="flex justify-end">
              <div
                className="relative max-w-[92%] rounded-lg rounded-tr-sm shadow-sm overflow-hidden"
                style={{ background: '#DCF8C6' }}
              >
                {/* Grid foto di atas bubble */}
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt="Grid foto laporan"
                    className="w-full block"
                    style={{ maxHeight: 280, objectFit: 'cover' }}
                  />
                )}
                <div className="break-words px-3 py-2">
                  <MessageBody text={message} />
                </div>
                <div className="flex items-center justify-end gap-1 mt-1.5">
                  <span className="text-[10px] text-gray-400">{timeStr}</span>
                  {/* Double-check WA icon */}
                  <svg viewBox="0 0 18 18" className="h-3 w-3 text-blue-500 fill-current">
                    <path d="M17.394 5.035l-.57-.444a.434.434 0 00-.609.076l-6.39 8.198a.38.38 0 01-.577.039l-.427-.388a.381.381 0 00-.578.038l-.451.576a.497.497 0 00.043.645l1.575 1.51a.38.38 0 00.578-.039l7.483-9.602a.436.436 0 00-.077-.609zm-4.892 0l-.57-.444a.434.434 0 00-.609.076l-6.39 8.198a.38.38 0 01-.577.039l-2.614-2.556a.435.435 0 00-.614.007l-.505.516a.435.435 0 00.007.614l3.887 3.8a.38.38 0 00.577-.039l7.483-9.602a.436.436 0 00-.075-.609z" />
                  </svg>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      {!isEmpty && (
        <div className="space-y-2">
          {/* Row 1: Copy + Open WA App */}
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="md"
              icon={copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              onClick={handleCopy}
              className="flex-1"
            >
              {copied ? 'Tersalin!' : 'Salin'}
            </Button>
            <Button
              variant="outline"
              size="md"
              icon={<ExternalLink className="h-4 w-4" />}
              onClick={handleOpenWA}
              className="flex-1"
            >
              Buka WA
            </Button>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-red-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Row 2: Gateway Send (prominent) */}
          <Button
            variant={gwReady ? 'secondary' : 'ghost'}
            size="md"
            fullWidth
            disabled={busy}
            icon={busy
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : gwReady
                ? <Send className="h-4 w-4" />
                : <WifiOff className="h-4 w-4" />}
            onClick={onSendViaGateway}
            className={!gwReady ? 'border border-dashed border-pln-border text-gray-500 cursor-pointer hover:bg-pln-surface/60' : ''}
          >
            {busy
              ? 'Menyiapkan pengiriman...'
              : gatewayOnline === false && gatewayConfigured
                ? 'Gateway offline — Klik untuk coba lagi'
                : gwLabel}
          </Button>
        </div>
      )}
      </div>
    </div>
  )
}
