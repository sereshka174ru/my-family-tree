import { useContext, useEffect, useRef, type ReactNode, type FormEvent } from 'react'
import { X, UserRound } from 'lucide-react'
import { ActionContext, useFamily, useFile } from './data'
import { name, year, type Person } from './model'
export function Avatar({ p }: { p: Person }) {
  const { f } = useFamily()
  const src = useFile(f.media.find((m) => m.id === p.photo))
  return (
    <span className="avatar">{src && src !== 'error' ? <img alt="" src={src} /> : <UserRound />}</span>
  )
}
export function Card({ p }: { p: Person }) {
  return (
    <>
      <Avatar p={p} />
      <span className="title">
        {name(p)}
        <small>{[year(p.birth), year(p.death)].filter(Boolean).join(' — ')}</small>
      </span>
    </>
  )
}
export function Dialog({ children, title }: { children: ReactNode; title: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { open } = useFamily()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={() => open()}>
      <div className="row head">
        <h2>{title}</h2>
        <button aria-label="Закрыть" onClick={() => open()}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Form({
  children,
  submit,
  label = 'Сохранить',
}: {
  children: ReactNode
  submit: (data: Record<string, string>, raw: FormData) => Promise<void>
  label?: string
}) {
  const exec = useContext(ActionContext)
  function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const raw = new FormData(e.currentTarget)
    const data = Object.fromEntries(
      [...raw]
        .filter(([, v]) => typeof v === 'string')
        .map(([k, v]) => [k, (v as string).trim() || null]),
    ) as Record<string, string>
    exec(() => submit(data, raw))
  }
  return (
    <form onSubmit={handle}>
      {children}
      <button className="primary">{label}</button>
    </form>
  )
}
export function Field({
  label,
  k,
  value,
  required,
  area,
  dated,
}: {
  label: string
  k: string
  value?: string
  required?: boolean
  area?: boolean
  dated?: boolean
}) {
  const props = { name: k, defaultValue: value || '', required }
  return (
    <label>
      {label}
      {area ? (
        <textarea {...props} />
      ) : (
        <input
          {...props}
          pattern={dated ? '~?[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?' : undefined}
          placeholder={dated ? 'ГГГГ, ГГГГ-ММ-ДД или ~ГГГГ' : undefined}
        />
      )}
    </label>
  )
}
export function People({
  ids = [],
  multiple = false,
  k = 'person_id',
  exclude = '',
  label = 'Родственники',
}: {
  ids?: string[]
  multiple?: boolean
  k?: string
  exclude?: string
  label?: string
}) {
  const { f } = useFamily()
  return (
    <label>
      {label}
      <select
        name={k}
        multiple={multiple}
        required={!multiple}
        defaultValue={multiple ? ids : ids[0] || ''}
      >
        {!multiple && <option value="">Выберите</option>}
        {f.persons
          .filter((p) => p.id !== exclude)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {name(p)} {year(p.birth)}
            </option>
          ))}
      </select>
    </label>
  )
}
