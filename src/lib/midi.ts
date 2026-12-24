import { storedKey } from '../data/stored';

export interface MidiNote {
  startTick: number;
  durationTicks: number;
  pitch: number;
  velocity: number;
  channel: number;
}

export interface TempoChange {
  tick: number;
  microsecondsPerBeat: number;
}

export interface MidiTrack {
  index: number;
  name?: string;
  notes: MidiNote[];
}

/** Key signature meta event: sharps (negative = flats) and mode. */
export interface KeySignature {
  sharps: number;
  minor: boolean;
}

/** Time signature meta event, e.g. 3/4. */
export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export interface MidiFile {
  keySignature?: KeySignature;
  timeSignature?: TimeSignature;
  format: 0 | 1;
  ticksPerBeat: number;
  tracks: MidiTrack[];
  tempoMap: TempoChange[];
  durationTicks: number;
}

export class MidiParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MidiParseError";
  }
}

const DEFAULT_TEMPO = 500_000;

export function parseMidi(bytes: Uint8Array): MidiFile {
  const reader = new ByteReader(bytes);

  const headerId = reader.readString(4);
  if (headerId !== "MThd") {
    throw new MidiParseError("Missing MThd header");
  }
  const headerLength = reader.readUint32();
  if (headerLength < 6) {
    throw new MidiParseError(`Invalid header length ${headerLength}`);
  }
  const format = reader.readUint16();
  const trackCount = reader.readUint16();
  const division = reader.readUint16();
  if (division & 0x8000) {
    throw new MidiParseError("SMPTE time division is not supported");
  }
  const ticksPerBeat = division;
  if (format !== 0 && format !== 1) {
    throw new MidiParseError(`Unsupported MIDI format ${format}`);
  }
  if (format === 0 && trackCount !== 1) {
    throw new MidiParseError(
      `Format 0 must contain exactly 1 track, found ${trackCount}`
    );
  }
  reader.skip(headerLength - 6);

  const tracks: MidiTrack[] = [];
  const tempoMap: TempoChange[] = [];
  const meta: { keySignature?: KeySignature; timeSignature?: TimeSignature } = {};
  let durationTicks = 0;

  for (let index = 0; index < trackCount; index++) {
    const track = parseTrack(reader, index, tempoMap, meta);
    for (const note of track.notes) {
      durationTicks = Math.max(
        durationTicks,
        note.startTick + note.durationTicks
      );
    }
    tracks.push(track);
  }

  if (tempoMap.length === 0 || tempoMap[0].tick !== 0) {
    tempoMap.unshift({ tick: 0, microsecondsPerBeat: DEFAULT_TEMPO });
  }
  tempoMap.sort((a, b) => a.tick - b.tick);

  return { format, ticksPerBeat, tracks, tempoMap, durationTicks, ...meta };
}

