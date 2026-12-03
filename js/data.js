// Constants shared by the simulation, the renderer and the UI. No three.js here (also used by node tests).

// Stock slots (sim.mats): 0 silver, 1 copper, 2 plastic, 3 oil (junk materials), 4 gear, 5 circuit, 6 molotov (thrown with R), 7 core (goods). Oil is never stocked (slot 3 stays 0).
export const NM = 4   // junk materials
export const NS = 8   // stock slots
export const NC = 12  // item categories: 0-3 junk by main material, 4-7 goods, 8-11 blocks (8 + material)
export const MAT_IDS = ['silver', 'copper', 'plastic', 'oil']
export const MAT_COLORS = ['#c3ccd6', '#c8703a', '#35b8ac', '#c9a227']
export const CAT_COLORS = [...MAT_COLORS, '#ffd166', '#7ddc8a', '#ffe14d', '#f4a6ff', ...MAT_COLORS]
export const GOOD_ICONS = ['⚙', '▦', '🔥', '◆']
export const AUTO = -1   // destination of an auto carrier: it chooses the best place for every item

// y = [silver, copper, plastic, oil] one item gives. mat = its category (see NC).
export const ITEM_TYPES = [
  { id: 'can', mat: 0, y: [4, 0, 2, 0] },
  { id: 'gear', mat: 0, y: [6, 2, 0, 0] },
  { id: 'wire', mat: 1, y: [0, 4, 2, 0] },
  { id: 'pipe', mat: 1, y: [2, 6, 0, 0] },
  { id: 'bottle', mat: 2, y: [2, 0, 4, 0] },
  { id: 'bucket', mat: 2, y: [0, 2, 6, 0] },
  { id: 'oilDrum', mat: 3, y: [2, 0, 0, 6] },   // oil junk: only in the mountains that open last
  { id: 'oilCan', mat: 3, y: [0, 0, 2, 6] },
  { id: 'silverBlock', mat: 8, y: [4, 0, 0, 0] },  // made by presses
  { id: 'copperBlock', mat: 9, y: [0, 4, 0, 0] },
  { id: 'plasticBlock', mat: 10, y: [0, 0, 4, 0] },
  { id: 'oilCell', mat: 11, y: [0, 0, 0, 4] },
  { id: 'gearPart', mat: 4, y: [0, 0, 0, 0] },    // made by assemblers
  { id: 'circuit', mat: 5, y: [0, 0, 0, 0] },
  { id: 'molotov', mat: 6, y: [0, 0, 0, 0] },     // made from oil cans by assemblers, stocked for the player (R throws it)
  { id: 'core', mat: 7, y: [0, 0, 0, 0] },
]
export const TREASURE = 99   // the ring: not an index into ITEM_TYPES
export const JUNK_TYPES = 8

// Factory recipes. in = [[category, count]], out = item type, time = seconds at normal speed.
// Presses make silver, plastic and copper blocks (this order keeps old saves' recipe numbers); oil cans only come out of the refinery.
export const PRESS_RECIPES = [0, 2, 1].map((m) => ({ in: [[m, 4]], out: 8 + m, time: 2 }))
export const REFINERY_RECIPES = [{ in: [[3, 1]], out: 11, time: 0.7 }]
export const ASM_RECIPES = [
  { id: 'gear', in: [[8, 1], [11, 1]], out: 12, time: 3 },              // silver + oil
  { id: 'circuit', in: [[9, 1], [10, 1], [11, 1]], out: 13, time: 3.5 }, // copper + plastic + oil
  { id: 'core', in: [[4, 1], [5, 1]], out: 15, time: 5 },               // gear + circuit
  { id: 'molotov', in: [[11, 2]], out: 14, time: 3 },                   // oil only
]
export const recipesOf = (kind) => (kind === 'press' ? PRESS_RECIPES : kind === 'decL' ? REFINERY_RECIPES : ASM_RECIPES)
export const isCrane = (d) => d.kind === 'crane' || d.kind === 'bigCrane' || d.kind === 'hyperCrane'
export const isCannon = (d) => d.kind === 'cannon' || d.kind === 'longCannon' || d.kind === 'hyperCannon'
export const isHopper = (d) => d.kind === 'hopper' || d.kind === 'hopper2'
export const isBeltId = (id) => id === 'belt' || id === 'belt2'
export const isBelt = (d) => isBeltId(d.kind)

