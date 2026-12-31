import { PGlite } from '@electric-sql/pglite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
test('Семьи, приглашения, права, архив, родство и восстановление', async () => {
  const db = new PGlite()
  const sql = (q) => db.exec(q)
  const get = async (q) => (await db.query(q)).rows[0]?.value
  await sql(`create role authenticated; create role anon; create schema auth; create schema storage;
 create table auth.users(id uuid primary key,raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as $$select current_setting('app.uid')::uuid$$;
 grant usage on schema auth,storage to authenticated;
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,owner_id text);
 alter table storage.objects enable row level security; grant all on storage.objects to authenticated;`)
  await sql(readFileSync('supabase/migrations/202612310001_family.sql', 'utf8'))
  const users = Array.from({ length: 4 }, () => randomUUID())
  await sql(
    'insert into auth.users values ' +
      users.map((id) => "('" + id + "')").join(',') +
      ';set role authenticated',
  )
  const login = (i) => sql("set app.uid='" + users[i] + "'")
  await login(0)
  const t = await get("select create_tree('A') value")
  const [a, b, c, d] = Array.from({ length: 4 }, () => randomUUID())
  const save = (data, restore = false) =>
    db.query('select save_records($1,$2,$3)', [t, JSON.stringify(data), restore])
  const people = [a, b, c, d].map((id) => ({ id, first_name: 'Тест' }))
  const link = (a, b, kind = 'biological') => ({ id: randomUUID(), a, b, kind })
  await save({
    persons: people,
    relationships: [link(a, b), link(a, c), link(a, d, 'marriage'), link(a, c, 'partner')],
  })
  await assert.rejects(save({ relationships: [link(b, a)] }), /Циклическая/)
  await assert.rejects(save({ relationships: [link(a, a)] }))
  await assert.rejects(save({ relationships: [link(a, b)] }))
  const fileId = randomUUID()
  const key = t + '/' + fileId
  await sql("insert into storage.objects values('photos','" + key + "','" + users[0] + "')")
  const media = { id: fileId, title: 'Фото', kind: 'Фотография', mime: 'image/png' }
  await save({
    media: [media],
    media_persons: [{ id: randomUUID(), media_id: fileId, person_id: b }],
    persons: [{ ...people[1], photo: fileId }],
  })
  await assert.rejects(save({ media: [{ ...media, id: randomUUID() }] }), /Файл отсутствует/)
  const backup = await get("select family_data('" + t + "') value")
  const editor = await get("select invite('" + t + "','editor') value")
  const viewer = await get("select invite('" + t + "','viewer') value")
  assert.equal(await get("select count(*)::int value from participants('" + t + "')"), 1)
  await login(1)
  await sql("select accept_invite('" + editor + "')")
  await assert.rejects(sql("select accept_invite('" + editor + "')"))
  await save({ persons: [{ id: a, first_name: 'Правка' }] })
  assert.equal(await get("select count(*)::int value from participants('" + t + "')"), 0)
  await assert.rejects(save(backup, true))
  assert.equal((await sql('delete from persons'))[0].affectedRows, 0)
  assert.equal((await sql('delete from storage.objects'))[0].affectedRows, 0)
  await save({ media: [{ ...media, title: 'Изменено' }] })
  assert.equal(await get('select uploader value from media'), users[0])
  await login(2)
  await sql("select accept_invite('" + viewer + "')")
  assert.equal(await get('select count(*)::int value from storage.objects'), 1)
  await assert.rejects(save({ persons: people }))
  await assert.rejects(sql("insert into storage.objects values('photos','" + key + "','x')"))
  assert.equal(await get('select count(*)::int value from change_history'), 0)
  await login(3)
  const other = await get("select create_tree('B') value")
  assert.equal(await get('select count(*)::int value from storage.objects'), 0)
  assert.equal(await get('select count(*)::int value from persons'), 0)
  await assert.rejects(
    sql(
      "insert into relationships(tree_id,a,b,kind) values('" +
        other +
        "','" +
        a +
        "','" +
        b +
        "','biological')",
    ),
  )
  await login(0)
  await save(backup, true)
  assert.equal(await get("select first_name value from persons where id='" + a + "'"), 'Тест')
  await assert.rejects(save({ ...backup, relationships: [link(a, a)] }, true))
  assert.equal(await get('select count(*)::int value from relationships'), 4)
  assert.equal(await get('select title value from media'), 'Фото')
  assert.equal(await get('select count(*)::int value from media_persons'), 1)
  await sql("delete from persons where id='" + b + "'")
  assert.equal(await get('select count(*)::int value from media'), 1)
  await db.close()
})
