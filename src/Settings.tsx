import { useState, useEffect } from 'react'
import type { User } from '@supabase/supabase-js'
import { run, db, useFamily, type Role } from './data'
import { date, download, localDate, localDateTime, name, type Family } from './model'
import { Form, Field } from './ui'
import { readGed, writeGed } from './gedcom'
import { archiveFiles } from './Archive'
type Member = { id: string; user_id: string; role: Role; display_name?: string }
type Invitation = { id: string; role: Role; expires_at: string; used_at?: string }
type Change = {
  id: string
  actor: string
  action: string
  entity: string
  record_id: string
  created_at: string
  changes: unknown
}
const roles = { editor: 'Редактор', viewer: 'Читатель', owner: 'Владелец' }
const labels: Record<string, string> = {
  persons: 'Человек',
  relationships: 'Связь',
  events: 'Событие',
  media: 'Архив',
  sources: 'Источник',
  places: 'Место',
  tree_members: 'Участник',
  family_trees: 'Древо',
  invitations: 'Приглашение',
  event_persons: 'Участник события',
  media_persons: 'Связь с архивом',
}
function displayChange(key: string, value: unknown) {
  if (typeof value !== 'string') return value
  if (['birth', 'death', 'dated', 'started', 'ended'].includes(key)) return date(value)
  if (['created_at', 'expires_at', 'used_at'].includes(key)) return localDateTime(value)
  return value
}

