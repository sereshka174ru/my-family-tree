import { useEffect, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import {
  Network,
  Users,
  Archive as ArchiveIcon,
  History,
  Map,
  Settings,
  Plus,
  Trees,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react'
import { db, run, Context, ActionContext, useFamily, type Role, type Panel } from './data'
import { name, compare, uuid, type Family } from './model'
import { Card, Dialog, Field, Form } from './ui'
import './style.css'
const loadTree = () => import('./Tree')
const Tree = lazy(loadTree)
const PersonForm = lazy(() => import('./Profile').then((m) => ({ default: m.PersonForm })))
const Profile = lazy(() => import('./Profile').then((m) => ({ default: m.Profile })))
const LinkForm = lazy(() => import('./Profile').then((m) => ({ default: m.LinkForm })))
const Archive = lazy(() => import('./Archive').then((m) => ({ default: m.Archive })))
const ItemForm = lazy(() => import('./Archive').then((m) => ({ default: m.ItemForm })))
const View = lazy(() => import('./Archive').then((m) => ({ default: m.View })))
const SettingsPage = lazy(() => import('./Settings').then((m) => ({ default: m.SettingsPage })))
const Backup = lazy(() => import('./Settings').then((m) => ({ default: m.Backup })))
const FamilyMap = lazy(() => import('./Map'))
const pages = ['Древо', 'Родственники', 'Архив', 'Хронология', 'Карта семьи', 'Настройки']
const icons = [Network, Users, ArchiveIcon, History, Map, Settings]
const titles = {
  person: 'Профиль',
  edit: 'Сведения о человеке',
  source: 'Источник',
  link: 'Родственная связь',
  event: 'Событие',
  view: 'Материал архива',
  media: 'Архив',
  place: 'Место на карте',
  backup: 'Импорт и восстановление',
  settings: 'Настройки',
}
const messages: Record<string, string> = {
  'Invalid login credentials': 'Неверная почта или пароль',
  'Email not confirmed': 'Подтвердите адрес электронной почты',
  'Failed to fetch': 'Нет связи с сервером',
  'User already registered': 'Пользователь уже зарегистрирован',
  'Email rate limit exceeded': 'Превышен лимит отправки писем',
}
const invitation = () => sessionStorage.getItem('invite')
const redirect = () => location.origin + '/'
function Directory() {
  const { f, open, edit, go } = useFamily()
  const [query, setQuery] = useState('')
  const [birth, setBirth] = useState(false)
  const people = f.persons
    .filter((p) =>
      (name(p) + ' ' + (p.maiden_name || '')).toLowerCase().includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => (birth ? compare(a.birth, b.birth) : name(a).localeCompare(name(b), 'ru')))
  return (
    <div className="list">
      <div className="row">
        <input
          type="search"
          placeholder="Поиск по фамилии и имени"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="Сортировка" onChange={(e) => setBirth(e.target.value === 'birth')}>
          <option value="name">По фамилии и имени</option>
          <option value="birth">По дате рождения</option>
        </select>
        {edit && (
          <button className="primary" onClick={() => open({ type: 'edit' })}>
            <Plus />
            Добавить
          </button>
        )}
      </div>
      {people.map((p) => (
        <article className="row" key={p.id}>
          <button className="person" onClick={() => open({ type: 'person', person: p })}>
            <Card p={p} />
          </button>
          <button onClick={() => go(p.id)}>В древе</button>
        </article>
      ))}
      {!people.length && <p>Никого не найдено</p>}
    </div>
  )
}

function PasswordField({ newPassword }: { newPassword: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <label>
        Пароль
        <input
          type={visible ? 'text' : 'password'}
          name="password"
          required
          minLength={6}
          autoComplete={newPassword ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className="row">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
        Показать пароль
      </label>
    </div>
  )
}

function Auth({ recovery, done }: { recovery: boolean; done: () => void }) {
  const [mode, setMode] = useState('Вход')
  const [notice, setNotice] = useState('')
  const register = mode === 'Регистрация',
    reset = mode === 'Восстановление'
  return (
    <section className="auth">
      <div className="brand">
        <Trees />
        Мой Род
      </div>
      <h2>{recovery ? 'Новый пароль' : mode}</h2>
      {invitation() && !recovery && <p>Войдите или зарегистрируйтесь, чтобы принять приглашение.</p>}
      <Form
        label={
          recovery
            ? 'Сохранить пароль'
            : register
              ? 'Зарегистрироваться'
              : reset
                ? 'Отправить письмо'
                : 'Войти'
        }
        submit={async ({ email }, raw) => {
          const password = String(raw.get('password') || '')
          if (recovery) {
            await run(db.auth.updateUser({ password }))
            done()
            return
          }
          if (reset) {
            await run(db.auth.resetPasswordForEmail(email, { redirectTo: redirect() }))
            setNotice('Проверьте почту для восстановления пароля')
          } else if (register) {
            await run(db.auth.signUp({ email, password, options: { emailRedirectTo: redirect() } }))
            setNotice('Подтвердите адрес по ссылке в письме')
          } else await run(db.auth.signInWithPassword({ email, password }))
        }}
      >
        {!recovery && (
          <label>
            Электронная почта
            <input type="email" name="email" required autoComplete="email" />
          </label>
        )}
        {(recovery || !reset) && (
          <PasswordField key={recovery ? 'recovery' : mode} newPassword={register || recovery} />
        )}
      </Form>
      {notice && <p>{notice}</p>}
      {!recovery && (
        <div className="row">
          {['Вход', 'Регистрация', 'Восстановление']
            .filter((m) => m !== mode)
            .map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m)
                  setNotice('')
                }}
              >
                {m}
              </button>
            ))}
        </div>
      )}
    </section>
  )
}
type Membership = { tree_id: string; role: Role; family_trees: { name: string } }
// These two reads are the only operations routed through the same-origin API.
async function readFamily<T>(tree?: string): Promise<T> {
  const controller = new AbortController()
  const read = async () => {
    const { session } = await run(db.auth.getSession())
    if (!session) throw new Error('Войдите снова.')
    const response = await fetch('/api/family', {
      method: tree ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json',
      },
      body: tree ? JSON.stringify({ t: tree }) : undefined,
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
    })
    if (response.status === 504) throw new Error('Сервер не ответил. Повторите загрузку.')
    if (!response.ok) throw new Error('Не удалось загрузить данные. Повторите загрузку.')
    return (await response.json()) as T
  }
  let timer: number | undefined
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          reject(new Error('Сервер не ответил за 20 секунд. Повторите загрузку.'))
          controller.abort()
        }, 20_000)
      }),
    ])
  } finally {
    window.clearTimeout(timer)
  }
}