/** Thought (想い) cost to curse-infuse a machine: belts/hoppers = 1, movers/processors = 6, cranes/launchers/vacs = 12. */
export function infuseCostOf(d) {
  const k = typeof d === 'string' ? d : d.kind
  if (k === 'belt' || k === 'belt2' || k === 'hopper' || k === 'hopper2' || k === 'extractor') return 1
  if (k === 'crane' || k === 'bigCrane' || k === 'hyperCrane' || k === 'cannon' || k === 'longCannon' || k === 'hyperCannon' || k === 'robovac' || k === 'omniVac') return 12
  return 6
}

/** Loop scaling: display is 100^(loop-1)x, actual item count is 10^(loop-1)x. */
export const actualMult = (loop = 1) => Math.pow(10, Math.max(0, (loop | 0) - 1))
export const displayMult = (loop = 1) => Math.pow(100, Math.max(0, (loop | 0) - 1))
export const dispPerActual = (loop = 1) => Math.pow(10, Math.max(0, (loop | 0) - 1))

/** The colour that stands for a device (links, rings, labels). */
export function devColor(d) {
  if (d.kind === 'press') return MAT_COLORS[PRESS_RECIPES[d.recipe].in[0][0]] || '#ffd166'
  if (d.kind === 'decL' || d.kind === 'extractor' || d.kind === 'disposer') return MAT_COLORS[3]
  if (d.kind === 'assembler') return '#ffd166'
  if (d.kind === 'depot') return '#7ddc8a'
  const a = d.proc ? [0, 1, 2, 3].map((m) => d.mat < 0 || d.mat === m) : d.filter
  const n = a.filter(Boolean).length
  return n === 1 ? MAT_COLORS[a.findIndex(Boolean)] : '#ffd166'
}

// Ten mountains, north of the market (the camera looks north, so they rise behind everything).
// The junk lies on the surface of a mound; r follows from n so every pile has the same density.
const DENSITY = 1.6   // items per square metre of slope
export const MOUNTAINS = [
  { x: 0, z: -31, n: 260, grp: 0 },       // opens at the start
  { x: -21, z: -35, n: 320, grp: 1 },     // grp 1: the three that appear once the first one is cleared
  { x: 22, z: -36, n: 400, grp: 1 },
  { x: -42, z: -52, n: 480, grp: 1 },
  { x: 43, z: -54, n: 560, grp: 2 },
  { x: -17, z: -62, n: 660, grp: 2 },
  { x: 15, z: -64, n: 760, grp: 2 },
  { x: -40, z: -84, n: 880, grp: 2 },
  { x: 40, z: -86, n: 1000, grp: 2 },
  { x: 0, z: -118, n: 3200, k: 0.74, grp: 2 },
].map((m) => { const r = Math.sqrt(m.n / (DENSITY * 4)); return { ...m, r, h: r * (m.k || 0.8) } })
/** Height of the unit mound at radius u (0 centre .. 1 rim). */
export const profile = (u) => (u >= 1 ? 0 : 1 - Math.pow(u, 1.8))
/** Outline wobble so the piles are not perfect circles. */
export const wobble = (a, p1, p2) => 1 + 0.07 * Math.sin(3 * a + p1) + 0.05 * Math.sin(5 * a + p2)

