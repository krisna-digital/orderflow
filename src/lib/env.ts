export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
  appName: (import.meta.env.VITE_APP_NAME as string | undefined) || 'KRISNA ORDER FLOW',
  brandName: (import.meta.env.VITE_BRAND_NAME as string | undefined) || 'KRISNA DIGITAL',
  publicWhatsapp: (import.meta.env.VITE_PUBLIC_WHATSAPP as string | undefined) ?? '',
}

export const isConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey)
