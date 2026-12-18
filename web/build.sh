#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
src="$(cd "${1:-..}" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dist="$root/../docs"
mkdir -p "$dist"
cp -a "$src/lame" "$work/lame"
(
  cd "$work/lame"
  chmod +x configure config.guess config.sub install-sh missing depcomp compile
  emconfigure ./configure --disable-shared --enable-static --disable-frontend \
    --disable-decoder --disable-dependency-tracking --disable-nasm --disable-gtktest \
    CFLAGS="-O3" > "$work/configure.log" 2>&1 || { tail -60 "$work/configure.log"; exit 1; }
  emmake make -C libmp3lame -j"${JOBS:-4}"
)
emcc -O3 -I"$src/lame/include" app/encoder.c "$work/lame/libmp3lame/.libs/libmp3lame.a" \
  --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sSTACK_SIZE=8388608 -sMALLOC=emmalloc \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF32 \
  -sEXPORTED_FUNCTIONS='["_flame_open","_malloc","_free","_lame_encode_buffer_ieee_float","_lame_encode_flush","_lame_get_lametag_frame","_lame_close"]' \
  -o "$dist/flame.mjs"
cp app/{index.html,style.css,studio.mjs,worker.mjs,encode.mjs,rates.mjs,zip.mjs,favicon.svg,share.png,sitemap.xml} "$dist"/
cp "$src/COPYING" "$dist/COPYING"
