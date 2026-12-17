# Circle Code v2

A circular 2D code, like a QR code but round, that can be read from any angle. One code stores up to 100 bytes in black and white, or 198 in four colours. Longer messages can be shown as an animated code, and any black and white code can be exported as a 3D-printable model. It is written in plain JavaScript with no runtime dependencies and runs in the browser or Node.js.

It also includes an optional signed-pass format. A pass shows who made the code and when, and the reader can check it without internet.

![Sample Circle code](circle-sample.png)

> **Status: prototype.** Tested only on computer-generated images. Not yet tested with real phone cameras.

## Features
- Round design that can be read at any rotation and at a tilt
- Four error correction levels: from 100 bytes that survive 7% damage, to 38 bytes that survive 33%
- The reader marks the bytes it could not see clearly as missing, and missing bytes cost half as much to repair as wrong ones. With 12% of the code covered, it reads 84 codes in 100 (QR: none)
- Reader finds the code anywhere in a camera frame and copes with uneven lighting
- Custom styling: any colours (including a light code on a dark background), four cell shapes, and a logo in the empty centre. Styles the reader cannot cope with are refused
- Colour codes: four colours, two bits a cell, about twice the data. The reader learns the colours from reference cells in each picture
- Animated codes: messages of up to 17 KB (36 KB in colour) split across frames shown in a loop; the reader collects them in any order
- 3D-printable models (STL and 3MF): the marks raised on a base plate, for two filaments
- A web generator that checks every code with the real decoder before you download it, and a phone scanner
- Optional signed passes (ECDSA P-256) that expire and can be checked offline
- Plain JavaScript with no runtime dependencies

## What it can be used for
Circle Code is a general way to pass a small amount of data from a screen or a printout to a camera. Some examples:
- Check-in and attendance where the internet is weak (worked example below)
- Tickets and passes that expire after a short time
- Sending a short ID, token or key from one device to another
- Tags on printed items

## How it works
The project has two layers. You can use the first one on its own.

**1. The code** (`encode.js`, `decode.js`, `data.js`, `rs.js`, `layout.js`)
- The data sits in 14 rings of cells around the centre: 944 cells, or 118 bytes.
- Those bytes are split between data and Reed-Solomon error correction. The level sets the split:

  | Level | Largest message | Damage it repairs |
  | --- | --- | --- |
  | L | 100 bytes | 7% |
  | M (default) | 73 bytes | 18% |
  | Q | 56 bytes | 25% |
  | H | 38 bytes | 33% |

- The bits are mixed with a fixed pattern so the picture never has large solid areas. Each level has its own pattern, so the reader can tell the levels apart.
- Four bullseye targets, one near each corner, tell the reader where the code is, how it is turned and how it is tilted.
- The reader marks pixels as dark or light by comparing each one with the pixels around it. It then finds the four targets and maps every cell onto the image. Each cell is sampled 5 times and the majority wins, and the reader notes how clear each cell was. It then corrects errors. If that fails, it marks the least clear bytes as missing and tries again.

The exact format is in [FORMAT.md](FORMAT.md).

**2. Signed passes** (`payload.js`, optional)
A 75-byte pass made with Web Crypto. The private key is created on the device and cannot be exported. Anyone who has the matching public key can check the pass offline.

| Field | Size | Name in the code |
| --- | --- | --- |
| Format version | 1 byte | |
| Holder ID (number) | 4 bytes | `studentNo` |
| Context ID, such as an event or door | 2 bytes | `eventId` |
| Time (seconds) | 4 bytes | `time` |
| Signature | 64 bytes | |

`verifyPayload` rejects a pass if the holder is unknown, the signature is wrong, the context does not match, or the time is more than 2 minutes away from now. The field names come from the attendance example, but any 32-bit ID and 16-bit context will work.

## Usage
The browser must load the page over HTTPS (or localhost) for signing and the camera to work.

### Store and read any data
```js
import { toSvg, read, capacity } from './src/index.js';

// Make a code. The message can be a string or a Uint8Array.
document.querySelector('#code').innerHTML = toSvg('hello', { level: 'M', size: 320 });
capacity('M');                                       // 73: the longest message at this level

// Read a code. canvas holds the current camera frame
const found = read(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
if (found) console.log(new TextDecoder().decode(found.bytes), found.level);   // null if no code is found
```
`read` also takes a greyscale image: `read(gray, width, height)`, with one brightness value per pixel. It finds the level by itself, and reads light codes on dark backgrounds too. The result also gives the four target positions in pixels (`found.targets`).

