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

**Light on dark.** A code may also be drawn the other way round: light cells and targets on a dark background. Readers must accept both.

**Styles (informative).** A writer may draw cells in any shape and in any two colours, as long as:
- each cell's mark covers its five sample points (the centre, ±5 units along the radius, and ±22% of the cell's angle). The reference writer offers arcs, separated segments, dots of radius 9, and runs of neighbouring dark cells joined with rounded ends;
- the darker colour is at most half as bright as the lighter one (brightness = 0.299 R + 0.587 G + 0.114 B);
- the targets and the free centre's edge are not covered. A logo stays inside the free centre.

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
1. Mark each pixel dark if it is darker than `ratio ×` the mean of the square around it. Three window sizes and ratios are tried in turn. If none finds a code, the same is tried with dark and light swapped, for light-on-dark codes.
2. Find the targets: a solid dark blob inside a dark ring with the same centre.
3. For every set of four targets of similar size, try each of the four rotations: map the canonical target centres onto the image with a perspective transform.
4. Sample every cell at five points and take the majority. Also record how clearly dark or light each cell was.
5. Try each level in the order M, L, Q, H. A level is accepted only if the error check passes and the data layer is valid.
6. If no level works, mark the least clear bytes as erased and try again. Never erase more than `parity − 16` bytes, so a damaged picture is not mistaken for a code.

## 6. Animated codes
A message too long for one code is split across frames that are shown in a loop. Every frame of one message uses the same level and the same mode (black and white, or colour).

**Frame data (kind 3)**

| Bytes | Field |
|---|---|
| 0 | `3` |
| 1–2 | Message ID (16 bits, big-endian, random per message) |
| 3 | Frame index, from 0 |
| 4 | Frame count, 1 to 255 |
| 5 … | Part of the stream |

**Stream.** Message length (32 bits, big-endian), then the CRC-32 of the message (IEEE 802.3, big-endian), then the message, then zeros up to `count × (data bytes − 5)`. Frame `i` carries the bytes from `i × (data bytes − 5)`. The reader collects frames in any order and checks the CRC once it has them all.

The count is the smallest that holds the stream. At level M a frame carries 70 bytes (black and white) or 143 (colour), so 255 frames carry up to 17,842 or 36,457 bytes.

**Reading (informative).** The reference collector keeps frames apart by mode, level, message ID and frame count, so two animated codes in view at once do not mix. If the CRC or the zero padding is wrong once all frames are in, it drops them and starts again. The reference generator takes the message ID from the CRC-32 of the mode, level and message, so showing the same message again gives the same ID.

## 7. Colour codes
Each cell shows one of four colours and holds two bits, so a code holds about twice as much. The geometry and the targets are unchanged: targets are dark on light paper, and colour codes are never drawn light on dark.

**Palette.** Value 0 is the paper, value 3 the ink, values 1 and 2 two colours. The reference writer uses:

| Value | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Colour | paper `#ffffff` | red `#e4002b` | blue `#0072ce` | ink `#141414` |

A writer may use another palette if the paper is its lightest colour, every two colours are at least 150 apart in RGB (Euclidean distance, 0 to 255 per channel), and the targets are at most half as bright as the paper (section 1). The reader learns the palette from the picture, so it needs no setting.

**Reference cells.** 16 cells show known values. In ring `i` = 1, 5, 9, 13 (g = 0, 1, 2, 3), the cell `round(count × (q/4 + g/16)) mod count` shows value `(q + g) mod 4`, for q = 0 … 3. So each of these rings holds all four colours a quarter turn apart, and each ring is a sixteenth of a turn on from the last.

**Data cells.** The other 928 cells, numbered as in section 1 with the reference cells skipped, hold 1,856 bits, or 232 bytes. Data cell `j` holds codeword bits `2j` (high) and `2j + 1` (low), each XOR the same bit of the colour mask. The colour mask comes from the shift register in section 2 with these seeds:

| Level | Parity bytes | Data bytes | Largest message | Bytes it can repair | Mask seed |
|---|---|---|---|---|---|
| L | 32 | 200 | 198 | 16 (7%) | `0x3A5C` |
| M | 84 | 148 | 146 | 42 (18%) | `0xB4E3` |
| Q | 116 | 116 | 114 | 58 (25%) | `0x6D19` |
| H | 154 | 78 | 76 | 77 (33%) | `0xC8F1` |

The data layer (section 4) is the same as for black and white codes.

**Reading (informative).** The reference reader takes each cell's colour as the average over its five sample points. The reference cells give a first guess of each palette colour (per colour and channel, the mean of the middle two of its four reference cells). If two guesses are closer than 24, or closer than three times the median distance of the reference cells from their guesses, the code is not a colour code. Otherwise, three rounds of k-means over all cells settle the four colours, each cell takes the nearest, and how much nearer it is than the second nearest says how clear the cell was. Error correction then works as in section 5. A greyscale picture cannot hold a colour code, so the reader only looks for them in colour pictures.

## 8. 3D-printed codes
These use the black and white format unchanged. A model is a square plate with the dark marks (cells and targets) raised on it; printed in a light and a dark filament, it reads like a printed code.

- The plate covers the code's square, 60 to 940 on both axes, and is `size` mm across (at least 30 mm, so a ring is at least 0.75 mm wide). The reference writer makes it 2 mm thick, with the marks 1 mm higher.
- Seen from above, the model looks like the picture: picture y runs down, model y runs up.
- Curves are made of straight pieces that stray at most 0.01 mm from the curve.
- Every raised part is a closed shell. Parts may touch but do not overlap, and none shares an edge with another, so the files need no repair.
- Logos are left out, and colour codes have no 3D form.

The reference writer makes binary STL (plate and marks in one file) and 3MF (plate and marks as two parts of one object, each with a colour, for printers with two filaments). With one filament, change to the dark one when the print reaches the top of the plate.
