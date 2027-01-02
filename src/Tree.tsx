import { useEffect, useState, useRef } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ChevronDown, ChevronUp, Focus, Plus, Minus, Maximize } from 'lucide-react'
import { useFamily } from './data'
import {
  branch,
  generations,
  parent,
  name,
  kinds,
  date,
  download,
  type Person,
  type Family,
} from './model'
import { Card } from './ui'
const width = 304,
  height = 86
type Data = { person: Person; hidden: boolean; toggle: () => void }
type PersonNode = Node<Data>
function NodeCard({ data }: { data: Data }) {
  return (
    <>
      <Handle type="target" position={Position.Top} />{' '}
      <Handle type="target" id="left" position={Position.Left} />
      <Handle type="target" id="right" position={Position.Right} />
      <Card p={data.person} />
      <button
        className="fold nodrag"
        aria-label={data.hidden ? 'Развернуть ветвь' : 'Свернуть ветвь'}
        onClick={(e) => {
          e.stopPropagation()
          data.toggle()
        }}
      >
        {data.hidden ? <Plus /> : <Minus />}
      </button>
      <Handle type="source" position={Position.Bottom} />
      <Handle type="source" id="left" position={Position.Left} />
      <Handle type="source" id="right" position={Position.Right} />
    </>
  )
}
const nodeTypes = { person: NodeCard }
export async function layout(f: Family, ids: Set<string>) {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const people = f.persons.filter((p) => ids.has(p.id))
  const links = f.relationships.filter((r) => ids.has(r.a) && ids.has(r.b))
  const levels = generations(f)
  const graph = await new ELK().layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.spacing.nodeNode': '58',
      'elk.layered.spacing.nodeNodeBetweenLayers': '96',
      'elk.partitioning.activate': 'true',
    },
    children: people.map((p) => ({
      id: p.id,
      width,
      height,
      layoutOptions: { 'elk.partitioning.partition': String(levels.get(p.id)) },
    })),
    edges: links.filter(parent).map((r) => ({ id: r.id, sources: [r.a], targets: [r.b] })),
  })
  const coords = new Map(graph.children!.map((n) => [n.id, { x: n.x!, y: n.y! }]))
  const edges: Edge[] = links.map((r) => {
    const left = coords.get(r.a)!.x < coords.get(r.b)!.x
    const pair = !parent(r)
    return {
      id: r.id,
      source: r.a,
      target: r.b,
      sourceHandle: pair ? (left ? 'right' : 'left') : undefined,
      targetHandle: pair ? (left ? 'left' : 'right') : undefined,
      type: pair ? 'straight' : 'smoothstep',
      label:
        r.kind === 'biological'
          ? ''
          : kinds[r.kind] +
            (r.started ? ' ' + date(r.started) : '') +
            (r.former || r.ended ? ' · завершено' : ''),
      style: {
        stroke: parent(r) ? '#829a89' : '#ac7555',
        strokeWidth: 2,
        strokeDasharray: r.kind === 'adoptive' || r.former || r.ended ? '6 4' : undefined,
      },
    }
  })
  return { people, coords, edges }
}
function Graph() {
  const { f, focus, open, go, edit } = useFamily()
  const [mode, setMode] = useState('all')
  const [hidden, setHidden] = useState(new Set<string>())
  const [nodes, setNodes] = useState<PersonNode[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  const [error, setError] = useState(false)
  const flow = useReactFlow()
  const last = useRef('')
  useEffect(() => {
    setHidden((prev) => (prev.size ? new Set<string>() : prev))
  }, [focus])
  useEffect(() => {
    let active = true
    const ids =
      mode === 'all'
        ? new Set(f.persons.map((p) => p.id))
        : branch(f, focus, mode === 'up', mode === 'down', hidden)
    if (mode === 'all')
      for (const id of hidden) {
        const descendants = branch(f, id, false, true)
        descendants.delete(id)
        for (const child of descendants) if (child !== focus) ids.delete(child)
      }
    layout(f, ids)
      .then(({ people, coords, edges }) => {
        if (!active) return
        setError(false)
        setNodes(
          people.map((p) => ({
            id: p.id,
            type: 'person',
            style: { width, height },
            position: coords.get(p.id)!,
            selected: p.id === focus,
            data: {
              person: p,
              hidden: hidden.has(p.id),
              toggle: () =>
                setHidden((prev) => {
                  const next = new Set(prev)
                  if (next.has(p.id)) next.delete(p.id)
                  else next.add(p.id)
                  return next
                }),
            },
          })),
        )
        setEdges(edges)
      })
      .catch(() => setError(true))
    return () => {
      active = false
    }
  }, [f, mode, focus, hidden])
  const center = () => {
    const n = nodes.find((n) => n.id === focus)
    if (n)
      flow.setCenter(n.position.x + width / 2, n.position.y + height / 2, { zoom: 1, duration: 250 })
  }
  useEffect(() => {
    if (!nodes.length) return
    const timer = requestAnimationFrame(() => {
      if (last.current && last.current !== focus) center()
      else flow.fitView({ padding: 0.18, maxZoom: 1 })
      last.current = focus
    })
    return () => cancelAnimationFrame(timer)
  }, [nodes])
  const move = (up: boolean) => {
    const links = f.relationships.filter((r) => parent(r) && (up ? r.b : r.a) === focus)
    if (links.length) go(up ? links[0].a : links[0].b)
  }
  return (
    <div className="graph">
      <div className="row toolbar">
        <select aria-label="Вид древа" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="all">Все ветви</option>
          <option value="up">Предки</option>
          <option value="down">Потомки</option>
        </select>
        <button
          title="К родителям"
          disabled={!f.relationships.some((r) => parent(r) && r.b === focus)}
          onClick={() => move(true)}
        >
          <ChevronUp />
        </button>
        <button
          title="К детям"
          disabled={!f.relationships.some((r) => parent(r) && r.a === focus)}
          onClick={() => move(false)}
        >
          <ChevronDown />
        </button>
        <button title="Центрировать" onClick={center}>
          <Focus />
        </button>
        <button title="Показать всё" onClick={() => flow.fitView({ padding: 0.15 })}>
          <Maximize />
        </button>
        {edit && (
          <button className="primary" onClick={() => open({ type: 'edit' })}>
            <Plus /> Добавить
          </button>
        )}
      </div>
      {error ? (
        <p>Не удалось построить древо</p>
      ) : (
        <ReactFlow
          nodeTypes={nodeTypes}
          nodes={nodes}
          edges={edges}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          minZoom={0.01}
          maxZoom={3}
          onNodeClick={(_, node) =>
            open({ type: 'person', person: f.persons.find((p) => p.id === node.id) })
          }
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={23} size={1.3} />
          <Controls showInteractive={false} showFitView={false} />
        </ReactFlow>
      )}
    </div>
  )
}
export default function Tree() {
  return (
    <ReactFlowProvider>
      <Graph />
    </ReactFlowProvider>
  )
}
export async function exportTree(f: Family, pdf: boolean) {
  const { people, coords, edges } = await layout(f, new Set(f.persons.map((p) => p.id)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(...[...coords.values()].map((n) => n.x)) + width + 32
  canvas.height = Math.max(...[...coords.values()].map((n) => n.y)) + height + 32
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f5f7f5'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineWidth = 2
  for (const e of edges) {
    const a = coords.get(e.source)!,
      b = coords.get(e.target)!
    ctx.strokeStyle = String(e.style!.stroke)
    ctx.setLineDash(e.style!.strokeDasharray ? [6, 4] : [])
    ctx.beginPath()
    ctx.moveTo(a.x + width / 2, a.y + height / 2)
    ctx.lineTo(b.x + width / 2, b.y + height / 2)
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (const p of people) {
    const { x, y } = coords.get(p.id)!
    ctx.fillStyle = 'white'
    ctx.strokeStyle = '#386641'
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#243629'
    ctx.font = 'bold 16px Arial'
    ctx.fillText(name(p), x + 12, y + 34, width - 24)
    ctx.font = '14px Arial'
    ctx.fillText([date(p.birth), date(p.death)].filter(Boolean).join(' — '), x + 12, y + 60)
  }
  if (pdf) {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({
      orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
      unit: 'px',
      format: [canvas.width, canvas.height],
    })
    doc.addImage(canvas, 'PNG', 0, 0, canvas.width, canvas.height)
    doc.save('Мой род.pdf')
  } else {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
    if (!blob) throw Error('Слишком большое изображение')
    download(blob, 'Мой род.png', 'image/png')
  }
}
