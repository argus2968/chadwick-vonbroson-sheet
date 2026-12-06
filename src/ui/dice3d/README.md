# 3D dice tray: on hold

Put on hold by Charlie on 2026-12-06 ("drop/defer the dedicated dice tray for now ... we can always
add one later if I miss it"; "we are putting on hold, not deleting"). Keep these files; do not
delete or move them.

- `shapes.ts`: die geometry (d4, d6, d8, d10, d12, d20). Unfinished.
- `sim.ts`: a deterministic cannon-es throw simulation. Unfinished.

Nothing imports this folder, so none of it is in the built site or the portable single-file
sheet. Keep it that way until he asks for the tray: if it comes back, load it lazily as its own
chunk so the main bundle stays small.

The packages `three`, `@types/three` and `cannon-es` were installed for it and are otherwise unused.
Rolls are shown in type on the sheet itself (split-flap numerals and a printed slip); see
`docs/design/DESIGN.md`.
