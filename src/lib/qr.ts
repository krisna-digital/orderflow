import QRCode from 'qrcode'

/** URL tracking publik yang dapat dipindai dari nota. Memakai HashRouter agar aman di GitHub Pages. */
export function trackingUrl(token: string, origin = window.location.origin): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${origin}${base}#/track?k=${encodeURIComponent(token)}`
}

export function qrDataUrl(text: string, size = 220): Promise<string> {
  return QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: 'M' })
}
