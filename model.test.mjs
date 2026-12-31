import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readGed, writeGed } from '../src/gedcom.ts'
import { branch, siblings, timeline, generations } from '../src/model.ts'
const f = {
  persons: [
    { id: 'a', first_name: 'А', birth: '~1950', birthplace: 'Место' },
    { id: 'b', first_name: 'Б', birth: '1980-09-02' },
    { id: 'c', first_name: 'В', birth: '1985' },
    { id: 'd', first_name: 'Г' },
  ],
  relationships: [
    { id: 'p', a: 'a', b: 'b', kind: 'biological' },
    { id: 'q', a: 'a', b: 'c', kind: 'biological' },
    { id: 'r', a: 'd', b: 'b', kind: 'adoptive' },
    { id: 's', a: 'a', b: 'd', kind: 'marriage', started: '1979', ended: '1981' },
    { id: 't', a: 'a', b: 'd', kind: 'marriage', started: '1990' },
  ],
  sources: [{ id: 'source', title: 'Документ', person_id: 'a' }],
  events: [],
  event_persons: [],
}
test('Общие родители, поколения и хронология', () => {
  assert.deepEqual(siblings(f, 'b'), ['c'])
  assert.deepEqual([...branch(f, 'a', false, true)], ['a', 'b', 'c'])
  assert.deepEqual([...branch(f, 'b', true, false)], ['b', 'a', 'd'])
  assert.equal(generations(f).get('b'), 1)
  assert.deepEqual(
    timeline(f).map((e) => e.dated),
    ['~1950', '1979', '1980-09-02', '1981', '1985', '1990'],
  )
})
test('GEDCOM 5.5.1, частичные даты, источники и повторные браки', () => {
  const { records, warnings } = readGed(writeGed(f))
  assert.deepEqual(warnings, [])
  assert.deepEqual(
    records.persons.map((p) => p.birth),
    f.persons.map((p) => p.birth),
  )
  assert.equal(records.persons[0].birthplace, 'Место')
  assert.deepEqual(
    records.relationships.map((r) => r.kind),
    f.relationships.map((r) => r.kind),
  )
  assert.equal(records.sources[0].title, 'Документ')
})
test('GEDCOM 7, неоднозначный тип родительства и неизвестные записи', () => {
  const { records, warnings } = readGed(
    '0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @A@ INDI\n1 NAME А\n1 BIRT\n2 DATE ABT 1900\n1 NOTE Пример\n0 @B@ INDI\n1 NAME Б\n0 @C@ FAM\n1 HUSB @A@\n1 CHIL @B@\n0 TRLR',
  )
  assert.equal(records.persons[0].birth, '~1900')
  assert.equal(records.relationships.length, 0)
  assert.equal(warnings.length, 2)
})