function parseTrack(
  reader: ByteReader,
  index: number,
  tempoMap: TempoChange[],
  meta: { keySignature?: KeySignature; timeSignature?: TimeSignature } = {}
): MidiTrack {
  const id = reader.readString(4);
  if (id !== "MTrk") {
    throw new MidiParseError(`Track ${index}: missing MTrk chunk`);
  }
  const length = reader.readUint32();
  const end = reader.requireRemaining(length, `track ${index} data`);

  let tick = 0;
  let runningStatus = 0;
  let name: string | undefined;
  const notes: MidiNote[] = [];
  const activeNotes = new Map<
    string,
    { startTick: number; velocity: number; pitch: number; channel: number }
  >();

  while (reader.offset < end) {
    tick += reader.readVarInt();
    let status = reader.peekUint8();
    if (status < 0x80) {
      if (runningStatus === 0) {
        throw new MidiParseError(
          `Track ${index}: data byte without running status at tick ${tick}`
        );
      }
      status = runningStatus;
    } else {
      reader.readUint8();
      if (status < 0xf0) {
        runningStatus = status;
      }
    }

    if (status === 0xff) {
      const type = reader.readUint8();
      const metaLength = reader.readVarInt();
      const data = reader.readBytes(metaLength);
      if (type === 0x2f) {
        reader.seek(end);
        break;
      }
      if (type === 0x51 && metaLength === 3) {
        const microsecondsPerBeat = (data[0] << 16) | (data[1] << 8) | data[2];
        tempoMap.push({ tick, microsecondsPerBeat });
      } else if (type === 0x59 && metaLength === 2) {
        // the first one in the file wins (the starting key)
        meta.keySignature ??= { sharps: (data[0] << 24) >> 24, minor: data[1] === 1 };
      } else if (type === 0x58 && metaLength >= 2) {
        meta.timeSignature ??= { numerator: data[0], denominator: 2 ** data[1] };
      } else if (type === 0x03) {
        name = new TextDecoder("utf-8").decode(data);
      }
      continue;
    }

    if (status === 0xf0 || status === 0xf7) {
      const sysexLength = reader.readVarInt();
      reader.skip(sysexLength);
      continue;
    }

    const event = status & 0xf0;
    const channel = status & 0x0f;
    const first = reader.readUint8();

    if (event === 0x80 || event === 0x90) {
      const velocity = reader.readUint8();
      const key = `${channel}:${first}`;
      if (event === 0x90 && velocity > 0) {
        activeNotes.set(key, { startTick: tick, velocity, pitch: first, channel });
      } else {
        const pending = activeNotes.get(key);
        if (pending) {
          activeNotes.delete(key);
          notes.push({
            startTick: pending.startTick,
            durationTicks: tick - pending.startTick,
            pitch: pending.pitch,
            velocity: pending.velocity,
            channel: pending.channel,
          });
        }
      }
      continue;
    }

    if (event === 0xa0 || event === 0xb0 || event === 0xe0) {
      reader.readUint8();
      continue;
    }
    if (event === 0xc0 || event === 0xd0) {
      continue;
    }

    throw new MidiParseError(
      `Track ${index}: unknown status byte 0x${status.toString(16)} at tick ${tick}`
    );
  }

  if (reader.offset !== end) {
    throw new MidiParseError(`Track ${index}: chunk overran declared length`);
  }

  for (const pending of activeNotes.values()) {
    notes.push({
      startTick: pending.startTick,
      durationTicks: Math.max(0, tick - pending.startTick),
      pitch: pending.pitch,
      velocity: pending.velocity,
      channel: pending.channel,
    });
  }

  notes.sort((a, b) => a.startTick - b.startTick);
  return { index, name, notes };
}

class ByteReader {
  offset = 0;

  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  requireRemaining(count: number, what: string): number {
    if (this.offset + count > this.bytes.length) {
      throw new MidiParseError(
        `Unexpected end of data while reading ${what} at offset ${this.offset}`
      );
    }
    return this.offset + count;
  }

  peekUint8(): number {
    this.requireRemaining(1, "byte");
    return this.bytes[this.offset];
  }

  readUint8(): number {
    this.requireRemaining(1, "byte");
    return this.bytes[this.offset++];
  }

  readUint16(): number {
    this.requireRemaining(2, "uint16");
    const value = (this.bytes[this.offset] << 8) | this.bytes[this.offset + 1];
    this.offset += 2;
    return value;
  }

  readUint32(): number {
    this.requireRemaining(4, "uint32");
    const value =
      ((this.bytes[this.offset] << 24) |
        (this.bytes[this.offset + 1] << 16) |
        (this.bytes[this.offset + 2] << 8) |
        this.bytes[this.offset + 3]) >>>
      0;
    this.offset += 4;
    return value;
  }

  readString(length: number): string {
    this.requireRemaining(length, "string");
    let result = "";
    for (let i = 0; i < length; i++) {
      result += String.fromCharCode(this.bytes[this.offset + i]);
    }
    this.offset += length;
    return result;
  }

  readBytes(count: number): Uint8Array {
    this.requireRemaining(count, "bytes");
    const slice = this.bytes.subarray(this.offset, this.offset + count);
    this.offset += count;
    return slice;
  }

  readVarInt(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = this.readUint8();
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) {
        return value;
      }
    }
    throw new MidiParseError(
      `Variable-length value too long at offset ${this.offset}`
    );
  }

  skip(count: number): void {
    this.requireRemaining(count, "skip");
    this.offset += count;
  }

  seek(offset: number): void {
    this.offset = offset;
  }
}

const MAJOR_BY_SHARPS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR_BY_SHARPS = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];

/** "G 大调" / "E 小调" from a key signature event. */
export function keySignatureName(signature: KeySignature): string {
  const index = Math.max(-7, Math.min(7, signature.sharps)) + 7;
  return storedKey((signature.minor ? MINOR_BY_SHARPS : MAJOR_BY_SHARPS)[index], signature.minor);
}
