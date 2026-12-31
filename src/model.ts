export type Row = { id: string; tree_id?: string; created_at?: string }
export type Person = Row & {
  first_name: string
  last_name?: string
  patronymic?: string
  maiden_name?: string
  gender?: string
  birth?: string
  death?: string
  birthplace?: string
  deathplace?: string
  burial?: string
  nationality?: string
  education?: string
  occupation?: string
  military?: string
  residence?: string
  biography?: string
  notes?: string
  unverified?: boolean
  photo?: string
}
export type Relation = Row & {
  a: string
  b: string
  kind: string
  started?: string
  ended?: string
  former?: boolean
  source?: string
}
export type Details = Row & {
  title: string
  kind: string
  dated?: string
  description?: string
  source?: string
}
export type Event = Details & { place?: string }
export type Media = Details & { mime: string; uploader: string }
export type Place = Row & {
  title: string
  kind: string
  lat: number
  lng: number
  person_id?: string
  event_id?: string
}
export type Family = {
  tree_id: string
  name: string
  version: number
  persons: Person[]
  relationships: Relation[]
  events: Event[]
  media: Media[]
  places: Place[]
  sources: (Row & { person_id: string; title: string; description?: string })[]
  media_persons: (Row & { person_id: string; media_id: string })[]
  event_persons: (Row & { person_id: string; event_id: string })[]
}
export const name = (p?: Person) =>
  p ? [p.last_name, p.first_name, p.patronymic].filter(Boolean).join(' ') : '—'
export const date = (s?: string) =>
  s ? (s.startsWith('~') ? '≈ ' : '') + s.replace('~', '').split('-').reverse().join('.') : ''
export function localDate(timestamp: string) {
  return new Date(timestamp).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}
export function localDateTime(timestamp: string) {
  return localDate(timestamp) + ' ' + new Date(timestamp).toLocaleTimeString('ru-RU')
}
export const compare = (a?: string, b?: string) =>
  (a?.replace('~', '') || '~').localeCompare(b?.replace('~', '') || '~')
export const parent = (r: Relation) => ['biological', 'adoptive'].includes(r.kind)
export const kinds: Record<string, string> = {
  biological: 'Биологический родитель',
  adoptive: 'Приёмный родитель',
  marriage: 'Брак',
  partner: 'Партнёрство',
}
export const uuid = () => crypto.randomUUID()
export function branch(
  f: Family,
  center: string,
  up: boolean,
  down: boolean,
  hidden = new Set<string>(),
) {
  const seen = new Set([center])
  for (const direction of [true, false]) {
    if (direction ? !up : !down) continue
    const queue = [center],
      visited = new Set(queue)
    for (const id of queue) {
      if (hidden.has(id)) continue
      for (const r of f.relationships) {
        if (!parent(r) || (direction ? r.b : r.a) !== id) continue
        const next = direction ? r.a : r.b
        if (!visited.has(next)) {
          queue.push(next)
          visited.add(next)
          seen.add(next)
        }
      }
    }
  }
  return seen
}
export function siblings(f: Family, id: string) {
  const parents = f.relationships.filter((r) => parent(r) && r.b === id).map((r) => r.a)
  return [
    ...new Set(
      f.relationships.filter((r) => parent(r) && r.b !== id && parents.includes(r.a)).map((r) => r.b),
    ),
  ]
}
export function generations(f: Family) {
  const levels = new Map(f.persons.map((p) => [p.id, 0]))
  const links = f.relationships.filter(parent)
  const incoming = new Map<string, number>()
  for (const r of links) incoming.set(r.b, (incoming.get(r.b) || 0) + 1)
  const queue = f.persons.filter((p) => !incoming.has(p.id)).map((p) => p.id)
  for (const id of queue)
    for (const r of links)
      if (r.a === id) {
        levels.set(r.b, Math.max(levels.get(r.b)!, levels.get(id)! + 1))
        incoming.set(r.b, incoming.get(r.b)! - 1)
        if (!incoming.get(r.b)) queue.push(r.b)
      }
  return levels
}
export function timeline(f: Family) {
  const rows = f.events.map((e) => ({
    ...e,
    people: f.event_persons.filter((l) => l.event_id === e.id).map((l) => l.person_id),
    custom: true,
  }))
  for (const p of f.persons) {
    for (const [title, dated, place] of [
      ['Рождение', p.birth, p.birthplace],
      ['Смерть', p.death, p.deathplace],
      ['Место жительства', undefined, p.residence],
    ] as const) {
      if (dated || place)
        rows.push({ id: p.id + title, kind: title, title, dated, place, people: [p.id], custom: false })
    }
  }
  for (const r of f.relationships)
    if (!parent(r)) {
      const title = kinds[r.kind]
      rows.push({
        id: r.id,
        kind: title,
        title,
        dated: r.started,
        source: r.source,
        people: [r.a, r.b],
        custom: false,
      })
      if (r.ended)
        rows.push({
          id: r.id + 'end',
          kind: title,
          title: 'Окончание ' + (r.kind === 'marriage' ? 'брака' : 'партнёрства'),
          dated: r.ended,
          people: [r.a, r.b],
          custom: false,
        })
    }
  return rows.sort((a, b) => compare(a.dated, b.dated))
}
export function download(data: BlobPart, filename: string, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