function Admin() {
  const { f, open, exec, refresh } = useFamily()
  const [members, setMembers] = useState<Member[]>([])
  const [invitations, setInvites] = useState<Invitation[]>([])
  const [changes, setHistory] = useState<Change[]>([])
  const [link, setLink] = useState('')
  const t = f.tree_id
  const load = async () => {
    const [people, invites, history] = await Promise.all([
      run(db.rpc('participants', { t })),
      run(
        db
          .from('invitations')
          .select('id,role,expires_at,used_at')
          .eq('tree_id', t)
          .is('used_at', null)
          .gt('expires_at', new Date().toISOString()),
      ),
      run(
        db
          .from('change_history')
          .select('*')
          .eq('tree_id', t)
          .order('created_at', { ascending: false })
          .limit(100),
      ),
    ])
    setMembers(people as Member[])
    setInvites(invites)
    setHistory(history)
  }
  useEffect(() => {
    exec(load)
  }, [f])
  const remove = (table: string, id: string) => {
    if (confirm('Отозвать доступ?'))
      exec(async () => {
        await run(db.from(table).delete().eq('id', id).select().single())
        setLink('')
        await load()
      })
  }
  return (
    <>
      <article>
        <h3>Название древа</h3>
        <Form
          submit={async (data) => {
            await run(db.from('family_trees').update(data).eq('id', t).select().single())
            await refresh()
          }}
        >
          <Field label="Название" k="name" value={f.name} required />
        </Form>
      </article>
      <article>
        <h3>Участники</h3>
        {members.map((m) => (
          <div className="row" key={m.id}>
            <small>{m.display_name || m.user_id}</small>
            {m.role === 'owner' ? (
              roles.owner
            ) : (
              <>
                <select
                  value={m.role}
                  onChange={(e) => {
                    const role = e.target.value
                    exec(async () => {
                      await run(
                        db.from('tree_members').update({ role }).eq('id', m.id).select().single(),
                      )
                      await load()
                    })
                  }}
                >
                  <option value="editor">Редактор</option>
                  <option value="viewer">Читатель</option>
                </select>
                <button onClick={() => remove('tree_members', m.id)}>Отозвать</button>
              </>
            )}
          </div>
        ))}
        <h3>Приглашения</h3>
        <Form
          label="Создать ссылку на 7 дней"
          submit={async (data) => {
            const token = await run(db.rpc('invite', { t, access: data.role }))
            setLink(location.origin + '/#invite=' + token)
            await load()
          }}
        >
          <label>
            Роль
            <select name="role">
              <option value="viewer">Читатель</option>
              <option value="editor">Редактор</option>
            </select>
          </label>
        </Form>
        {link && (
          <div className="row">
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
            <button onClick={() => exec(() => navigator.clipboard.writeText(link))}>Копировать</button>
          </div>
        )}
        {invitations.map((i) => (
          <div className="row" key={i.id}>
            {roles[i.role]} · до {localDate(i.expires_at)}{' '}
            <button onClick={() => remove('invitations', i.id)}>Отозвать</button>
          </div>
        ))}
      </article>
      <article>
        <h3>Импорт и экспорт</h3>
        <p>
          JSON содержит сведения древа и описания файлов. Фотографии, документы и аудио скачиваются
          отдельно.
        </p>
        <div className="row">
          <button
            onClick={() => download(JSON.stringify(f, null, 2), 'Мой род.json', 'application/json')}
          >
            Копия JSON
          </button>
          <button onClick={() => download(writeGed(f), 'Мой род.ged')}>GEDCOM</button>
          <button onClick={() => open({ type: 'backup' })}>Импорт или восстановление</button>
          {f.media.length > 0 && (
            <button onClick={() => exec(() => archiveFiles(f.media))}>Скачать файлы</button>
          )}
          {f.persons.length > 0 &&
            [false, true].map((pdf) => (
              <button
                key={String(pdf)}
                onClick={() =>
                  exec(async () => {
                    const { exportTree } = await import('./Tree')
                    await exportTree(f, pdf)
                  })
                }
              >
                {pdf ? 'PDF' : 'PNG'}
              </button>
            ))}
        </div>
      </article>
      <article>
        <h3>Последние изменения</h3>
        {changes.map((c) => (
          <details key={c.id}>
            <summary>
              {localDateTime(c.created_at)} · {labels[c.entity]} ·{' '}
              {
                (
                  { INSERT: 'Добавление', UPDATE: 'Изменение', DELETE: 'Удаление' } as Record<
                    string,
                    string
                  >
                )[c.action]
              }
            </summary>
            <small>
              {c.actor} · {c.record_id}
            </small>
            <pre>{JSON.stringify(c.changes, displayChange, 2)}</pre>
          </details>
        ))}
      </article>
    </>
  )
}
export function SettingsPage({
  user,
  theme,
  setTheme,
  members,
  change,
  add,
  logout,
}: {
  user: User
  theme: string
  setTheme: (s: string) => void
  members: { tree_id: string; family_trees: { name: string } }[]
  change: (id: string) => void
  add: () => void
  logout: () => void
}) {
  const { f, owner } = useFamily()
  return (
    <div className="list">
      <article>
        <h3>Профиль</h3>
        <p>{user.email}</p>
        <Form
          submit={async (data) => {
            await run(db.auth.updateUser({ data }))
          }}
        >
          <Field k="name" label="Имя" value={user.user_metadata.name} />
        </Form>
        <div className="row">
          <label>
            Тема
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="system">Системная</option>
              <option value="light">Светлая</option>
              <option value="dark">Тёмная</option>
            </select>
          </label>
          <label>
            Древо
            <select value={f.tree_id} onChange={(e) => change(e.target.value)}>
              {members.map((m) => (
                <option key={m.tree_id} value={m.tree_id}>
                  {m.family_trees.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={add}>Новое древо</button>
          <button onClick={logout}>Выйти</button>
        </div>
      </article>
      {owner && <Admin key={f.tree_id} />}
    </div>
  )
}
export function Backup() {
  const { f, save, exec, open } = useFamily()
  const [preview, setPreview] = useState<{
    records: Partial<Family>
    warnings: string[]
    restore: boolean
  }>()
  return (
    <>
      <p>
        GEDCOM добавит отдельные записи. Восстановление JSON заменит людей, связи и события текущего
        древа. Файлы архива сохранятся.
      </p>
      <input
        type="file"
        accept=".ged,.json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          setPreview(undefined)
          if (!file) return
          exec(async () => {
            const text = await file.text()
            if (file.name.toLowerCase().endsWith('.json')) {
              const records = JSON.parse(text)
              if (
                records.version !== 1 ||
                records.tree_id !== f.tree_id ||
                !Array.isArray(records.persons)
              )
                throw Error('Неверный формат или другое древо')
              setPreview({ records, restore: true, warnings: [] })
            } else setPreview({ ...readGed(text), restore: false })
          })
        }}
      />
      {preview && (
        <>
          <p>
            Людей · {preview.records.persons?.length} / Связей · {preview.records.relationships?.length}
          </p>
          <p>{preview.records.persons?.map(name).join(', ')}</p>
          {preview.warnings.length > 0 && (
            <>
              <h3>Пропущенные или неоднозначные записи</h3>
              {preview.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </>
          )}
          <button
            className="primary"
            onClick={() => {
              if (
                confirm(preview.restore ? 'Заменить данные текущего древа?' : 'Добавить новые записи?')
              )
                exec(async () => {
                  await save(preview.records, preview.restore)
                  open()
                })
            }}
          >
            {preview.restore ? 'Восстановить' : 'Импортировать'}
          </button>
        </>
      )}
    </>
  )
}