### Style a code
```js
toSvg('hello', {
  color: '#1a3c8f',        // the cells
  background: '#fdf6e3',   // the paper
  accent: '#c62828',       // the four targets (default: color)
  shape: 'rounded',        // 'arc' (default), 'segment', 'dot' or 'rounded'
  logo: 'data:image/png;base64,...',   // drawn in the empty centre; covers no data
  logoSize: 0.8,           // 0 to 1 of the free centre
});
checkStyle({ color: '#999999' });   // ['color #999999 and background #fff are too close in brightness ...']
```
The darker colour must be at most half as bright as the lighter one. `toSvg` refuses styles that break this, and `checkStyle` lists the problems without drawing.

Through the camera simulation, every shape reads as well as the default in everyday conditions, at 45 degrees, at 220 px and at low contrast. In heavy blur, arc holds up best (81/100), then segment (76), rounded (75) and dot (64). A light code on a dark background reads 47/100 in heavy blur. Run `npm run bench:styles` to measure again.

### Colour codes
```js
toSvg(longerMessage, { mode: 'color', level: 'M' });   // up to 146 bytes at level M
capacity('M', 'color');                                 // 146
read(imageData).mode;                                   // 'color' or 'mono'
```
Cells are white (the paper), red, blue or ink. Sixteen reference cells show each colour, so the reader learns how they look under the current light and camera. A custom `palette: [paper, colour, colour, ink]` also works if the colours are far enough apart. Colour codes need a colour picture: `read(gray, width, height)` cannot read them.

### Animated codes
```js
import { toAnimatedSvg, toFrames, FrameCollector } from './src/index.js';

const svg = toAnimatedSvg(bigMessage, { level: 'M', fps: 5 });  // one SVG that loops through the frames
const frames = toFrames(bigMessage, { level: 'M' });             // or one SVG per frame, to show your own way

const collector = new FrameCollector();                          // on the reading side
const found = read(frameImage);
const progress = collector.add(found);         // null if found is not a frame
if (progress?.message) console.log('whole message:', progress.message);
else if (progress) console.log(`${progress.have} of ${progress.count} frames`);
```
Each frame carries 70 bytes at level M (143 in colour). The message ends with a CRC-32 check, so frames from different codes never mix into a wrong message.

### 3D-printable codes
```js
import fs from 'node:fs';
import { toStl, to3mf } from './src/index.js';

fs.writeFileSync('code.stl', toStl('hello', { size: 50 }));    // 50 mm plate, 2 mm thick, marks 1 mm high
fs.writeFileSync('code.3mf', to3mf('hello', { size: 50, shape: 'dot' }));
```
Print the plate in a light filament and the marks in a dark one: either change filament when the print reaches 2 mm, or use the 3MF, which keeps the plate and the marks as two parts with their own colours. Every part is a closed shell, and a test renders the model's top view and reads it back. Black and white codes only; logos are left out.

## Web pages
`web/index.html` is a generator. Type a message and choose black and white or four colours, the level, shape, colours and logo. Each change re-runs a press check: the real decoder reads four simulated prints (clean, turned, small and blurred), and the code is marked OK to print only when all four read. Download as SVG or PNG, or as a 3D model. Turn on Animate for messages too long for one code: the press check then also collects every frame, and Present shows the animation full screen.

`web/scan.html` is a scanner. It reads codes from the camera or from a picture, marks the four targets it found, and lists each read with Copy and Open link buttons. It collects the frames of animated codes and shows the message once they are all in. Decoding happens on the device, in a Web Worker; nothing is uploaded.

To run them on your computer:
```bash
npm run serve                 # http://localhost:8080/web/
npm run serve -- --port 8090  # if port 8080 is taken
```
Cameras only work on HTTPS pages or on localhost. To test on an Android phone over USB, run `adb reverse tcp:8080 tcp:8080` and open `http://localhost:8080/web/` on the phone. For any phone, host the repository on GitHub Pages (Settings → Pages → deploy from the `main` branch, root folder), then open `/web/` on the published site.

## Example: offline event attendance
The signed passes were first built for checking attendance at events where the internet is weak.

1. Each student's phone creates a key pair. The private key stays on the phone.
2. The phone signs the student number, event and time, and draws the result as a Circle code.
3. The officer's phone reads the code and checks the signature, event and time.
4. The officer compares the student's face with their photo.

A code is accepted within 2 minutes of its time, so a screenshot can still be passed on during that window. The photo check is what stops it.

**Student phone**
```js
import { newStudentKeys, buildPayload } from './src/payload.js';
import { encodeSvg } from './src/encode.js';

const keys = await newStudentKeys();   // once; save in IndexedDB and register keys.publicKey
const bytes = await buildPayload({ studentNo: 202600001, eventId: 7 }, keys.privateKey);
document.querySelector('#code').innerHTML = encodeSvg(bytes, 320);   // redraw every 30 seconds
```

