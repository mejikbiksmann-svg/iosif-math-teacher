import type {Mark} from '../realtime/marks'
import {TeacherLayer} from '../realtime/TeacherLayer'
import type { Sheet } from "./sheet"
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Hand, Brush, Circle, Eraser, ImagePlus, Minus, MousePointer2, MoveRight, RotateCcw, RotateCw, Ruler, Square, Trash2, Type } from 'lucide-react'

type Point = { x: number; y: number }
type Stroke = { id: number; points: Point[]; color: string; width: number }
type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'sticky' | 'image'
type Shape = {
  id: number
  kind: ShapeKind
  x: number
  y: number
  w: number
  h: number
  rotation: number
  color: string
  width: number
  text?: string
  src?: string
  aspectRatio?: number
  fill?: string
}
type Tool = 'hand' | 'select' | 'pen' | 'eraser' | Exclude<ShapeKind, 'image'>
export type BoardState = { strokes: Stroke[]; shapes: Shape[] }
type RulerState = { visible: boolean; x: number; y: number; length: number; angle: number }
type RulerInteraction =
  | { mode: 'move'; pointerId: number; start: Point; originX: number; originY: number }
  | { mode: 'rotate'; pointerId: number; center: Point; startAngle: number; originAngle: number }
  | null
type ProtractorState = { visible: boolean; x: number; y: number; radius: number; angle: number }
type ProtractorInteraction =
  | { mode: 'move'; pointerId: number; start: Point; originX: number; originY: number }
  | { mode: 'rotate'; pointerId: number; center: Point; startAngle: number; originAngle: number }
  | null
type CompassState = { visible: boolean; x: number; y: number; radius: number }
type CompassInteraction =
  | { mode: 'move'; pointerId: number; start: Point; originX: number; originY: number }
  | { mode: 'radius'; pointerId: number; center: Point }
  | null
type Interaction =
  | { mode: 'draw-shape'; id: number; start: Point }
  | { mode: 'move'; id: number; start: Point; originX: number; originY: number }
  | { mode: 'resize'; id: number; start: Point; originW: number; originH: number; aspectRatio?: number }
  | { mode: 'rotate'; id: number; center: Point; startAngle: number; originRotation: number }
  | null

const palette = ['#202124', '#4f6df5', '#ef5b5b', '#22a06b', '#8b5cf6', '#f5a524']
const widths = [2, 4, 8, 12]
const stickyColors = ['#fff3a8', '#ffd9e2', '#d9f4ff', '#dcf5d6', '#e8ddff', '#ffe0bd']

