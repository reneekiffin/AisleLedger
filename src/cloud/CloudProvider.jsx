import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { cloudEnabled } from './config'
import { appUrl, supabase } from './client'
import { createSupabaseRemote } from './remote'
import {
  createSyncEngine,
  getSyncState,
  hasDeviceOnlyData,
  hasLocalData,
  setSyncState,
  wipeLocalData,
} from './sync'

const CloudContext = createContext(null)

/**
 * Where someone is on the way in:
 *
 *   disabled   accounts are switched off (cloud.config.json is empty)
 *   loading    reading the saved session
 *   signedOut  nobody is signed in
 *   checking   signed in; asking whether this email is on the invitation list
 *   denied     signed in, but not on the list
 *   preparing  on the list; fetching their planner for the first time here
 *   ready      in
 *   unreachable  signed in, but the server can't be reached and nothing is
 *                saved on this device to work from yet
 */

const ACCESS_CACHE = (userId) => `aisle-ledger-access:${userId}`
const RECHECK_AFTER_MS = 5 * 60 * 1000

function readCachedAccess(userId) {
  try {
    return JSON.parse(localStorage.getItem(ACCESS_CACHE(userId)) || 'null')
  } catch {
    return null
  }
}

function writeCachedAccess(userId, access) {
  try {
    localStorage.setItem(ACCESS_CACHE(userId), JSON.stringify(access))
  } catch {
    /* private mode — fine, we just ask the server every time */
  }
}

/** Supabase reports "not allowed" in a few shapes; treat them all as one. */
const looksLikeDenied = (error) =>
  ['42501', 'PGRST301', '401', '403'].includes(String(error?.code ?? error?.status ?? ''))

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('timeout'), ms))])

