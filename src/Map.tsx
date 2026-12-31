import { useEffect, useState, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useFamily } from './data'
import { branch, generations, uuid, name } from './model'
import { Field, People, Form } from './ui'
export default function FamilyMap({ picking = false }: { picking?: boolean }) {
  const { f, open, person, panel, edit, save, focus } = useFamily()
  const target = panel?.event
  const [loc, setLoc] = useState<L.LatLng>()
  const [filter, setFilter] = useState('all')
  const ref = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const levels = generations(f)
  const relatives = branch(f, focus, true, true)
  const places = f.places.filter((l) => {
    const ids = l.person_id
      ? [l.person_id]
      : f.event_persons.filter((x) => x.event_id === l.event_id).map((x) => x.person_id)
    return (
      filter === 'all' ||
      ids.some((id) => (filter === 'branch' ? relatives.has(id) : levels.get(id) === Number(filter)))
    )
  })
  useEffect(() => {
    const m = (map.current = L.map(ref.current!).setView([54, 45], 3))
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    if (picking) m.on('click', (e) => setLoc(e.latlng.wrap()))
    return () => {
      m.remove()
      map.current = null
    }
  }, [picking])
  useEffect(() => {
    const m = map.current!
    const group = L.featureGroup().addTo(m)
    if (loc) L.circleMarker(loc).addTo(group)
    if (!picking)
      for (const place of places) {
        const button = document.createElement('button')
        const p = person(place.person_id || '')
        const event = f.events.find((e) => e.id === place.event_id)
        button.textContent = place.title + ' · ' + place.kind + ' · ' + (p ? name(p) : event?.title)
        button.onclick = () => open(p ? { type: 'person', person: p } : { type: 'event', event })
        L.circleMarker([place.lat, place.lng], { radius: 9, color: '#386641', fillOpacity: 0.8 })
          .bindPopup(button)
          .addTo(group)
      }
    if (!picking && places.length) m.fitBounds(group.getBounds(), { padding: [40, 40], maxZoom: 11 })
    return () => {
      group.remove()
    }
  }, [loc, filter, f, picking])
  return (
    <div className="list">
      {picking ? (
        <p>Коснитесь карты, чтобы установить отметку.</p>
      ) : (
        <div className="row">
          <select aria-label="Показать места" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">Все места</option>
            <option value="branch">Ветвь · {name(person(focus))}</option>
            {[...new Set(levels.values())]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  Поколение {n + 1}
                </option>
              ))}
          </select>
          {edit && <button onClick={() => open({ type: 'place' })}>Добавить место</button>}
        </div>
      )}
      <div className="map" ref={ref} />
      {picking && loc && (
        <Form
          submit={async (data) => {
            await save({
              places: [{ ...data, id: uuid(), event_id: target?.id, lat: loc.lat, lng: loc.lng }],
            })
            open()
          }}
        >
          <Field label="Название" k="title" value={target?.place} required />
          <label>
            Место
            <select name="kind">
              {['Рождение', 'Проживание', 'Работа', 'Захоронение', 'Событие', 'Другое'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {target ? <p>{target.title}</p> : <People label="Человек" />}
        </Form>
      )}
    </div>
  )
}
