import { useContext, useEffect, useRef, type ReactNode, type FormEvent } from 'react'
import { X, UserRound } from 'lucide-react'
import { ActionContext, useFamily, useFile } from './data'
import { date, name, type Person } from './model'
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
        <small>{[date(p.birth), date(p.death)].filter(Boolean).join(' — ')}</small>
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
    for (const input of e.currentTarget.querySelectorAll<HTMLInputElement>('input[data-date]')) {
      raw.set(input.name, storedDate(input.value))
    }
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
function storedDate(value: string) {
  if (!value) return value
  const digits = value.replace(/\D/g, '')
  const year = digits.slice(-4)
  const month = digits.length >= 6 ? digits.slice(-6, -4) : ''
  const day = digits.length === 8 ? digits.slice(0, 2) : ''
  return (value.startsWith('~') ? '~' : '') + [year, month, day].filter(Boolean).join('-')
}

function DateField({
  k,
  label,
  value,
  onDateChange,
}: {
  k: string
  label: string
  value?: string
  onDateChange?: (hasDate: boolean) => void
}) {
  return (
    <label>
      {label}
      <input
        name={k}
        data-date
        inputMode="numeric"
        placeholder="ДД.ММ.ГГГГ"
        defaultValue={date(value).replace('≈ ', '~')}
        onChange={({ currentTarget: input }) => {
          const raw = /^~?\d{4}-\d{2}(-\d{2})?$/.test(input.value)
            ? date(input.value).replace('≈ ', '~')
            : input.value
          const prefix = /^[~≈]/.test(raw) ? '~' : ''
          const digits = raw.replace(/\D/g, '').slice(0, 8)
          const position = Math.min(
            8,
            raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, '').length,
          )
          const formatted = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
            .filter(Boolean)
            .join('.')
          input.value = prefix + formatted
          const caret = prefix.length + position + Number(position > 2) + Number(position > 4)
          input.setSelectionRange(caret, caret)
          const iso = storedDate(input.value).replace('~', '')
          const parsed = new Date(iso)
          const valid =
            [4, 6, 8].includes(digits.length) &&
            !iso.startsWith('0000') &&
            !Number.isNaN(parsed.getTime()) &&
            parsed.toISOString().startsWith(iso)
          input.setCustomValidity(!input.value || valid ? '' : 'Укажите корректную дату или только год')
          onDateChange?.(valid)
        }}
        onBlur={({ currentTarget: input }) => {
          if (input.validity.valid) input.value = date(storedDate(input.value)).replace('≈ ', '~')
        }}
      />
    </label>
  )
}

export function Field({
  label,
  k,
  value,
  required,
  area,
  dated,
  onDateChange,
}: {
  label: string
  k: string
  value?: string
  required?: boolean
  area?: boolean
  dated?: boolean
  onDateChange?: (hasDate: boolean) => void
}) {
  if (dated) return <DateField k={k} label={label} value={value} onDateChange={onDateChange} />
  const props = { name: k, defaultValue: value || '', required }
  return (
    <label>
      {label}
      {area ? <textarea {...props} /> : <input {...props} />}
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
              {name(p)} {date(p.birth)}
            </option>
          ))}
      </select>
    </label>
  )
}
