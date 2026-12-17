# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Plain static HTML, CSS and JavaScript with no build step and no runtime dependencies, matching the library. Pages import `src/index.js` directly as ES modules. Hosting: GitHub Pages from this repository (HTTPS, so phone cameras work); enabling it needs the owner's go-ahead.

## Users

- **Developers** evaluating Circle Code before using the library: they want to see what the format can hold, how robust it is, and what the API returns.
- **Organisers** (events, classes, small teams) who want to make codes for tickets, check-ins, posters and labels without writing code, and to check them with a phone.

## Product Purpose

Circle Code is a circular 2D code, like a QR code but round, that stores up to 100 bytes and reads at any angle. The web pages let people make a code, style it, confirm it still reads, download it, and scan codes with a phone camera. Success: a code made on the generator scans first time on a real phone.

## Positioning

- Round symbol with four bullseye targets, readable at any rotation and tilt.
- Error correction levels L/M/Q/H, and a reader that treats unclear bytes as missing, which survives covered codes that QR cannot (12% covered: 84/100 vs 0/100 in simulation).
- Optional signed passes (ECDSA P-256) that can be checked offline.
- Plain JavaScript, no dependencies; the same code runs in the page and in Node.

## Operating Context

- Generator: desktop or laptop browser, making codes for print or screens.
- Scanner: phone browser at events or in rooms with weak internet, often in mixed indoor light, pointed at a phone screen or a printout.
- Codes are read by the library's own decoder; the generator can run the real decoder on its own output.

## Capabilities and Constraints

- Levels: L 100 bytes, M 73, Q 56, H 38 (message bytes).
- Styling: colour, background, target accent colour, shapes arc/segment/dot/rounded, logo in the free centre (small: radius 84 of 1000 units). Light-on-dark codes read. Low-contrast schemes are refused by `checkStyle`.
- Status: prototype, tested on simulated camera images only; not yet on real phones.
- Colour codes: four colours per cell (paper, red, blue, ink), about twice the data; the reader calibrates from 16 reference cells. Measured in a colour camera simulation only.
- Animated codes: long messages split across frames shown in a loop; the scanner collects frames in any order and checks a CRC-32.
- 3D-printable models: STL and 3MF, marks raised 1 mm on a 2 mm plate, black and white codes only.
- Planned, not built: native iOS and Android SDKs, and tests with real phone cameras. Pages must not present these as available.

## Brand Commitments

- Name: "Circle Code". Credit to Jon, writer of the original Circle, for the idea.
- The code's own look (black bullseye targets, rings of cells) is the product's most recognisable asset.

## Evidence on Hand

- Simulation results in README.md (test table) and `npm run bench:styles`.
- `circle-sample.png` sample code.
- No customers, testimonials, real-phone results or adoption figures exist; none may be invented.

## Product Principles

1. A code that does not scan is a failure: show readability before style.
2. Honest about status: prototype numbers are simulation numbers.
3. No dependencies and no build step; anything the pages do, the library can do.
4. Works offline and on a phone, where the scanning happens.

## Accessibility & Inclusion

Pages are keyboard usable and readable at WCAG AA contrast. The scanner gives results as text, not only as sound or vibration.