export const STALL_X = [-10, 0, 10]
// Dealers: stall body (x, z), hand-over point (ix, iz), where the dealer stands (hx, hz).
// The hand-over point is beside the stall, so it can be reached from the mountains (north) and from the factory floor (south).
export const DEALERS = STALL_X.map((x, m) => ({ mat: m, x: x - 0.5, z: -14.6, ix: x + 3.5, iz: -13.6, hx: x + 2.1, hz: -12.7 }))
export const MYSTIC_POS = { x: -20.5, z: -14.6, hx: -18.2, hz: -12.7 }   // mysterious old man's shop (Loop 2+)
export const AI_BOT_POS = { x: 8.5, z: -19.5 }                           // AI companion robot (Loop 3+)
export const AI_STALL_POS = { x: 22.0, z: -20.5, hx: 20.0, hz: -18.5 }   // AI Robo-Medal & Education Stall (Loop 3+)
export const FLOOR = { x0: -30, x1: 30, z0: -6.5, z1: 16 }   // factory floor: decomposers, furnaces and the whole production line go here
export const WORKBENCH = { x: 27.5, z: -11.5 }
export const BUTTON_POS = { x: 19.5, z: -12.5 }
export const SPAWN = { x: 4.5, z: -19.5 }
export const BOUNDS = { x0: -62, x1: 62, z0: -146, z1: 20 }

export const PLAYER = { speed: 7.5, boots: 1.45, boots2: 2.0, handCap: 6, vacCap: 24, packCap: 48, handInterval: 0.22, handHold: 0.5, vacRate: 7 }

// What every kind of device can do. zone = how close things are handed over, r = footprint, solid = the player cannot walk through.
export const SPEC = {
  dealer: { proc: 1, rate: 1.6, cap: 12, zone: 2.7, solid: 2.1, r: 2.4 },
  decS: { proc: 1, mat: 0, rate: 0.4, cap: 30, zone: 2.3, solid: 1.4, r: 1.9, floor: 1, front: 2.7 },
  decC: { proc: 1, mat: 1, rate: 0.4, cap: 30, zone: 2.3, solid: 1.4, r: 1.9, floor: 1, front: 2.7 },
  decP: { proc: 1, mat: 2, rate: 0.4, cap: 30, zone: 2.3, solid: 1.4, r: 1.9, floor: 1, front: 2.7 },
  decL: { mach: 1, cap: 30, zone: 2.4, solid: 1.5, r: 2.1, floor: 1, front: 2.9, reach: 18 },
  extractor: { cap: 12, rate: 0.35, near: 4.5, r: 1.5, solid: 1.0 },
  disposer: { proc: 1, dispose: 1, mat: -3, rate: 0.1, cap: 10, zone: 2.3, solid: 1.4, r: 2.0, front: 2.6 },   // destroys surplus oil cans (waste oil) very fast; not oil junk
  depot: { proc: 1, goods: 1, mat: -2, rate: 0.2, cap: 40, zone: 2.4, solid: 1.5, r: 2.1, floor: 1, front: 2.8 },
  press: { mach: 1, cap: 36, zone: 2.3, solid: 1.5, r: 2.1, floor: 1, front: 2.8, reach: 18 },
  assembler: { mach: 1, cap: 40, zone: 2.4, solid: 1.6, r: 2.3, floor: 1, front: 3.0, reach: 18 },
  furnace: { proc: 1, mat: -1, rate: 0.08, cap: 120, zone: 2.8, solid: 2.2, r: 2.7, floor: 1, front: 3.6 },
  carrier: { mover: 1, vcap: 8, speed: 5, cap: 30, zone: 1.9, r: 1.9 },
  autoCarrier: { mover: 1, vcap: 30, speed: 8.5, cap: 60, zone: 2.1, r: 2.1 },
  drone: { mover: 1, fly: 1, vcap: 24, speed: 40, load: 0.025, cap: 48, zone: 1.7, r: 1.6 },   // 2x speed (40 m/s), farthest-first routing
  belt: { speed: 0.875, gap: 0.75, min: 3, max: 45, cap: 4, zone: 1.5, r: 0 },
  belt2: { speed: 8.75, gap: 0.75, min: 3, max: 45, cap: 16, zone: 1.5, r: 0 },   // 10x plain belt (~700 items/min), fastest transport in the game
  hopper: { cap: 60, zone: 2.0, r: 1.5, solid: 1.1, anchored: 1, clog: 12 },
  hopper2: { cap: 90, zone: 2.2, r: 1.7, solid: 1.2, anchored: 1 },
  cannon: { cap: 32, rate: 0.6, batch: 4, min: 8, max: 30, zone: 2.0, r: 1.7, solid: 1.2, anchored: 1 },
  longCannon: { cap: 48, rate: 0.6, batch: 6, min: 8, max: 1e9, zone: 2.3, r: 2.1, solid: 1.5, anchored: 1 },
  hyperCannon: { cap: 120, rate: 0.35, batch: 16, min: 8, max: 1e9, zone: 2.5, r: 2.3, solid: 1.6, anchored: 1 },
  crane: { scoop: 8, reach: 11, r: 1.9, solid: 1.4 },
  bigCrane: { scoop: 20, reach: 22, r: 2.6, solid: 2.0 },
  hyperCrane: { scoop: 48, reach: 34, r: 2.8, solid: 2.0 },
  robovac: { mobile: 1, vcap: 4, speed: 4.2, rate: 2.5, r: 0.8 },     // used robo vac: half of what it used to hold
  omniVac: { mobile: 1, vcap: 48, speed: 13, rate: 16, r: 1.1 },      // super robo vac: twice the capacity and speed
}
export const BLAST = { fuse: 3, n: 160, near: 3.5 }
export const MOLOTOV = { n: 30, reach: 14, flight: 0.9 }
export const BELT_COST = { base: 4, perM: 0.8 }
export const BELT2_COST = { base: 14, perM: 2.5 }   // basic materials only
export const CLEAR_BONUS = 0.08   // of the mountain's base item count, in the three first materials
export const UNLOCK_AT = 0.05    // a mountain counts as cleared for opening the next ones when at most this share is left

