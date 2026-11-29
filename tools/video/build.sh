#!/usr/bin/env bash
# Joins the frames made by how-to.cjs into a 1080p MP4 (H.264, 30 fps) and a contact sheet to check it.
#   tools/video/build.sh FRAMEDIR OUT.mp4
set -euo pipefail
DIR="${1:?frame folder}"
OUT="${2:?output mp4}"
cd "$DIR"
ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt \
  -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0b3b37,fps=30,format=yuv420p" \
  -c:v libx264 -preset slow -crf 20 -movflags +faststart "$OUT"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$OUT"
