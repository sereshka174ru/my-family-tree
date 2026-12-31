import { uuid, parent, type Family, type Person, type Relation, type Event } from './model.ts'
const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')
type Entry = { tag: string; value: string; id: string; children: Entry[]; line: number }
const all = (entry: Entry, tag: string) => entry.children.filter((c) => c.tag === tag)
const first = (entry: Entry, tag: string) => all(entry, tag)[0]
const value = (entry: Entry, tag: string) => first(entry, tag)?.value
function parseDate(text: string) {
  const m = text.match(/^(?:(ABT|EST|CAL) )?(?:(\d{1,2}) )?(?:([A-Z]{3}) )?(\d{4})$/i)
  if (!m) return
  const month = months.indexOf(m[3]?.toUpperCase()) + 1
  if ((m[3] && !month) || (m[2] && !month)) return
  return (
    (m[1] ? '~' : '') +
    m[4] +
    (month ? '-' + String(month).padStart(2, '0') : '') +
    (m[2] ? '-' + m[2].padStart(2, '0') : '')
  )
}
export function readGed(text: string) {
  const roots: Entry[] = [],
    stack: Entry[] = [],
    warnings: string[] = []
  const warn = (e: Entry) => warnings.push('Строка ' + e.line + ' · ' + e.tag + ' ' + e.value)
  const used = new Set<Entry>()
  for (const [index, line] of text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim()) continue
    const m = line.match(/^(\d+) (?:(@[^@]+@) )?([A-Z0-9_]+)(?: (.*))?$/)
    if (!m || Number(m[1]) > stack.length)
      throw Error('Неверная структура GEDCOM, строка ' + (index + 1))
    const level = Number(m[1])
    const entry = { tag: m[3], value: m[4] || '', id: m[2], children: [], line: index + 1 }
    stack.length = level
    if (level) stack[level - 1].children.push(entry)
    else roots.push(entry)
    stack.push(entry)
  }
  const people = new Map<string, Person>(),
    relationships: Relation[] = [],
    sources: Family['sources'] = [],
    events: Event[] = [],
    event_persons: Family['event_persons'] = []
  const get = (e: Entry, tag: string) => {
    const node = first(e, tag)
    if (node) used.add(node)
    return node
  }
  const val = (e: Entry, tag: string) => get(e, tag)?.value
  const when = (e: Entry) => {
    const d = get(e, 'DATE')
    if (!d) return
    const result = parseDate(d.value)
    if (!result) warn(d)
    return result
  }
  const source = (e: Entry) => {
    const ref = roots.find((x) => x.id === e.value && x.tag === 'SOUR')
    if (ref) {
      used.add(ref)
      return val(ref, 'TITL') || ref.value || e.value
    }
    if (e.value.startsWith('@')) warn(e)
    return e.value.replaceAll('@@', '@')
  }
  for (const e of roots) {
    if (e.tag === 'HEAD' || e.tag === 'TRLR') {
      used.add(e)
      continue
    }
    if (e.tag !== 'INDI') continue
    used.add(e)
    if (!e.id || people.has(e.id)) throw Error('Повторный или отсутствующий идентификатор человека')
    const full = get(e, 'NAME')
    const parts = full?.value.split('/') || []
    const given = (full && val(full, 'GIVN')) || parts[0]?.trim()
    if (!given) throw Error('Строка ' + e.line + ' · отсутствует имя')
    const p: Person = {
      id: uuid(),
      first_name: given,
      last_name: (full && val(full, 'SURN')) || parts[1]?.trim(),
    }
    const sex = val(e, 'SEX')
    if (sex === 'F' || sex === 'M') p.gender = sex.toLowerCase()
    else if (sex && sex !== 'U') warnings.push('Неизвестный пол · ' + e.id)
    for (const tag of ['BIRT', 'DEAT', 'BURI', 'RESI', 'OCCU', 'EVEN']) {
      for (const node of all(e, tag)) {
        used.add(node)
        const dated = when(node),
          place = val(node, 'PLAC')
        if (tag === 'BIRT' && !p.birth && !p.birthplace) {
          p.birth = dated
          p.birthplace = place
        } else if (tag === 'DEAT' && !p.death && !p.deathplace) {
          p.death = dated
          p.deathplace = place
        } else if (tag === 'BURI' && !p.burial && !dated) p.burial = place
        else if (tag === 'OCCU' && !dated && !place) p.occupation = node.value
        else if (tag === 'RESI' && !dated && !p.residence) p.residence = place
        else {
          const id = uuid(),
            title =
              val(node, 'TYPE') ||
              node.value ||
              (
                {
                  BIRT: 'Рождение',
                  DEAT: 'Смерть',
                  BURI: 'Захоронение',
                  RESI: 'Переезд',
                  OCCU: 'Работа',
                  EVEN: 'Событие',
                } as Record<string, string>
              )[tag]
          events.push({
            id,
            title,
            kind: tag === 'RESI' ? 'Переезд' : 'Событие',
            dated,
            place,
            description: val(node, 'NOTE'),
          })
          event_persons.push({ id: uuid(), person_id: p.id, event_id: id })
        }
        for (const s of all(node, 'SOUR')) {
          used.add(s)
          sources.push({ id: uuid(), person_id: p.id, title: source(s), description: tag })
        }
      }
    }
    for (const s of all(e, 'SOUR')) {
      used.add(s)
      sources.push({ id: uuid(), person_id: p.id, title: source(s), description: val(s, 'PAGE') })
    }
    people.set(e.id, p)
  }
  for (const e of roots.filter((e) => e.tag === 'FAM')) {
    used.add(e)
    const couple = [...all(e, 'HUSB'), ...all(e, 'WIFE')]
    const partners = couple
      .map((c) => {
        used.add(c)
        const p = people.get(c.value)
        if (!p) warn(c)
        return p
      })
      .filter((p): p is Person => !!p)
    const marriage = get(e, 'MARR'),
      divorce = get(e, 'DIV'),
      partnership = get(e, '_PARTNER')
    if (partners.length === 2 && (marriage || partnership || divorce)) {
      const ref = marriage && get(marriage, 'SOUR')
      relationships.push({
        id: uuid(),
        a: partners[0].id,
        b: partners[1].id,
        kind: partnership ? 'partner' : 'marriage',
        started: marriage ? when(marriage) : partnership ? when(partnership) : undefined,
        former: !!divorce,
        ended: divorce && when(divorce),
        source: ref && source(ref),
      })
    } else if (partners.length === 2) warnings.push('Тип отношений не указан · ' + e.id)
    for (const child of all(e, 'CHIL')) {
      used.add(child)
      const p = people.get(child.value)
      if (!p) {
        warn(child)
        continue
      }
      const individual = roots.find((x) => x.id === child.value)!
      const ref = all(individual, 'FAMC').find((x) => x.value === e.id)
      const pedigree = ref && val(ref, 'PEDI')
      if (ref) used.add(ref)
      const kind = pedigree === 'adopted' ? 'adoptive' : pedigree === 'birth' ? 'biological' : undefined
      if (!kind) {
        warnings.push('Не указан тип родительства · ' + child.value + ' в ' + e.id)
        continue
      }
      for (const a of partners) relationships.push({ id: uuid(), a: a.id, b: p.id, kind })
    }
    for (const c of couple) {
      const i = roots.find((x) => x.id === c.value)
      if (i) for (const ref of all(i, 'FAMS')) if (ref.value === e.id) used.add(ref)
    }
  }
  const visit = (e: Entry) => {
    if (!used.has(e)) {
      warn(e)
      return
    }
    if (e.tag !== 'HEAD') e.children.forEach(visit)
  }
  roots.forEach(visit)
  if (!people.size) throw Error('В файле нет людей')
  return {
    records: { persons: [...people.values()], relationships, sources, events, event_persons },
    warnings,
  }
}
function gedDate(d: string) {
  const [y, m, day] = d.replace('~', '').split('-')
  return [d.startsWith('~') ? 'ABT' : '', day && Number(day), months[Number(m) - 1], y]
    .filter(Boolean)
    .join(' ')
}
export function writeGed(f: Family) {
  const lines = [
    '0 HEAD',
    '1 SOUR MYFAMILYTREE',
    '1 GEDC',
    '2 VERS 5.5.1',
    '2 FORM LINEAGE-LINKED',
    '1 CHAR UTF-8',
  ]
  const clean = (s: string) => s.replace(/[\r\n]/g, ' ').replaceAll('@', '@@')
  const ids = new Map(f.persons.map((p, i) => [p.id, '@I' + (i + 1) + '@']))
  const events = (tag: string, d?: string, place?: string) => {
    if (d || place) {
      lines.push('1 ' + tag)
      if (d) lines.push('2 DATE ' + gedDate(d))
      if (place) lines.push('2 PLAC ' + clean(place))
    }
  }
  const source = (title: string, level: number) => lines.push(level + ' SOUR ' + clean(title))
  for (const p of f.persons) {
    lines.push(
      '0 ' + ids.get(p.id) + ' INDI',
      '1 NAME ' + clean(p.first_name + ' /' + (p.last_name || '') + '/'),
    )
    if (p.gender) lines.push('1 SEX ' + p.gender.toUpperCase())
    events('BIRT', p.birth, p.birthplace)
    events('DEAT', p.death, p.deathplace)
    events('BURI', undefined, p.burial)
    events('RESI', undefined, p.residence)
    if (p.occupation) lines.push('1 OCCU ' + clean(p.occupation))
    for (const s of f.sources.filter((s) => s.person_id === p.id)) {
      source(s.title, 1)
      if (s.description) lines.push('2 PAGE ' + clean(s.description))
    }
    for (const e of f.events.filter((e) =>
      f.event_persons.some((l) => l.person_id === p.id && l.event_id === e.id),
    )) {
      lines.push('1 EVEN', '2 TYPE ' + clean(e.title))
      if (e.dated) lines.push('2 DATE ' + gedDate(e.dated))
      if (e.place) lines.push('2 PLAC ' + clean(e.place))
      if (e.description) lines.push('2 NOTE ' + clean(e.description))
      if (e.source) source(e.source, 2)
    }
    f.relationships.forEach((r, i) => {
      if (r.a === p.id || (!parent(r) && r.b === p.id)) lines.push('1 FAMS @F' + i + '@')
      if (parent(r) && r.b === p.id)
        lines.push('1 FAMC @F' + i + '@', '2 PEDI ' + (r.kind === 'adoptive' ? 'adopted' : 'birth'))
    })
  }
  f.relationships.forEach((r, i) => {
    lines.push('0 @F' + i + '@ FAM')
    const female = f.persons.find((p) => p.id === r.a)?.gender === 'f'
    lines.push('1 ' + (female ? 'WIFE' : 'HUSB') + ' ' + ids.get(r.a))
    if (parent(r)) lines.push('1 CHIL ' + ids.get(r.b))
    else {
      lines.push(
        '1 ' + (female ? 'HUSB' : 'WIFE') + ' ' + ids.get(r.b),
        '1 ' + (r.kind === 'partner' ? '_PARTNER' : 'MARR'),
      )
      if (r.started) lines.push('2 DATE ' + gedDate(r.started))
      if (r.source) source(r.source, 2)
      if (r.former || r.ended) {
        lines.push('1 DIV')
        if (r.ended) lines.push('2 DATE ' + gedDate(r.ended))
      }
    }
  })
  return [...lines, '0 TRLR', ''].join('\r\n')
}
