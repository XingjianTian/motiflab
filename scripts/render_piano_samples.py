"""Render the piano samples used by MotifLab's web audio player.

Uses the locally installed MuseScore (its bundled MS Basic / MuseScore_General
soundfont, MIT licensed) so the in-app demo sounds like MuseScore playback.
Writes public/samples/piano/<midi>.mp3 for every minor third from A0 to C8,
plus the soundfont license.

Requires: mscore (MuseScore 4) and ffmpeg on PATH.
Usage:    python3 scripts/render_piano_samples.py
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "samples" / "piano"
NOTES = list(range(21, 109, 3))  # A0 .. C8, every minor third
SPACING = 8.0   # seconds between note onsets (whole note + whole rest at 60 BPM)
LENGTH = 4.5    # seconds kept per sample
GAIN_DB = 12    # same gain for every note, keeps the natural balance across the range
STEPS = [("C", 0), ("C", 1), ("D", 0), ("E", -1), ("E", 0), ("F", 0),
         ("F", 1), ("G", 0), ("A", -1), ("A", 0), ("B", -1), ("B", 0)]
LICENSE = Path("/Applications/MuseScore 4.app/Contents/Resources/sound/MS Basic_License.md")


def pitch_xml(midi):
    step, alter = STEPS[midi % 12]
    alter_xml = f"<alter>{alter}</alter>" if alter else ""
    return f"<pitch><step>{step}</step>{alter_xml}<octave>{midi // 12 - 1}</octave></pitch>"


def score_xml():
    measures = []
    for i, midi in enumerate(NOTES):
        clef = "<clef><sign>G</sign><line>2</line><clef-octave-change>0</clef-octave-change></clef>"
        head = (f"<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>{clef}</attributes>"
                '<direction><sound tempo="60"/></direction>'
                '<direction><direction-type><dynamics><mf/></dynamics></direction-type><sound dynamics="80"/></direction>'
                if i == 0 else "")
        measures.append(f'<measure number="{2 * i + 1}">{head}<note>{pitch_xml(midi)}<duration>4</duration><type>whole</type></note></measure>')
        measures.append(f'<measure number="{2 * i + 2}"><note><rest/><duration>4</duration><type>whole</type></note></measure>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><part-list>'
            '<score-part id="P1"><part-name>Piano</part-name><score-instrument id="P1-I1"><instrument-name>Piano</instrument-name>'
            '</score-instrument><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part></part-list>'
            f'<part id="P1">{"".join(measures)}</part></score-partwise>')


def main():
    mscore = shutil.which("mscore") or "/opt/homebrew/bin/mscore"
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        xml, wav = Path(tmp) / "notes.musicxml", Path(tmp) / "notes.wav"
        xml.write_text(score_xml())
        subprocess.run([mscore, "-o", str(wav), str(xml)], check=True, capture_output=True)
        for i, midi in enumerate(NOTES):
            target = OUT / f"{midi}.mp3"
            subprocess.run([
                "ffmpeg", "-v", "error", "-y", "-ss", f"{i * SPACING:.3f}", "-t", f"{LENGTH + 0.5}", "-i", str(wav),
                "-af", f"silenceremove=start_periods=1:start_threshold=-60dB,atrim=0:{LENGTH},"
                       f"afade=t=out:st={LENGTH - 0.6}:d=0.6,volume={GAIN_DB}dB",
                "-ac", "1", "-ar", "44100", "-b:a", "96k", str(target),
            ], check=True)
    if LICENSE.exists():
        shutil.copy(LICENSE, OUT / "LICENSE.md")
    print(f"wrote {len(NOTES)} samples to {OUT}")


if __name__ == "__main__":
    main()
