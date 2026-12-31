import { db, run, useFamily, useFile, file, path, bucket } from './data'
import { date, name, uuid, timeline, download, type Media } from './model'
import { Form, Field, People } from './ui'
import { Plus, FileText } from 'lucide-react'
const types = [
  'Фотография',
  'Скан документа',
  'Свидетельство о рождении',
  'Свидетельство о браке',
  'Письмо',
  'Военный документ',
  'Награда',
  'Справка',
  'Документ',
  'Аудиозапись',
]
const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
const formats = [...imageTypes, 'application/pdf', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4']
export function Archive({ events = false }: { events?: boolean }) {
  const { f, open, edit, person } = useFamily()
  return (
    <div className="list">
      {edit && (
        <button className="primary" onClick={() => open({ type: events ? 'event' : 'media' })}>
          <Plus />
          {events ? 'Добавить событие' : 'Загрузить файл'}
        </button>
      )}
      {events
        ? timeline(f).map((e) => (
            <article key={e.id}>
              <div className="row">
                <strong>{date(e.dated) || 'Дата неизвестна'}</strong>
                <span>{e.title}</span>
                {e.custom && (
                  <button onClick={() => open({ type: 'event', event: e })}>Подробнее</button>
                )}
              </div>
              <p>
                {e.place} {e.description}
              </p>
              {e.source && <small>Источник · {e.source}</small>}
              <div className="row">
                {e.people.map((id) => (
                  <button key={id} onClick={() => open({ type: 'person', person: person(id) })}>
                    {name(person(id))}
                  </button>
                ))}
              </div>
            </article>
          ))
        : f.media.map((m) => (
            <button className="card" key={m.id} onClick={() => open({ type: 'view', media: m })}>
              <FileText />
              <span>
                {m.title}
                <small>
                  {m.kind} · {date(m.dated)}
                </small>
              </span>
            </button>
          ))}
      {!(events ? timeline(f) : f.media).length && (
        <p>{events ? 'Событий пока нет' : 'Архив пока пуст'}</p>
      )}
    </div>
  )
}
export function ItemForm() {
  const { panel, f, open, save, refresh, edit, person } = useFamily()
  const { event, media, person: p, photo } = panel!
  const isEvent = panel!.type === 'event'
  const item = event || media
  const id = item?.id || uuid()
  const ids = p
    ? [p.id]
    : isEvent
      ? f.event_persons.filter((l) => l.event_id === id).map((l) => l.person_id)
      : f.media_persons.filter((l) => l.media_id === id).map((l) => l.person_id)
  if (!edit)
    return (
      <>
        <h3>{event?.title}</h3>
        <p>
          {date(event?.dated)} {event?.kind} {event?.place}
        </p>
        <p>{event?.description}</p>
        <p>{event?.source}</p>
        {ids.map((id) => (
          <button key={id} onClick={() => open({ type: 'person', person: person(id) })}>
            {name(person(id))}
          </button>
        ))}
      </>
    )
  return (
    <Form
      submit={async (data, raw) => {
        const key = isEvent ? 'event_id' : 'media_id'
        const links = [
          { id: uuid(), replace: id },
          ...raw.getAll('people').map((person_id) => ({ id: uuid(), person_id, [key]: id })),
        ]
        if (isEvent) await save({ events: [{ ...data, id }], event_persons: links })
        else {
          const uploaded = raw.get('file') as File
          const mime = media?.mime || uploaded.type
          const storage = db.storage.from(bucket(mime))
          const loc = f.tree_id + '/' + id
          if (!media) {
            if (
              !(photo ? imageTypes : formats).includes(mime) ||
              !uploaded.size ||
              uploaded.size > (imageTypes.includes(mime) ? 10 : 20) * 1024 ** 2
            )
              throw Error('Проверьте формат и размер файла')
            await run(storage.upload(loc, uploaded, { contentType: mime }))
          }
          try {
            await run(
              db.rpc('save_records', {
                t: f.tree_id,
                records: {
                  media: [{ ...data, id, mime }],
                  media_persons: links,
                  persons: photo && p ? [{ ...p, photo: id }] : [],
                },
              }),
            )
          } catch (error) {
            if (!media) await storage.remove([loc])
            throw error
          }
          await refresh()
        }
        open()
      }}
    >
      {!item && !isEvent && (
        <label>
          Файл · {photo ? 'до 10 МБ' : 'изображения до 10 МБ, PDF и аудио до 20 МБ'}
          <input type="file" name="file" required accept={(photo ? imageTypes : formats).join(',')} />
        </label>
      )}
      <Field label="Название" k="title" required value={item?.title || (photo ? name(p) : '')} />
      <label>
        Тип
        <select name="kind" defaultValue={item?.kind}>
          {(isEvent
            ? ['Событие', 'Переезд', 'Работа', 'Образование', 'Служба', 'Награждение', 'Брак', 'Другое']
            : types
          ).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <Field k="dated" label="Дата" dated value={item?.dated} />
      {isEvent && <Field k="place" label="Место" value={event?.place} />}
      <Field k="description" area label="Описание" value={item?.description} />
      <Field k="source" label="Источник" value={item?.source} />
      <People multiple k="people" ids={ids} />
      {event && (
        <button type="button" onClick={() => open({ type: 'place', event })}>
          Отметить на карте
        </button>
      )}
    </Form>
  )
}
export function View({ m }: { m: Media }) {
  const { f, person, edit, owner, open, exec, refresh } = useFamily()
  const src = useFile(m)
  return (
    <>
      <h3>{m.title}</h3>
      <p>
        {m.kind} · {date(m.dated)}
      </p>
      {src === 'error' ? (
        <p>Файл недоступен</p>
      ) : !src ? (
        <p>Загрузка…</p>
      ) : (
        <>
          {m.mime.startsWith('image/') ? (
            <img className="preview" alt={m.title} src={src} />
          ) : m.mime.startsWith('audio/') ? (
            <audio controls src={src} />
          ) : (
            <a href={src} target="_blank" rel="noreferrer">
              Открыть PDF
            </a>
          )}
          <a
            href={src}
            download={m.title + '.' + (m.mime === 'audio/mpeg' ? 'mp3' : m.mime.split('/')[1])}
          >
            Скачать
          </a>
        </>
      )}
      <p>{m.description}</p>
      <p>{m.source}</p>
      <small>
        Загружено {new Date(m.created_at!).toLocaleDateString('ru')} · {m.uploader}
      </small>
      <div className="row">
        {f.media_persons
          .filter((l) => l.media_id === m.id)
          .map((l) => (
            <button key={l.id} onClick={() => open({ type: 'person', person: person(l.person_id) })}>
              {name(person(l.person_id))}
            </button>
          ))}
      </div>
      {edit && <button onClick={() => open({ type: 'media', media: m })}>Изменить</button>}
      {owner && (
        <button
          className="danger"
          onClick={() => {
            if (confirm('Удалить файл из архива?'))
              exec(async () => {
                await run(file(m).remove([path(m)]))
                await run(db.from('media').delete().eq('id', m.id).select().single())
                await refresh()
                open()
              })
          }}
        >
          Удалить
        </button>
      )}
    </>
  )
}
export async function archiveFiles(media: Media[]) {
  for (const m of media)
    download(
      await run(file(m).download(path(m))),
      m.title + '.' + (m.mime === 'audio/mpeg' ? 'mp3' : m.mime.split('/')[1]),
      m.mime,
    )
}
