import './InstrumentStage.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { CanvasTexture, SRGBColorSpace, type Group } from 'three'

export interface InstrumentStageProps {
  device: 'piano' | 'c16'
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  immersive?: boolean
}

const PIANO_MIN = 48
const PIANO_MAX = 83
const BLACK_PCS = new Set([1, 3, 6, 8, 10])
const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
]

const WHITE_W = 0.5
const WHITE_H = 0.16
const WHITE_D = 2.6
const BLACK_W = 0.3
const BLACK_H = 0.26
const BLACK_D = 1.65

const PAD_W = 0.92
const PAD_H = 0.22
const PAD_GAP = 0.16

const palette = {
  ivory: '#f6f1e6',
  ivoryPressed: '#efe7d5',
  ink: '#191512',
  inkHover: '#2b2620',
  vermilion: '#e2481f',
  vermilionGlow: '#ff6a3c',
  amber: '#d9a441',
}

function noteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1
  return `${NOTE_NAMES[midi % 12]}${octave}`
}

function isBlack(midi: number): boolean {
  return BLACK_PCS.has(midi % 12)
}

function useReducedMotion(): boolean {
  return useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  )
}

interface KeyVisualState {
  midi: number
  isActive: boolean
  isTarget: boolean
  isBlackKey: boolean
  isPad?: boolean
}

function LabelSprite({ label, position, color, large = false }: { label: string; position: [number, number, number]; color: string; large?: boolean }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 96
    const context = canvas.getContext('2d')!
    context.fillStyle = color
    context.font = '600 48px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(label, 128, 48)
    const next = new CanvasTexture(canvas)
    next.colorSpace = SRGBColorSpace
    return next
  }, [label, color])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <sprite position={position} scale={large ? [0.68, 0.26, 1] : [0.45, 0.18, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  )
}

