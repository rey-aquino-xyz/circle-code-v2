---
name: Circle Code
description: The press proof. A generator that proves a code reads before it is printed, and a scanner in a dark viewing booth.
colors:
  proof-paper: "#ffffff"
  make-ready-grey: "#dededb"
  make-ready-line: "#c4c4c0"
  registration-black: "#141414"
  ink-secondary: "#4b4b48"
  ink-tertiary: "#74746f"
  process-cyan: "#0090cf"
  process-magenta: "#d1006c"
  process-yellow: "#ffe000"
  booth: "#1c1c1b"
  booth-raised: "#2a2a28"
  booth-line: "#464642"
  booth-ink: "#ededea"
  booth-ink-secondary: "#acaca6"
  reversed-ink-secondary: "#cfcfca"
  booth-alert: "#ff7ab6"
  camera-black: "#000000"
  code-red: "#e4002b"
  code-blue: "#0072ce"
typography:
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.08em"
  data:
    fontFamily: "ui-monospace, Cascadia Mono, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  none: "0px"
spacing:
  unit: "8px"
  gutter: "24px"
  sheet-x: "40px"
components:
  button-primary:
    backgroundColor: "{colors.registration-black}"
    textColor: "{colors.proof-paper}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.process-magenta}"
  button-secondary:
    backgroundColor: "{colors.proof-paper}"
    textColor: "{colors.registration-black}"
    rounded: "{rounded.none}"
    height: "44px"
  choice-cell-selected:
    backgroundColor: "{colors.registration-black}"
    textColor: "{colors.proof-paper}"
    rounded: "{rounded.none}"
  input:
    backgroundColor: "{colors.proof-paper}"
    textColor: "{colors.registration-black}"
    rounded: "{rounded.none}"
    padding: "10px 12px"
  signoff-ok:
    backgroundColor: "{colors.registration-black}"
    textColor: "{colors.proof-paper}"
    rounded: "{rounded.none}"
  slip:
    backgroundColor: "{colors.proof-paper}"
    textColor: "{colors.registration-black}"
    rounded: "{rounded.none}"
---

# Design System: Circle Code

## Overview

Circle Code's pages are a press proof. The code's four bullseyes are its registration marks, a colour bar checks contrast, and the sign-off stamp is the real decoder reading the proof. The generator sits on a neutral make-ready grey like a sheet on a press-check desk. The scanner is a dark viewing booth where the camera image is the only bright thing, and each read prints onto a white slip.

Key characteristics:
- Every mark carries data: slug lines list the real settings, colour-bar patches show real brightness, press-check prints are what the decoder actually saw.
- Hairline rules and crop marks, one device pixel where the screen allows.
- No rounded corners anywhere. The code's circles are the only curves.
- Two type sizes. Rank comes from weight, case and reversal (black fill, white type).

## Colors

### Primary
- **Registration black** (`#141414`): all type, rules, marks, the primary button and selected cells. Reversal (black fill, paper type) is the strongest state on the page.

### Secondary
- **Process magenta** (`#d1006c`): focus rings, hover on the primary action, text selection, and anything that needs attention: a failed print, an over-long message, a bad colour pair. Never decoration.

### Tertiary
- **Process cyan** (`#0090cf`) and **process yellow** (`#ffe000`) are reserved for functional marks (colour-bar style patches and warnings). The current pages do not use them yet; do not spend them on decoration.

### Neutral
- **Proof paper** (`#ffffff`): the sheet, the job ticket, the scanner's slips.
- **Make-ready grey** (`#dededb`) with **make-ready line** (`#c4c4c0`): the desk under the sheet, separators inside the ticket.
- **Ink secondary** (`#4b4b48`) and **ink tertiary** (`#74746f`): slug lines, hints, ruler ticks.
- **Booth** (`#1c1c1b`), **booth raised** (`#2a2a28`), **booth line** (`#464642`), **booth ink** (`#ededea`, `#acaca6` secondary): the scanner's surround. **Booth alert** (`#ff7ab6`) is process magenta lifted for dark ground; **camera black** (`#000000`) fills the viewfinder before the picture arrives.
- **Reversed ink secondary** (`#cfcfca`): small type on a reversed (black) cell or stamp.