// Loop 2+ Curse Power (Psychokinesis) tuning: only uses 想い (omoi, ~10% drop) and 愛 (ai, ~0.1% drop, ~5 per mountain).
export const PSI = {
  omoiChance: 0.10,
  aiChance: 0.001,
  aiPity: 1200,          // soft pity for 愛 drops
  clearAiBonus: 5,       // guaranteed 愛 bonus for clearing a mountain in Loop 2+
  baseRate: 6.2,         // 2x crane (~372 items/min) right from the start
  baseEnergy: 10,        // seconds of manual psychokinesis at lv 0
  baseRegen: 1.25,       // half of original regen: ~8s full recharge to MAX
  baseReach: 6,          // m from mountain rim
  reachLevels: [6, 10, 18, 32, 56, 95, Infinity],   // accelerating reach; Lv 6 = unlimited range
  infuseMult: 4,
  infuseRangeMult: 1.5,  // cranes & cannons: 1.5x reach/range
  infuseDroneCapMult: 2, // drones & hoppers: 2x capacity
  infuseCarrierSpd: 1.5, // carriers: extra 1.5x speed on top of 4x
  infuseDropMult: 1.2,   // processors/presses/refineries: 1.2x 想い & 愛 drop rate
  explosion: { baseN: 3200, cd: 12 },          // Grand Magic "Explosion" (Loop 3 blueprint + 50 愛)
  tank: { speed: 9.5, rate: 1.8, blastN: 420 }, // Autonomous Heavy Tank (Loop 3 blueprint + 50 愛)
  spdStep: 0.15,                               // +15% move speed per infinite speed level
  spdCost: (lv) => Math.round(10 * Math.pow(1.48, lv) + lv * lv * 3),
  upgrades: [
    { id: 'dur', cur: 'omoi', max: 10, costs: [9, 15, 24, 36, 54, 78, 108, 150, 210, 285, 380, 500, 650, 840, 1080] },
    { id: 'pow', cur: 'omoi', max: 10, costs: [12, 21, 33, 48, 72, 102, 144, 195, 270, 360, 480, 640, 840, 1100, 1420] },
    { id: 'rng', cur: 'omoi', max: 6, costs: [15, 30, 54, 90, 150, 240] },
    { id: 'spd', cur: 'omoi', max: Infinity },
    { id: 'infuse', cur: 'ai', max: 1, costs: [2] },
    { id: 'overdrive', cur: 'ai', max: 1, costs: [3] },
    { id: 'auto', cur: 'ai', max: 1, costs: [5] },
    { id: 'explosion', cur: 'ai', max: 1, costs: [50], bp: 'explosion' },
    { id: 'tank', cur: 'ai', max: 3, costs: [50, 75, 110], bp: 'tank' },
  ],
}

