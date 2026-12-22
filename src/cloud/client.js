import { createClient } from '@supabase/supabase-js'
import { cloudEnabled, SUPABASE_KEY, SUPABASE_URL } from './config'

/**
 * The one Supabase client. `null` when accounts are switched off, so callers
 * must go through CloudProvider rather than importing this directly.
 *
 * PKCE means a sign-in comes back as `?code=…` in the query string, never as
 * tokens in the URL fragment — which the share links (/shared#…) already use.
 */
export const supabase = cloudEnabled
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'aisle-ledger-auth',
      },
    })
  : null

/** Where a sign-in should land: the app's own front door, subpath included. */
export function appUrl() {
  return new URL(import.meta.env.BASE_URL || '/', window.location.origin).href
}
