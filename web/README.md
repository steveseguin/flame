# FLAME MP3 Studio

Browser-local, fixed-bitrate MP3 encoding powered by the FLAME fork at
`28370fe33d6177208f731a3ef1f290605d117a04`. The browser decodes the input and a
dedicated worker runs the C encoder through WebAssembly. No audio is sent to a
server. The worker can be canceled. Select multiple tracks to apply the same settings and download them individually or in one ZIP. Files are decoded one at a time, and failed tracks do not stop the rest. The MP3 carries an Info/LAME seek and
delay/padding header when the bitrate leaves room for it.

Select any standard MPEG-1 Layer III CBR bitrate from 32–320 kbps. The encoder
uses quality 0, joint stereo or mono, and the original FLAME CBR defaults; it
does not enable experimental tuning switches. High-effort mode minimizes the
encoder's quality/speed trade-off but is not a claim of perceptual superiority on
all material. The FLAME quantizer falls back to the standard CBR path over
160 kbps per output channel. The Mono control averages the two input channels;
it can cancel out-of-phase content. Start with 80–96 kbps for stereo speech or
64 kbps mono when stereo is not important.

Auto preserves 44.1/48 kHz for recognized WAV/FLAC and uses 48 kHz otherwise.
Explicit rates let you avoid unnecessary resampling for other inputs. Only mono
and stereo inputs that the browser can decode are supported. The browser must
decode the input before encoding, so split exceptionally long audio first.

## Build

Use Emscripten 4.0.23, GNU make, and a shell. Run `./build.sh` from this directory to regenerate the checked-in GitHub Pages assets in `../docs`. The script uses the encoder in the parent checkout unless given a different checkout as its argument.
Serve the generated `docs` folder using HTTP(S), with `.wasm` served as
`application/wasm`. There are no runtime package or CDN dependencies.

Run `node --test test/encoder.test.mjs` after building. The tests check the
actual Wasm encoder's MP3 frame structure, bitrate, rate, channel mode and
seek header. They are not listening tests.

The FLAME source is distributed with its existing notices and license; see
`../COPYING`. The application-specific files in `app/`, `test/`
and `build.sh` are licensed under LGPL-2.0-or-later.

The editable Open Graph artwork is in `app/share.svg`; the checked-in PNG is rendered from it.
