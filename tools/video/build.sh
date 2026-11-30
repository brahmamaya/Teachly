#!/usr/bin/env bash
# Joins the frames made by a video script into an MP4 (H.264, 30 fps), sped up a little, with the original music.
#   tools/video/build.sh FRAMEDIR OUT.mp4            (SPEED=1.25 RES=3840x2160 BPM=112 by default)
set -euo pipefail
DIR="${1:?frame folder}"
OUT="${2:?output mp4}"
SPEED="${SPEED:-1.25}"
RES="${RES:-3840x2160}"
W="${RES%x*}"; H="${RES#*x}"
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
( cd "$DIR" && ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt \
  -vf "setpts=PTS/${SPEED},scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,unsharp=5:5:0.55:5:5:0,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=white,fps=30,format=yuv420p" \
  -c:v libx264 -preset medium -crf 18 -profile:v high -level 5.1 -movflags +faststart "$TMP/video.mp4" )
DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TMP/video.mp4")"
# the steps come sooner when the video is faster: the music's little "bloop" follows them
python3 - "$DIR/scenes.json" "$SPEED" "$TMP/scenes.json" <<'PY'
import json, sys
sc = json.load(open(sys.argv[1])); k = float(sys.argv[2])
json.dump([{**s, 'at': s['at'] / k} for s in sc], open(sys.argv[3], 'w'))
PY
BPM="${BPM:-112}" python3 "$HERE/music.py" "$DUR" "$TMP/scenes.json" "$TMP/music.wav"
ffmpeg -y -loglevel error -i "$TMP/video.mp4" -i "$TMP/music.wav" -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration,size:stream=width,height -of default=nw=1 "$OUT"