export function CloudProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = not read yet
  const [access, setAccess] = useState(null) // { approved, admin, requested, email }
  const [phase, setPhase] = useState(cloudEnabled ? 'loading' : 'disabled')
  const [sync, setSync] = useState({ phase: 'idle', lastSyncedAt: null, error: null })
  const [authError, setAuthError] = useState('')
  const engineRef = useRef(null)
  const lastCheck = useRef(0)

  const user = session?.user ?? null
  const userId = user?.id ?? null

  // ---------------------------------------------------------- session

  useEffect(() => {
    if (!cloudEnabled) return undefined
    let alive = true

    // A provider can bounce someone back with ?error=… instead of a session.
    const params = new URLSearchParams(window.location.search)
    const description = params.get('error_description') || params.get('error')
    if (description) {
      setAuthError(description.replace(/\+/g, ' '))
      for (const key of ['error', 'error_code', 'error_description']) params.delete(key)
      const query = params.toString()
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`)
    }

    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data?.session ?? null)
    })
    // Keep this callback synchronous: Supabase holds a lock while it runs, and
    // calling back into the client from here can deadlock the tab.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (alive) setSession(next ?? null)
    })
    return () => {
      alive = false
      data?.subscription?.unsubscribe()
    }
  }, [])

  // ----------------------------------------------------------- access

  const checkAccess = useCallback(async () => {
    if (!userId) return null
    lastCheck.current = Date.now()
    const { data, error } = await supabase.rpc('my_access')
    if (error) throw error
    const next = {
      approved: Boolean(data?.approved),
      admin: Boolean(data?.admin),
      requested: Boolean(data?.requested),
      email: data?.email || '',
    }
    writeCachedAccess(userId, next)
    setAccess(next)
    return next
  }, [userId])

  useEffect(() => {
    if (!cloudEnabled || session === undefined) return undefined
    if (!userId) {
      setAccess(null)
      setPhase('signedOut')
      return undefined
    }

    let alive = true
    setPhase('checking')
    ;(async () => {
      let next
      try {
        next = await checkAccess()
      } catch {
        // Offline, most likely. Someone who was let in before can keep working
        // from what's on the device; everything syncs when they're back.
        next = readCachedAccess(userId)
        if (alive) setAccess(next)
      }
      if (!alive) return
      if (!next) setPhase('unreachable')
      else if (!next.approved) setPhase('denied')
    })()
    return () => {
      alive = false
    }
  }, [session === undefined, userId, checkAccess]) // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------- sync

  const approved = Boolean(access?.approved)

  useEffect(() => {
    if (!cloudEnabled || !userId || !approved) return undefined
    let alive = true

    const engine = createSyncEngine({
      userId,
      remote: createSupabaseRemote(supabase, userId),
      onStatus: (status) => {
        if (!alive) return
        setSync(status)
        // Being taken off the list shows up as a refused write.
        if (status.error && looksLikeDenied(status.error)) checkAccess().then(
          (next) => alive && next && !next.approved && setPhase('denied'),
          () => {},
        )
      },
    })
    engineRef.current = engine

    ;(async () => {
      await engine.prepare()
      const beenHereBefore = await getSyncState('initialDone', false)
      if (beenHereBefore) {
        // Open straight away from what's on the device; catch up behind it.
        if (alive) setPhase('ready')
        engine.sync().catch(() => {})
      } else {
        if (alive) setPhase('preparing')
        try {
          const result = await engine.sync()
          // A null result means this engine was stopped mid-flight (sign-out,
          // or React re-running the effect) — not a sync we can vouch for.
          if (!alive || !result) return
          await setSyncState('initialDone', true)
          setPhase('ready')
        } catch {
          // Couldn't fetch. If this device already holds a planner, let them
          // at it; otherwise there's nothing to show yet.
          if (alive) setPhase((await hasLocalData()) ? 'ready' : 'unreachable')
        }
      }
      if (alive) engine.start()
    })()

    return () => {
      alive = false
      engine.stop()
      if (engineRef.current === engine) engineRef.current = null
    }
  }, [userId, approved, checkAccess])

  // Notice a first successful sync that happened after an offline start.
  useEffect(() => {
    if (sync.lastSyncedAt) setSyncState('initialDone', true).catch(() => {})
  }, [sync.lastSyncedAt])

  // Re-ask "am I still on the list?" when the app comes back to the front.
  useEffect(() => {
    if (!cloudEnabled || !userId) return undefined
    const recheck = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastCheck.current < RECHECK_AFTER_MS) return
      checkAccess().then(
        (next) => {
          if (!next) return
          setPhase((current) => {
            if (!next.approved) return 'denied'
            return current === 'denied' ? 'checking' : current
          })
        },
        () => {},
      )
    }
    document.addEventListener('visibilitychange', recheck)
    window.addEventListener('focus', recheck)
    return () => {
      document.removeEventListener('visibilitychange', recheck)
      window.removeEventListener('focus', recheck)
    }
  }, [userId, checkAccess])

  // ---------------------------------------------------------- actions

  const signInWithGoogle = useCallback(async () => {
    setAuthError('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: appUrl() },
    })
    if (error) throw error
  }, [])

  /** Emails a one-time code (and a link). */
  const sendCode = useCallback(async (email) => {
    setAuthError('')
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: appUrl(), shouldCreateUser: true },
    })
    if (error) throw error
  }, [])

  const verifyCode = useCallback(async (email, code) => {
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.replace(/\s+/g, ''),
      type: 'email',
    })
    if (error) throw error
  }, [])

  /**
   * Signs out of this device. The planner stays in the account.
   *
   * Once every edit is confirmed saved, the copy on this device is removed
   * too, so the next person to use this browser finds nothing. Two cases keep
   * the device copy instead, locked behind sign-in, because wiping it would
   * lose something: edits that couldn't be sent (offline), and moodboard
   * photos, which only ever live on the device.
   *
   * @returns {{ unsent: boolean, kept: boolean }}
   */
  const signOut = useCallback(async () => {
    let unsent = false
    const engine = engineRef.current
    if (engine) {
      const outcome = await withTimeout(engine.sync().then(() => 'ok', () => 'failed'), 8000)
      unsent = outcome !== 'ok'
      engine.stop()
    }
    await supabase.auth.signOut({ scope: 'local' })
    const kept = unsent || !engine || (await hasDeviceOnlyData())
    if (!kept) await wipeLocalData()
    return { unsent, kept }
  }, [])

  const requestAccess = useCallback(
    async ({ name = '', message = '' } = {}) => {
      const { error } = await supabase.from('access_requests').upsert(
        {
          user_id: userId,
          email: (user?.email || '').toLowerCase(),
          name: name.trim().slice(0, 120),
          message: message.trim().slice(0, 500),
        },
        { onConflict: 'user_id' },
      )
      if (error) throw error
      setAccess((current) => (current ? { ...current, requested: true } : current))
    },
    [userId, user?.email],
  )

  /** Called from the "by invitation" screen's Check again button. */
  const recheckAccess = useCallback(async () => {
    const next = await checkAccess()
    if (next?.approved) setPhase('checking') // the sync effect takes it from here
    return next
  }, [checkAccess])

  const retry = useCallback(() => {
    // Simplest reliable way to re-run the whole way in.
    window.location.reload()
  }, [])

  /** Deletes the account and everything saved in it, here and on the server. */
  const deleteAccount = useCallback(async () => {
    engineRef.current?.stop()
    const { error } = await supabase.rpc('delete_my_account')
    if (error) throw error
    await wipeLocalData()
    try {
      localStorage.removeItem(ACCESS_CACHE(userId))
    } catch {
      /* ignore */
    }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  }, [userId])

  const syncNow = useCallback(() => engineRef.current?.sync() ?? Promise.resolve(null), [])

  const admin = useMemo(
    () => ({
      async overview() {
        const { data, error } = await supabase.rpc('admin_overview')
        if (error) throw error
        return data
      },
      async approve(email, name = '', note = '') {
        const { error } = await supabase.rpc('admin_approve', { p_email: email, p_name: name, p_note: note })
        if (error) throw error
      },
      async remove(email, erase = false) {
        const { error } = await supabase.rpc('admin_remove', { p_email: email, p_erase: erase })
        if (error) throw error
      },
      async dismiss(requestUserId) {
        const { error } = await supabase.rpc('admin_dismiss_request', { p_user_id: requestUserId })
        if (error) throw error
      },
    }),
    [],
  )

  const value = useMemo(
    () => ({
      enabled: cloudEnabled,
      phase,
      user,
      email: user?.email ?? '',
      isAdmin: Boolean(access?.admin),
      requested: Boolean(access?.requested),
      sync,
      authError,
      signInWithGoogle,
      sendCode,
      verifyCode,
      signOut,
      requestAccess,
      recheckAccess,
      retry,
      deleteAccount,
      syncNow,
      admin,
    }),
    [
      phase, user, access, sync, authError, signInWithGoogle, sendCode, verifyCode, signOut,
      requestAccess, recheckAccess, retry, deleteAccount, syncNow, admin,
    ],
  )

  return <CloudContext.Provider value={value}>{children}</CloudContext.Provider>
}

export function useCloud() {
  const ctx = useContext(CloudContext)
  if (!ctx) throw new Error('useCloud must be used inside <CloudProvider>')
  return ctx
}