**Officer phone** (canvas holds the current camera frame)
```js
import { read } from './src/decode.js';
import { verifyPayload } from './src/payload.js';

const found = read(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
if (found) {
  const result = await verifyPayload(found.data, publicKeys, 7);   // publicKeys: Map of studentNo -> key
  console.log(result.ok ? 'Accepted' : result.why, result.studentNo);
}
```

## Test results
Simulated camera images, compared with QR codes holding the same 75 bytes (level M, read with ZXing).

| Condition | Circle | QR |
| --- | --- | --- |
| Clean, upright | 500/500 | 500/500 |
| Everyday angles and lighting | 500/500 | 498/500 |
| Tilted 55 degrees | 99/100 | 98/100 |
| Strong glare | 100/100 | 100/100 |
| Heavy blur | 81/100 | 100/100 |
| 5% of code covered | 97/100 | 89/100 |
| 12% of code covered | 84/100 | 0/100 |

Circle is weaker than QR in heavy blur. It also uses more error correction than the QR codes it was compared with. With 12% of the code covered, Circle used to read 1 code in 100. Marking unclear bytes as missing raised that to 84.

**Colour codes.** The same simulation in colour, with a random colour cast and loss of colour added to every picture, plus two harder cases. Each code is filled to its limit with random bytes (`npm run bench:color`).

| Condition | Black and white, M (73 bytes) | Colour, M (146 bytes) | Colour, H (76 bytes) |
| --- | --- | --- | --- |
| Everyday angles and lighting | 100/100 | 100/100 | 100/100 |
| Tilted 55 degrees | 99/100 | 99/100 | 99/100 |
| Small, 220 px | 100/100 | 100/100 | 100/100 |
| Heavy blur | 85/100 | 82/100 | 82/100 |
| Strong glare | 100/100 | 99/100 | 99/100 |
| 12% of code covered | 81/100 | 75/100 | 78/100 |
| Low contrast | 100/100 | 100/100 | 100/100 |
| Strong colour cast | 100/100 | 100/100 | 100/100 |
| Faded colours (35% left) | 100/100 | 100/100 | 100/100 |

No code in this run was read wrong, and 600 pictures with real targets but random colour cells gave no false reads. Real printers, screens and cameras shift colours in ways this simulation does not, so colour codes need testing on real devices before they are relied on.

## Running the tests
Needs Node.js 22, Python 3, and the Python packages `numpy` and `opencv-python`.
```bash
npm install
pip install numpy opencv-python
npm test
```
The tests take several minutes. `npm run bench:styles` and `npm run bench:color` compare cell shapes, and colour against black and white, through the same camera simulation.

## Project structure
| File | Purpose |
| --- | --- |
| `src/index.js` | Everything a program needs, in one import |
| `src/encode.js` | Draws a code as an SVG, including animated codes |
| `src/decode.js` | Finds and reads a code in a camera image |
| `src/data.js` | What the data bytes mean: messages, raw bytes, frames |
| `src/frames.js` | Splits long messages into frames, and puts them back together |
| `src/model.js` | 3D models: STL and 3MF |
| `src/rs.js` | Error correction, with support for missing bytes |
| `src/layout.js` | Ring geometry, error correction levels and colour reference cells |
| `src/style.js` | Checks that a colour scheme can be read |
| `src/payload.js` | Creates and verifies signed passes (optional) |
| `web/` | Generator and scanner pages |
| `tools/serve.mjs` | Local web server for the pages |
| `PRODUCT.md`, `DESIGN.md` | Who the pages are for, and their visual system |
| `FORMAT.md` | The exact format, for other readers and writers |
| `test/` | Tests and image simulation |

## Roadmap
- [x] Error correction levels, and repairing bytes the reader could not see clearly
- [x] Custom styling: colours, cell shapes and a logo in the centre
- [x] Web generator and scanner
- [ ] Test with real phone cameras and screens
- [x] Colour codes: four colours per cell, about twice the data
- [x] Animated codes: longer messages split across frames
- [x] 3D-printable codes
- [ ] iOS and Android SDKs
- [ ] Student pages and offline syncing for the attendance example

## Privacy
Do not commit personal data, photos or private keys to this repository. For the attendance example, that includes student names and numbers.

## Credits
Thank you to **Jon**, the original writer of [Circle](https://github.com/rey-aquino-xyz/Circle), for the idea of a circular alternative to QR codes. This version is a new JavaScript implementation inspired by that work, with a different code layout that is not compatible with the original.

## License
MIT. See [LICENSE](LICENSE).
