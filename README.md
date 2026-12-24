# MotifLab

English · [中文](README.zh-CN.md)

MotifLab is a browser workspace for learning and making music with a digital piano or a Synido TempoPAD C16. Play along with a score, get feedback as you play, explore theory and sketch arrangements. The interface is available in English and Chinese.

**Try it: https://xingjiantian.github.io/motiflab/?lang=en**

![The MotifLab practice page: a score above a 3D piano keyboard, with live feedback below](public/og-image.png)

No MIDI device is needed. You can click the on-screen instrument, or turn on the computer keyboard piano in Settings.

## Features

- **Practice.** Play along step by step, have the music wait for you, or play in time and have your timing judged. Choose both hands, one hand or the melody where the score has one. Loop a passage, change the tempo, use a metronome and count-in, or listen to the demo first.
- **Feedback and history.** Each note you play is marked right or wrong as you go. Runs in all three modes are saved when you finish or pause, with their accuracy and trickiest bars (runs under five seconds are not). The home page shows recent sessions and a short plan for today.
- **3D instrument.** A piano keyboard or a 4 × 4 pad stage shows the target notes and responds as you play.
- **Free play.** Play without a score, see chord names live, and replay or save what you just played.
- **Library.** Eight built-in lessons, plus your own songs with favorites, playlists, tags, search and sorting.
- **Learning path.** Staged lessons with goals that are checked against your practice history.
- **Theory.** Chord finder, diatonic chords, circle of fifths, intervals, scales and modes, common progressions, ear training and song chord analysis.
- **Studio.** Start from a song's chords or a blank page, choose accompaniment patterns for each section, and export MIDI or MusicXML.
- **MIDI import.** Standard MIDI files (type 0 and 1) are read in the browser. Choose which track goes to which hand.
- **Song to piano score and chord detection.** These need local services; see the next section.

Scores show staff notation with numbered notation (jianpu) underneath.

## What works where

| Feature | Online version | Running locally |
| --- | --- | --- |
| Practice, free play, theory, learning path, studio | Yes | Yes |
| MIDI file import | Yes | Yes |
| Where songs and practice history are saved | In this browser | In a library file on your computer |
| Chord, tempo and beat detection from audio | No | Needs a ChordFlask Docker container |
| Song to piano score | No | Needs the separate `leadsheet-local` pipeline |

The two audio features call tools that are **not included in this repository**. Without them, everything else still works.

## Run it locally

You need Node.js 22.12 or later.

```bash
git clone https://github.com/XingjianTian/motiflab.git
cd motiflab
npm ci
npm run dev
```

Open the local address shown in the terminal. To use a MIDI device, open it in a browser with Web MIDI support, such as Chrome or Edge.

```bash
npm test
npm run lint
npm run build
```

### Settings for local services

All of these environment variables are optional.

| Variable | Purpose |
| --- | --- |
| `MOTIFLAB_LIBRARY_DIR` | Full path of the library folder |
| `MOTIFLAB_LIBRARY_FOLDER` | Name of the Google Drive folder to look for (default `MusicScore`) |
| `MOTIFLAB_CHORDFLASK_MEDIA` | ChordFlask media folder (default `../chordflask-local/media`) |
| `MOTIFLAB_CHORDFLASK_CONTAINER` | ChordFlask container name (default `chordflask-tempo16`) |
| `MOTIFLAB_DOCKER` | Path to the Docker command |
| `MOTIFLAB_LEADSHEET_DIR` | Piano score pipeline folder (default `../leadsheet-local`) |
| `MOTIFLAB_LEADSHEET_PYTHON` | Python used by that pipeline |

If no library folder is set or found in Google Drive for desktop, the library is saved in `library-data/` inside the project, which Git ignores.

## Your files

The online version has no upload service. MIDI files are read in the browser, and your library stays there. When you run MotifLab locally, audio goes only to the services on your own computer. Detected chords and transcriptions can be wrong, so check them against the recording.

## Language

MotifLab follows your browser's language: Chinese browsers get Chinese, all others get English. You can change it in Settings → General, or name it in the address with `?lang=en` or `?lang=zh`.

## Built with

React, TypeScript, Vite, Three.js with React Three Fiber, the Web MIDI and Web Audio APIs, and Vitest.

The built-in lessons are original. The piano samples come from MuseScore's sound library; see their [MIT license and credits](public/samples/piano/LICENSE.md).

More detail on the local services and file formats is in the [Chinese README](README.zh-CN.md).