function KeyMesh({
  state,
  position,
  dimensions,
  onNote,
  reducedMotion,
  label,
}: {
  state: KeyVisualState
  position: [number, number, number]
  dimensions: [number, number, number]
  onNote?: (note: number) => void
  reducedMotion: boolean
  label?: string
}) {
  const group = useRef<Group>(null)
  const [pressed, setPressed] = useState(false)
  const [hovered, setHovered] = useState(false)

  const targetDepth =
    pressed || state.isActive ? 1 : state.isTarget ? 0.4 : hovered ? 0.15 : 0

  useFrame((_, delta) => {
    if (!group.current) return
    const goal = -0.055 * targetDepth
    if (reducedMotion) {
      group.current.position.y = goal
      return
    }
    const current = group.current.position.y
    group.current.position.y =
      current + (goal - current) * Math.min(1, delta * 14)
  })

  const baseColor = state.isPad
    ? hovered ? '#484a42' : '#30322d'
    : state.isBlackKey
    ? hovered
      ? palette.inkHover
      : palette.ink
    : pressed
      ? palette.ivoryPressed
      : palette.ivory

  const color = state.isActive
    ? palette.vermilion
    : state.isTarget
      ? palette.amber
      : baseColor

  const emissive = state.isActive
    ? palette.vermilionGlow
    : state.isTarget
      ? palette.amber
      : '#000000'

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    setPressed(true)
    onNote?.(state.midi)
  }
  const handleUp = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    setPressed(false)
  }

  return (
    <group ref={group} position={position}>
      <mesh
        castShadow
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerOut={() => {
          setHovered(false)
          setPressed(false)
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
      >
        <boxGeometry args={dimensions} />
        <meshStandardMaterial
          color={color}
          roughness={state.isBlackKey ? 0.35 : 0.55}
          metalness={0.05}
          emissive={emissive}
          emissiveIntensity={
            state.isActive ? 0.55 : state.isTarget ? 0.25 : 0
          }
        />
      </mesh>
      {label && (
        <LabelSprite
          label={label}
          position={[0, dimensions[1] / 2 + 0.09, dimensions[2] / 2 - 0.28]}
          color={state.isBlackKey ? palette.ivory : palette.ink}
          large={state.isPad}
        />
      )}
    </group>
  )
}

function PianoKeys({
  activeNotes,
  targetNotes,
  onNote,
  reducedMotion,
}: {
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  reducedMotion: boolean
}) {
  const layout = useMemo(() => {
    const whites: { midi: number; x: number }[] = []
    const blacks: { midi: number; x: number }[] = []
    let whiteIndex = 0
    for (let midi = PIANO_MIN; midi <= PIANO_MAX; midi += 1) {
      if (isBlack(midi)) {
        blacks.push({ midi, x: whiteIndex * WHITE_W })
      } else {
        whites.push({ midi, x: (whiteIndex + 0.5) * WHITE_W })
        whiteIndex += 1
      }
    }
    const width = whiteIndex * WHITE_W
    return {
      whites: whites.map((k) => ({ ...k, x: k.x - width / 2 })),
      blacks: blacks.map((k) => ({ ...k, x: k.x - width / 2 })),
    }
  }, [])

  const active = useMemo(() => new Set(activeNotes), [activeNotes])
  const target = useMemo(() => new Set(targetNotes), [targetNotes])

  return (
    <group>
      {layout.whites.map(({ midi, x }) => {
        const state: KeyVisualState = {
          midi,
          isActive: active.has(midi),
          isTarget: target.has(midi),
          isBlackKey: false,
        }
        return (
          <KeyMesh
            key={midi}
            state={state}
            position={[x, 0, 0]}
            dimensions={[WHITE_W - 0.04, WHITE_H, WHITE_D]}
            onNote={onNote}
            reducedMotion={reducedMotion}
            label={midi % 12 === 0 ? noteName(midi) : undefined}
          />
        )
      })}
      {layout.blacks.map(({ midi, x }) => {
        const state: KeyVisualState = {
          midi,
          isActive: active.has(midi),
          isTarget: target.has(midi),
          isBlackKey: true,
          isPad: true,
        }
        return (
          <KeyMesh
            key={midi}
            state={state}
            position={[x, BLACK_H / 2 - WHITE_H / 2 + 0.04, -0.3]}
            dimensions={[BLACK_W, BLACK_H, BLACK_D]}
            onNote={onNote}
            reducedMotion={reducedMotion}
          />
        )
      })}
    </group>
  )
}

const C16_BASE = 60
const C16_COLS = 4

function c16Layout(): { pad: number; midi: number; row: number; col: number }[] {
  const pads: { pad: number; midi: number; row: number; col: number }[] = []
  for (let pad = 1; pad <= 16; pad += 1) {
    const midi = C16_BASE + (pad - 1)
    const rowFromBottom = Math.floor((pad - 1) / C16_COLS)
    pads.push({
      pad,
      midi,
      row: C16_COLS - 1 - rowFromBottom,
      col: (pad - 1) % C16_COLS,
    })
  }
  return pads
}

function C16Pads({
  activeNotes,
  targetNotes,
  onNote,
  reducedMotion,
}: {
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  reducedMotion: boolean
}) {
  const pads = useMemo(() => c16Layout(), [])
  const active = useMemo(() => new Set(activeNotes), [activeNotes])
  const target = useMemo(() => new Set(targetNotes), [targetNotes])
  const span = C16_COLS * PAD_W + (C16_COLS - 1) * PAD_GAP
  const half = span / 2 - PAD_W / 2

  return (
    <group>
      <mesh position={[0, -PAD_H / 2 - 0.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[span + 0.5, 0.12, span + 0.5]} />
        <meshStandardMaterial color={palette.ink} roughness={0.5} />
      </mesh>
      {pads.map(({ pad, midi, row, col }) => {
        const state: KeyVisualState = {
          midi,
          isActive: active.has(midi),
          isTarget: target.has(midi),
          isBlackKey: true,
          isPad: true,
        }
        return (
          <KeyMesh
            key={pad}
            state={state}
            position={[
              col * (PAD_W + PAD_GAP) - half,
              0,
              row * (PAD_W + PAD_GAP) - half,
            ]}
            dimensions={[PAD_W, PAD_H, PAD_W]}
            onNote={onNote}
            reducedMotion={reducedMotion}
            label={`${pad}`}
          />
        )
      })}
    </group>
  )
}

function StageRig({
  children,
  immersive,
  reducedMotion,
}: {
  children: ReactNode
  immersive: boolean
  reducedMotion: boolean
}) {
  const rig = useRef<Group>(null)
  useFrame(({ clock }, delta) => {
    if (!rig.current || reducedMotion || !immersive) return
    const goal = Math.sin(clock.elapsedTime * 0.4) * 0.02
    rig.current.rotation.y +=
      (goal - rig.current.rotation.y) * Math.min(1, delta * 4)
  })
  return <group ref={rig}>{children}</group>
}

export function InstrumentStage({
  device,
  activeNotes,
  targetNotes,
  onNote,
  immersive = false,
}: InstrumentStageProps) {
  const reducedMotion = useReducedMotion()

  const fallbackKeys = useMemo(() => {
    if (device === 'piano') {
      return Array.from(
        { length: PIANO_MAX - PIANO_MIN + 1 },
        (_, i) => PIANO_MIN + i,
      )
    }
    return Array.from({ length: 16 }, (_, i) => C16_BASE + i)
  }, [device])

  const active = useMemo(() => new Set(activeNotes), [activeNotes])
  const target = useMemo(() => new Set(targetNotes), [targetNotes])

  return (
    <div
      className={`instrument-stage${immersive ? ' instrument-stage--immersive' : ''}`}
      role="group"
      aria-label={
        device === 'piano'
          ? 'Piano keyboard, MIDI 48 to 83'
          : 'C16 pad controller, 4 by 4 pads'
      }
    >
      <div className="instrument-stage__hud">
        <span className="instrument-stage__badge">
          {device === 'piano' ? 'Piano 48–83' : 'C16 Pads'}
        </span>
        <span className="instrument-stage__legend">
          <span>
            <span className="instrument-stage__dot instrument-stage__dot--active" />
            Playing
          </span>
          <span>
            <span className="instrument-stage__dot instrument-stage__dot--target" />
            Up next
          </span>
        </span>
      </div>

      <div className="instrument-stage__canvas">
        <Canvas
          shadows
          camera={{
            position: device === 'piano' ? [0, 5.4, 5.5] : [0, 5.6, 5.6],
            fov: 38,
          }}
          dpr={[1, 2]}
          aria-hidden="true"
        >
          <color attach="background" args={[palette.ivory]} />
          <fog attach="fog" args={[palette.ivory, 14, 26]} />
          <ambientLight intensity={0.55} />
          <directionalLight
            position={[4, 8, 5]}
            intensity={1.1}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <spotLight position={[-6, 6, 3]} angle={0.5} intensity={0.35} />
          <StageRig immersive={immersive} reducedMotion={reducedMotion}>
            {device === 'piano' ? (
              <PianoKeys
                activeNotes={activeNotes}
                targetNotes={targetNotes}
                onNote={onNote}
                reducedMotion={reducedMotion}
              />
            ) : (
              <C16Pads
                activeNotes={activeNotes}
                targetNotes={targetNotes}
                onNote={onNote}
                reducedMotion={reducedMotion}
              />
            )}
          </StageRig>
          <ContactShadows
            position={[0, -0.35, 0]}
            opacity={0.42}
            scale={14}
            blur={2.4}
            far={6}
            color={palette.ink}
          />
          <OrbitControls
            enablePan={false}
            enableZoom={false}
            minPolarAngle={Math.PI / 4.5}
            maxPolarAngle={Math.PI / 2.15}
            minAzimuthAngle={-Math.PI / 6}
            maxAzimuthAngle={Math.PI / 6}
            enableDamping={!reducedMotion}
            dampingFactor={0.08}
          />
        </Canvas>
      </div>

      <p className="instrument-stage__hint">
        拖动调整视角 · 点击乐器试听
      </p>

      <div className="instrument-stage__fallback">
        <div className="instrument-stage__fallback-grid">
          {fallbackKeys.map((midi) => {
            const black = device === 'piano' && isBlack(midi)
            const classes = [
              'instrument-stage__fallback-key',
              black ? 'instrument-stage__fallback-key--black' : '',
              active.has(midi) ? 'instrument-stage__fallback-key--active' : '',
              target.has(midi) ? 'instrument-stage__fallback-key--target' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={midi}
                type="button"
                className={classes}
                aria-label={`Note ${noteName(midi)} (MIDI ${midi})`}
                aria-pressed={active.has(midi)}
                onClick={() => onNote?.(midi)}
              >
                {device === 'c16' ? midi - C16_BASE + 1 : noteName(midi)}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default InstrumentStage
