import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCloud } from './CloudProvider'
import { Button } from '../components/ui/Button'
import { TextArea, TextField } from '../components/ui/Field'
import { RingsIcon } from '../components/nav/Icons'

/**
 * Everything someone can see before they're let in: the wait, the sign-in,
 * and the "by invitation" screen. App.jsx renders this in place of the app
 * until CloudProvider reports `ready`.
 */

function Frame({ children }) {
  return (
    <div
      className="mx-auto flex min-h-full w-full max-w-md flex-col px-6"
      style={{
        paddingTop: 'calc(env(safe-area-inset-top) + 3rem)',
        paddingBottom: 'calc(env(safe-area-inset-bottom) + 1.5rem)',
      }}
    >
      <div className="flex flex-1 flex-col">{children}</div>
      <p className="pt-8 text-center text-xs text-muted">
        <Link to="/privacy" className="underline underline-offset-2 focus-ring">
          Privacy
        </Link>
      </p>
    </div>
  )
}

function Waiting({ label }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-3 p-8 text-muted">
      <RingsIcon width={40} height={40} className="text-primary/60" />
      <p className="text-sm" role="status" aria-live="polite">
        {label}
      </p>
    </div>
  )
}

const friendly = (error) => {
  const text = String(error?.message || error || '')
  if (/rate limit|too many/i.test(text)) return 'Too many tries just now. Give it a minute, then try again.'
  if (/expired|invalid/i.test(text)) return "That code didn't work. Check it, or ask for a new one."
  if (/failed to fetch|network/i.test(text)) return "Couldn't reach the server. Check your connection and try again."
  return text || 'Something went wrong. Please try again.'
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  )
}

function SignIn() {
  const { signInWithGoogle, sendCode, verifyCode, authError } = useCloud()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('start') // start | code
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())

  return (
    <Frame>
      <RingsIcon width={44} height={44} className="text-primary" />
      <h1 className="mt-5 text-3xl leading-tight">Welcome to The Wedding Edit</h1>
      <p className="mt-2 text-muted">
        Sign in to open your planner. Everything you add is saved to your account, so it's there on
        your phone, your laptop, or anywhere else you sign in.
      </p>

      {(error || authError) && (
        <p role="alert" className="mt-5 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {error || friendly(authError)}
        </p>
      )}

      {step === 'start' ? (
        <>
          <Button
            className="mt-7"
            variant="secondary"
            size="lg"
            full
            disabled={busy}
            onClick={() => run(signInWithGoogle)}
          >
            <GoogleMark />
            Continue with Google
          </Button>

          <div className="my-6 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            or use your email
            <span className="h-px flex-1 bg-line" />
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (emailOk) run(async () => {
                await sendCode(email)
                setStep('code')
              })
            }}
          >
            <TextField
              label="Email address"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <Button className="mt-3" type="submit" size="lg" full disabled={busy || !emailOk}>
              Email me a sign in code
            </Button>
          </form>
          <p className="mt-3 text-xs text-muted">No password to remember. We email you a code each time.</p>
        </>
      ) : (
        <form
          className="mt-7"
          onSubmit={(event) => {
            event.preventDefault()
            if (code.trim()) run(() => verifyCode(email, code))
          }}
        >
          <p className="text-sm">
            We sent a code to <strong className="font-medium">{email.trim()}</strong>. Type it here, or tap
            the link in the email if you're reading it on this device.
          </p>
          <TextField
            className="mt-4"
            label="Sign in code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, ''))}
          />
          <Button className="mt-3" type="submit" size="lg" full disabled={busy || code.trim().length < 6}>
            Sign in
          </Button>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => sendCode(email))}>
              Send a new code
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setStep('start')
                setCode('')
                setError('')
              }}
            >
              Use a different email
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted">Nothing arrived? Check spam, and that the address is right.</p>
        </form>
      )}
    </Frame>
  )
}

function ByInvitation() {
  const { email, requested, requestAccess, recheckAccess, signOut } = useCloud()
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    setNote('')
    try {
      await work()
    } catch (err) {
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame>
      <RingsIcon width={44} height={44} className="text-primary" />
      <h1 className="mt-5 text-3xl leading-tight">This planner is by invitation</h1>
      <p className="mt-2 text-muted">
        You're signed in as <strong className="font-medium text-ink">{email}</strong>, and that email
        hasn't been invited yet.
      </p>
      <p className="mt-2 text-sm text-muted">
        If you were invited with a different email address, sign in with that one instead.
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      {requested ? (
        <div className="mt-7 rounded-2xl border border-line bg-surface p-4">
          <p className="font-medium">Your request is in</p>
          <p className="mt-1 text-sm text-muted">
            You'll be let in as soon as it's approved. There's nothing more to do; come back and tap
            Check again.
          </p>
        </div>
      ) : (
        <form
          className="mt-7 space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            run(() => requestAccess({ name, message }))
          }}
        >
          <TextField
            label="Your name"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextArea
            label="Anything to add? (optional)"
            rows={2}
            maxLength={500}
            placeholder="For example, your order number or wedding date"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <Button type="submit" size="lg" full disabled={busy || !name.trim()}>
            Request access
          </Button>
        </form>
      )}

      {note && <p className="mt-4 text-sm text-muted">{note}</p>}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          variant="soft"
          size="sm"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const next = await recheckAccess()
              if (!next?.approved) setNote('Not approved yet. Check back a little later.')
            })
          }
        >
          Check again
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(signOut)}>
          Use a different email
        </Button>
      </div>
    </Frame>
  )
}

function Unreachable() {
  const { retry, signOut, email } = useCloud()
  return (
    <Frame>
      <RingsIcon width={44} height={44} className="text-primary" />
      <h1 className="mt-5 text-3xl leading-tight">Can't reach your planner</h1>
      <p className="mt-2 text-muted">
        You're signed in{email ? ` as ${email}` : ''}, but we couldn't connect to fetch your planner. Once
        it has loaded on this device once, it opens without a connection.
      </p>
      <div className="mt-7 flex flex-wrap gap-2">
        <Button onClick={retry}>Try again</Button>
        <Button variant="ghost" onClick={() => signOut()}>
          Sign out
        </Button>
      </div>
    </Frame>
  )
}

export function CloudGate() {
  const { phase } = useCloud()
  if (phase === 'signedOut') return <SignIn />
  if (phase === 'denied') return <ByInvitation />
  if (phase === 'unreachable') return <Unreachable />
  if (phase === 'preparing') return <Waiting label="Fetching your planner…" />
  return <Waiting label="Opening your ledger…" />
}
