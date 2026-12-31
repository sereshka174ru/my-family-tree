import { useState } from 'react'
import { useFamily, db, run } from './data'
import { date, name, kinds, parent, uuid, siblings, timeline, type Person, type Relation } from './model'
import { Avatar, Form, Field, People } from './ui'
const fields: Partial<Record<keyof Person, string>> = {
  first_name: 'Имя',
  last_name: 'Фамилия',
  patronymic: 'Отчество',
  maiden_name: 'Девичья фамилия',
  birth: 'Дата рождения',
  birthplace: 'Место рождения',
  death: 'Дата смерти',
  deathplace: 'Место смерти',
  burial: 'Место захоронения',
  nationality: 'Национальность',
  education: 'Образование',
  occupation: 'Профессия',
  military: 'Военная служба',
  residence: 'Места проживания',
  biography: 'Биография',
  notes: 'Заметки',
}
function storedDate(value: string) {
  if (!value) return value
  const digits = value.replace(/\D/g, '')
  const year = digits.slice(-4)
  const month = digits.length >= 6 ? digits.slice(-6, -4) : ''
  const day = digits.length === 8 ? digits.slice(0, 2) : ''
  return (value.startsWith('~') ? '~' : '') + [year, month, day].filter(Boolean).join('-')
}

function LifeDate({ k, label, value }: { k: string; label: string; value?: string }) {
  return (
    <label>
      {label}
      <input
        name={k}
        inputMode="numeric"
        placeholder="ДД.ММ.ГГГГ"
        defaultValue={date(value).replace('≈ ', '~')}
        onChange={({ currentTarget: input }) => {
          const raw = /^~?\d{4}-\d{2}(-\d{2})?$/.test(input.value)
            ? date(input.value).replace('≈ ', '~')
            : input.value
          const prefix = /^[~≈]/.test(raw) ? '~' : ''
          const digits = raw.replace(/\D/g, '').slice(0, 8)
          const position = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, '').length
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
        }}
        onBlur={({ currentTarget: input }) => {
          if (input.validity.valid) input.value = date(storedDate(input.value)).replace('≈ ', '~')
        }}
      />
    </label>
  )
}

