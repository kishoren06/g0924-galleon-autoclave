# Galleon Autoclave — G0924

Physics · Medium · Team T174

In sunken galleon decks, the player cycles steam valves around rigging-ballast
autoclave mechanisms to sterilise sealed chambers.

## Play

Open `index.html` in a browser, or serve the folder statically:

```
python -m http.server 8000
```

Click a valve on the rig, or press `A`, `B`, `C`, `D`. `Space` restarts after a round.

## Rules

- Four valves set the pressure rate: **A** −30/s, **B** −16/s, **C** −5/s,
  **D** +22/s, on top of a constant +20/s boiler gain.
- The green band is **58–76 psi**. Holding pressure there sterilises the loaded
  chamber in 9 seconds.
- Steam surges randomly push pressure up by 9–17 psi; react with a bleed valve.
- 100 psi bursts the shell. 150 seconds total.
- Three sealed chambers win the run.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | HUD, rig canvas, valve legend |
| `styles.css` | Brass / copper rig styling |
| `game.js` | Pressure model, surges, chamber progress, rendering |

## Implementation notes

- Pressure is a first-order rate model, so valve combinations add up predictably
  while surges provide the unpredictability.
- Chamber progress drains slowly out of band, which punishes long excursions.
