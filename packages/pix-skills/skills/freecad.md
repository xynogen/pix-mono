---
name: freecad
description: Design FreeCAD parts and assemblies like a mechanical engineer — load paths, ISO/DIN/ANSI standards, standard parts, proven design patterns, simple joinery, clearance per production method, version-independent code, fast models. Use when modeling, changing, or checking a FreeCAD part or assembly, or when choosing a standard, joint, fit, or clearance.
disable-model-invocation: true
---

# FreeCAD

## Mindset

Before modeling, answer: what does the part **do**, which **loads** act and where do they flow, how is it **assembled** and serviced, and where will it **fail** first? Prefer the simplest common industry solution: one part over two, geometry over fasteners, a standard part or pattern over an invented one.

## Before modeling

1. Check the CAD app responds before claiming a build or render. After a timeout, check status before retrying.
2. Keep the design in source code. Preserve touched user documents; close only your own untouched temp documents.
3. Find the **production method** and material (FDM, resin, powder, CNC, sheet cutting, molding). Ask if unknown; do not assume FDM.
4. Find the **standard system** (region, customer, metric or inch). Ask if unknown; default to ISO metric.
5. Find mating faces, bought-part envelopes, fastener direction, and orientation. Datasheet or caliper is truth; label assumptions.
6. Research unclear joints, fits, and specs; cite the source. Never invent a tolerance or strength value.

## Standards

One system per project; never mix on one drawing.

| Topic | ISO / EN | DIN (legacy) | ANSI / ASME |
|---|---|---|---|
| Fits | ISO 286 | DIN ISO 286 | ANSI B4.1 (inch), B4.2 (metric) |
| General tolerance | ISO 2768 | DIN 7168 → ISO 2768 | title-block tolerances |
| GD&T | ISO 1101 (GPS) | DIN EN ISO 1101 | ASME Y14.5 |
| Threads | ISO 261/262 | DIN 13 | UNC/UNF, ASME B1.1 |
| Drawings | ISO 128, first-angle | DIN ISO 128 | ASME Y14, third-angle |

- DIN → ISO: 912 → 4762, 933 → 4017, 934 → 4032, 125 → 7089, 7991 → 10642, 7 → 2338. Some sizes differ; model to the standard you buy.
- Use standard bought parts (screws, dowels, bearings, circlips, O-rings, rails, extrusions) and preferred sizes (standard drills, reamers, stock).
- Name the standard next to the value in code: `# ISO 4762 M4: head Ø7 x 4`.

## Version-independent code

- Documented API only; check it exists (`hasattr`, try/except) instead of assuming a version.
- Set every property that matters; never rely on defaults or user preferences.
- Select faces/edges by geometry and assert the count; never hard-code `Face6`/`Edge17`.

## Joinery (stop at the first that works)

1. **No joint** — one part.
2. **Geometry holds it** — shoulder, ledge, slot, tab.
3. **Dovetail / T-slot / rail** — resists pull-apart without glue; add a stop or detent.
4. **Pegs / dowels** — locate; glue only fixes, never carries peel load.
5. **Snap fit** — size the arm from allowable strain; root fillet, lead-in.
6. **Bayonet / twist-lock** — round parts that come apart.
7. **Screws** — self-tapping for few cycles; inserts, tapped holes, or nut traps for load or service; washers on plastic.
8. **Print-in-place hinge** — last resort.

State why simpler options were not enough.

## Clearance by method

Keep each clearance as one named parameter. These are starting points; test-fit critical joints.

| Fit (per side) | FDM | Resin | Powder |
|---|---|---|---|
| Press | 0.05-0.15 mm | 0-0.05 mm | 0-0.1 mm |
| Sliding | 0.2-0.3 mm | 0.125-0.2 mm | 0.2-0.3 mm |
| Moving | 0.3-0.4 mm | 0.2-0.3 mm | 0.3-0.4 mm |

**CNC** (total, hole basis; ANSI RC/LC/LT/LN/FN for inch): press H7/s6, location H7/h6, sliding H7/g6, running H8/f7, free H11/c11. Values depend on size; read the table. Fit class only where needed; ISO 2768-m elsewhere. Inside corners keep the tool radius (dogbones).

**Sheet cutting:** slot = measured thickness + 0.05-0.1 mm snug, + 0.15-0.25 mm loose; measure kerf on a test cut.

**Molding:** molder's tolerances, draft 1-2° per side.

## Proven patterns

- **Stiffness:** add depth, not thickness (I = b·h³/12). Flange free edges, add ribs/beads, close open sections against torsion, triangulate with gussets, use standard sections.
- **Molded ribs:** 40-60% of wall, height ≤ 3× wall, draft, root fillet.
- **Strength:** spread loads (washers, bosses, inserts), even walls, tie bosses to walls, fillet stressed inside corners, plan the weak link.
- **Location:** 3-2-1 rule; one round + one diamond pin; poka-yoke keyed features; slots or shims where tolerances stack.
- **Assembly:** lead-in chamfers, captive fasteners, relief grooves, bend relief.
- **Sheet metal:** bend radius ≥ thickness, flange ≥ 4× thickness; use the fabricator's bend table.

## FDM rules

- Layers are weak: run tension and bending along layers. Print pegs, clips, and snap arms lying flat.
- Walls give strength, not infill.
- Plastic creeps and softens; avoid constant preload, check operating temperature.
- Holes print small, horizontal holes oval: add clearance, teardrop profile, or ream.
- Elephant's foot: chamfer bottom edges and bottom holes.
- Bottom face: chamfer, not fillet. Overhang: start at 45°, check in a slicer. Strength beats printability; split at a joint if both matter.

## Structure and verify

**Main shape → supports → modifiers → validation.** Decorative fillets and chamfers go last; functional fillets go where the load needs them. Shared dimensions live in one config module.

Verify: validity, solid count, bounding box, key dimensions, holes and clearances, interference with neighbours, assembly path and tool access, full assembly, and a render you inspect. Leave one runnable assertion for non-trivial geometry.

## Performance

Recompute is serial and slows as faces grow. Measure slow features first. Keep fillets out of mid-tree, skip intermediate refine/checks, hide intermediate features, recompute only what changed, run heavy work headless. Kernel and display settings are user preferences: ask before changing, restore after.

## Report

Say what ran: builds, checks, renders, slicer/CAM, physical tests. Fit, strength, and printability stay unverified until made and tested.
