---
name: freecad
description: Design FreeCAD parts and assemblies like a mechanical engineer — load paths, ISO/DIN/ANSI standards, standard parts, proven design patterns, simple joinery, clearance per production method, version-independent code, fast models. Use when modeling, changing, or checking a FreeCAD part or assembly, or when choosing a standard, joint, fit, or clearance.
disable-model-invocation: true
---

# FreeCAD

## Mindset

Before modeling, answer: what does the part **do**, which **loads** act and where do they flow, how is it **assembled** and serviced, and where will it **fail** first? Prefer the simplest common industry solution: one part over two, geometry over fasteners, a standard part or pattern over an invented one.

## Before modeling

1. Read the project's `AGENTS.md`, README and `mise.toml` first: layout, build command, and rules there override this skill.
2. Pick the run path: the project's build task, or FreeCAD MCP `execute_file` on a saved script (`tool_search("freecad")`; check its status tool first). Use `execute_code` only for UI and view work, never to create or patch geometry. If the app does not answer, say so; do not retry blind.
3. Keep the design in saved source files and run them; never leave the only copy in a live console. Preserve user documents you touched; close only your own temp documents.
4. Find the **production method** and material (FDM, resin, powder, CNC, sheet, molding; sheet bends: radius ≥ thickness, use the fabricator's table) and the **standard system** (metric or inch). Ask if unknown; do not assume FDM; default to ISO metric.
5. Find mating faces, bought-part envelopes, fastener direction, and orientation. Datasheet or caliper is truth; label assumptions.
6. Research unclear joints, fits, and specs; cite the source. Never invent a tolerance or strength value.

## Standards

- One system per project; never mix on one drawing.
- DIN → ISO: 912 → 4762, 933 → 4017, 934 → 4032, 125 → 7089, 7991 → 10642. Some sizes differ (nut width across flats at M10, M12, M14, M22); model to the standard you buy.
- Use standard bought parts and preferred sizes (drills, reamers, stock). Name the standard next to the value: `# ISO 4762 M4: head Ø7 x 4`.

## Code rules and pitfalls

- Versions: FreeCAD moved from SemVer (1.0, 1.1) to CalVer `YY.N` (26.3 is the first, released 2026-12; then 27.1, 27.2, 27.3; patches `YY.N.P`). Read the installed version with `App.Version()` before you rely on a version-specific claim, and say which version a check ran on.

- Documented API only; check it exists (`hasattr`) instead of assuming a version. Import `PySide` (FreeCAD's shim), never `PySide2` or `PySide6`.
- Set every property that matters; never rely on defaults. Units mm, Z up, print face at `z = 0`.
- Select faces/edges by geometry and assert the count; never hard-code `Face6`/`Edge17` (indices change when upstream features change).
- `doc.recompute()` does not raise: check each object's `State` for `Invalid`, then `Shape.isValid()`.
- A fillet or chamfer fails on tangent, tiny or oversized edge sets: reduce the set or radius; never hide it in a silent try/except.
- Call `removeSplitter()` after a fuse chain; `cut` and `fuse` accept lists. Extend cut tools ~0.01 mm past coincident faces; solids touching only at an edge or vertex fuse non-manifold.
- `translate()` and `rotate()` change a shape in place: `copy()` first. `obj.Placement` and `obj.Shape.Placement` differ. Sketch and feature properties are `Quantity`: use `.Value`. `shape.check(True)` raises with details; `isValid()` only returns a bool.
- `BoundBox` includes spline control points; use `optimalBoundingBox(False, False)` for real extents and bed placement.
- A fully constrained sketch has 0 degrees of freedom; check it. Use `Block` for fixed curves.
- FreeCAD keeps one Python session: drop the project's cached modules from `sys.modules` and set `sys.dont_write_bytecode = True`.
- GUI-only modules (`ViewObject`, Qt, snapshots) fail in `freecadcmd`: use the GUI binary under `xvfb-run` and end with `os._exit(status)`; a normal close opens a save dialog and hangs.
- Pass macro paths as absolute paths; a relative `.FCMacro` prints the help text. Under Flatpak the path must be readable inside the sandbox.
- PartDesign: build in a scratch document, recompute after each feature, return `.Shape`. Mesh: `MeshPart.meshFromShape(Shape=s, LinearDeflection=0.05, Relative=False)`. Guard GUI code with `App.GuiUp`.

## Check what FreeCAD already has

Before you write a helper, check FreeCAD first. If it exists, call it; wrap only what is missing.

| Need | Look in | Examples |
|---|---|---|
| Solid ops on a shape | `Part.Shape` | `extrude`, `revolve`, `makeFillet`, `makeChamfer`, `makeThickness`, `makeOffsetShape`, `mirror`, `cut`, `distToShape`, `check(True)` |
| Parametric feature tree | `PartDesign` | `Pad`, `Pocket`, `Hole`, `Loft`, `Pipe`, `Thickness`, `LinearPattern`, `PolarPattern`, `Mirrored` |
| Arrays and 2D shapes | `Draft` | `make_ortho_array`, `make_polar_array`, `make_path_array` (document objects, not plain shapes) |
| Joints, constraints, BOM | `Assembly` | `AssemblyObject`, `AssemblyLink`, joints, `BomObject` |
| Distances, angles | `Measure`, `Part.Shape.distToShape` | `Measurement` |
| Mesh and print checks | `Mesh`, `MeshPart` | `isSolid`, `hasNonManifolds`, `hasSelfIntersections`, `harmonizeNormals` |
| Named parameters | `Spreadsheet` | `Sheet` |

How to check, in this order:
1. Probe the installed FreeCAD in its own Python: `dir(module)` and `hasattr`, under the project's build runner. This is the truth for the version you build with.
2. Read the `freecad-stubs` package (PyPI) offline for signatures and docstrings. Use it as a reference only; never add it as a dependency. It drifts from runtime: `ShapeFix` is in the stubs but was not importable in 1.1.4 (recheck on your version), and `Draft`, `Arch` and `BOPTools` are importable but not in the stubs.
3. Check the FreeCAD wiki or source only when 1 and 2 disagree.

Never claim a function exists, or does not exist, from memory. Run it once on a small shape and check the result, because a name can exist and still behave differently from what you expect.

## Joinery (stop at the first that works)

1. **No joint**: one part.
2. **Geometry holds it**: shoulder, ledge, slot, tab.
3. **Dovetail / T-slot / rail**: resists pull-apart; add a stop or detent.
4. **Pegs / dowels**: locate; glue only fixes, never carries peel load.
5. **Snap fit**: size the arm from allowable strain; root fillet, lead-in.
6. **Bayonet / twist-lock**: round parts that come apart.
7. **Screws**: self-tapping for few cycles; inserts, tapped holes, or nut traps for load or service; washers on plastic.
8. **Print-in-place hinge**: last resort.

State why simpler options were not enough.

## Clearance by method

Keep each clearance as one named parameter. These are starting points; test-fit critical joints.

| Fit (per side) | FDM | Resin | Powder |
|---|---|---|---|
| Press | 0.05-0.15 mm | 0-0.05 mm | 0-0.1 mm |
| Sliding | 0.2-0.3 mm | 0.125-0.2 mm | 0.2-0.3 mm |
| Moving | 0.3-0.4 mm | 0.2-0.3 mm | 0.3-0.4 mm |

CNC: ISO 286 hole basis, diametral (not per side) and size-dependent, so read the table (press H7/s6, location H7/h6, sliding H7/g6, running H8/f7); ISO 2768-m elsewhere; inside corners keep the tool radius. Sheet cutting: measure kerf on a test cut. Molding: use the molder's tolerances, draft 1-2° per side.

## Proven patterns

- **Stiffness:** add depth, not thickness (I = b·h³/12): flanges, ribs, closed sections, gussets.
- **Strength:** spread loads (washers, bosses, inserts), even walls, fillet stressed inside corners, plan the weak link.
- **Location:** 3-2-1 rule; one round + one diamond pin; keyed features; shims where tolerances stack.
- **Assembly:** lead-in chamfers, captive fasteners, relief grooves.

## FDM rules

- Layers are weak: run tension and bending along layers; print pegs, clips, and snap arms lying flat.
- Walls give strength, not infill. Plastic creeps and softens: avoid constant preload, check temperature.
- Holes print small, horizontal holes oval: add clearance, teardrop profile, or ream.
- Bed edges and bottom holes: chamfer (elephant's foot), not fillet. Overhang: start at 45°, check in a slicer. Strength beats printability; split at a joint if both matter.
- Heat-set inserts: pilot hole and flared entry from the maker's datasheet; confirm with a printed coupon.

## Export

Rotate to print orientation, drop on the bed; 3MF or STL to print, STEP to exchange, FCStd to edit; never scale a mesh. Use one chord tolerance (0.05 mm), verify `mesh.isSolid()` and `not mesh.hasNonManifolds()`, and write to a temp name then `os.replace` so a failed build keeps the old file.

Check the triangle count of every exported mesh against the part (the project's `triangles` task, or `len(mesh.Facets)`). Keep the chord tolerance below what the printer can resolve (nozzle width, layer height) but no finer: a coarser mesh shows facets on curves and shrinks small holes; a finer one only bloats the file and slows the slicer. A part with only flat faces should stay small, and the count should grow with its curved area and small radii. If the count is far from that, find the cause (wrong tolerance, `Relative=True`, spline noise, a needless fillet) before changing the tolerance. Report the count with the tolerance used.

## Scripted parts (code architecture)

New project: start from <https://github.com/xynogen/freecad-template> (`gh repo create <name> --template xynogen/freecad-template`). It provides `Part`, `EdgeSelector`, `finish`, `expect`, the value types and `Joint`/`Measured`/`Assumed`. `Fit`, `Report` and joint placement are not in it yet; add them with the first multi-part assembly. Rules:

- Wrap a FreeCAD call only when the helper adds something: a project type (`Box3`, `Vec3`, `Direction`), input validation, or an error that names the numbers. Otherwise call FreeCAD directly (see "Check what FreeCAD already has"). The template wraps `extrude`, `revolve`, `makeLoft`, `makePipeShell`, `makeThickness`, `makeOffsetShape`, `mirror`, `distToShape`, `check(True)`, shape arrays, constrained sketch profiles, edge selection and geometry checks.
- Project code in flat `src/`; the reusable helper library in `lib/helper/`, which never imports from `src/`. Absolute imports, `tests/` mirroring `src/` and `lib/`, no geometry in `scripts/`.
- A part is a class `Part[In]`: frozen-dataclass inputs, pure `shape(inp)` and `check(shape, inp)`; `base()` returns the complete form with every hole and pocket, then an ordered `features` tuple of `Fillet`/`Chamfer` finishes it (never cut after rounding); edges chosen by a named `EdgeSelector` that asserts the count.
- Bought parts (screws, inserts, bearings) are modelled from their standard in one module per item and returned by the part's `bought(inp)` in its own frame; the same shapes feed `check()` clearance and show as see-through ghosts in the assembly, never in the print export.
- A part's name is its module file name (one `Part` per module), and outputs and the report are keyed by it; placed by pairing `Joint`s; every fit a `Fit` value in one table; colour and visibility only in the output layer; reports are frozen dataclasses.
- Plain value types inside (`Vec3`, `Box3`, `Direction`); FreeCAD types only at the boundary through small Protocols.
- Tag every physical input `Measured(value, tol)` or `Assumed(value, reason)`.
- Assertions live in `check()` via named helpers (`expect.solid`, `expect.void`, `expect.clear`); construction code never asserts.

## Verify

Build order: main shape → supports → modifiers → validation; decorative fillets and chamfers last. Printer, material and mesh values live in one config module; bought-part sizes in one module per bought item; values from other parts arrive through the part's `In`, never as aliased constants; a part's own dimensions stay with the part.

Verify in this order, and stop at the first failure:
1. Validity and exactly one solid.
2. Bounding box and key dimensions, with numbers.
3. Each feature present (probe a hole, a wall) and its absent space empty.
4. Clearance and interference with neighbours; assembly path and tool access.
5. Print export: watertight mesh, fits the bed in print orientation, triangle count right for the part.
6. A render you inspect. A render is a review aid; it never proves a fit.

Leave one runnable check for non-trivial geometry. A failed check must stop the build. If recompute is slow, measure first; keep fillets out of mid-tree, hide intermediate features, run heavy work headless. Kernel and display settings are user preferences: ask before changing, restore after.

## Report

Say what ran: builds, checks, renders, slicer/CAM, physical tests. Fit, strength, and printability stay unverified until made and tested.
