import { useSettings } from '../hooks/useSettings'
import { useMessages } from '../i18n'
import './InstrumentStage.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei'
import { CanvasTexture, SRGBColorSpace, type Group, type PerspectiveCamera } from 'three'

export interface InstrumentStageProps {
  device: 'piano' | 'c16'
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  immersive?: boolean
  /** Lowest and highest piano key shown (default C2–C6, 49 keys) */
  range?: [number, number]
  /** MIDI note of C16 pad 1 */
  c16Base?: number
}

// default 49-key keyboard: C2–C6 (other sizes come in through the `range` prop)
const PIANO_MIN = 36
const PIANO_MAX = 84
const whiteKeysIn = (low: number, high: number) => {
  let count = 0
  for (let midi = low; midi <= high; midi += 1) if (!BLACK_PCS_LIST.includes(midi % 12)) count += 1
  return count
}
const BLACK_PCS_LIST = [1, 3, 6, 8, 10]
const BLACK_PCS = new Set([1, 3, 6, 8, 10])
/** Camera for the keyboard, scaled from the original 21-white-key framing */
const PIANO_CAMERA: [number, number, number] = [0, 6.4 * 1.36, 6.8 * 1.36]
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

const palette = {
  ivory: '#f5f2eb',
  ivoryPressed: '#f2ebdc',
  pianoWhite: '#fffefa',
  ink: '#191512',
  inkHover: '#2b2620',
  vermilion: '#e2481f',
  vermilionGlow: '#ff6a3c',
  amber: '#d9a441',
  c16Body: '#c8d6c3',
  c16Edge: '#9fae9b',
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

function PanelLabel({
  label,
  position,
  width = 0.62,
  height = 0.18,
  color = '#344136',
  fontSize = 48,
}: {
  label: string
  position: [number, number, number]
  width?: number
  height?: number
  color?: string
  fontSize?: number
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const context = canvas.getContext('2d')!
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = color
    context.font = `600 ${Math.min(100, fontSize * 1.6)}px sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(label, 256, 64)
    const next = new CanvasTexture(canvas)
    next.colorSpace = SRGBColorSpace
    next.anisotropy = 4
    return next
  }, [label, color, fontSize])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <sprite position={position} scale={[width, height, 1]} renderOrder={2}>
      <spriteMaterial map={texture} transparent depthWrite={false} depthTest={false} toneMapped={false} />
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
      : palette.pianoWhite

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
          roughness={state.isBlackKey ? 0.3 : 0.24}
          metalness={state.isBlackKey ? 0.04 : 0}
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
  low,
  high,
}: {
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  reducedMotion: boolean
  low: number
  high: number
}) {
  const layout = useMemo(() => {
    const whites: { midi: number; x: number }[] = []
    const blacks: { midi: number; x: number }[] = []
    let whiteIndex = 0
    for (let midi = low; midi <= high; midi += 1) {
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
  }, [low, high])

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

function c16Layout(base = C16_BASE): { pad: number; midi: number; row: number; col: number }[] {
  const pads: { pad: number; midi: number; row: number; col: number }[] = []
  for (let pad = 1; pad <= 16; pad += 1) {
    const midi = base + (pad - 1)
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

function ControlKnob({
  x,
  z,
  label,
  large = false,
}: {
  x: number
  z: number
  label: string
  large?: boolean
}) {
  const radius = large ? 0.39 : 0.25
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[radius + 0.1, radius + 0.12, 0.08, 48]} />
        <meshStandardMaterial color="#a7b8a4" roughness={0.58} />
      </mesh>
      <mesh position={[0, large ? 0.24 : 0.2, 0]} castShadow>
        <cylinderGeometry args={[radius, radius * 0.94, large ? 0.28 : 0.22, 48]} />
        <meshStandardMaterial
          color={large ? '#e8a25f' : '#e6ede1'}
          roughness={0.32}
          metalness={0.03}
        />
      </mesh>
      <mesh position={[0, large ? 0.386 : 0.316, -radius * 0.45]}>
        <boxGeometry args={[0.035, 0.012, radius * 0.65]} />
        <meshStandardMaterial color={large ? '#8c4d2c' : '#879585'} roughness={0.5} />
      </mesh>
      <PanelLabel
        label={label}
        position={[0, 0.065, radius + 0.28]}
        width={large ? 0.72 : 0.5}
        height={0.16}
        fontSize={44}
      />
    </group>
  )
}

function ControlButton({
  label,
  position,
  accent = '#718173',
  width = 0.54,
}: {
  label: string
  position: [number, number, number]
  accent?: string
  width?: number
}) {
  return (
    <group position={position}>
      <RoundedBox args={[width, 0.11, 0.4]} radius={0.045} smoothness={3} castShadow>
        <meshStandardMaterial color="#292d29" roughness={0.38} />
      </RoundedBox>
      <RoundedBox args={[width + 0.045, 0.025, 0.445]} radius={0.01} smoothness={2} position={[0, -0.06, 0]}>
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.18} roughness={0.45} />
      </RoundedBox>
      <PanelLabel label={label} position={[0, 0.061, 0]} width={width * 0.86} height={0.25} color="#f4f4e9" fontSize={42} />
    </group>
  )
}

function Fader({ x, label, offset }: { x: number; label: string; offset: number }) {
  return (
    <group position={[x, 0, 1.22]}>
      <RoundedBox args={[0.2, 0.045, 1.65]} radius={0.02} smoothness={3} position={[0, 0.07, 0]}>
        <meshStandardMaterial color="#879786" roughness={0.65} />
      </RoundedBox>
      <mesh position={[0, 0.1, 0]}>
        <boxGeometry args={[0.055, 0.025, 1.48]} />
        <meshStandardMaterial color="#20251f" roughness={0.72} />
      </mesh>
      {Array.from({ length: 9 }, (_, index) => (
        <mesh key={index} position={[0.29, 0.065, -0.68 + index * 0.17]}>
          <boxGeometry args={[index % 2 === 0 ? 0.2 : 0.12, 0.012, 0.016]} />
          <meshBasicMaterial color="#667464" />
        </mesh>
      ))}
      <RoundedBox args={[0.38, 0.18, 0.42]} radius={0.045} smoothness={3} position={[0, 0.2, offset]} castShadow>
        <meshStandardMaterial color="#e5ebdf" roughness={0.36} />
      </RoundedBox>
      {[-0.1, 0, 0.1].map((line) => (
        <mesh key={line} position={[0, 0.296, offset + line]}>
          <boxGeometry args={[0.3, 0.012, 0.018]} />
          <meshBasicMaterial color="#a1ac9e" />
        </mesh>
      ))}
      <PanelLabel label={label} position={[0, 0.065, 1.02]} width={0.42} height={0.16} fontSize={44} />
      {['M', 'S', 'R'].map((button, index) => (
        <ControlButton
          key={button}
          label={button}
          position={[0, 0.13, 1.36 + index * 0.5]}
          width={0.4}
          accent={index === 0 ? '#b56d77' : index === 1 ? '#72a5aa' : '#71aa91'}
        />
      ))}
    </group>
  )
}

function C16Pad({
  pad,
  midi,
  position,
  isActive,
  isTarget,
  onNote,
  reducedMotion,
}: {
  pad: number
  midi: number
  position: [number, number, number]
  isActive: boolean
  isTarget: boolean
  onNote?: (note: number) => void
  reducedMotion: boolean
}) {
  const group = useRef<Group>(null)
  const [pressed, setPressed] = useState(false)
  const [hovered, setHovered] = useState(false)
  const restingColor = (Math.floor((pad - 1) / 4) + (pad - 1) % 4) % 2 === 0
    ? '#f1d778'
    : '#d5b4e7'
  const color = isActive ? palette.vermilion : isTarget ? palette.amber : restingColor
  const depth = pressed || isActive ? 1 : hovered ? 0.18 : 0

  useFrame((_, delta) => {
    if (!group.current) return
    const goal = position[1] - depth * 0.055
    group.current.position.y = reducedMotion
      ? goal
      : group.current.position.y + (goal - group.current.position.y) * Math.min(1, delta * 15)
  })

  return (
    <>
      <RoundedBox args={[1.14, 0.065, 1.14]} radius={0.03} smoothness={4} position={[position[0], 0.075, position[2]]} receiveShadow>
        <meshStandardMaterial color="#e6ebdd" roughness={0.5} />
      </RoundedBox>
      <group ref={group} position={position}>
        <RoundedBox
          args={[1.04, 0.17, 1.04]}
          radius={0.075}
          smoothness={4}
          castShadow
          onPointerDown={(event) => {
            event.stopPropagation()
            setPressed(true)
            onNote?.(midi)
          }}
          onPointerUp={(event) => {
            event.stopPropagation()
            setPressed(false)
          }}
          onPointerOut={() => {
            setHovered(false)
            setPressed(false)
          }}
          onPointerOver={(event) => {
            event.stopPropagation()
            setHovered(true)
          }}
        >
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={isActive ? 0.58 : isTarget ? 0.3 : hovered ? 0.2 : 0.1}
            roughness={0.3}
          />
        </RoundedBox>
      </group>
      <PanelLabel
        label={`PAD${pad}`}
        position={[position[0] - 0.28, 0.075, position[2] + 0.62]}
        width={0.64}
        height={0.22}
        fontSize={48}
      />
    </>
  )
}

function C16Pads({
  activeNotes,
  targetNotes,
  onNote,
  reducedMotion,
  base,
}: {
  activeNotes: number[]
  targetNotes: number[]
  onNote?: (note: number) => void
  reducedMotion: boolean
  base: number
}) {
  const pads = useMemo(() => c16Layout(base), [base])
  const active = useMemo(() => new Set(activeNotes), [activeNotes])
  const target = useMemo(() => new Set(targetNotes), [targetNotes])
  const spacing = 1.25
  const half = spacing * 1.5
  const controlXs = [-4.35, -3.25, -2.15, -1.05]

  return (
    <group>
      <RoundedBox args={[10.7, 0.36, 8.15]} radius={0.16} smoothness={5} position={[0, -0.19, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={palette.c16Edge} roughness={0.5} />
      </RoundedBox>
      <RoundedBox args={[10.52, 0.12, 7.98]} radius={0.05} smoothness={5} position={[0, -0.015, 0]} receiveShadow>
        <meshStandardMaterial color={palette.c16Body} roughness={0.43} metalness={0.02} />
      </RoundedBox>

      {[[-5.02, -3.72], [5.02, -3.72], [-5.02, 3.72], [5.02, 3.72]].map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, 0.055, z]}>
          <cylinderGeometry args={[0.055, 0.055, 0.018, 24]} />
          <meshStandardMaterial color="#798777" metalness={0.45} roughness={0.35} />
        </mesh>
      ))}

      <ControlKnob x={-4.35} z={-3.03} label="MAIN" large />
      <RoundedBox args={[1.62, 0.11, 1.08]} radius={0.08} smoothness={4} position={[-2.75, 0.1, -3.03]} castShadow>
        <meshStandardMaterial color="#30372f" roughness={0.35} />
      </RoundedBox>
      <mesh position={[-2.75, 0.161, -3.03]}>
        <boxGeometry args={[1.39, 0.018, 0.84]} />
        <meshStandardMaterial color="#657064" emissive="#82917e" emissiveIntensity={0.15} roughness={0.28} />
      </mesh>
      <PanelLabel label="CONTROL" position={[-2.75, 0.176, -3.27]} width={1.1} height={0.22} color="#e0e7d8" />
      <PanelLabel label="CC#033   062" position={[-2.75, 0.176, -3.02]} width={1.15} height={0.18} color="#d0dacb" fontSize={40} />
      <PanelLabel label="CH01" position={[-2.75, 0.176, -2.79]} width={0.68} height={0.17} color="#d0dacb" fontSize={40} />

      {[[-1.12, -3.03], [-1.48, -3.03], [-0.76, -3.03], [-1.12, -3.39], [-1.12, -2.67]].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.17, z]} castShadow>
          <cylinderGeometry args={[0.17, 0.18, 0.19, 32]} />
          <meshStandardMaterial color="#e8a25f" roughness={0.36} />
        </mesh>
      ))}

      {['DIV', 'SWING', 'GATE', 'TEMPO'].map((label, index) => (
        <PanelLabel key={label} label={label} position={[controlXs[index], 0.065, -2.08]} width={0.66} height={0.16} fontSize={40} />
      ))}
      {controlXs.map((x, index) => (
        <group key={x}>
          <ControlKnob x={x} z={-1.55} label={`K${index + 1}`} />
          <ControlKnob x={x} z={-0.35} label={`K${index + 5}`} />
          <Fader x={x} label={`F${index + 1}`} offset={[-0.34, 0.12, -0.08, 0.35][index]} />
        </group>
      ))}

      <PanelLabel label="TempoPAD" position={[4.13, 0.065, -3.7]} width={1.5} height={0.28} color="#435a47" fontSize={58} />
      {['PAD BANK', 'CTRL BANK', 'MODE', 'STEP', 'PLAY', 'REC'].map((label, index) => (
        <ControlButton
          key={label}
          label={label}
          position={[0.02 + index * 0.73, 0.13, -3.28]}
          width={label.includes('BANK') ? 0.63 : 0.54}
          accent={label === 'REC' ? '#b86c70' : '#6e8a70'}
        />
      ))}
      {['A', 'B', 'C', 'D', '16 LEVEL', '▶'].map((label, index) => (
        <ControlButton
          key={label}
          label={label}
          position={[0.02 + index * 0.73, 0.13, -2.69]}
          width={0.54}
          accent={label === '▶' ? '#8ea586' : index === 3 ? '#72a5aa' : '#6e8a70'}
        />
      ))}
      <ControlButton label="OCT-" position={[4.72, 0.13, -3.28]} width={0.47} />
      <ControlButton label="OCT+" position={[4.72, 0.13, -2.69]} width={0.47} />

      {pads.map(({ pad, midi, row, col }) => {
        const x = col * spacing - half + 2.12
        const z = row * spacing - half + 0.33
        return (
          <C16Pad
            key={pad}
            pad={pad}
            midi={midi}
            position={[x, 0.19, z]}
            isActive={active.has(midi)}
            isTarget={target.has(midi)}
            onNote={onNote}
            reducedMotion={reducedMotion}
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

function StageCamera({ device, whites }: { device: 'piano' | 'c16'; whites: number }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)

  useEffect(() => {
    const aspect = size.width / size.height
    // the piano is wide and shallow: frame it by width so a short, resizable stage still fills
    // with keys; the C16 grid is square and keeps the original framing
    // wider keyboards (61/76/88 keys) pull the camera back in proportion to their width
    const fit = device === 'piano' ? Math.max(0.5, 2.1 / aspect) * (whites / 29) : Math.max(1, 1.75 / aspect)
    const [x, y, z] = device === 'piano' ? PIANO_CAMERA : [0, 7.8, 9.4]
    camera.position.set(x * fit, y * fit, z * fit)
    camera.lookAt(0, 0, 0)
    const perspectiveCamera = camera as PerspectiveCamera
    perspectiveCamera.updateProjectionMatrix()
  }, [camera, device, size.height, size.width, whites])

  return null
}

export function InstrumentStage({
  device,
  activeNotes,
  targetNotes,
  onNote,
  immersive = false,
  range = [PIANO_MIN, PIANO_MAX],
  c16Base = C16_BASE,
}: InstrumentStageProps) {
  const reducedMotion = useReducedMotion()
  const { dark } = useSettings()
  const [low, high] = range
  const backdrop = dark ? '#1f2023' : device === 'piano' ? '#f7f5ef' : palette.ivory

  const m = useMessages()
  const fallbackKeys = useMemo(() => {
    if (device === 'piano') {
      return Array.from(
        { length: high - low + 1 },
        (_, i) => low + i,
      )
    }
    return Array.from({ length: 16 }, (_, i) => c16Base + i)
  }, [device, low, high, c16Base])

  const active = useMemo(() => new Set(activeNotes), [activeNotes])
  const target = useMemo(() => new Set(targetNotes), [targetNotes])

  return (
    <div
      className={`instrument-stage${immersive ? ' instrument-stage--immersive' : ''}`}
      role="group"
      aria-label={
        device === 'piano'
          ? m.stage.pianoLabel(high - low + 1, noteName(low), noteName(high))
          : m.stage.padLabel
      }
    >
      <div className="instrument-stage__hud">
        <span className="instrument-stage__badge">
          {device === 'piano' ? m.stage.pianoBadge(high - low + 1, noteName(low), noteName(high)) : m.stage.padBadge}
        </span>
        <span className="instrument-stage__legend">
          <span>
            <span className="instrument-stage__dot instrument-stage__dot--active" />
            {m.stage.sounding}
          </span>
          <span>
            <span className="instrument-stage__dot instrument-stage__dot--target" />
            {m.stage.upNext}
          </span>
        </span>
      </div>

      <div className="instrument-stage__canvas">
        <Canvas
          key={device}
          shadows
          camera={{
            position: device === 'piano' ? PIANO_CAMERA : [0, 7.8, 9.4],
            fov: 38,
          }}
          dpr={[1, 2]}
          aria-hidden="true"
          onCreated={({ gl }) => {
            gl.toneMappingExposure = device === 'piano' ? 1.28 : 1.12
          }}
        >
          <color attach="background" args={[backdrop]} />
          <StageCamera device={device} whites={whiteKeysIn(low, high)} />
          <fog attach="fog" args={[backdrop, 30, 60]} />
          <ambientLight intensity={device === 'piano' ? 1.15 : 0.8} />
          <directionalLight
            position={[4, 8, 5]}
            intensity={device === 'piano' ? 2.15 : 1.65}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <spotLight position={[-6, 7, 4]} angle={0.55} intensity={device === 'piano' ? 0.65 : 0.45} />
          <StageRig immersive={immersive} reducedMotion={reducedMotion}>
            {device === 'piano' ? (
              <PianoKeys
                activeNotes={activeNotes}
                targetNotes={targetNotes}
                onNote={onNote}
                reducedMotion={reducedMotion}
                low={low}
                high={high}
              />
            ) : (
              <C16Pads
                activeNotes={activeNotes}
                targetNotes={targetNotes}
                onNote={onNote}
                reducedMotion={reducedMotion}
                base={c16Base}
              />
            )}
          </StageRig>
          <ContactShadows
            position={[0, -0.35, 0]}
            opacity={device === 'piano' ? 0.2 : 0.3}
            scale={device === 'piano' ? 22 : 16}
            blur={3}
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
        {m.stage.hint}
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
                aria-label={device === 'c16' ? m.stage.pad(midi - c16Base + 1, noteName(midi)) : m.stage.key(noteName(midi))}
                aria-pressed={active.has(midi)}
                onClick={() => onNote?.(midi)}
              >
                {device === 'c16' ? midi - c16Base + 1 : noteName(midi)}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default InstrumentStage
