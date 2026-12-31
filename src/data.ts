import { createClient } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState } from 'react'
import type { Family, Media, Person, Event, Relation, Place } from './model'
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
export const db = url && key ? createClient(url, key) : null!
export const run = async <R extends { data?: unknown; error: { message: string } | null }>(
  request: PromiseLike<R>,
): Promise<NonNullable<R['data']>> => {
  const { data, error } = await request
  if (error) throw Error(error.message)
  return data as NonNullable<R['data']>
}
export type Panel = {
  type:
    'person' | 'edit' | 'link' | 'source' | 'event' | 'media' | 'place' | 'view' | 'settings' | 'backup'
  person?: Person
  relation?: Relation
  event?: Event
  media?: Media
  place?: Place
  photo?: boolean
}
export type Role = 'owner' | 'editor' | 'viewer'
export type State = {
  f: Family
  owner: boolean
  edit: boolean
  role: Role
  open: (p?: Panel) => void
  go: (id: string) => void
  person: (id: string) => Person | undefined
  save: (records: object, restore?: boolean) => Promise<void>
  exec: (fn: () => Promise<void>) => void
  refresh: () => Promise<void>
  focus: string
  panel?: Panel
}
export const ActionContext = createContext<State['exec']>(null!)
export const Context = createContext<State>(null!)
export const useFamily = () => useContext(Context)
export const bucket = (mime: string) => (mime.startsWith('image/') ? 'photos' : 'archive')
export const file = (m: Media) => db.storage.from(bucket(m.mime))
export const path = (m: Media) => m.tree_id + '/' + m.id
export function useFile(m?: Media) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!m) return
    let active = true,
      object = ''
    file(m)
      .download(path(m))
      .then(({ data }) => {
        if (active) {
          object = data ? URL.createObjectURL(data) : ''
          setSrc(object || 'error')
        }
      })
    return () => {
      active = false
      URL.revokeObjectURL(object)
      setSrc('')
    }
  }, [m?.id])
  return src
}
