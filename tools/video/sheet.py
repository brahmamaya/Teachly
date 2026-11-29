"""Contact sheet of a finished video: one picture a little after each caption starts, to check every step at a glance.
    python3 tools/video/sheet.py VIDEO.mp4 scenes.json OUT.jpg [delay]
"""
import json
import subprocess
import sys
import tempfile

from PIL import Image

video, scenes, out = sys.argv[1:4]
delay = float(sys.argv[4]) if len(sys.argv) > 4 else 2.4
times = [s['at'] + delay for s in json.load(open(scenes))]
ims = []
with tempfile.TemporaryDirectory() as d:
    for i, t in enumerate(times):
        f = f'{d}/{i}.jpg'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(t), '-i', video, '-frames:v', '1', '-vf', 'scale=480:-1', f], check=True)
        ims.append(Image.open(f).copy())
w, h = ims[0].size
cols = 4
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), 'white')
for i, im in enumerate(ims):
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out)