### Code inks
- **Code red** (`#e4002b`) and **code blue** (`#0072ce`) are the four-colour code's palette, with proof paper and registration black. They belong to the code, never to the interface around it.

### Named Rules
- **The Proof Rule**: colour only appears where it reports something true about the code.
- **The Hatch Rule**: diagonal hatching means "not printable": disabled controls, an empty plate, an empty logo slot, a message overrunning its level.

## Typography

One system sans for everything people read; a system monospace only for data (the message field, hex colours, byte dumps).

### Hierarchy
- **Body** (1rem, 400; 600 to 700 for emphasis): controls, messages, sign-off titles.
- **Label** (0.8125rem, uppercase, 0.08em tracking): slug lines, legends, patch and print labels. Short runs only; full sentences stay in sentence case.
- **Data** (monospace): the message field, hex inputs, raw bytes on slips.

### Named Rules
- **Two Sizes Rule**: there is no third size. A heading earns rank with weight, case or reversal, never a bigger font.

## Layout

- Generator: a two-column press desk, the proof sheet at about two-thirds and the job ticket at one-third, both on an 8 px grid with 24 px gutters. Under 960 px the ticket stacks below the proof.
- Scanner: camera and readout at three-fifths, slips at two-fifths. Under 860 px the camera goes on top in portrait (3:4).
- The code sits inside a trim box with crop marks 24 px long, 10 px off the trim (14 px and 6 px on phones).

## Elevation & Depth

Flat by default. The proof sheet alone lifts off the desk with a soft paper shadow; the ticket lies flatter. Nothing else casts a shadow.

### Shadow Vocabulary
- **Sheet**: `0 1px 2px rgb(0 0 0 / 0.08), 0 8px 24px -8px rgb(0 0 0 / 0.18)`.
- **Ticket**: `0 1px 2px rgb(0 0 0 / 0.08)`.

## Shapes

Square corners everywhere (`border-radius: 0` is set globally). Borders and rules are hairlines (`1px`, `0.5px` on 2× screens). Dashed borders mean "in progress".

## Components

### Buttons
- **Primary**: registration black, paper text, 44 px tall, square; hover turns magenta. One per surface (Download PNG, Start camera).
- **Secondary**: hairline black outline, fills black on hover.
- **Quiet**: text only, magenta on hover (Swap, Remove).
- **Disabled**: hatched, tertiary ink.

### Cards / Containers
- **Proof sheet**: paper with crop marks, slug line, colour bar and sign-off. Not a card; there are no card grids.
- **Slip**: a white paper strip in the scanner, slug line on top, content, actions. New slips feed in from the top.

### Inputs / Fields
- Hairline black border, square, 16 px text, magenta border on hover and magenta focus ring.
- **Choice cells**: a ruled strip of four cells (levels, shapes); the selected cell is reversed.
- **Byte ruler**: one tick per byte of the level's capacity; the fill is the message; an overrun shows as magenta hatching past the end stop.

### Navigation
- Masthead: brand mark and name, three text links with a 2 px underline for the current page, and a small status line on the right.

### Frame boxes
- One 10 px hairline square per frame of an animated code, filled as each frame arrives. Used on scanner slips while frames are being collected.

### Sign-off stamp
- Dashed while the decoder checks, reversed black with OK TO PRINT when all four test prints read, magenta outline with NOT OK and a specific reason when any fail.

## Do's and Don'ts

### Do:
- Show the decoder's real result before anything decorative.
- Put real numbers in slug lines and patches.
- Keep magenta for attention and focus.

### Don't:
- Don't round a corner, add a third type size, or use a gradient.
- Don't show a code the decoder has not checked as ready.
- Don't claim real-phone results; the pages say "simulated" until there are some.
