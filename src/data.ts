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
// Scope reuse to one loaded family snapshot. Never persist private images.
const avatars = new WeakMap<Family, Map<Media, Blob>>()
const avatarBudget = 12 * 1024 * 1024

async function readFile(m: Media, family?: Family) {
  const cached = family && avatars.get(family)?.get(m)
  if (cached) return cached
  const { data } = await file(m).download(path(m))
  if (family && data && data.size <= avatarBudget) {
    const cache = avatars.get(family) ?? new Map<Media, Blob>()
    let size = data.size
    for (const blob of cache.values()) size += blob.size
    for (const [key, blob] of cache) {
      if (size <= avatarBudget) break
      cache.delete(key)
      size -= blob.size
    }
    cache.set(m, data)
    avatars.set(family, cache)
  }
  return data
}

export function useFile(m?: Media, avatarFamily?: Family) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!m) return
    let active = true,
      object = ''
    readFile(m, avatarFamily).then((data) => {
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
  }, [m?.id, m?.tree_id])
  return src
}