// Build menu, in the order the player meets them. cost = 8 stock slots (see NS), grow = price factor per copy.
// place: 'spot' (one position), 'line' (two positions), 'mount' (next to a mountain), 'none' (no position).
// stage 3 = visible once every mountain is open.
const C = (s, c, p, l = 0, g = 0, ci = 0, b = 0, k = 0) => [s, c, p, l, g, ci, b, k]
export const BUILDS = [
  { id: 'carrier', max: 6, cost: C(6, 8, 6), grow: 1.4, place: 'spot' },
  { id: 'vacuum', max: 1, cost: C(14, 10, 16), place: 'none', req: ['carrier', 1] },
  { id: 'decS', max: 3, cost: C(10, 22, 18), grow: 2.2, place: 'spot', req: ['vacuum', 1] },
  { id: 'decC', max: 3, cost: C(22, 10, 18), grow: 2.2, place: 'spot', req: ['vacuum', 1] },
  { id: 'decP', max: 3, cost: C(18, 22, 10), grow: 2.2, place: 'spot', req: ['vacuum', 1] },
  { id: 'robovac', max: 8, cost: C(24, 30, 24), grow: 1.3, place: 'none', req: ['dec', 1] },
  { id: 'belt', max: 24, cost: C(4, 4, 4), place: 'line', req: ['robovac', 1] },
  { id: 'hopper', max: 6, cost: C(30, 30, 40), grow: 1.2, place: 'spot', req: ['robovac', 1] },
  { id: 'boots', max: 1, cost: C(40, 50, 60), place: 'none', req: ['robovac', 1] },
  { id: 'crane', max: 8, cost: C(70, 70, 60), grow: 1.35, place: 'spot', req: ['robovac', 2] },
  { id: 'cannon', max: 6, cost: C(100, 100, 90), grow: 1.3, place: 'spot', req: ['crane', 1] },
  { id: 'blast', max: 99, cost: C(80, 80, 80), grow: 1.35, place: 'mount', req: ['crane', 1] },
  { id: 'autoCarrier', max: 4, cost: C(130, 130, 130), grow: 1.4, place: 'spot', req: ['crane', 1] },
  // the production line: opens with the last mountains
  { id: 'decL', max: 10, cost: C(40, 50, 50), grow: 1.6, place: 'spot', stage: 3 },
  { id: 'disposer', max: 4, cost: C(50, 50, 40), grow: 1.3, place: 'spot', stage: 3, req: ['decL', 1] },
  { id: 'extractor', max: 6, cost: C(40, 40, 30), grow: 1.25, place: 'spot', stage: 3, req: ['hopper', 1] },
  { id: 'press', max: 8, cost: C(50, 60, 50), grow: 1.25, place: 'spot', stage: 3 },
  { id: 'assembler', max: 8, cost: C(70, 90, 70), grow: 1.3, place: 'spot', stage: 3, req: ['press', 1] },
  { id: 'depot', max: 3, cost: C(40, 40, 40), grow: 1.6, place: 'spot', stage: 3, req: ['assembler', 1] },
  // made with gears and circuits
  { id: 'drone', max: 8, cost: C(110, 90, 150, 0, 0, 2), grow: 1.3, place: 'spot', stage: 3, req: ['assembler', 1] },
  { id: 'hopper2', max: 4, cost: C(60, 60, 60, 0, 4, 3), grow: 1.3, place: 'spot', stage: 3, req: ['assembler', 1] },
  { id: 'belt2', max: 24, cost: C(14, 14, 14), place: 'line', stage: 3, req: ['hopper2', 1] },
  { id: 'bigCrane', max: 6, cost: C(120, 120, 100, 0, 6, 0), grow: 1.3, place: 'spot', stage: 3, req: ['assembler', 1] },
  { id: 'longCannon', max: 4, cost: C(150, 150, 120, 0, 0, 6), grow: 1.35, place: 'spot', stage: 3, req: ['assembler', 1] },
  { id: 'boots2', max: 1, cost: C(80, 80, 80, 0, 6, 4), place: 'none', stage: 3, req: ['assembler', 1] },
  { id: 'pack2', max: 1, cost: C(80, 80, 80, 0, 4, 6), place: 'none', stage: 3, req: ['assembler', 1] },
  { id: 'omniVac', max: 6, cost: C(220, 220, 280, 0, 4, 2), grow: 1.35, place: 'none', req: ['autoCarrier', 1] },
  { id: 'furnace', max: 2, cost: C(500, 500, 500, 0, 0, 4, 0, 2), grow: 2.5, place: 'spot', req: ['omniVac', 1] },
  { id: 'turbo', max: 5, cost: C(250, 250, 250, 0, 3, 3, 0, 0), grow: 2, place: 'none', req: ['furnace', 1] },
  // Loop 3 blueprint-exclusive hyper equipment (discovered by Lv 6+ Curse Shop workers)
  { id: 'hyperCrane', max: 4, cost: C(350, 350, 300, 0, 8, 4, 0, 1), grow: 1.4, place: 'spot', loop: 3, bp: 'hyperCrane' },
  { id: 'hyperCannon', max: 4, cost: C(420, 420, 360, 0, 4, 8, 0, 1), grow: 1.4, place: 'spot', loop: 3, bp: 'hyperCannon' },
]

