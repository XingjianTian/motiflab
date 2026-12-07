import { describe, expect, it } from "vitest";
import { MidiParseError, parseMidi } from "./midi";

function buildHeader(format: number, trackCount: number, division: number) {
  return [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // length
    (format >> 8) & 0xff, format & 0xff,
    (trackCount >> 8) & 0xff, trackCount & 0xff,
    (division >> 8) & 0xff, division & 0xff,
  ];
}

function buildTrack(events: number[]) {
  return [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (events.length >> 24) & 0xff,
    (events.length >> 16) & 0xff,
    (events.length >> 8) & 0xff,
    events.length & 0xff,
    ...events,
  ];
}

function midi(...chunks: number[]) {
  return new Uint8Array(chunks);
}

describe("parseMidi", () => {
  it("parses a format 0 file with a note and tempo", () => {
    const bytes = midi(
      ...buildHeader(0, 1, 480),
      ...buildTrack([
        0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // tempo 500000
        0x00, 0xff, 0x03, 0x04, 0x4d, 0x61, 0x69, 0x6e, // name "Main"
        0x00, 0x90, 0x3c, 0x64, // note on C4 vel 100
        0x81, 0x60, 0x80, 0x3c, 0x00, // delta 240 note off
        0x00, 0xff, 0x2f, 0x00, // end of track
      ])
    );

    const file = parseMidi(bytes);
    expect(file.format).toBe(0);
    expect(file.ticksPerBeat).toBe(480);
    expect(file.tracks).toHaveLength(1);
    expect(file.tracks[0].name).toBe("Main");
    expect(file.tempoMap).toEqual([
      { tick: 0, microsecondsPerBeat: 500_000 },
    ]);
    expect(file.tracks[0].notes).toEqual([
      { startTick: 0, durationTicks: 224, pitch: 60, velocity: 100, channel: 0 },
    ]);
    expect(file.durationTicks).toBe(224);
  });

  it("parses format 1 with running status and velocity-zero note-off", () => {
    const bytes = midi(
      ...buildHeader(1, 2, 96),
      ...buildTrack([
        0x00, 0xff, 0x03, 0x05, 0x50, 0x69, 0x61, 0x6e, 0x6f,
        0x00, 0x91, 0x40, 0x50, // note on ch1
        0x60, 0x41, 0x60, // running status note on
        0x60, 0x40, 0x00, // running status vel-0 off
        0x30, 0x41, 0x00, // running status vel-0 off
        0x00, 0xff, 0x2f, 0x00,
      ]),
      ...buildTrack([
        0x00, 0xff, 0x51, 0x03, 0x0f, 0x42, 0x40, // tempo 1000000
        0x00, 0xff, 0x2f, 0x00,
      ])
    );

    const file = parseMidi(bytes);
    expect(file.format).toBe(1);
    expect(file.tracks[0].name).toBe("Piano");
    expect(file.tracks[0].notes).toEqual([
      { startTick: 0, durationTicks: 192, pitch: 64, velocity: 80, channel: 1 },
      { startTick: 96, durationTicks: 144, pitch: 65, velocity: 96, channel: 1 },
    ]);
    expect(file.tempoMap).toEqual([
      { tick: 0, microsecondsPerBeat: 1_000_000 },
    ]);
  });

  it("handles tempo changes mid-track, sysex, and channel events", () => {
    const bytes = midi(
      ...buildHeader(0, 1, 480),
      ...buildTrack([
        0x00, 0xf0, 0x03, 0x01, 0x02, 0x03, // sysex
        0x00, 0xc0, 0x05, // program change
        0x00, 0xb0, 0x07, 0x7f, // CC
        0x00, 0xe0, 0x00, 0x40, // pitch bend
        0x60, 0xff, 0x51, 0x03, 0x0f, 0x42, 0x40, // tempo at tick 96
        0x00, 0xff, 0x2f, 0x00,
      ])
    );

    const file = parseMidi(bytes);
    expect(file.tempoMap).toEqual([
      { tick: 0, microsecondsPerBeat: 500_000 },
      { tick: 96, microsecondsPerBeat: 1_000_000 },
    ]);
    expect(file.tracks[0].notes).toEqual([]);
  });

  it("closes dangling notes at end of track", () => {
    const bytes = midi(
      ...buildHeader(0, 1, 480),
      ...buildTrack([
        0x00, 0x90, 0x3c, 0x64,
        0x60, 0xff, 0x2f, 0x00,
      ])
    );

    const file = parseMidi(bytes);
    expect(file.tracks[0].notes).toEqual([
      { startTick: 0, durationTicks: 96, pitch: 60, velocity: 100, channel: 0 },
    ]);
  });

  it("rejects missing header, bad format, and SMPTE division", () => {
    expect(() => parseMidi(midi(0x4d, 0x54, 0x68, 0x65))).toThrow(MidiParseError);

    const badFormat = midi(
      ...buildHeader(2, 1, 480),
      ...buildTrack([0x00, 0xff, 0x2f, 0x00])
    );
    expect(() => parseMidi(badFormat)).toThrow("Unsupported MIDI format 2");

    const smpte = midi(
      ...buildHeader(0, 1, 0xe728),
      ...buildTrack([0x00, 0xff, 0x2f, 0x00])
    );
    expect(() => parseMidi(smpte)).toThrow("SMPTE time division");
  });

  it("rejects truncated data and running status without status", () => {
    const truncated = midi(...buildHeader(0, 1, 480), 0x4d, 0x54, 0x72);
    expect(() => parseMidi(truncated)).toThrow("Unexpected end of data");

    const noStatus = midi(
      ...buildHeader(0, 1, 480),
      ...buildTrack([0x00, 0x3c, 0x64, 0x00, 0xff, 0x2f, 0x00])
    );
    expect(() => parseMidi(noStatus)).toThrow("running status");
  });

  it("rejects format 0 with multiple tracks", () => {
    const bytes = midi(
      ...buildHeader(0, 2, 480),
      ...buildTrack([0x00, 0xff, 0x2f, 0x00]),
      ...buildTrack([0x00, 0xff, 0x2f, 0x00])
    );
    expect(() => parseMidi(bytes)).toThrow("Format 0");
  });
});
