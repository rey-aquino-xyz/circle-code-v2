# Circle Code v2

A circular alternative to QR codes that carries a signed student ID, built for checking attendance at events where the internet is weak.

![Sample Circle code](circle-sample.png)

> **Status: prototype.** Tested only on computer-generated images. Not yet tested with real phone cameras.

## Features
- Circular design that can be read at any angle of rotation
- Reed-Solomon error correction (repairs up to 21 damaged bytes out of 118)
- Signed codes (ECDSA P-256) that expire, so they cannot be forged or reused later
- Works offline once the officer's device has the public keys
- Plain JavaScript with no runtime dependencies

## How it works
1. Each student's phone creates a key pair. The private key stays on the phone.
2. The phone signs the student number, event and time, and draws the result as a Circle code.
3. The officer's phone reads the code and checks the signature, event and time.
4. The officer compares the student's face with their photo.

A code is accepted within 2 minutes of its time, so a screenshot can still be passed on during that window. The photo check is what stops it.

### What a code contains (75 bytes)
| Field | Size |
| --- | --- |
| Format version | 1 byte |
| Student number (numeric) | 4 bytes |
| Event ID | 2 bytes |
| Time (seconds) | 4 bytes |
| Signature | 64 bytes |

## Usage
The browser must load the page over HTTPS (or localhost) for signing and the camera to work.

**Student phone**
```js
import { newStudentKeys, buildPayload } from './src/payload.js';
import { encodeSvg } from './src/encode.js';

const keys = await newStudentKeys();   // once; save in IndexedDB and register keys.publicKey
const bytes = await buildPayload({ studentNo: 202600001, eventId: 7 }, keys.privateKey);
document.querySelector('#code').innerHTML = encodeSvg(bytes, 320);   // redraw every 30 seconds
```

**Officer phone**
```js
import { decode } from './src/decode.js';
import { verifyPayload } from './src/payload.js';

// canvas holds the current camera frame
const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
const gray = new Uint8Array(width * height);
for (let i = 0; i < gray.length; i++)
  gray[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];

const bytes = decode(gray, width, height);       // null if no code is found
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
| `src/encode.js` | Draws the code as an SVG |
| `src/decode.js` | Finds and reads a code in a greyscale image |
| `src/payload.js` | Creates and verifies the signed data |
| `src/rs.js` | Error correction |
| `src/layout.js` | Ring geometry |
| `test/` | Tests and image simulation |

## Roadmap
- [ ] Test with real phone cameras and screens
- [ ] Web scanner and student pages
- [ ] Offline support and syncing

## Privacy
Do not commit student names, numbers, photos or keys to this repository.

## Credits
Thank you to **Jon**, the original writer of [Circle](https://github.com/rey-aquino-xyz/Circle), for the idea of a circular alternative to QR codes. This version is a new JavaScript implementation inspired by that work, with a different code layout that is not compatible with the original.

## License
MIT. See [LICENSE](LICENSE).
