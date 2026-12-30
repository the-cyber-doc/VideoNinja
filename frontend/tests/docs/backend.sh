#!/bin/sh
# Backend for the user guide's screenshots (playwright.docs.config.ts): a throwaway instance
# in frontend/.docs/ (database with the public test admin of tools/make-dev-db.py, its own
# key, media, uploads), tusd and the encoder running in the app, output in .docs/server.log.
# Also the sample clips the guide shows (synthetic: no real person, nothing copyrighted).
# PYTHON: interpreter with server/requirements.txt (default: server/.venv).
set -eu
port=$1
tusd_port=$2
dir="$(pwd)/.docs"
server="$(cd ../server && pwd)"
python=${PYTHON:-$server/.venv/bin/python}

rm -rf "$dir"
mkdir -p "$dir/clips"
"$python" -c "import base64, os; print(base64.b64encode(os.urandom(32)).decode())" > "$dir/key"
"$python" ../tools/make-dev-db.py --db "$dir/videoninja.db" --key "$dir/key" > /dev/null

# Sample clips: a coloured gradient, a moving square, a title and the time (VP9, 25 fps).
font=${DOCS_FONT:-/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf}
clip() { # name, seconds, first colour, second colour, title
	ffmpeg -hide_banner -loglevel error -y \
		-f lavfi -i "gradients=s=1280x720:c0=$3:c1=$4:speed=0.02:d=$2,format=yuv420p" \
		-vf "drawbox=x='580+360*sin(t)':y=300:w=120:h=120:color=0xf2c14e@0.85:t=fill,drawtext=fontfile=$font:text='$5':fontcolor=white:fontsize=60:x=(w-tw)/2:y=120,drawtext=fontfile=$font:text='%{pts\:hms}':fontcolor=white@0.8:fontsize=36:x=(w-tw)/2:y=h-120" \
		-c:v libvpx-vp9 -b:v 500k -r 25 -t "$2" "$dir/clips/$1"
}
clip 2026-03-14_dojo_gyokko.webm 60 0x1d2b3a 0x6b3a2a 'Sample video'
clip 2025-11-02_seminar_kukishinden.webm 45 0x16302b 0x3a2a6b 'Sample video'
clip 2024-06-21_sanshin_outdoor.webm 40 0x2b1d3a 0x2a6b4a 'Sample video'
clip 2023-09-09_taikai.webm 30 0x3a1d1d 0x2a4a6b 'Sample video'
clip 2022-04-30_keiko.webm 20 0x1d3a3a 0x6b5a2a 'Sample video'
clip 2026-12-28_new_clip.webm 30 0x2a2a3a 0x6b2a4a 'Sample video' # the upload page's, never uploaded

cd "$server"
VIDEONINJA_DB="$dir/videoninja.db" VIDEONINJA_DB_KEY_FILE="$dir/key" \
	VIDEONINJA_APP_PORT="$port" VIDEONINJA_TUSD_PORT="$tusd_port" VIDEONINJA_X265_PRESET=ultrafast \
	exec "$python" -m uvicorn app.main:app --port "$port" > "$dir/server.log" 2>&1
