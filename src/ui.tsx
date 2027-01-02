import { useContext, useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import { X, UserRound } from 'lucide-react'
import { ActionContext, useFamily, useFile } from './data'
import { date, name, type Person } from './model'
export function Avatar({ p }: { p: Person }) {
  const { f } = useFamily()
  const src = useFile(f.media.find((m) => m.id === p.photo), f)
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
  const prefix = value.startsWith('~') ? '~' : ''
  return prefix + value.replace('~', '').split('.').reverse().join('-')
}

const dateFormats = ['ГГГГ', 'ММ.ГГГГ', 'ДД.ММ.ГГГГ']
const monthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function formatDateInput(raw: string, parts: number) {
  const prefix = /^[~≈]/.test(raw) ? '~' : ''
  const digits = raw.replace(/\D/g, '')
  const day = parts === 3 ? digits.slice(0, 2) : ''
  const month = parts >= 2 ? digits.slice(day.length, day.length + 2) : ''
  const year = digits.slice(day.length + month.length)
  if (day.length === 1 && Number(day) > 3) return null
  if (day.length === 2 && (Number(day) < 1 || Number(day) > 31)) return null
  if (month.length === 1 && Number(month) > 1) return null
  if (month.length === 2 && (Number(month) < 1 || Number(month) > 12)) return null
  if (day && month.length === 2 && Number(day) > monthDays[Number(month) - 1]) return null
  if (year.length > 4) return null
  return prefix + [day, month, year].filter(Boolean).join('.')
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
  const [parts, setParts] = useState(value ? value.split('-').length : 3)
  const inputRef = useRef<HTMLInputElement>(null)
  const previous = useRef(date(value).replace('≈ ', '~'))

  function update(input: HTMLInputElement, raw: string, precision: number) {
    const position = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, '').length
    const formatted = formatDateInput(raw, precision)
    if (formatted === null) {
      input.value = previous.current
      const caret = Math.max(0, (input.selectionStart ?? input.value.length) - 1)
      input.setSelectionRange(caret, caret)
      return
    }
    input.value = formatted
    previous.current = formatted
    const offset =
      Number(precision === 3 && position > 2) + Number(precision >= 2 && position > 2 * (precision - 1))
    const caret = Number(formatted.startsWith('~')) + position + offset
    input.setSelectionRange(caret, caret)
    const iso = storedDate(formatted).replace('~', '')
    const parsed = new Date(iso)
    const valid =
      formatted.replace('~', '').length === dateFormats[precision - 1].length &&
      !iso.startsWith('0000') &&
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().startsWith(iso)
    input.setCustomValidity(!formatted || valid ? '' : 'Укажите корректную дату')
    onDateChange?.(valid)
  }

  return (
    <div className="flex items-end gap-2">
      <label className="flex-1">
        {label}
        <input
          ref={inputRef}
          name={k}
          data-date
          inputMode="numeric"
          placeholder={dateFormats[parts - 1]}
          defaultValue={previous.current}
          onChange={({ currentTarget: input }) => {
            const pasted = /^~?\d{4}(-\d{2}){1,2}$/.test(input.value)
            const raw = pasted ? date(input.value).replace('≈ ', '~') : input.value
            const precision = pasted ? raw.split('.').length : parts
            if (precision !== parts) setParts(precision)
            update(input, raw, precision)
          }}
        />
      </label>
      <select
        aria-label={label + ' — точность'}
        value={parts}
        onChange={(e) => {
          const precision = Number(e.target.value)
          const input = inputRef.current!
          const old = previous.current
          const segments = old.replace('~', '').split('.')
          const raw =
            segments.at(-1)?.length === 4 && precision < parts
              ? (old.startsWith('~') ? '~' : '') + segments.slice(-precision).join('.')
              : ''
          setParts(precision)
          update(input, raw, precision)
          input.focus()
        }}
      >
        <option value={3}>Дата</option>
        <option value={2}>Месяц и год</option>
        <option value={1}>Год</option>
      </select>
    </div>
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