export const TURBO_STEP = 0.3   // every turbo level makes robots and machines this much faster

// Loop 3+ Part-Time Workers, Robo-ization, AI Education & Curse Blueprints (5 shops: 0 Silver, 1 Copper, 2 Plastic, 3 Curse, 4 AI Stall).
// Shared global worker cap = 50 + sum(shop.lv - 1) * 2.
// Direct hiring starts capped at Lv 3 and rises up to Lv 5 via AI Stall Education Power (Lv 6+ always evolve organically!).
// All workers can promote all the way to Lv 10 without any promotion cap.
// ALL non-robo workers expire after shiftDur (45s). Lv 3+ workers can be Robo-ized using Robo-Medals (made at AI Stall)
// to gain eternal life (never expire), at the trade-off that Robo-ized workers never promote/evolve further.
export const MERCHANT = {
  maxLv: 10,
  baseHireLv: 3,
  maxHireLvCap: 5,
  baseGlobalCap: 20,          // owner, 2026-12-01: 20 workers at first ...
  capPerLevelUp: 120 / 45,    // ... and still 140 when all five shops reach Lv 10 (20 + 45 level-ups x 2.67)
  shiftDur: 45,              // seconds per shift for all non-robo workers (even Lv 10!)
  basePromoteChance: 0.30,   // Lv 1 chance (see promoteByLv)
  // owner, 2026-11-30: promotion chance at shift end by worker level: Lv 1 30%, -3% per level, Lv 9 3%
  promoteByLv: [0.30, 0.27, 0.24, 0.21, 0.18, 0.15, 0.12, 0.09, 0.03],
  aiEduPromoteStep: 0.04,    // +4% promotion chance per AI Stall Lv above 1 (up to 66% at AI Lv 10)
  caps: [12, 30, 60, 100, 150, 220, 320, 460, 650, 1000],
  // stall processing speed by shop level, doubling each level so the stall keeps up with its workers (Lv 1 = one Lv 1 worker, about 300/min)
  rateMult: [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096],
  // Haul worker (shops 0..2) stats by worker level (1..10): Lv 1 ≈ crane+cannon (~200 items/min)
  // owner, 2026-12-01 (measured, mountain 1 -> silver stall, 13 m): Lv 1 about 100/min, Lv 3 about 200, Lv 6 about 400,
  // Lv 10 about 1500 (in between: Lv 2 140, Lv 4 250, Lv 5 320, Lv 7 560, Lv 8 775, Lv 9 1080)
  aiBotPerMedal: 0.01,   // owner, 2026-12-01: +1% AI robot carry / move / handling speed per robo-medal earned
  workerBatch: [9, 13, 20, 25, 31, 37, 62, 102, 154, 195],
  workerGrab: [5, 6, 7, 8, 10, 12, 14, 18, 24, 33],
  workerSpeed: [6, 6.6, 7.2, 7.8, 8.4, 9, 9.8, 10.6, 11.6, 12.6],
  // Passive shopkeeper production from Lv 4+ (shopkeeper stays at stall)
  shopGenRate: [0, 0, 0, 4, 9, 18, 35, 65, 115, 200],
  // Shop 3 (Curse Merchant) worker production: Lv 1 lots of basic mats, Lv 2+ composite/circuits, Lv 4+ cores/ai, Lv 6+ blueprints & research!
  curseInterval: [2.0, 1.7, 1.45, 1.2, 0.95, 0.78, 0.62, 0.48, 0.36, 0.26],
  curseMatAmt: [10, 18, 30, 48, 75, 115, 175, 260, 390, 580],
  curseOmoiChance: [0.22, 0.32, 0.42, 0.52, 0.64, 0.76, 0.88, 1.0, 1.0, 1.0],
  curseOmoiAmt: [1, 1, 2, 2, 3, 4, 5, 7, 9, 12],
  curseGoodsChance: [0, 0.06, 0.12, 0.19, 0.27, 0.36, 0.46, 0.57, 0.70, 0.85],   // Lv 2+ gears, circuits, molotovs
  curseCoreChance: [0, 0, 0, 0.04, 0.08, 0.14, 0.21, 0.30, 0.42, 0.58],          // Lv 4+ cores
  curseLoveChance: [0, 0, 0, 0.015, 0.03, 0.055, 0.085, 0.12, 0.17, 0.24],       // Lv 4+ 愛
  curseBpChance: [0, 0, 0, 0, 0, 0.05, 0.09, 0.14, 0.20, 0.28],                  // Lv 6+ Blueprints (Hyper Crane/Cannon, Explosion, Curse Tome)
  aiResearchRate: [0, 0, 0, 0, 0, 1.4, 2.8, 5.2, 9.0, 15.0],                     // Lv 6+ research pts/s
  // Shop 4 (AI Stall) worker production: Robo-Medals + Education Power (boosts promotion rate & cap across all shops!)
  aiMedalInterval: [14, 11, 8.5, 6.5, 5.0, 3.8, 2.9, 2.2, 1.6, 1.1],
  // Hire cost for direct hire (Lv 1..3 initially, expandable to Lv 4..5 via AI Stall education!)
  hireCosts: [
    { mat: 3, omoi: 0 },    // Lv 1 派遣バイト (owner: a tenth of the old 30)
    { mat: 65, omoi: 0 },   // Lv 2 ベテラン派遣
    { mat: 120, omoi: 0 },  // Lv 3 リーダー
    { mat: 220, omoi: 0 },  // Lv 4 主任（AI教育 Lv4+で雇用解放）
    { mat: 380, omoi: 0 },  // Lv 5 係長（AI教育 Lv7+で雇用解放）
  ],
  // Love gift promotion bonus per worker Lv 1..9 (Lv1: +10%, ..., Lv9: +1%)
  loveBoostByLv: [0.10, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.03, 0.01],
  // Promotion rate ceiling per worker Lv 1..9 (Lv1..6: 100%, Lv7: 90%, Lv8: 80%, Lv9: 70%)
  promoteCapByLv: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.90, 0.80, 0.70],
  // Robo-ization cost (available for any worker Lv >= 3): eternal life, stops further evolution
  roboCost: (lv) => ({ medals: 100, mat: (lv | 0) * 40 }),   // owner: 100 medals for every robo-ization
}

