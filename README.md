# Circle Code v2

A circular 2D code, like a QR code but round, that stores 75 bytes and can be read from any angle. It is written in plain JavaScript with no runtime dependencies and runs in the browser or Node.js.

It also includes an optional signed-pass format. A pass shows who made the code and when, and the reader can check it without internet.

![Sample Circle code](circle-sample.png)

> **Status: prototype.** Tested only on computer-generated images. Not yet tested with real phone cameras.

## Features
- Round design that can be read at any rotation and at a tilt
- Holds 75 bytes: 1 format byte and 74 bytes of your own data
- Reed-Solomon error correction (repairs up to 21 damaged bytes out of 118)
- Reader finds the code anywhere in a camera frame and copes with uneven lighting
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

**1. The code** (`encode.js`, `decode.js`, `rs.js`, `layout.js`)
- The data sits in 14 rings of cells around the centre: 944 cells, or 118 bytes.
- 75 bytes are data and 43 are Reed-Solomon error correction.
- The bits are mixed with a fixed pattern so the picture never has large solid areas.
- Four bullseye targets, one near each corner, tell the reader where the code is, how it is turned and how it is tilted.
- The reader marks pixels as dark or light by comparing each one with the pixels around it. It then finds the four targets and maps every cell onto the image. Each cell is sampled 5 times and the majority wins. Finally the reader corrects errors and checks the format byte.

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
import { encodeSvg } from './src/encode.js';
import { decode } from './src/decode.js';

// Make a code
const data = new Uint8Array(75);
data[0] = 1;                                         // format version, must be 1
data.set(new TextEncoder().encode('hello'), 1);      // up to 74 bytes of your own
document.querySelector('#code').innerHTML = encodeSvg(data, 320);

// Read a code. canvas holds the current camera frame
const { data: rgba, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
const gray = new Uint8Array(width * height);
for (let i = 0; i < gray.length; i++)
  gray[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];

const bytes = decode(gray, width, height);           // the 75 bytes, or null if no code is found
```
Unused bytes are left as zeros. If your data can vary in length, store the length in one of your bytes.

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

**Officer phone** (`gray`, `width` and `height` are made as in [Usage](#usage))
```js
import { decode } from './src/decode.js';
import { verifyPayload } from './src/payload.js';

const bytes = decode(gray, width, height);
if (bytes) {
  const result = await verifyPayload(bytes, publicKeys, 7);   // publicKeys: Map of studentNo -> key
  console.log(result.ok ? 'Accepted' : result.why, result.studentNo);
}
```

## Test results
Simulated camera images, compared with QR codes holding the same 75 bytes (level M, read with ZXing).

| Condition | Circle | QR |
| --- | --- | --- |
| Clean, upright | 500/500 | 500/500 |
| Everyday angles and lighting | 500/500 | 498/500 |
| Tilted 55 degrees | 99/100 | 99/100 |
| Strong glare | 100/100 | 100/100 |
| Heavy blur | 82/100 | 100/100 |
| 5% of code covered | 97/100 | 89/100 |
| 12% of code covered | 1/100 | 1/100 |

Circle is weaker than QR in heavy blur. It also uses more error correction than the QR codes it was compared with.

## Running the tests
Needs Node.js 22, Python 3, and the Python packages `numpy` and `opencv-python`.
```bash
npm install
pip install numpy opencv-python
npm test
```
The tests take several minutes.

## Project structure
| File | Purpose |
| --- | --- |
| `src/encode.js` | Draws 75 bytes as an SVG code |
| `src/decode.js` | Finds and reads a code in a greyscale image |
| `src/rs.js` | Error correction |
| `src/layout.js` | Ring geometry |
| `src/payload.js` | Creates and verifies signed passes (optional) |
| `test/` | Tests and image simulation |

## Roadmap
- [ ] Test with real phone cameras and screens
- [ ] Web scanner and student pages
- [ ] Offline support and syncing

## Privacy
Do not commit personal data, photos or private keys to this repository. For the attendance example, that includes student names and numbers.

## Credits
Thank you to **Jon**, the original writer of [Circle](https://github.com/rey-aquino-xyz/Circle), for the idea of a circular alternative to QR codes. This version is a new JavaScript implementation inspired by that work, with a different code layout that is not compatible with the original.

## License
MIT. See [LICENSE](LICENSE).