function pathFor(points: Point[]) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} l 0.01 0`
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
}

function pointSegmentDistanceSq(point: Point, a: Point, b: Point) {
  const abX = b.x - a.x
  const abY = b.y - a.y
  const lengthSq = abX * abX + abY * abY
  if (lengthSq === 0) {
    const dx = point.x - a.x
    const dy = point.y - a.y
    return dx * dx + dy * dy
  }
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * abX + (point.y - a.y) * abY) / lengthSq))
  const x = a.x + t * abX
  const y = a.y + t * abY
  const dx = point.x - x
  const dy = point.y - y
  return dx * dx + dy * dy
}

const StrokePath = memo(function StrokePath({ stroke }: { stroke: Stroke }) {
  return <path d={pathFor(stroke.points)} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" />
})

export function Whiteboard({paper,sheet,underlay,marks}: {marks?:Mark[];underlay?:{url:string;ratio:number};paper?:string[];sheet:Sheet}) {
  const {current:initial,previous}=sheet.initial
  const [saveError,setSaveError]=useState(!sheet.write)
  const pending=useRef(false)
  const before=useRef(previous)
  const saver=useRef(0)
  const saveDraft=useRef<()=>void>(()=>{})
  const svgRef = useRef<SVGSVGElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const drawingRef = useRef(false)
  const activeStrokeIdRef = useRef<number | null>(null)
  const pendingPointsRef = useRef<Point[]>([])
  const pendingErasePointsRef = useRef<Point[]>([])
  const animationFrameRef = useRef<number | null>(null)
  const lastPointRef = useRef<Point | null>(null)
  const strokesRef = useRef<Stroke[]>(initial.strokes)
  const shapesRef = useRef<Shape[]>(initial.shapes)
  const interactionRef = useRef<Interaction>(null)
  const rulerInteractionRef = useRef<RulerInteraction>(null)
  const rulerDrawRef = useRef<{ id: number; start: Point; edgeOffset: number } | null>(null)
  const protractorInteractionRef = useRef<ProtractorInteraction>(null)
  const protractorDrawRef = useRef<{ id: number } | null>(null)
  const compassInteractionRef = useRef<CompassInteraction>(null)
  const movingInk = useRef<{stroke:Stroke,start:Point}|null>(null)
  function cameraCenter(){
    const view=svgRef.current!.viewBox.baseVal
    return {x:view.x+view.width/2,y:view.y+view.height/2}
  }

  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState('#202124')
  const [width, setWidth] = useState(4)
  const [stickyFill, setStickyFill] = useState('#fff3a8')
  const [strokes, setStrokes] = useState<Stroke[]>(initial.strokes)
  const [shapes, setShapes] = useState<Shape[]>(initial.shapes)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [editingStickyId, setEditingStickyId] = useState<number | null>(null)
  const [undoStack, setUndoStack] = useState<BoardState[]>(previous?[previous]:[])
  const [redoStack, setRedoStack] = useState<BoardState[]>([])
  const [ruler, setRuler] = useState<RulerState>({ visible: false, x: 650, y: 330, length: 520, angle: 0 })
  const [rulerDrawEnabled, setRulerDrawEnabled] = useState(false)
  const [protractor, setProtractor] = useState<ProtractorState>({ visible: false, x: 650, y: 410, radius: 210, angle: 0 })
  const [protractorDrawEnabled, setProtractorDrawEnabled] = useState(false)
  const [compass, setCompass] = useState<CompassState>({ visible: false, x: 650, y: 340, radius: 140 })
  const [compassDrawEnabled, setCompassDrawEnabled] = useState(false)
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  const canUndo = undoStack.length > 0
  const canRedo = redoStack.length > 0

  function setStrokeState(next: Stroke[] | ((current: Stroke[]) => Stroke[])) {
    pending.current=true
    strokesRef.current=typeof next==='function'?next(strokesRef.current):next
    setStrokes(strokesRef.current)
  }

  function setShapeState(next: Shape[] | ((current: Shape[]) => Shape[])) {
    pending.current=true
    shapesRef.current=typeof next==='function'?next(shapesRef.current):next
    setShapes(shapesRef.current)
  }

  function currentBoard(): BoardState { return { strokes: strokesRef.current, shapes: shapesRef.current } }
  function snapshot() { const prior=currentBoard(); before.current=prior; setUndoStack(stack => [...stack.slice(-79), prior]); setRedoStack([]) }

  useLayoutEffect(()=>{
    function flush(){
      if(!pending.current||!sheet.write)return
      pending.current=false
      const sequence=++saver.current
      sheet.write({current:{strokes:strokesRef.current,shapes:shapesRef.current}, previous:before.current})
        .then(()=>{if(saver.current===sequence)setSaveError(false)})
        .catch(()=>{if(saver.current===sequence){setSaveError(true);pending.current=true}})
    }
    saveDraft.current=flush
    const hide=()=>{if(document.hidden)flush()}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',flush)
    return ()=>{
      flush()
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',flush)
    }
  },[sheet])
  useEffect(()=>{
    if(!pending.current||drawingRef.current||interactionRef.current||movingInk.current)return
    if(editingStickyId===null){saveDraft.current();return}
    const id=window.setTimeout(()=>saveDraft.current(),250)
    return ()=>window.clearTimeout(id)
  },[strokes,shapes,editingStickyId])

  function pointFromClient(clientX: number, clientY: number): Point {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const matrix = svg.getScreenCTM()
    if (matrix) {
      const point = svg.createSVGPoint()
      point.x = clientX
      point.y = clientY
      const transformed = point.matrixTransform(matrix.inverse())
      return { x: transformed.x, y: transformed.y }
    }
    const rect = svg.getBoundingClientRect()
    return { x: ((clientX - rect.left) / rect.width) * 1200, y: ((clientY - rect.top) / rect.height) * 650 }
  }

  function pointFromEvent(event: React.PointerEvent<SVGSVGElement>): Point { return pointFromClient(event.clientX, event.clientY) }

  function rulerProjection(point: Point, edgeOffset: number) {
    const angle = ruler.angle * Math.PI / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const dx = point.x - ruler.x
    const dy = point.y - ruler.y
    const along = Math.max(-ruler.length / 2, Math.min(ruler.length / 2, dx * cos + dy * sin))
    return {
      x: ruler.x + along * cos - edgeOffset * sin,
      y: ruler.y + along * sin + edgeOffset * cos,
    }
  }

  function snapToRuler(point: Point) {
    if (!ruler.visible) return null
    const angle = ruler.angle * Math.PI / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const dx = point.x - ruler.x
    const dy = point.y - ruler.y
    const along = dx * cos + dy * sin
    const across = -dx * sin + dy * cos
    if (Math.abs(along) > ruler.length / 2 + 18) return null
    const edgeOffset = across >= 0 ? 22 : -22
    if (Math.abs(across - edgeOffset) > 30) return null
    return { point: rulerProjection(point, edgeOffset), edgeOffset }
  }

  function protractorRay(point: Point) {
    if (!protractor.visible) return null
    const angle = protractor.angle * Math.PI / 180
    const cos = Math.cos(-angle)
    const sin = Math.sin(-angle)
    const dx = point.x - protractor.x
    const dy = point.y - protractor.y
    const localX = dx * cos - dy * sin
    const localY = dx * sin + dy * cos
    const distance = Math.hypot(localX, localY)
    if (distance > protractor.radius + 55 || localY > 35) return null
    const raw = Math.atan2(-localY, localX) * 180 / Math.PI
    const degree = Math.max(0, Math.min(180, Math.round(raw / 5) * 5))
    const theta = degree * Math.PI / 180
    const localEndX = Math.cos(theta) * protractor.radius
    const localEndY = -Math.sin(theta) * protractor.radius
    const worldCos = Math.cos(angle)
    const worldSin = Math.sin(angle)
    return {
      start: { x: protractor.x, y: protractor.y },
      end: {
        x: protractor.x + localEndX * worldCos - localEndY * worldSin,
        y: protractor.y + localEndX * worldSin + localEndY * worldCos,
      },
      degree,
    }
  }

  function snapShapePosition(shape: Shape, nextX: number, nextY: number) {
    const threshold = 8
    const others = shapesRef.current.filter(item => item.id !== shape.id)
    const xTargets = [600, ...others.flatMap(item => [item.x, item.x + item.w / 2, item.x + item.w])]
    const yTargets = [325, ...others.flatMap(item => [item.y, item.y + item.h / 2, item.y + item.h])]
    const xAnchors = [nextX, nextX + shape.w / 2, nextX + shape.w]
    const yAnchors = [nextY, nextY + shape.h / 2, nextY + shape.h]

    let bestX: { diff: number; target: number; anchor: number } | null = null
    for (const target of xTargets) {
      for (const anchor of xAnchors) {
        const diff = Math.abs(target - anchor)
        if (diff <= threshold && (!bestX || diff < bestX.diff)) bestX = { diff, target, anchor }
      }
    }

    let bestY: { diff: number; target: number; anchor: number } | null = null
    for (const target of yTargets) {
      for (const anchor of yAnchors) {
        const diff = Math.abs(target - anchor)
        if (diff <= threshold && (!bestY || diff < bestY.diff)) bestY = { diff, target, anchor }
      }
    }

    const x = bestX ? nextX + bestX.target - bestX.anchor : nextX
    const y = bestY ? nextY + bestY.target - bestY.anchor : nextY
    setSnapGuides({ x: bestX?.target ?? null, y: bestY?.target ?? null })
    return { x, y }
  }

  function strokeTouchesEraser(stroke: Stroke, point: Point, radiusSq: number) {
    if (stroke.points.length === 1) {
      const dx = stroke.points[0].x - point.x
      const dy = stroke.points[0].y - point.y
      return dx * dx + dy * dy <= radiusSq
    }
    for (let i = 1; i < stroke.points.length; i += 1) {
      if (pointSegmentDistanceSq(point, stroke.points[i - 1], stroke.points[i]) <= radiusSq) return true
    }
    return false
  }

  function shapeTouchesEraser(shape: Shape, point: Point, radius: number, radiusSq: number) {
    const cx = shape.x + shape.w / 2
    const cy = shape.y + shape.h / 2
    const angle = -shape.rotation * Math.PI / 180
    const dx = point.x - cx
    const dy = point.y - cy
    const localPoint = {
      x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
    }

    if (shape.kind === 'line' || shape.kind === 'arrow') {
      return pointSegmentDistanceSq(localPoint, { x: shape.x, y: shape.y }, { x: shape.x + shape.w, y: shape.y + shape.h }) <= radiusSq
    }
    if (shape.kind === 'ellipse') {
      const rx = Math.max(1, shape.w / 2 + radius)
      const ry = Math.max(1, shape.h / 2 + radius)
      const ex = (localPoint.x - cx) / rx
      const ey = (localPoint.y - cy) / ry
      return ex * ex + ey * ey <= 1
    }
    return localPoint.x >= shape.x - radius && localPoint.x <= shape.x + shape.w + radius
      && localPoint.y >= shape.y - radius && localPoint.y <= shape.y + shape.h + radius
  }

  function eraseAtPoints(points: Point[]) {
    if (!points.length) return
    const radius = Math.max(28, width * 3)
    const radiusSq = radius * radius

    const currentStrokes = strokesRef.current
    const nextStrokes = currentStrokes.filter(stroke => !points.some(point => strokeTouchesEraser(stroke, point, radiusSq)))
    if (nextStrokes.length !== currentStrokes.length) setStrokeState(nextStrokes)

    const currentShapes = shapesRef.current
    const nextShapes = currentShapes.filter(shape => !points.some(point => shapeTouchesEraser(shape, point, radius, radiusSq)))
    if (nextShapes.length !== currentShapes.length) {
      setShapeState(nextShapes)
      setSelectedId(current => current != null && nextShapes.some(shape => shape.id === current) ? current : null)
      setEditingStickyId(current => current != null && nextShapes.some(shape => shape.id === current) ? current : null)
    }
  }

  function queueErasePoint(point: Point) {
    const previous = lastPointRef.current
    if (!previous) {
      pendingErasePointsRef.current.push(point)
      lastPointRef.current = point
      return
    }
    const dx = point.x - previous.x
    const dy = point.y - previous.y
    const distance = Math.hypot(dx, dy)
    const step = 10
    const count = Math.max(1, Math.ceil(distance / step))
    for (let i = 1; i <= count; i += 1) {
      const t = i / count
      pendingErasePointsRef.current.push({ x: previous.x + dx * t, y: previous.y + dy * t })
    }
    lastPointRef.current = point
  }

  function flushScheduledWork() {
    animationFrameRef.current = null
    if (tool === 'eraser') {
      const points = pendingErasePointsRef.current
      pendingErasePointsRef.current = []
      eraseAtPoints(points)
      return
    }
    const activeId = activeStrokeIdRef.current
    const queued = pendingPointsRef.current
    if (activeId == null || queued.length === 0) return
    pendingPointsRef.current = []
    setStrokeState(current => current.map(stroke => stroke.id === activeId ? { ...stroke, points: [...stroke.points, ...queued] } : stroke))
  }

  function scheduleFlush() {
    if (animationFrameRef.current != null) return
    animationFrameRef.current = requestAnimationFrame(flushScheduledWork)
  }

  function makeShape(kind: Exclude<ShapeKind, 'image'>, point: Point): Shape {
    return { id: Date.now() + Math.random(), kind, x: point.x, y: point.y, w: 1, h: 1, rotation: 0, color, width, text: kind === 'text' ? 'Текст' : undefined }
  }

  function addImage(src: string, preferredPoint?: Point) {
    const image = new Image()
    image.onload = () => {
      snapshot()
      const maxW = 420
      const maxH = 300
      const ratio = image.naturalWidth / Math.max(1, image.naturalHeight)
      let w = Math.min(maxW, image.naturalWidth || maxW)
      let h = w / ratio
      if (h > maxH) { h = maxH; w = h * ratio }
      const center = preferredPoint ?? cameraCenter()
      const shape: Shape = {
        id: Date.now() + Math.random(), kind: 'image', src, aspectRatio: ratio,
        x: center.x - w / 2, y: center.y - h / 2,
        w, h, rotation: 0, color: '#4f6df5', width: 2,
      }
      setShapeState(current => [...current, shape])
      setSelectedId(shape.id)
      setTool('select')
    }
    image.src = src
  }

  function loadImageFile(file: File, preferredPoint?: Point) {
    if (!file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' && addImage(reader.result, preferredPoint)
    reader.readAsDataURL(file)
  }

  function handleImageInput(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) loadImageFile(file)
    event.target.value = ''
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const file = Array.from(event.dataTransfer.files).find(item => item.type.startsWith('image/'))
    if (!file) return
    loadImageFile(file, pointFromClient(event.clientX, event.clientY))
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'))
    if (file) { event.preventDefault(); loadImageFile(file) }
  }

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (compass.visible && !compassDrawEnabled && tool === 'pen') {
      event.preventDefault()
      return
    }
    if (protractor.visible && !protractorDrawEnabled && tool === 'pen') {
      event.preventDefault()
      return
    }
    if (ruler.visible && !rulerDrawEnabled && tool === 'pen') {
      event.preventDefault()
      return
    }
    event.preventDefault()
    if(tool==='hand')return
    if(tool!=='select'){setEditingStickyId(null);setSelectedId(null)}
    const point = pointFromEvent(event)
    if (compass.visible && compassDrawEnabled && tool === 'pen') {
      event.preventDefault()
      snapshot()
      const shape: Shape = {
        id: Date.now() + Math.random(),
        kind: 'ellipse',
        x: compass.x - compass.radius,
        y: compass.y - compass.radius,
        w: compass.radius * 2,
        h: compass.radius * 2,
        rotation: 0,
        color,
        width,
      }
      setShapeState(current => [...current, shape])
      setSelectedId(shape.id)
      setCompassDrawEnabled(false)
      return
    }
    const protractorSnap = tool === 'pen' ? protractorRay(point) : null
    if (protractor.visible && protractorDrawEnabled && tool === 'pen' && !protractorSnap) {
      event.preventDefault()
      return
    }
    if (protractorSnap) {
      drawingRef.current = true
      snapshot()
      const id = Date.now() + Math.random()
      activeStrokeIdRef.current = id
      protractorDrawRef.current = { id }
      setStrokeState([...strokesRef.current, { id, points: [protractorSnap.start, protractorSnap.end], color, width }])
      return
    }
    const rulerSnap = tool === 'pen' ? snapToRuler(point) : null
    if (ruler.visible && rulerDrawEnabled && tool === 'pen' && !rulerSnap) {
      event.preventDefault()
      return
    }
    if (rulerSnap) {
      drawingRef.current = true
      snapshot()
      const id = Date.now() + Math.random()
      activeStrokeIdRef.current = id
      rulerDrawRef.current = { id, start: rulerSnap.point, edgeOffset: rulerSnap.edgeOffset }
      setStrokeState([...strokesRef.current, { id, points: [rulerSnap.point, rulerSnap.point], color, width }])
      return
    }
    if (tool === 'select') {
      setEditingStickyId(null)
      const ink=[...strokesRef.current].reverse().find(stroke=>strokeTouchesEraser(stroke,point,(stroke.width/2+8)**2))
      setSelectedId(ink?.id??null)
      if(ink){snapshot();movingInk.current={stroke:ink,start:point}}
      return
    }
    if (tool === 'text') {
      const value = window.prompt('Введите текст')
      if (!value) return
      snapshot()
      const shape = makeShape('text', point)
      shape.text = value; shape.w = Math.max(120, value.length * 18); shape.h = 42
      setShapeState(current => [...current, shape]); setSelectedId(shape.id); setTool('select'); return
    }
    if (tool === 'sticky') {
      snapshot()
      const shape = makeShape('sticky', point)
      shape.text = ''
      shape.w = 180
      shape.h = 120
      shape.color = '#3f3a2b'
      shape.fill = stickyFill
      setShapeState(current => [...current, shape]); setSelectedId(shape.id); setEditingStickyId(shape.id); setTool('select'); return
    }
    if (tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'ellipse') {
      snapshot()
      const shape = makeShape(tool, point)
      setShapeState(current => [...current, shape])
      interactionRef.current = { mode: 'draw-shape', id: shape.id, start: point }
      setSelectedId(shape.id)
      return
    }
    drawingRef.current = true
    snapshot()
    lastPointRef.current = point
    if (tool === 'eraser') { pendingErasePointsRef.current = [point]; scheduleFlush(); return }
    const id = Date.now() + Math.random()
    activeStrokeIdRef.current = id
    setStrokeState([...strokesRef.current, { id, points: [point], color, width }])
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const point = pointFromEvent(event)

    const compassInteraction = compassInteractionRef.current
    if (compassInteraction && compassInteraction.pointerId === event.pointerId) {
      event.preventDefault()
      if (compassInteraction.mode === 'move') {
        setCompass(current => ({
          ...current,
          x: compassInteraction.originX + point.x - compassInteraction.start.x,
          y: compassInteraction.originY + point.y - compassInteraction.start.y,
        }))
      } else {
        const radius = Math.max(45, Math.min(280, Math.hypot(point.x - compassInteraction.center.x, point.y - compassInteraction.center.y)))
        setCompass(current => ({ ...current, radius }))
      }
      return
    }

    const protractorInteraction = protractorInteractionRef.current
    if (protractorInteraction && protractorInteraction.pointerId === event.pointerId) {
      event.preventDefault()
      if (protractorInteraction.mode === 'move') {
        setProtractor(current => ({
          ...current,
          x: protractorInteraction.originX + point.x - protractorInteraction.start.x,
          y: protractorInteraction.originY + point.y - protractorInteraction.start.y,
        }))
      } else {
        const angle = Math.atan2(point.y - protractorInteraction.center.y, point.x - protractorInteraction.center.x) * 180 / Math.PI
        setProtractor(current => ({ ...current, angle: protractorInteraction.originAngle + angle - protractorInteraction.startAngle }))
      }
      return
    }

    const protractorDraw = protractorDrawRef.current
    if (drawingRef.current && protractorDraw && tool === 'pen') {
      event.preventDefault()
      const snap = protractorRay(point)
      if (snap) {
        setStrokeState(current => current.map(stroke => stroke.id === protractorDraw.id ? { ...stroke, points: [snap.start, snap.end] } : stroke))
      }
      return
    }

    const rulerInteraction = rulerInteractionRef.current
    if (rulerInteraction && rulerInteraction.pointerId === event.pointerId) {
      event.preventDefault()
      if (rulerInteraction.mode === 'move') {
        setRuler(current => ({
          ...current,
          x: rulerInteraction.originX + point.x - rulerInteraction.start.x,
          y: rulerInteraction.originY + point.y - rulerInteraction.start.y,
        }))
      } else {
        const angle = Math.atan2(point.y - rulerInteraction.center.y, point.x - rulerInteraction.center.x) * 180 / Math.PI
        setRuler(current => ({ ...current, angle: rulerInteraction.originAngle + angle - rulerInteraction.startAngle }))
      }
      return
    }

    const rulerDraw = rulerDrawRef.current
    if (drawingRef.current && rulerDraw && tool === 'pen') {
      event.preventDefault()
      const projected = rulerProjection(point, rulerDraw.edgeOffset)
      setStrokeState(current => current.map(stroke => stroke.id === rulerDraw.id ? { ...stroke, points: [rulerDraw.start, projected] } : stroke))
      return
    }

    const ink=movingInk.current
    if(ink){
      const points=ink.stroke.points.map(p=>({x:p.x+point.x-ink.start.x,y:p.y+point.y-ink.start.y}))
      setStrokeState(current=>current.map(s=>s.id===ink.stroke.id?{...s,points}:s))
      return
    }
    const interaction = interactionRef.current
    if (interaction) {
      event.preventDefault()
      if (interaction.mode === 'draw-shape') {
        setShapeState(current => current.map(shape => shape.id !== interaction.id ? shape : (shape.kind==='line'||shape.kind==='arrow') ? {...shape,x:(interaction.start.x+point.x-Math.hypot(point.x-interaction.start.x,point.y-interaction.start.y))/2,y:(interaction.start.y+point.y)/2,w:Math.hypot(point.x-interaction.start.x,point.y-interaction.start.y),h:0,rotation:Math.atan2(point.y-interaction.start.y,point.x-interaction.start.x)*180/Math.PI} : { ...shape, x: Math.min(interaction.start.x, point.x), y: Math.min(interaction.start.y, point.y), w: Math.max(1, Math.abs(point.x - interaction.start.x)), h: Math.max(1, Math.abs(point.y - interaction.start.y)) }))
      } else if (interaction.mode === 'move') {
        const dx = point.x - interaction.start.x; const dy = point.y - interaction.start.y
        const movingShape = shapesRef.current.find(shape => shape.id === interaction.id)
        if (movingShape) {
          const snapped = snapShapePosition(movingShape, interaction.originX + dx, interaction.originY + dy)
          setShapeState(current => current.map(shape => shape.id === interaction.id ? { ...shape, x: snapped.x, y: snapped.y } : shape))
        }
      } else if (interaction.mode === 'resize') {
        const dx = point.x - interaction.start.x
        let nextW = Math.max(24, interaction.originW + dx)
        let nextH = interaction.aspectRatio ? nextW / interaction.aspectRatio : Math.max(24, interaction.originH + (point.y - interaction.start.y))
        if (interaction.aspectRatio && nextH < 24) { nextH = 24; nextW = nextH * interaction.aspectRatio }
        setShapeState(current => current.map(shape => shape.id === interaction.id ? { ...shape, w: nextW, h: nextH } : shape))
      } else if (interaction.mode === 'rotate') {
        const angle = Math.atan2(point.y - interaction.center.y, point.x - interaction.center.x) * 180 / Math.PI
        setShapeState(current => current.map(shape => shape.id === interaction.id ? { ...shape, rotation: interaction.originRotation + angle - interaction.startAngle } : shape))
      }
      return
    }
    if (!drawingRef.current) return
    event.preventDefault()
    const nativeEvent = event.nativeEvent
    const batch=nativeEvent.getCoalescedEvents?.(); const coalesced=batch?.length?batch:[nativeEvent]
    if (tool === 'eraser') {
      for (const item of coalesced) queueErasePoint(pointFromClient(item.clientX, item.clientY))
      scheduleFlush(); return
    }
    for (const item of coalesced) {
      const nextPoint = pointFromClient(item.clientX, item.clientY)
      const last = lastPointRef.current
      if (last) { const dx = nextPoint.x - last.x; const dy = nextPoint.y - last.y; if (dx * dx + dy * dy < 2.25) continue }
      lastPointRef.current = nextPoint
      pendingPointsRef.current.push(nextPoint)
    }
    scheduleFlush()
  }

  function endDrawing(event: React.PointerEvent<SVGSVGElement>) {
    movingInk.current=null
    if (animationFrameRef.current != null) { cancelAnimationFrame(animationFrameRef.current); animationFrameRef.current = null; flushScheduledWork() }
    saveDraft.current()
    drawingRef.current = false; activeStrokeIdRef.current = null; pendingPointsRef.current = []; pendingErasePointsRef.current = []; lastPointRef.current = null; interactionRef.current = null; rulerInteractionRef.current = null; rulerDrawRef.current = null; protractorInteractionRef.current = null; protractorDrawRef.current = null; compassInteractionRef.current = null; setSnapGuides({ x: null, y: null })
    try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* capture may already be released */ }
  }

  function beginRulerMove(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    const start = pointFromClient(event.clientX, event.clientY)
    rulerInteractionRef.current = { mode: 'move', pointerId: event.pointerId, start, originX: ruler.x, originY: ruler.y }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginRulerRotate(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    const point = pointFromClient(event.clientX, event.clientY)
    const center = { x: ruler.x, y: ruler.y }
    rulerInteractionRef.current = {
      mode: 'rotate',
      pointerId: event.pointerId,
      center,
      startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI,
      originAngle: ruler.angle,
    }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginProtractorMove(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    const start = pointFromClient(event.clientX, event.clientY)
    protractorInteractionRef.current = { mode: 'move', pointerId: event.pointerId, start, originX: protractor.x, originY: protractor.y }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginProtractorRotate(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    const point = pointFromClient(event.clientX, event.clientY)
    const center = { x: protractor.x, y: protractor.y }
    protractorInteractionRef.current = {
      mode: 'rotate',
      pointerId: event.pointerId,
      center,
      startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI,
      originAngle: protractor.angle,
    }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginCompassMove(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    const start = pointFromClient(event.clientX, event.clientY)
    compassInteractionRef.current = { mode: 'move', pointerId: event.pointerId, start, originX: compass.x, originY: compass.y }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginCompassRadius(event: React.PointerEvent<SVGCircleElement>) {
    event.stopPropagation()
    event.preventDefault()
    compassInteractionRef.current = { mode: 'radius', pointerId: event.pointerId, center: { x: compass.x, y: compass.y } }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginMove(event: React.PointerEvent<SVGGElement>, shape: Shape) {
    if (tool !== 'select') return
    event.stopPropagation(); event.preventDefault(); snapshot(); setSelectedId(shape.id); setSnapGuides({ x: null, y: null })
    interactionRef.current = { mode: 'move', id: shape.id, start: pointFromClient(event.clientX, event.clientY), originX: shape.x, originY: shape.y }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginResize(event: React.PointerEvent<SVGCircleElement>, shape: Shape) {
    event.stopPropagation(); event.preventDefault(); snapshot()
    interactionRef.current = { mode: 'resize', id: shape.id, start: pointFromClient(event.clientX, event.clientY), originW: shape.w, originH: shape.h, aspectRatio: shape.kind === 'image' ? shape.aspectRatio : undefined }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function beginRotate(event: React.PointerEvent<SVGCircleElement>, shape: Shape) {
    event.stopPropagation(); event.preventDefault(); snapshot()
    const center = { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 }
    const point = pointFromClient(event.clientX, event.clientY)
    interactionRef.current = { mode: 'rotate', id: shape.id, center, startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI, originRotation: shape.rotation }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function undo() {
    if (!canUndo) return
    const previous = undoStack[undoStack.length - 1]
    const prior=currentBoard(); before.current=prior; setRedoStack(stack => [...stack, prior]); setStrokeState(previous.strokes); setShapeState(previous.shapes); setSelectedId(null); setUndoStack(stack => stack.slice(0, -1))
  }
  function redo() {
    if (!canRedo) return
    const next = redoStack[redoStack.length - 1]
    const prior=currentBoard(); before.current=prior; setUndoStack(stack => [...stack, prior]); setStrokeState(next.strokes); setShapeState(next.shapes); setSelectedId(null); setRedoStack(stack => stack.slice(0, -1))
  }
  function clearBoard() { if (!strokesRef.current.length && !shapesRef.current.length) return; snapshot(); setStrokeState([]); setShapeState([]); setSelectedId(null); setEditingStickyId(null) }
  function deleteSelected() { if (selectedId == null) return; snapshot(); setStrokeState(current=>current.filter(s=>s.id!==selectedId)); setShapeState(current => current.filter(shape => shape.id !== selectedId)); setSelectedId(null); setEditingStickyId(null) }

  const toolButton = (active = false): React.CSSProperties => ({ width: 44, height: 44, flex: '0 0 44px', border: 0, borderRadius: 12, display: 'grid', placeItems: 'center', background: active ? '#eef0ff' : 'transparent', color: active ? '#4f6df5' : '#525866', cursor: 'pointer' })

  function renderShape(shape: Shape) {
    const selected = selectedId === shape.id
    const cx = shape.x + shape.w / 2; const cy = shape.y + shape.h / 2
    const transform = `rotate(${shape.rotation} ${cx} ${cy})`
    const common = { stroke: shape.color, strokeWidth: shape.width, fill: 'transparent', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
    return <g key={shape.id} transform={transform} onPointerDown={event => { if (shape.kind === 'sticky' && editingStickyId === shape.id) return; beginMove(event, shape) }} onDoubleClick={event => { if (shape.kind === 'sticky') { event.stopPropagation(); snapshot(); setSelectedId(shape.id); setEditingStickyId(shape.id) } }} style={{ cursor: tool === 'select' ? 'move' : 'default' }}>
      {shape.kind === 'rect' && <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={8} {...common} />}
      {shape.kind === 'ellipse' && <ellipse cx={cx} cy={cy} rx={shape.w / 2} ry={shape.h / 2} {...common} />}
      {shape.kind === 'line' && <line x1={shape.x} y1={shape.y} x2={shape.x + shape.w} y2={shape.y + shape.h} {...common} />}
      {shape.kind === 'arrow' && <><line x1={shape.x} y1={shape.y} x2={shape.x + shape.w} y2={shape.y + shape.h} {...common} /><path d={`M ${shape.x + shape.w} ${shape.y + shape.h} l -18 -8 m 18 8 l -18 8`} {...common} /></>}
      {shape.kind === 'text' && <text x={shape.x} y={shape.y + Math.min(shape.h, 34)} fill={shape.color} fontSize={30} fontFamily="Inter, system-ui, sans-serif" stroke="none">{shape.text}</text>}
      {shape.kind === 'sticky' && <>
        <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={8} fill={shape.fill ?? '#fff3a8'} stroke="rgba(87, 77, 42, .18)" strokeWidth={1.5} />
        <foreignObject x={shape.x + 10} y={shape.y + 10} width={Math.max(1, shape.w - 20)} height={Math.max(1, shape.h - 20)}>
          {editingStickyId === shape.id ? <textarea
            autoFocus
            aria-label="Текст стикера" onBlur={()=>setEditingStickyId(null)}
            value={shape.text ?? ''}
            placeholder="Напиши здесь…"
            onPointerDown={event => { event.stopPropagation(); setSelectedId(shape.id) }}
            onFocus={() => setSelectedId(shape.id)}
            onChange={event => {
              const value = event.target.value
              setShapeState(current => current.map(item => item.id === shape.id ? { ...item, text: value } : item))
            }}
            style={{ width: '100%', height: '100%', resize: 'none', border: 0, outline: 0, background: 'transparent', color: shape.color, fontFamily: 'Manrope, Arial, sans-serif', fontSize: 20, lineHeight: 1.4, fontWeight: 500, letterSpacing: '0.01em', overflow: 'auto', padding: 6, boxSizing: 'border-box' }}
          /> : <div style={{ width: '100%', height: '100%', color: shape.color, fontFamily: 'Manrope, Arial, sans-serif', fontSize: 20, lineHeight: 1.4, fontWeight: 500, letterSpacing: '0.01em', overflow: 'hidden', padding: 6, boxSizing: 'border-box', whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'none' }}>{shape.text || ' '}</div>}
        </foreignObject>
      </>}
      {shape.kind === 'image' && shape.src && <image href={shape.src} x={shape.x} y={shape.y} width={shape.w} height={shape.h} preserveAspectRatio="none" />}
      {selected && <>
        <rect x={shape.x - 8} y={shape.y - 8} width={shape.w + 16} height={shape.h + 16} fill="none" stroke="#4f6df5" strokeWidth={2} strokeDasharray="7 5" rx={8} />
        <line x1={cx} y1={shape.y - 8} x2={cx} y2={shape.y - 34} stroke="#4f6df5" strokeWidth={2} />
        <circle cx={cx} cy={shape.y - 42} r={8} fill="#fff" stroke="#4f6df5" strokeWidth={3} onPointerDown={event => beginRotate(event, shape)} style={{ cursor: 'grab' }} />
        <circle cx={shape.x + shape.w + 8} cy={shape.y + shape.h + 8} r={9} fill="#fff" stroke="#4f6df5" strokeWidth={3} onPointerDown={event => beginResize(event, shape)} style={{ cursor: 'nwse-resize' }} />
      </>}
    </g>
  }

  return <div style={{ position: 'relative' }} onDragOver={event => event.preventDefault()} onDrop={handleDrop} onPaste={handlePaste} tabIndex={0}>
    <div className="draft-note" aria-live="polite">
      {saveError?'Не удалось сохранить доску. Не закрывай страницу, если записи нужны.':
        (sheet.recovered?'Открыта запасная копия. ':previous?'Доска восстановлена. Кнопка «Отменить» вернёт предыдущее состояние. ':'')+
        'Рисунки и заметки сохраняются в этом браузере. Вставленные картинки останутся только до ухода со страницы.'}
    </div>
    <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageInput} style={{ display: 'none' }} />
    <div style={{ position: 'relative', minHeight: 560, border: '1px solid #e6e8ec', borderRadius: 22, overflow: 'hidden', background: '#f8f9fb', boxShadow: '0 18px 40px rgba(38, 43, 52, .08)' }}>
      <div style={{ position: 'absolute', zIndex: 3, top: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 6, maxWidth: 'calc(100% - 28px)', overflowX: 'auto', overflowY: 'hidden', padding: 8, borderRadius: 16, background: 'rgba(255,255,255,.96)', border: '1px solid #e7e9ee', boxShadow: '0 10px 28px rgba(34, 40, 49, .12)', backdropFilter: 'blur(10px)', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
        <button title="Рука" aria-label="Рука" aria-pressed={tool==='hand'} style={toolButton(tool==='hand')} onClick={()=>setTool('hand')}><Hand size={21}/></button>
        <button title="Выделение" aria-label="Выделение" style={toolButton(tool === 'select')} onClick={() => setTool('select')}><MousePointer2 size={21} /></button>
        <button title={ruler.visible ? 'Рисовать по линейке' : protractor.visible ? 'Рисовать по транспортиру' : compass.visible ? 'Начертить окружность циркулем' : 'Стилус'} aria-label="Стилус" style={toolButton(tool === 'pen' && ((!ruler.visible || rulerDrawEnabled) && (!protractor.visible || protractorDrawEnabled) && (!compass.visible || compassDrawEnabled)))} onClick={() => { setTool('pen'); if (ruler.visible) setRulerDrawEnabled(true); if (protractor.visible) setProtractorDrawEnabled(true); if (compass.visible) setCompassDrawEnabled(true) }}><Brush size={21} /></button>
        <button title="Ластик" aria-label="Ластик" style={toolButton(tool === 'eraser')} onClick={() => { setEditingStickyId(null); setSelectedId(null); setTool('eraser') }}><Eraser size={21} /></button>
        <button title="Линейка" aria-label="Линейка" aria-pressed={ruler.visible} style={toolButton(ruler.visible)} onClick={() => { setCompass(c=>({...c,visible:false})); setRulerDrawEnabled(false); setProtractorDrawEnabled(false); setProtractor(current => ({ ...current, visible: false })); setRuler(current => ({ ...current, ...cameraCenter(), visible: !current.visible })) }}><Ruler size={21} /></button>
        <button title="Транспортир" aria-label="Транспортир" aria-pressed={protractor.visible} style={toolButton(protractor.visible)} onClick={() => { setCompass(c=>({...c,visible:false})); setProtractorDrawEnabled(false); setRulerDrawEnabled(false); setRuler(current => ({ ...current, visible: false })); setProtractor(current => ({ ...current, ...cameraCenter(), visible: !current.visible })) }}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 17a9 9 0 0 1 18 0H3Z" />
            <path d="M12 17V8" />
            <path d="M7.5 15.5l-1.5-2.2M16.5 15.5l1.5-2.2M9.7 12.8l-1-2.5M14.3 12.8l1-2.5" />
          </svg>
        </button>
        <button title="Циркуль" aria-label="Циркуль" aria-pressed={compass.visible} style={toolButton(compass.visible)} onClick={() => { setCompassDrawEnabled(false); setCompass(c=>({...c,visible:false})); setRulerDrawEnabled(false); setProtractorDrawEnabled(false); setRuler(current => ({ ...current, visible: false })); setProtractor(current => ({ ...current, visible: false })); setCompass(current => ({ ...current, ...cameraCenter(), visible: !current.visible })) }}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="4.5" r="2" />
            <path d="M11 6.2L6.5 20M13 6.2L17.5 20M9.6 10h4.8" />
          </svg>
        </button>
        <div aria-hidden="true" style={{ width: 1, height: 28, flex: '0 0 1px', background: '#eceef2', margin: '0 3px' }} />
        <button title="Добавить изображение" aria-label="Добавить изображение" style={toolButton()} onClick={() => fileInputRef.current?.click()}><ImagePlus size={21} /></button>
        <button title="Текст" aria-label="Текст" style={toolButton(tool === 'text')} onClick={() => setTool('text')}><Type size={21} /></button>
        <button title="Стикер" aria-label="Стикер" style={toolButton(tool === 'sticky')} onClick={() => setTool('sticky')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 4h14v11l-5 5H5z" />
            <path d="M14 20v-5h5" />
          </svg>
        </button>
        <button title="Линия" aria-label="Линия" style={toolButton(tool === 'line')} onClick={() => setTool('line')}><Minus size={21} /></button>
        <button title="Стрелка" aria-label="Стрелка" style={toolButton(tool === 'arrow')} onClick={() => setTool('arrow')}><MoveRight size={21} /></button>
        <button title="Прямоугольник" aria-label="Прямоугольник" style={toolButton(tool === 'rect')} onClick={() => setTool('rect')}><Square size={21} /></button>
        <button title="Эллипс" aria-label="Эллипс" style={toolButton(tool === 'ellipse')} onClick={() => setTool('ellipse')}><Circle size={21} /></button>
        <div aria-hidden="true" style={{ width: 1, height: 28, flex: '0 0 1px', background: '#eceef2', margin: '0 3px' }} />
        <button title="Отменить" aria-label="Отменить" style={{ ...toolButton(), opacity: canUndo ? 1 : .35 }} disabled={!canUndo} onClick={undo}><RotateCcw size={20} /></button>
        <button title="Вернуть" aria-label="Вернуть" style={{ ...toolButton(), opacity: canRedo ? 1 : .35 }} disabled={!canRedo} onClick={redo}><RotateCw size={20} /></button>
        <button title={selectedId == null ? 'Очистить доску' : 'Удалить выбранное'} aria-label={selectedId == null ? 'Очистить доску' : 'Удалить выбранное'} style={{ ...toolButton(), color: '#d04f4f' }} onClick={selectedId == null ? clearBoard : deleteSelected}><Trash2 size={20} /></button>
      </div>

      <svg ref={svgRef} data-paper="" data-tool={tool} width="100%" style={{ display: 'block', height: 'min(72vh, 680px)', minHeight: 560, touchAction: 'none', cursor: tool === 'eraser' ? 'cell' : tool === 'select' ? 'default' : 'crosshair', backgroundColor: '#ffffff', backgroundImage: 'radial-gradient(circle, #dfe3ea 1px, transparent 1px)', backgroundSize: '24px 24px' }} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={endDrawing} onPointerCancel={endDrawing} onLostPointerCapture={endDrawing} aria-label="Интерактивная учебная доска">
        {marks?.length?<TeacherLayer marks={marks}/>:null}
        {underlay&&<image data-underlay="" pointerEvents="none" href={underlay.url} x="240" y="133" width="720" height={Math.min(416,720/underlay.ratio)} preserveAspectRatio="xMidYMin meet"/>}
        {paper && <g key={paper.join(' ')} className="chalk" pointerEvents="none">
          {paper.map((line,i)=><text key={i} x="310" y={185+44*i} fontSize={Math.min(32,860/line.length)} fontWeight={600} fill="#215a48" style={{animationDelay:i*0.55+'s'}}>{line}</text>)}
        </g>}
        {strokes.map(stroke => <StrokePath key={stroke.id} stroke={stroke.id===selectedId?{...stroke,color:"#4f6df5",width:stroke.width+2}:stroke} />)}
        {shapes.map(renderShape)}
        {snapGuides.x != null && <line x1={snapGuides.x} y1={0} x2={snapGuides.x} y2={650} stroke="#e2558f" strokeWidth={1.5} strokeDasharray="8 6" pointerEvents="none" />}
        {snapGuides.y != null && <line x1={0} y1={snapGuides.y} x2={1200} y2={snapGuides.y} stroke="#e2558f" strokeWidth={1.5} strokeDasharray="8 6" pointerEvents="none" />}
        {compass.visible && <g>
          <circle cx={compass.x} cy={compass.y} r={compass.radius} fill="none" stroke="rgba(106,76,147,.55)" strokeWidth={2} strokeDasharray="7 6" />
          <line x1={compass.x} y1={compass.y} x2={compass.x + compass.radius} y2={compass.y} stroke="#6a4c93" strokeWidth={2} />
          <circle cx={compass.x} cy={compass.y} r={14} fill="#fff" stroke="#6a4c93" strokeWidth={3} onPointerDown={beginCompassMove} style={{ cursor: 'move' }} />
          <circle cx={compass.x + compass.radius} cy={compass.y} r={11} fill="#fff" stroke="#6a4c93" strokeWidth={3} onPointerDown={beginCompassRadius} style={{ cursor: 'ew-resize' }} />
          <text x={compass.x + 18} y={compass.y - 12} fontSize={13} fill="#6a4c93">{Math.round(compass.radius)} ед.</text>
        </g>}
        {protractor.visible && <g transform={`translate(${protractor.x} ${protractor.y}) rotate(${protractor.angle})`}>
          <path d={`M ${-protractor.radius} 0 A ${protractor.radius} ${protractor.radius} 0 0 1 ${protractor.radius} 0 L ${-protractor.radius} 0 Z`} fill="rgba(126, 200, 255, .18)" stroke="#4f8ecf" strokeWidth={2} />
          <line x1={-protractor.radius} y1={0} x2={protractor.radius} y2={0} stroke="#4f8ecf" strokeWidth={2} />
          {Array.from({ length: 37 }, (_, index) => {
            const degree = index * 5
            const theta = degree * Math.PI / 180
            const outerX = Math.cos(theta) * protractor.radius
            const outerY = -Math.sin(theta) * protractor.radius
            const tick = degree % 30 === 0 ? 22 : degree % 10 === 0 ? 14 : 8
            const innerX = Math.cos(theta) * (protractor.radius - tick)
            const innerY = -Math.sin(theta) * (protractor.radius - tick)
            return <g key={degree}>
              <line x1={innerX} y1={innerY} x2={outerX} y2={outerY} stroke="#2f6fae" strokeWidth={degree % 30 === 0 ? 2 : 1} />
              {degree % 30 === 0 && <text x={Math.cos(theta) * (protractor.radius - 38)} y={-Math.sin(theta) * (protractor.radius - 38) + 5} textAnchor="middle" fontSize={14} fill="#2f6fae">{degree}°</text>}
            </g>
          })}
          <circle cx={0} cy={0} r={14} fill="#fff" stroke="#4f8ecf" strokeWidth={3} onPointerDown={beginProtractorMove} style={{ cursor: 'move' }} />
          <line x1={-protractor.radius} y1={0} x2={-protractor.radius - 32} y2={0} stroke="#4f8ecf" strokeWidth={2} />
          <circle cx={-protractor.radius - 40} cy={0} r={10} fill="#fff" stroke="#4f8ecf" strokeWidth={3} onPointerDown={beginProtractorRotate} style={{ cursor: 'grab' }} />
          <line x1={protractor.radius} y1={0} x2={protractor.radius + 32} y2={0} stroke="#4f8ecf" strokeWidth={2} />
          <circle cx={protractor.radius + 40} cy={0} r={10} fill="#fff" stroke="#4f8ecf" strokeWidth={3} onPointerDown={beginProtractorRotate} style={{ cursor: 'grab' }} />
        </g>}
        {ruler.visible && <g transform={`translate(${ruler.x} ${ruler.y}) rotate(${ruler.angle})`}>
          <rect x={-ruler.length / 2} y={-22} width={ruler.length} height={44} rx={7} fill="rgba(255, 221, 87, .42)" stroke="#c89f1d" strokeWidth={2} />
          {Array.from({ length: 27 }, (_, index) => {
            const x = -ruler.length / 2 + index * (ruler.length / 26)
            const major = index % 5 === 0
            return <line key={index} x1={x} y1={-22} x2={x} y2={major ? -4 : -11} stroke="#8b6d15" strokeWidth={major ? 2 : 1} />
          })}
          <line x1={-ruler.length / 2} y1={22} x2={ruler.length / 2} y2={22} stroke="#8b6d15" strokeWidth={2} opacity={0.75} />
          <circle cx={0} cy={0} r={13} fill="#fff" stroke="#c89f1d" strokeWidth={3} onPointerDown={beginRulerMove} style={{ cursor: 'move' }} />
          <line x1={-ruler.length / 2} y1={0} x2={-ruler.length / 2 - 34} y2={0} stroke="#c89f1d" strokeWidth={2} />
          <circle cx={-ruler.length / 2 - 42} cy={0} r={10} fill="#fff" stroke="#c89f1d" strokeWidth={3} onPointerDown={beginRulerRotate} style={{ cursor: 'grab' }} />
          <line x1={ruler.length / 2} y1={0} x2={ruler.length / 2 + 34} y2={0} stroke="#c89f1d" strokeWidth={2} />
          <circle cx={ruler.length / 2 + 42} cy={0} r={10} fill="#fff" stroke="#c89f1d" strokeWidth={3} onPointerDown={beginRulerRotate} style={{ cursor: 'grab' }} />
        </g>}
      </svg>

      <div style={{ position: 'absolute', zIndex: 3, left: '50%', bottom: 18, transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 9, maxWidth: 'calc(100% - 24px)', overflowX: 'auto', padding: '9px 12px', borderRadius: 16, background: 'rgba(255,255,255,.96)', border: '1px solid #e7e9ee', boxShadow: '0 10px 28px rgba(34, 40, 49, .12)', backdropFilter: 'blur(10px)' }}>
        {(tool === 'sticky' || shapes.find(shape => shape.id === selectedId)?.kind === 'sticky') && <>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#626873', whiteSpace: 'nowrap' }}>Стикер</span>
          {stickyColors.map(item => <button key={item} aria-label={`Цвет стикера ${item}`} onClick={() => {
            setStickyFill(item)
            if (selectedId != null) {
              snapshot()
              setShapeState(current => current.map(shape => shape.id === selectedId && shape.kind === 'sticky' ? { ...shape, fill: item } : shape))
            }
          }} style={{ width: 27, height: 27, flex: '0 0 27px', padding: 0, borderRadius: 7, border: '2px solid #fff', outline: stickyFill === item ? '2px solid #4f6df5' : '1px solid #dfe2e8', background: item, cursor: 'pointer' }} />)}
          <div style={{ width: 1, height: 26, flex: '0 0 1px', background: '#e8eaf0', margin: '0 2px' }} />
        </>}
        {palette.map(item => <button key={item} aria-label={`Цвет ${item}`} onClick={() => { setColor(item); if (selectedId != null) snapshot(); if (selectedId != null) setShapeState(current => current.map(shape => shape.id === selectedId && shape.kind !== 'image' ? { ...shape, color: item } : shape)) }} style={{ width: 27, height: 27, padding: 0, borderRadius: '50%', border: color === item ? '3px solid #fff' : '2px solid #fff', outline: color === item ? '2px solid #4f6df5' : '1px solid #dfe2e8', background: item, cursor: 'pointer' }} />)}
        <input aria-label="Свой цвет" type="color" value={color} onChange={e => { setColor(e.target.value); if (selectedId != null) snapshot(); if (selectedId != null) setShapeState(current => current.map(shape => shape.id === selectedId && shape.kind !== 'image' ? { ...shape, color: e.target.value } : shape)) }} style={{ width: 30, height: 30, border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }} />
        <div style={{ width: 1, height: 26, background: '#e8eaf0', margin: '0 2px' }} />
        <select aria-label="Толщина линии" value={width} onChange={e => { const next = Number(e.target.value); setWidth(next); if (selectedId != null) snapshot(); if (selectedId != null) setShapeState(current => current.map(shape => shape.id === selectedId && shape.kind !== 'image' ? { ...shape, width: next } : shape)) }} style={{ border: 0, background: '#f4f6f8', borderRadius: 10, padding: '8px 10px', color: '#414754', fontWeight: 700, cursor: 'pointer' }}>
          {widths.map(item => <option value={item} key={item}>{item}px</option>)}
        </select>
      </div>
    </div>
    <p style={{ margin: '10px 2px 0', color: '#8a909a', fontSize: 12 }}>Стилус пишет, палец двигает лист, два пальца меняют масштаб. Двойной щелчок редактирует стикер. Для построения выбери прибор, затем «Стилус». Ластик удаляет объект целиком.</p>
  </div>
}