export const RESEARCH = {
  maxLv: 15,
  capStep: 2,      // +2 max build cap per research level for machines (cranes, cannons, drones, etc.)
  perfStep: 0.15,  // +15% global machine speed/performance per research level
  rangeStep: 0.08, // +8% crane & cannon range per research level
  psiStep: 0.15,   // +15% psychokinesis output & energy/regen per research level
  floorStep: 2,    // owner, 2026-12-01: the factory floor grows 2 m east and 2 m west per research level (60 m -> 120 m wide at Lv 15)
  costFor: (lv) => Math.round(30 * Math.pow(1.4, lv)),
}

/**
 * First-time usage guide key for a build id / device kind.
 * Early simple items (carrier, vacuum, boots, pack2, turbo) return null.
 * Related groups share a single guide:
 * - decS / decC / decP -> 'dec'
 * - decL / extractor / disposer -> 'oil' (3-page visual guide)
 * - press / assembler / depot -> 'factory' (production line guide)
 */
export function guideKeyOf(id) {
  if (!id) return null
  if (id === 'decS' || id === 'decC' || id === 'decP') return 'dec'
  if (id === 'decL' || id === 'extractor' || id === 'disposer') return 'oil'
  if (id === 'press' || id === 'assembler' || id === 'depot') return 'factory'
  if (id === 'carrier' || id === 'vacuum' || id === 'boots' || id === 'boots2' || id === 'pack2' || id === 'turbo' || id === 'dealer') return null
  return GUIDE_DEF[id] ? id : null
}