export function PersonForm({ p }: { p?: Person }) {
  const { f, save, open, go } = useFamily()
  return (
    <Form
      submit={async (data) => {
        const id = p?.id || uuid()
        data.birth = storedDate(data.birth)
        data.death = storedDate(data.death)
        if (
          f.persons.some(
            (x) =>
              x.id !== id &&
              name(x).toLowerCase() ===
                name({ id, ...data, first_name: data.first_name }).toLowerCase() &&
              x.birth == data.birth,
          ) &&
          !confirm('Есть человек с таким именем и датой рождения. Продолжить?')
        )
          return
        await save({ persons: [{ ...data, id, unverified: !!data.unverified }] })
        if (p) open()
        else go(id)
      }}
    >
      <div className="grid">
        {Object.entries(fields).map(([k, label]) =>
          k === 'birth' || k === 'death' ? (
            <LifeDate key={k} k={k} label={label} value={p?.[k]} />
          ) : (
            <Field
              key={k}
              k={k}
              label={label}
              value={p?.[k as keyof Person] as string}
              required={k === 'first_name'}
              area={['notes', 'biography', 'residence'].includes(k)}
            />
          ),
        )}
        <label>
          Пол
          <select name="gender" defaultValue={p?.gender || ''}>
            <option value="">Не указан</option>
            <option value="m">Мужской</option>
            <option value="f">Женский</option>
          </select>
        </label>
        <label className="row">
          <input type="checkbox" name="unverified" defaultChecked={p?.unverified} />
          Сведения не проверены
        </label>
      </div>
    </Form>
  )
}
export function LinkForm({ p, r }: { p: Person; r?: Relation }) {
  const { f, save, open, person } = useFamily()
  const [type, setType] = useState(
    r ? (parent(r) ? (r.a === p.id ? 'child' : 'parent') : 'partner') : 'father',
  )
  const [fresh, setFresh] = useState(false)
  const sibling = ['brother', 'sister'].includes(type)
  const parents = f.relationships.filter((x) => parent(x) && x.b === p.id)
  const partner = type === 'partner'
  return (
    <Form
      submit={async (data, raw) => {
        const id = fresh ? uuid() : data.relative
        const people = fresh
          ? [
              {
                id,
                first_name: data.first_name,
                last_name: data.last_name,
                gender: ['father', 'brother'].includes(type)
                  ? 'm'
                  : ['mother', 'sister'].includes(type)
                    ? 'f'
                    : null,
              },
            ]
          : []
        if (
          fresh &&
          f.persons.some((x) => x.first_name === data.first_name && x.last_name == data.last_name) &&
          !confirm('Такое имя уже есть. Создать отдельную запись?')
        )
          return
        const base = {
          id: r?.id || uuid(),
          kind: data.kind,
          source: data.source,
          a: type === 'child' || partner ? p.id : id,
          b: type === 'child' || partner ? id : p.id,
          started: data.started || null,
          ended: data.ended || null,
          former: !!data.former,
        }
        const links = sibling
          ? parents
              .filter((x) => raw.getAll('shared').includes(x.id))
              .map((x) => ({ id: uuid(), a: x.a, b: id, kind: x.kind, source: data.source }))
          : [base]
        if (!links.length) throw Error('Укажите хотя бы одного общего родителя')
        await save({ persons: people, relationships: links })
        open()
      }}
    >
      <label>
        Кем приходится
        <select value={type} disabled={!!r} onChange={(e) => setType(e.target.value)}>
          <option value="father">Отец</option>
          <option value="mother">Мать</option>
          <option value="parent">Родитель</option>
          <option value="child">Ребёнок</option>
          <option value="partner">Супруг или партнёр</option>
          <option value="brother">Брат</option>
          <option value="sister">Сестра</option>
        </select>
      </label>
      {!r && (
        <label className="row">
          <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} />
          Создать нового человека
        </label>
      )}
      {fresh ? (
        <>
          <Field label="Имя" k="first_name" required />
          <Field label="Фамилия" k="last_name" />
        </>
      ) : (
        <People k="relative" label="Человек" exclude={p.id} ids={r ? [r.a === p.id ? r.b : r.a] : []} />
      )}
      {sibling ? (
        <section>
          <h3>Общие родители</h3>
          {parents.length ? (
            parents.map((x) => (
              <label key={x.id} className="row">
                <input type="checkbox" name="shared" value={x.id} />
                {name(person(x.a))} · {kinds[x.kind]}
              </label>
            ))
          ) : (
            <p>Сначала укажите общего родителя.</p>
          )}
        </section>
      ) : (
        <label>
          Тип связи
          <select key={type} name="kind" defaultValue={r?.kind}>
            {Object.entries(kinds)
              .filter(([k]) => partner === ['partner', 'marriage'].includes(k))
              .map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
      )}
      {partner && (
        <>
          <Field label="Начало" k="started" value={r?.started} dated />
          <Field label="Окончание" k="ended" value={r?.ended} dated />
          <label className="row">
            <input name="former" type="checkbox" defaultChecked={r?.former} />
            Отношения завершены
          </label>
        </>
      )}
      <Field label="Источник" k="source" value={r?.source} />
    </Form>
  )
}
export function Profile({ p }: { p: Person }) {
  const { f, person, open, go, edit, owner, exec, refresh } = useFamily()
  const remove = (table: string, id: string, label: string) => {
    if (confirm(label))
      exec(async () => {
        await run(db.from(table).delete().eq('id', id).eq('tree_id', f.tree_id).select().single())
        await refresh()
        if (table === 'persons') open()
      })
  }
  return (
    <>
      <div className="row">
        <Avatar p={p} />
        <button onClick={() => go(p.id)}>В древе</button>
        {edit && <button onClick={() => open({ type: 'edit', person: p })}>Изменить</button>}
      </div>
      {p.unverified && <p>Сведения не проверены</p>}
      <dl>
        {Object.entries(fields).map(([k, v]) => {
          const text = p[k as keyof Person] as string
          return (
            text && (
              <div key={k}>
                <dt>{v}</dt>
                <dd>{['birth', 'death'].includes(k) ? date(text) : text}</dd>
              </div>
            )
          )
        })}
      </dl>
      <h3>Родство</h3>
      {f.relationships
        .filter((r) => r.a === p.id || r.b === p.id)
        .map((r) => {
          const other = person(r.a === p.id ? r.b : r.a)
          return (
            <div className="row" key={r.id}>
              <button onClick={() => open({ type: 'person', person: other })}>{name(other)}</button>
              <small>
                {parent(r) && r.a === p.id
                  ? r.kind === 'adoptive'
                    ? 'Приёмный ребёнок'
                    : 'Ребёнок'
                  : kinds[r.kind]}{' '}
                {date(r.started)} {r.ended ? ' — ' + date(r.ended) : r.former ? ' · завершено' : ''}{' '}
                {r.source}
              </small>
              {edit && (
                <>
                  <button onClick={() => open({ type: 'link', person: p, relation: r })}>
                    Изменить
                  </button>
                  <button onClick={() => remove('relationships', r.id, 'Удалить связь?')}>Убрать</button>
                </>
              )}
            </div>
          )
        })}
      {siblings(f, p.id).map((id) => (
        <button key={id} onClick={() => open({ type: 'person', person: person(id) })}>
          Брат или сестра · {name(person(id))}
        </button>
      ))}
      {edit && <button onClick={() => open({ type: 'link', person: p })}>Добавить связь</button>}
      <h3>Архив и события</h3>
      {f.media
        .filter((m) => f.media_persons.some((l) => l.person_id === p.id && l.media_id === m.id))
        .map((m) => (
          <button key={m.id} onClick={() => open({ type: 'view', media: m })}>
            {m.title}
          </button>
        ))}
      {timeline(f)
        .filter((e) => e.custom && e.people.includes(p.id))
        .map((e) => (
          <button key={e.id} onClick={() => open({ type: 'event', event: e })}>
            {date(e.dated)} {e.title}
          </button>
        ))}
      {edit && (
        <div className="row">
          <button onClick={() => open({ type: 'media', person: p, photo: true })}>Фото профиля</button>
          <button onClick={() => open({ type: 'media', person: p })}>Прикрепить файл</button>
          <button onClick={() => open({ type: 'event', person: p })}>Добавить событие</button>
        </div>
      )}
      <h3>Источники</h3>
      {f.sources
        .filter((s) => s.person_id === p.id)
        .map((s) => (
          <p key={s.id}>
            {s.title} · {s.description}{' '}
            {edit && (
              <button onClick={() => remove('sources', s.id, 'Удалить источник?')}>Убрать</button>
            )}
          </p>
        ))}
      {edit && <button onClick={() => open({ type: 'source', person: p })}>Добавить источник</button>}
      {owner && (
        <button
          className="danger"
          onClick={() => remove('persons', p.id, 'Удалить ' + name(p) + ' и связи с этим человеком?')}
        >
          Удалить человека
        </button>
      )}
    </>
  )
}
