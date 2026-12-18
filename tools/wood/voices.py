"""Pack 24 kHz mono takes named by dialogue ID. Pass a scratch directory outside the repo."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import yaml

root = Path(__file__).resolve().parents[2]
src = root / 'client/src/wood'
takes = Path(sys.argv[1])
rate = 24000
rng = np.random.default_rng(19)


def breath(x):
    # Keep consonant timing and the vowel envelope, replacing vocal pitch with air.
    size = 768
    window = np.hanning(size)
    x = np.pad(x, size)
    y = np.zeros_like(x)
    bins = np.fft.rfftfreq(size, 1 / rate)
    edges = np.unique(np.round(np.geomspace(4, len(bins), 32)).astype(int))
    for i in range(0, len(x) - size, size // 4):
        frame = slice(i, i + size)
        spectrum = np.fft.rfft(x[frame] * window)
        energy = np.add.reduceat(abs(spectrum) ** 2, edges[:-1])
        envelope = np.sqrt(energy / np.diff(edges))
        air = np.fft.rfft(rng.normal(size=size) * window)
        air *= np.interp(bins, (edges[:-1]+edges[1:])*rate/(2*size), envelope, left=0, right=0)
        air *= np.interp(bins, [0, 200, 1100, 3500, 7000, 12000], [0, .25, 1, .84, .31, 0])
        y[frame] += np.fft.irfft(air) * window
    return y[size:-size]


atlas = []
index = {}


def pack(name, shadow=False):
    path = takes / (name + '.wav')
    x, sr = sf.read(path)
    assert sr == rate and x.ndim == 1
    active = np.flatnonzero(abs(x) > .003)
    x = x[max(0, active[0]-960):active[-1]+2880]
    if shadow:
        x = breath(x)
    x *= np.minimum(1, np.minimum(np.arange(len(x)), np.arange(len(x))[::-1]) / 360)
    x = .87 * np.tanh(.15 * x / np.sqrt(np.mean(x*x)))
    atlas.append(np.zeros(int(rate * (.65 if shadow else .25))))
    cue = dict(start=sum(map(len,atlas))/rate, duration=len(x)/rate)
    atlas.append(x)
    return cue

for key, line in yaml.safe_load((src/'dialogue.yaml').read_text()).items():
    index[key] = dict(text=line['text'], **pack(key, line['speaker']=='Shadows'))
atlas.append(np.zeros(rate))
wav = takes/'wood.voice.wav'
sf.write(wav, np.concatenate(atlas), rate)
subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),'-b:a','96k',str(root/'client/assets/audio/wood.voice.mp3')], check=True)
(src/'takes.json').write_text(json.dumps(index, ensure_ascii=False, indent=2)+'\n')
