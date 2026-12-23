import { Screen } from '../components/Screen'
import { Card } from '../components/ui/Card'
import { cloudEnabled } from '../cloud/config'

/**
 * Two honest versions of the same page. Which one shows depends on whether
 * this copy of the app has accounts switched on — the promises are different,
 * so the wording has to be too.
 */

function DeviceOnly() {
  return (
    <Card className="space-y-4 text-sm leading-relaxed">
      <p className="text-base font-medium">The Wedding Edit collects nothing and transmits nothing.</p>
      <p className="text-muted">
        There is no account, no server and no database behind this app. Everything you enter — your
        names, your date, your budget, your vendors, their contact details, what you've paid — is
        written to your browser's own storage (IndexedDB) on the device you're using, and it never
        leaves it.
      </p>
      <div>
        <h2 className="mb-1.5 text-base">What we don't do</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>No analytics, telemetry or crash reporting</li>
          <li>No cookies, tracking pixels or third-party scripts</li>
          <li>No advertising, and nothing sold or shared</li>
          <li>No network requests carrying your data — the app works with the plane in flight mode</li>
        </ul>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">What that means for you</h2>
        <p className="text-muted">
          Because nobody else holds a copy, nobody else can lose it — but nobody else can restore it
          either. If you clear this browser's site data, uninstall the app, or lose the device, the
          data goes with it. Export a backup from Settings now and then and keep it somewhere safe.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">Notifications</h2>
        <p className="text-muted">
          If you turn on payment reminders, the notification is created by this app on your device.
          Nothing is sent to a push server, and the reminder text never leaves the phone.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">Hosting</h2>
        <p className="text-muted">
          The app itself is served as static files. Your host may keep ordinary web server logs of
          those file requests (an IP address, a timestamp) — the same as any website — but the
          contents of your ledger are never part of a request.
        </p>
      </div>
    </Card>
  )
}

function WithAccounts() {
  return (
    <Card className="space-y-4 text-sm leading-relaxed">
      <p className="text-base font-medium">
        Your planner is saved to your account so it can follow you between devices. It is yours, it
        is private to you, and you can delete it at any time.
      </p>
      <div>
        <h2 className="mb-1.5 text-base">What is stored</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>
            The email address you sign in with. If you use Google, Google also shares your name and
            profile picture with the sign in service; this app doesn't use them.
          </li>
          <li>
            What you enter in the planner: names, date, budget, vendors and their contact details,
            payments, guests, seating, checklist, timeline, wedding party, and moodboard colours and
            fonts.
          </li>
          <li>If you ask for access, the name and note you type on that screen.</li>
        </ul>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">What stays on your device</h2>
        <p className="text-muted">
          Moodboard photos are kept only on the device you added them on; they are not uploaded.
          Payment reminders are created on your device and are not sent anywhere. Share links carry
          their content inside the link itself and are not stored in your account.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">Where it is kept, and who can see it</h2>
        <p className="text-muted">
          Accounts and planner data are held in a database hosted by Supabase, and the app itself is
          served by GitHub Pages. Database rules limit every account to its own planner, so other
          people using this app cannot read yours. The owner of this copy of the app manages who is
          invited, and can see the email addresses on the invitation list and when each was last used.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">What we don't do</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>No analytics, telemetry or advertising</li>
          <li>No tracking pixels or third-party marketing scripts</li>
          <li>Nothing sold, and nothing shared beyond the two services named above</li>
        </ul>
        <p className="mt-2 text-muted">
          Signing in keeps a session in this browser's storage so you stay signed in. That is the
          only thing stored for that purpose.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">Deleting your data</h2>
        <p className="text-muted">
          Settings → Account → "Delete my account and everything in it" permanently removes your sign
          in and everything saved in your account. You can also export a copy of everything from
          Settings first. If your access is removed by the owner, you can ask them to delete your
          saved planner as well.
        </p>
      </div>
      <div>
        <h2 className="mb-1.5 text-base">Working offline</h2>
        <p className="text-muted">
          A copy of your planner is also kept in this browser so the app opens without a connection.
          Signing out removes that copy once everything has been saved to your account. It is kept,
          locked behind sign in, only if some changes couldn't be sent yet or you have moodboard
          photos on the device, so that nothing is lost.
        </p>
      </div>
    </Card>
  )
}

export default function Privacy() {
  return (
    <Screen title="Privacy" back tabBar={false}>
      {cloudEnabled ? <WithAccounts /> : <DeviceOnly />}
    </Screen>
  )
}
