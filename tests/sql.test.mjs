// Runs supabase/setup.sql against a real Postgres (PGlite, in-process) with
// just enough of Supabase's auth schema stubbed to exercise the security rules.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const sql = readFileSync(new URL('../supabase/setup.sql', import.meta.url), 'utf8').replace(
  'you@example.com',
  'Owner@Studio.com',
)

const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::json ->> 'sub', '')::uuid $$;
  create function auth.jwt() returns json language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::json $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
`

const OWNER = '00000000-0000-0000-0000-000000000001'
const BRIDE = '00000000-0000-0000-0000-000000000002'
const STRANGER = '00000000-0000-0000-0000-000000000003'

async function setup() {
  const pg = new PGlite()
  await pg.exec(STUB)
  await pg.exec(sql)
  await pg.exec(sql) // must be safe to run twice
  await pg.exec(`
    insert into auth.users (id, email) values
      ('${OWNER}', 'owner@studio.com'), ('${BRIDE}', 'Bride@Gmail.com'), ('${STRANGER}', 'stranger@x.com');
  `)
  /** Run statements as a signed-in user (or as anon when user is null). */
  const as = async (user, statement, params = []) => {
    const claims = user ? JSON.stringify({ sub: user.id, email: user.email }) : ''
    await pg.exec(`reset role; select set_config('request.jwt.claims', '${claims}', false); set role ${user ? 'authenticated' : 'anon'};`)
    try {
      return (await pg.query(statement, params)).rows
    } finally {
      await pg.exec('reset role')
    }
  }
  return { pg, as }
}

const owner = { id: OWNER, email: 'owner@studio.com' }
const bride = { id: BRIDE, email: 'Bride@Gmail.com' }
const stranger = { id: STRANGER, email: 'stranger@x.com' }
const row = (user, id = 'w1') =>
  [`insert into planner_rows (user_id, tbl, id, data) values ($1, 'weddings', $2, '{"coupleNames":"A & B"}')`, [user.id, id]]

test('owner is approved and admin; others are not until invited', async () => {
  const { as } = await setup()
  assert.deepEqual((await as(owner, 'select my_access() a'))[0].a, {
    email: 'owner@studio.com', approved: true, admin: true, requested: false,
  })
  assert.equal((await as(bride, 'select my_access() a'))[0].a.approved, false)
  await assert.rejects(as(bride, ...row(bride)), /row-level security/)
  assert.equal((await as(bride, 'select * from pull_changes()')).length, 0)
})

test('invite, sync, isolation between accounts, and removal', async () => {
  const { as } = await setup()
  await assert.rejects(as(bride, `select admin_approve('bride@gmail.com')`), /Owner only/)
  await as(owner, `select admin_approve(' BRIDE@gmail.com ', 'Bride')`)
  assert.equal((await as(bride, 'select my_access() a'))[0].a.approved, true)

  await as(bride, ...row(bride))
  await as(owner, ...row(owner, 'w-owner'))
  const feed = await as(bride, 'select * from pull_changes()')
  assert.equal(feed.length, 1)
  assert.equal(feed[0].id, 'w1')

  // Nobody can write into, read or change another account's rows.
  await assert.rejects(as(bride, ...row(owner, 'sneaky')), /row-level security/)
  assert.equal((await as(bride, 'select * from planner_rows')).length, 1)
  await as(bride, `update planner_rows set deleted = true where id = 'w-owner'`)
  assert.equal((await as(owner, `select deleted from planner_rows where id = 'w-owner'`))[0].deleted, false)

  // The feed pages forward from a cursor and server time stamps updates.
  const first = feed[0]
  await as(bride, `update planner_rows set data = '{"coupleNames":"C & D"}' where id = 'w1'`)
  const next = await as(bride, 'select * from pull_changes($1, $2, $3)', [first.updated_at, first.tbl, first.id])
  assert.equal(next.length, 1)
  assert.ok(new Date(next[0].updated_at) > new Date(first.updated_at))

  // Removal cuts access at once; data is kept unless erase is asked for.
  const overview = (await as(owner, 'select admin_overview() o'))[0].o
  assert.equal(overview.people[0].email, 'bride@gmail.com')
  assert.equal(overview.people[0].has_signed_in, true)
  assert.equal(overview.people[0].weddings, 1)
  await as(owner, `select admin_remove('bride@gmail.com')`)
  assert.equal((await as(bride, 'select * from planner_rows')).length, 0)
  await assert.rejects(as(bride, ...row(bride, 'w2')), /row-level security/)
  await as(owner, `select admin_approve('bride@gmail.com')`)
  assert.equal((await as(bride, 'select * from planner_rows')).length, 1)
  await as(owner, `select admin_remove('bride@gmail.com', true)`)
  await as(owner, `select admin_approve('bride@gmail.com')`)
  assert.equal((await as(bride, 'select * from planner_rows')).length, 0)
})

test('access requests: own only, visible to owner, cleared on approval', async () => {
  const { as } = await setup()
  await as(stranger, `insert into access_requests (user_id, email, name) values ($1, 'stranger@x.com', 'Sam')`, [stranger.id])
  await assert.rejects(
    as(stranger, `insert into access_requests (user_id, email) values ($1, 'bride@gmail.com')`, [bride.id]),
    /row-level security/,
  )
  assert.equal((await as(bride, 'select * from access_requests')).length, 0)
  assert.equal((await as(stranger, 'select my_access() a'))[0].a.requested, true)
  let o = (await as(owner, 'select admin_overview() o'))[0].o
  assert.equal(o.requests.length, 1)
  assert.equal(o.requests[0].name, 'Sam')
  await as(owner, `select admin_approve('stranger@x.com')`)
  o = (await as(owner, 'select admin_overview() o'))[0].o
  assert.equal(o.requests.length, 0)
  await assert.rejects(as(stranger, 'select admin_overview()'), /Owner only/)
})

test('the lists cannot be read or edited directly, and anon can only ping', async () => {
  const { as } = await setup()
  await assert.rejects(as(bride, 'select * from approved_emails'), /permission denied/)
  await assert.rejects(as(bride, `insert into approved_emails (email) values ('bride@gmail.com')`), /permission denied/)
  await assert.rejects(as(bride, `insert into app_admins (email) values ('bride@gmail.com')`), /permission denied/)
  await assert.rejects(as(null, 'select * from planner_rows'), /permission denied/)
  await assert.rejects(as(null, 'select my_access()'), /permission denied/)
  assert.ok((await as(null, 'select keep_awake() t'))[0].t)
})

test('guards: unknown table names and oversized records are refused', async () => {
  const { as } = await setup()
  await assert.rejects(
    as(owner, `insert into planner_rows (user_id, tbl, id) values ($1, 'secrets', 'x')`, [owner.id]),
    /planner_rows_known_table/,
  )
  await assert.rejects(
    as(owner, `insert into planner_rows (user_id, tbl, id, data) values ($1, 'guests', 'x', $2)`, [
      owner.id, JSON.stringify({ blob: 'x'.repeat(120000) }),
    ]),
    /planner_rows_size/,
  )
})

test('delete my account removes the sign in and everything attached', async () => {
  const { pg, as } = await setup()
  await as(owner, `select admin_approve('bride@gmail.com')`)
  await as(bride, ...row(bride))
  await as(bride, 'select delete_my_account()')
  assert.equal((await pg.query(`select count(*)::int n from planner_rows where user_id = '${BRIDE}'`)).rows[0].n, 0)
  assert.equal((await pg.query(`select count(*)::int n from auth.users where id = '${BRIDE}'`)).rows[0].n, 0)
})
