# Circle Code format, version 2

This is the exact layout of a Circle code. The JavaScript in `src/` is the reference implementation; other readers and writers (such as the mobile SDKs) must match it.

Sections marked **planned** describe features that are designed but not built yet. They may still change.

A code is built in three steps:
1. **Data layer:** the content is packed into data bytes. The first byte says what kind of code it is.
2. **Error correction:** Reed-Solomon parity bytes are added.
3. **Symbol:** the bytes are scrambled with a mask and drawn as cells in rings.

## 1. Geometry
All sizes are in units on a 1000 × 1000 canvas with the centre at (500, 500). The visible code is the square from 60 to 940 on both axes. Angles start at the +x axis and grow towards +y, so they turn clockwise on screen.

**Rings.** There are 14 rings. Ring `i` (0 = innermost) has its centre line at radius `95 + 22·i` and is 22 units wide. It holds `floor(2π·r / 22)` cells of equal angle. Cell `k` of a ring covers the angles `[2πk/count, 2π(k+1)/count)`.

| Ring | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cells | 27 | 33 | 39 | 45 | 52 | 58 | 64 | 71 | 77 | 83 | 89 | 96 | 102 | 108 |

**Cell order.** Cells are numbered ring by ring from the inside out, and by angle within a ring: 944 cells in all.

**Targets.** Four bullseyes centred at (500 ± 318, 500 ± 318). Each is a dark disc of radius 40, a light disc of radius 28 and a dark disc of radius 16. They tell the reader the position, tilt and rotation of the code.

**Free centre.** The disc inside radius 84 holds no data. It may contain a logo.

**Background.** Everything else in the square is light.

## 2. Symbol (black and white)
Each cell holds one bit: 1 = dark, 0 = light.

The codeword (data followed by parity, 118 bytes) is read as a bit string, most significant bit of each byte first. Cell `i` shows codeword bit `i` XOR mask bit `i`. 118 × 8 = 944, so every cell is used.

**Mask.** The mask comes from a 16-bit shift register. Starting from the level's seed `s`, each step computes
```
bit = (s ^ (s >> 2) ^ (s >> 3) ^ (s >> 5)) & 1
s   = (s >> 1) | (bit << 15)
```
and the mask bit is `s & 1`, taken after the step. Each level has its own seed, so a code read with the wrong level fails the error check instead of returning wrong data.

## 3. Error correction
Reed-Solomon over GF(256) with the primitive polynomial `0x11d` (x⁸ + x⁴ + x³ + x² + 1). The generator polynomial has the roots α⁰ … α^(nsym−1), with α = 2. There is one block: the data bytes are followed by `nsym` parity bytes.

| Level | Parity bytes | Data bytes | Largest message | Bytes it can repair | Mask seed |
|---|---|---|---|---|---|
| L | 16 | 102 | 100 | 8 (7%) | `0x1D2B` |
| M | 43 | 75 | 73 | 21 (18%) | `0xACE1` |
| Q | 60 | 58 | 56 | 30 (25%) | `0x5E37` |
| H | 78 | 40 | 38 | 39 (33%) | `0x9C4F` |

M is the default. A reader that knows which bytes are unreliable can mark them as erased: `2 × errors + erasures ≤ parity bytes` can be repaired.

## 4. Data layer
Byte 0 of the data says what the code holds. Any other value is invalid, and readers must reject it.

| Byte 0 | Kind | Layout of the remaining bytes |
|---|---|---|
| `1` | Raw | Application bytes, used as they are. All the rest of the data. |
| `2` | Message | Byte 1 = length `n`. Bytes 2 … n+1 = the message. All later bytes must be 0. |
| `3` | Frame | One part of an animated code. See section 6. |

A version 1 code is a level M code of kind Raw. The signed passes in `src/payload.js` are this kind (74 application bytes).

## 5. Reading (informative)
This is how the reference reader works. Other readers may work differently if they accept the same codes.
1. Mark each pixel dark if it is darker than `ratio ×` the mean of the square around it. Three window sizes and ratios are tried in turn.
2. Find the targets: a solid dark blob inside a dark ring with the same centre.
3. For every set of four targets of similar size, try each of the four rotations: map the canonical target centres onto the image with a perspective transform.
4. Sample every cell at five points and take the majority. Also record how clearly dark or light each cell was.
5. Try each level in the order M, L, Q, H. A level is accepted only if the error check passes and the data layer is valid.
6. If no level works, mark the least clear bytes as erased and try again. Never erase more than `parity − 16` bytes, so a damaged picture is not mistaken for a code.

## 6. Animated codes (planned)
A message too long for one code is split across frames that are shown in a loop. Every frame of one message uses the same level.

**Frame data (kind 3)**

| Bytes | Field |
|---|---|
| 0 | `3` |
| 1–2 | Message ID (16 bits, big-endian, random per message) |
| 3 | Frame index, from 0 |
| 4 | Frame count, 1 to 255 |
| 5 … | Part of the stream |

**Stream.** Message length (32 bits, big-endian), then the CRC-32 of the message (IEEE 802.3, big-endian), then the message, then zeros up to `count × (data bytes − 5)`. Frame `i` carries the bytes from `i × (data bytes − 5)`. The reader collects frames in any order and checks the CRC once it has them all.

## 7. Colour codes (planned)
Each cell shows one of four colours and holds two bits, so a code holds about twice as much. The geometry and targets are unchanged, and targets stay black and white.

- 16 cells are reference cells with known colours. The reader learns from them how each colour looks under the current light and camera. Their positions are spread across the rings and around the circle.
- The other 928 cells hold 1,856 bits, or 232 bytes. They are numbered as in section 1 with the reference cells skipped. The first bit of each pair is the high bit.
- The colour symbol is the 2-bit value XOR 2 bits of the colour mask.

| Level | Parity bytes | Data bytes | Bytes it can repair |
|---|---|---|---|
| L | 32 | 200 | 16 (7%) |
| M | 84 | 148 | 42 (18%) |
| Q | 116 | 116 | 58 (25%) |
| H | 154 | 78 | 77 (33%) |

The palette, the reference cell positions and the mask seeds will be fixed when colour codes are built and tested.

## 8. 3D-printed codes (planned)
These use the black and white format unchanged: dark cells and targets are raised above a light base. They need no format change.
