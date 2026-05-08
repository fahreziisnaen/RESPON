export const getWhatsAppUrl = (message: string, phone?: string): string => {
  const encoded = encodeURIComponent(message)
  if (phone) {
    const cleaned = phone.replace(/\D/g, '')
    return `https://wa.me/${cleaned}?text=${encoded}`
  }
  return `https://wa.me/?text=${encoded}`
}

export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const el = document.createElement('textarea')
    el.value = text
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.focus()
    el.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(el)
    return ok
  }
}

/** Inline-only markdown: bold, italic, strikethrough, code. No newline handling. */
export const parseInlineMarkdown = (text: string): string =>
  text
    .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
    .replace(/_([^_\n]+)_/g, '<em>$1</em>')
    .replace(/~([^~\n]+)~/g, '<s>$1</s>')
    .replace(/`([^`\n]+)`/g, '<code class="bg-black/10 px-0.5 rounded text-[11px] font-mono">$1</code>')
