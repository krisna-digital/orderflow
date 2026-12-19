import { describe, it, expect } from 'vitest'
import { normalizeToken, pickPublic, corsHeaders, rateKey, clientIp } from '../supabase/functions/_shared/token'

describe('track-order: validasi token server-side', () => {
  it('menormalkan huruf kecil, spasi, dan tanpa tanda hubung', () => {
    expect(normalizeToken('ab12-cd34-ef56-0a1b')).toBe('AB12-CD34-EF56-0A1B')
    expect(normalizeToken(' ab12 cd34 ef56 0a1b ')).toBe('AB12-CD34-EF56-0A1B')
    expect(normalizeToken('AB12CD34EF560A1B')).toBe('AB12-CD34-EF56-0A1B')
  })
  it('menolak input tidak valid (termasuk nomor order yang mudah ditebak & injeksi)', () => {
    for (const bad of ['', 'KD-261218-001', 'ZZZZ-ZZZZ-ZZZZ-ZZZZ', "' or 1=1 --", 'AB12-CD34', 'A'.repeat(500), null, undefined, 123, {}]) {
      expect(normalizeToken(bad as unknown)).toBeNull()
    }
  })
})

describe('track-order: payload publik', () => {
  it('membuang semua field non-publik walaupun ikut terkirim', () => {
    const out = pickPublic({
      order_code: 'KD-1', job_name: 'J', received_at: 'x', status: 'waiting', estimated_completion: null,
      completed_at: null, cancelled_at: null,
      history: [{ status: 'waiting', at: 't', reason: 'RAHASIA' }],
      shop: { name: 'S', whatsapp: '62', secret: 'x' },
      customer_phone: '0812', price: 1000, down_payment: 1, admin_notes: 'n', hold_reason: 'r', storage_path: 'p',
    })
    const s = JSON.stringify(out)
    for (const leak of ['0812', 'price', 'down_payment', 'admin_notes', 'hold_reason', 'storage_path', 'RAHASIA', 'secret']) {
      expect(s).not.toContain(leak)
    }
    expect(out.order_code).toBe('KD-1')
  })
})

describe('track-order: utilitas', () => {
  it('rate key stabil, ter-hash, dan tidak memuat IP mentah', async () => {
    const a = await rateKey('req', '203.0.113.9')
    expect(a).toBe(await rateKey('req', '203.0.113.9'))
    expect(a).not.toBe(await rateKey('req', '203.0.113.10'))
    expect(a).not.toContain('203.0.113.9')
  })
  it('mengambil IP dari x-forwarded-for pertama', () => {
    const h = new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })
    expect(clientIp(h)).toBe('1.2.3.4')
  })
  it('CORS hanya mengizinkan origin terdaftar', () => {
    const c = corsHeaders('https://evil.com', 'https://krisna.github.io')
    expect(c['Access-Control-Allow-Origin']).toBe('https://krisna.github.io')
    expect(corsHeaders('https://krisna.github.io', 'https://krisna.github.io')['Access-Control-Allow-Origin']).toBe('https://krisna.github.io')
    expect(corsHeaders('https://x.com', '*')['Access-Control-Allow-Origin']).toBe('*')
  })
})
