import fileConfig from '../../cloud.config.json'

/*
 * Accounts and syncing are switched on by filling in cloud.config.json at the
 * top of the repo (see SETUP-ACCOUNTS.md). Both values are safe to publish:
 * the key is Supabase's public "anon" / "publishable" key, and every table is
 * locked down by the row level security rules in supabase/setup.sql.
 *
 * Left empty, the app behaves exactly as it did before accounts existed:
 * everything stays on the device and nobody signs in.
 */
const env = import.meta.env ?? {}

export const SUPABASE_URL = String(env.VITE_SUPABASE_URL || fileConfig.supabaseUrl || '').trim()
export const SUPABASE_KEY = String(env.VITE_SUPABASE_KEY || fileConfig.supabaseKey || '').trim()

export const cloudEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY)
