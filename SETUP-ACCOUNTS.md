# Turning on accounts and syncing

This is the one time setup that lets invited clients sign in and see the same
planner on every device. Plan on about 20 minutes. After that there is nothing
to maintain.

Until you finish these steps the app behaves exactly as it always has: no
sign in, and everything stays on the device. Nothing changes for anyone until
you fill in `cloud.config.json` in step 3.

**Before you start:** this work lives on the `claude/accounts-and-sync`
branch. Merge it into the branch the live site is built from
(`claude/aisle-ledger-pwa-l6zu2v`, the repo's default branch) first. Merging
on its own changes nothing visible, because accounts stay off until step 3.

A note on the screens: Supabase and Google rename their menus from time to
time. If a button is not called exactly what is written here, look for the
closest match in the same area.

---

## What you end up with

- Clients sign in with **Google** or with a **code sent to their email**.
- Only emails **you have approved** can get in. Everyone else sees a "by
  invitation" screen with a Request Access button.
- Their planner **saves to their account** and follows them between phone,
  tablet and computer. It still works offline and catches up later.
- You get a private **Who has access** page inside the app to invite, approve and
  remove people.
- A small daily job keeps the free database from going to sleep.

---

## Step 1. Create the Supabase project (5 minutes)

1. Go to supabase.com and create a free account.
2. Create a **new project**. Any name works, for example `aisle-ledger`.
3. Pick the region closest to your clients (East US is a good default).
4. It asks you to set a database password. Save it in your password manager.
   You will not need it for these steps.
5. Wait a minute or two for the project to finish setting up.

## Step 2. Run the setup script (3 minutes)

1. In this repo, open `supabase/setup.sql` and copy the whole file.
2. In Supabase, open **SQL Editor** and start a **new query**. Paste it in.
3. Near the top, find the line marked `<<< YOUR EMAIL` and replace
   `you@example.com` with **the email you will sign in with**. This makes you
   the owner. If you plan to sign in with Google, use your Google email.
4. Press **Run**. It should say it finished with no errors.

The script creates the invitation list, the storage for planner data, and the
security rules that keep every client limited to their own planner. It is safe
to run again later.

To add a second owner later, run this one line in the SQL Editor:

```sql
insert into public.app_admins (email) values ('second.owner@example.com');
```

## Step 3. Connect the app to the project (3 minutes)

1. In Supabase, open **Project Settings**, then **API Keys** (the **Connect**
   button at the top of the project shows the same two values).
2. Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
3. Copy the **publishable** key (on older projects it is called the **anon**
   key). Do **not** use the one called secret or service role.
4. On GitHub, open `cloud.config.json` in this repo, click the pencil to edit,
   and paste both values between the quotes:

   ```json
   {
     "supabaseUrl": "https://abcdefgh.supabase.co",
     "supabaseKey": "paste the publishable key here"
   }
   ```

5. Commit the change. The site rebuilds on its own in about a minute.

Both values are designed to be public, so it is fine that they sit in a public
repo. What protects the data is the security rules from step 2, not the key.

## Step 4. Tell Supabase where the app lives (2 minutes)

In Supabase, open **Authentication**, then **URL Configuration**.

- **Site URL:** `https://reneekiffin.github.io/the-wedding-edit/`
- **Redirect URLs:** add `https://reneekiffin.github.io/the-wedding-edit/**`

If you ever move the app to your own domain, come back and change both.

## Step 5. Turn on Google sign in (7 minutes)

This is the fiddliest step, and you only do it once.

1. Go to console.cloud.google.com and create a **new project** (any name).
2. Open **APIs & Services**, then **OAuth consent screen** (Google may call it
   **Google Auth Platform**). Choose **External**. Fill in an app name such as
   "The Wedding Edit" and your support email. You do not need to add any scopes.
3. On the same screen, set the publishing status to **In production**. If you
   leave it on Testing, only people you list by hand can sign in.
4. Open **Credentials** (or **Clients**), create an **OAuth client ID**, and
   choose **Web application**.
5. Under **Authorized redirect URIs**, add the callback address Supabase gives
   you. Find it in Supabase under **Authentication**, **Sign In / Providers**,
   **Google**. It looks like `https://abcdefgh.supabase.co/auth/v1/callback`.
6. Create it, then copy the **Client ID** and **Client secret**.
7. Back in Supabase on that Google provider screen, switch it **on**, paste the
   Client ID and secret, and save.

Good to know: Google's sign in screen will say "continue to
abcdefgh.supabase.co" rather than your brand name. Showing your own domain
there needs Supabase's paid custom domain add on. It works the same either way.

## Step 6. Make the email code work (3 minutes)

People who do not use Google type their email and get a sign in code.

1. In Supabase, open **Authentication**, then **Emails** (or **Email
   Templates**).
2. Open the **Magic Link** template and replace the body with:

   ```html
   <h2>Your sign in code</h2>
   <p>Enter this code in The Wedding Edit:</p>
   <p style="font-size: 28px; letter-spacing: 4px;"><strong>{{ .Token }}</strong></p>
   <p>Or, on the same device, <a href="{{ .ConfirmationURL }}">tap here to sign in</a>.</p>
   <p>If you did not ask for this, you can ignore this email.</p>
   ```

3. Paste the same body into the **Confirm signup** template too, so first time
   visitors get a code as well.

**Important:** Supabase's built in email sender only allows a handful of
emails per hour and is meant for testing. Before you send the link to real
clients, open **Authentication**, **SMTP Settings** and connect your own
email. Your Namecheap Private Email works: host `mail.privateemail.com`, port
`465`, with your `hello@pineandgingerstudio.com` login. If you skip this,
Google sign in still works without limits; only the email code is affected.

## Step 7. Try it

1. Open the app. It should now show the sign in screen. If it still opens
   straight into the planner, wait a minute for the rebuild and refresh.
2. Sign in with your owner email. You should land in the planner. Anything
   you had already entered on that device is moved into your account.
3. Go to **More**, then **Who has access**. That is your admin page.
4. On GitHub, open the **Actions** tab, choose **Keep the database awake**, and
   press **Run workflow** once to confirm it goes green.

A quick test before you share it:

- [ ] Sign in on your phone and your computer with the same email. Add a
      vendor on one and watch it show up on the other within a minute.
- [ ] Sign in with an email that is **not** on the list. You should see "This
      planner is by invitation".
- [ ] Press Request Access there, then find the request on your Who has access
      page and approve it.
- [ ] Add the app to your iPhone home screen and sign in from there, with both
      Google and the email code.

---

## Day to day

**Inviting a client.** More, Who has access, type their email, Add. Then send them
the link: `https://reneekiffin.github.io/the-wedding-edit/`. Use the email they
will actually sign in with. If they use Google, that is their Google address.

**Requests.** Anyone who signs in without an invitation can ask to be let in.
Requests wait on your Who has access page until you approve or ignore them. You
are not emailed about them yet, so glance at the page now and then, or tell
clients to message you when they have asked.

**Removing someone.** Who has access, Remove. They are locked out straight away on
every device. You choose whether to keep their planner (in case you invite
them back) or delete it.

**Clients deleting their own data.** Settings, Account, "Delete my account and
everything in it". Nothing for you to do.

---

## Things worth knowing

- **Moodboard photos stay on the device they were added on.** Colours and
  fonts sync. Photos do not, because they would fill the free database
  quickly. The app says so on the moodboard screen.
- **Free plan limits.** At the time of writing the free plan allows 50,000
  monthly active users and 500 MB of data. A planner without photos is tiny,
  so this is room for thousands of clients.
- **If the app ever shows "Can't reach your planner" for everyone**, the
  project has probably been paused. Open the Supabase dashboard and press
  **Restore**. The daily ping is there to stop this from happening.
- **Turning accounts off again.** Empty the two values in `cloud.config.json`
  and commit. The app goes back to device only. Nothing in Supabase is deleted.
- **The same person, two emails.** Each email is its own account. If a client
  signs in with a different address than the one you invited, they will see
  the invitation screen. Invite the address they actually use.

## For developers

- `src/cloud/sync.js` is the sync engine and `tests/sync.test.mjs` exercises it
  against a stand in server. `tests/sql.test.mjs` runs `supabase/setup.sql` on
  an in process Postgres and checks the security rules. Run both with
  `npm test`.
- For local development, put `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` in
  `.env.local` instead of editing `cloud.config.json`, and add
  `http://localhost:5173/**` to the Redirect URLs in step 4.