function App() {
  const [session, setSession] = useState<Session | null>()
  const [recovery, setRecovery] = useState(false)
  const [members, setMembers] = useState<Membership[]>()
  const [f, setFamily] = useState<Family>()
  const [page, setPage] = useState(0)
  const [focus, setFocus] = useState('')
  const [panel, setPanel] = useState<Panel | undefined>(undefined)
  const open = (value?: Panel) => {
    setPanel(value)
    setError('')
  }
  const [theme, setTheme] = useState(localStorage.theme || 'system')
  const [offline, setOffline] = useState(!navigator.onLine)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [newTree, setNewTree] = useState(false)
  const [pending, setPending] = useState(!!invitation())
  const exec = async (fn: () => Promise<void>) => {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(
        messages[msg] ||
          (/[Ѐ-ӿ]/.test(msg)
            ? msg
            : msg.includes('duplicate')
              ? 'Такая запись уже существует'
              : 'Не удалось выполнить операцию. Проверьте данные и права доступа.'),
      )
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.theme = theme
  }, [theme])
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    if (!db) return
    const { data } = db.auth.onAuthStateChange((type, s) => {
      if (type === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
      if (!s) {
        setMembers(undefined)
        setFamily(undefined)
        open()
        setFocus('')
        setPage(0)
        setNewTree(false)
      }
    })
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const user = session?.user
  const load = async (id?: string) => {
    const list = await readFamily<Membership[]>()
    // Keep invitations and refreshes available even if the family RPC fails.
    if (members || pending) setMembers(list)
    const current = list.find((m) => m.tree_id === id) || list[0]
    if (current) {
      // Fetch only static code alongside the RPC. Keep data access behind membership.
      if (!members && !pending && page === 0) {
        void loadTree().catch(() => {})
        void import('elkjs/lib/elk.bundled.js').catch(() => {})
      }
      const data = await readFamily<Family>(current.tree_id)
      setFamily(data)
      if (!data?.persons.some((p: { id: string }) => p.id === focus))
        setFocus(data?.persons[0]?.id || '')
    } else setFamily(undefined)
    if (!members && !pending) setMembers(list)
  }
  useEffect(() => {
    if (user && !recovery) exec(() => load())
  }, [user?.id, recovery])
  const refresh = () => load(f?.tree_id)
  const save = async (records: object, restore = false) => {
    await run(db.rpc('save_records', { t: f!.tree_id, records, restore }))
    await refresh()
  }
  const go = (id: string) => {
    setPage(0)
    setFocus(id)
    open()
  }
  const person = (id: string) => f?.persons.find((p) => p.id === id)
  const role = members?.find((m) => m.tree_id === f?.tree_id)?.role || 'viewer'
  const edit = role !== 'viewer',
    owner = role === 'owner'
  const logout = () =>
    exec(async () => {
      await run(db.auth.signOut())
    })
  const cancelInvite = () => {
    sessionStorage.removeItem('invite')
    setPending(false)
  }
  const p = panel?.person && person(panel.person.id)
  const content = () => {
    if (!db)
      return (
        <section className="auth">
          <h2>Мой Род</h2>
          <p>Для подключения укажите адрес Supabase и публичный ключ в .env.local.</p>
        </section>
      )
    if (session === undefined) return <p>Загрузка…</p>
    if (!user || recovery) return <Auth recovery={recovery} done={() => setRecovery(false)} />
    if (!members)
      return (
        <section className="auth">
          <button onClick={() => exec(refresh)}>Повторить загрузку</button>
          <button onClick={logout}>Выйти</button>
        </section>
      )
    if (pending)
      return (
        <section className="auth">
          <h2>Приглашение в семейное древо</h2>
          <button
            className="primary"
            onClick={() =>
              exec(async () => {
                const id = await run(db.rpc('accept_invite', { token: invitation() }))
                cancelInvite()
                await load(id)
              })
            }
          >
            Принять приглашение
          </button>
          <button onClick={cancelInvite}>Отмена</button>
        </section>
      )
    if (!f || newTree)
      return (
        <section className="auth">
          <div className="brand">
            <Trees />
            Мой Род
          </div>
          <h2>Создайте семейное древо</h2>
          <Form
            label="Создать"
            submit={async (data) => {
              const id = await run(db.rpc('create_tree', { label: data.name }))
              await load(id)
              setNewTree(false)
              setPage(0)
            }}
          >
            <Field k="name" label="Название древа" required />
          </Form>
          <button onClick={f ? () => setNewTree(false) : logout}>{f ? 'Отмена' : 'Выйти'}</button>
        </section>
      )
    return (
      <Context.Provider
        value={{ f, edit, owner, role, focus, go, person, open, panel, save, exec, refresh }}
      >
        <aside>
          <div className="brand">
            <Trees />
            Мой Род
          </div>
          <nav>
            {pages.map((label, i) => {
              const Icon = icons[i]
              return (
                <button
                  key={label}
                  aria-current={page === i ? 'page' : undefined}
                  onClick={() => setPage(i)}
                >
                  <Icon />
                  {label}
                </button>
              )
            })}
          </nav>
          <button className="logout" onClick={logout}>
            <LogOut />
            Выйти
          </button>
        </aside>
        <main>
          <header>
            <div>
              <small>{f.name}</small>
              <h1>{pages[page]}</h1>
            </div>
            <button
              aria-label="Сменить тему"
              onClick={() =>
                setTheme(
                  document.documentElement.matches('[data-theme=dark]') ||
                    (theme === 'system' && matchMedia('(prefers-color-scheme:dark)').matches)
                    ? 'light'
                    : 'dark',
                )
              }
            >
              {theme === 'dark' ? <Sun /> : <Moon />}
            </button>
          </header>
          <Suspense fallback={<p>Загрузка…</p>}>
            {page === 0 &&
              (f.persons.length ? (
                <Tree />
              ) : (
                <section className="auth">
                  <h2>Первый человек в древе</h2>
                  {edit ? <PersonForm /> : <p>Древо пока пусто</p>}
                </section>
              ))}
            {page === 1 && <Directory />}
            {page === 2 && <Archive />}
            {page === 3 && <Archive events />}
            {page === 4 && <FamilyMap />}
            {page === 5 && (
              <SettingsPage
                user={user}
                theme={theme}
                setTheme={setTheme}
                members={members}
                change={(id) => exec(() => load(id))}
                add={() => setNewTree(true)}
                logout={logout}
              />
            )}
            {panel && (
              <Dialog
                key={panel.type + (p?.id || '')}
                title={p && panel.type === 'person' ? name(p) : titles[panel.type]}
              >
                {panel.type === 'person' && p && <Profile p={p} />}
                {panel.type === 'edit' && <PersonForm p={p} />}
                {panel.type === 'link' && p && <LinkForm p={p} r={panel.relation} />}
                {panel.type === 'source' && p && (
                  <Form
                    submit={async (data) => {
                      await save({ sources: [{ ...data, id: uuid(), person_id: p.id }] })
                      open()
                    }}
                  >
                    <Field label="Название" k="title" required />
                    <Field label="Описание" k="description" area />
                  </Form>
                )}
                {panel.type === 'view' && panel.media && <View m={panel.media} />}
                {['event', 'media'].includes(panel.type) && <ItemForm />}
                {panel.type === 'place' && <FamilyMap picking />}
                {panel.type === 'backup' && <Backup />}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
              </Dialog>
            )}
          </Suspense>
        </main>
      </Context.Provider>
    )
  }
  return (
    <ActionContext.Provider value={exec}>
      {content()}
      {offline && (
        <div className="status">Нет подключения. Работа с семейными данными требует интернета.</div>
      )}
      {busy && <div className="status busy">Загрузка…</div>}
      {error && !panel && (
        <div className="status error" role="alert">
          {error}
          <button onClick={() => setError('')}>Закрыть</button>
        </div>
      )}
    </ActionContext.Provider>
  )
}
const token = new URLSearchParams(location.hash.slice(1)).get('invite')
if (token) {
  sessionStorage.setItem('invite', token)
  history.replaceState(null, '', '/')
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