/** Guide key for Loop 3 part-time worker shops (0..2 Silver/Copper/Plastic, 3 Curse, 4 AI). */
export function allyGuideKeyOf(shopIdx) {
  if (shopIdx === 0 || shopIdx === 1 || shopIdx === 2) return 'allyHaul'
  if (shopIdx === 3) return 'allyCurse'
  if (shopIdx === 4) return 'allyAi'
  return null
}

/** Metadata for each 3D live-preview usage guide popup (scenes in demo.js, text in i18n.js). */
export const GUIDE_DEF = {
  dec:         { floor: true,  large: false, em: true,  pages: ['dec'] },
  robovac:     { floor: false, large: false, em: false, pages: ['robovac'] },
  belt:        { floor: false, large: false, em: false, pages: ['belt'] },
  hopper:      { floor: false, large: false, em: false, pages: ['hopper'] },
  crane:       { floor: false, large: false, em: false, pages: ['crane'] },
  cannon:      { floor: false, large: false, em: false, pages: ['cannon'] },
  blast:       { floor: false, large: false, em: false, pages: ['blast'] },
  autoCarrier: { floor: false, large: false, em: false, pages: ['autoCarrier'] },
  oil:         { floor: false, large: true,  em: false, pages: ['oil_1', 'oil_2', 'oil_3'] },
  factory:     { floor: true,  large: true,  em: true,  pages: ['factory'] },
  drone:       { floor: false, large: false, em: false, pages: ['drone'] },
  hopper2:     { floor: false, large: false, em: false, pages: ['hopper2'] },
  belt2:       { floor: false, large: false, em: false, pages: ['belt2'] },
  bigCrane:    { floor: false, large: false, em: false, pages: ['bigCrane'] },
  longCannon:  { floor: false, large: false, em: false, pages: ['longCannon'] },
  omniVac:     { floor: false, large: false, em: false, pages: ['omniVac'] },
  furnace:     { floor: true,  large: false, em: true,  pages: ['furnace'] },
  hyperCrane:  { floor: false, large: false, em: false, pages: ['hyperCrane'] },
  hyperCannon: { floor: false, large: false, em: false, pages: ['hyperCannon'] },
  psiInfuse:   { floor: false, large: false, em: 'psi', pages: ['psiInfuse'] },
  allyHaul:    { floor: false, large: true,  em: false, pages: ['allyHaul_1', 'allyHaul_2', 'allyHaul_3'] },
  allyCurse:   { floor: false, large: true,  em: false, pages: ['allyCurse_1', 'allyCurse_2', 'allyCurse_3'] },
  allyAi:      { floor: false, large: true,  em: false, pages: ['allyAi_1', 'allyAi_2', 'allyAi_3'] },
}
