// Boot, Palcade SDK, input, placing and wiring devices, the frame loop, the opening, saving and the ending.
import { messages } from './i18n.js'
import {
  createSim, step, build, throwMolotov, buildCost, canPlace, canTarget, canAfford, setTo, setFilter, setMountain, setRecipe, moveDev, removeDev,
  inletAt, isInlet, distToDev, toSave, nearButton, nearMystic, nearAiBot, wakeAiBot, hireWorker, hireWorkers, roboizeWorker, giftLoveToWorker, researchRangeMult, mountainEmpty, beltCost,
  unlockPsi, buyPsiUpgrade, infuseDev, castExplosion, displayCount,
} from './sim.js'
import { createWorld } from './world.js'
import { createUI, fmtBig } from './ui.js'
import { createAudio } from './audio.js'
import { createDemo, stepDemo } from './demo.js'
import { BUILDS, SPEC, AUTO, FLOOR, MYSTIC_POS, PSI, RESEARCH, GUIDE_DEF, guideKeyOf, allyGuideKeyOf, isHopper, isBelt, isBeltId } from './data.js'

const $ = (s) => document.querySelector(s)
async function initPalcade() {
  try {
    if (window.Palcade) return await window.Palcade.init({ startScreen: true })
  } catch (e) {
    console.info('Running standalone outside Palcade:', e && e.message)
  }
  // Standalone local fallback (localStorage-backed) when opened outside the Palcade frame
  const PFX = 'autoscavenger_'
  const read = (k) => { try { const v = localStorage.getItem(PFX + k); return v ? JSON.parse(v) : null } catch { return null } }
  const write = (k, v) => { try { localStorage.setItem(PFX + k, JSON.stringify(v)) } catch { /* ignore */ } }
  const del = (k) => { try { localStorage.removeItem(PFX + k) } catch { /* ignore */ } }
  return {
    player: { id: 'local', name: 'Player' },
    ready: async () => {},
    world: { analytics: { logOnboardingFunnelStep: () => {} } },
    i18n: {
      create: async ({ messages: dict }) => {
        let locale = (navigator.language || 'ja').toLowerCase().startsWith('en') ? 'en' : 'ja'
        const listeners = []
        return {
          get locale() { return locale },
          setLocale(l) { if (dict[l] && l !== locale) { locale = l; for (const fn of listeners) fn(l) } },
          onChange(fn) { listeners.push(fn) },
          t(key, vals) {
            let s = (dict[locale] && dict[locale][key]) ?? (dict.ja && dict.ja[key]) ?? key
            if (vals) for (const [k, v] of Object.entries(vals)) s = s.replaceAll('{' + k + '}', String(v))
            return s
          },
        }
      },
    },
    gameservice: {
      start: async () => {},
      finish: async () => {},
      save: { get: async (k) => read(k), set: async (k, v) => write(k, v), remove: async (k) => del(k) },
      scores: {
        submit: async (val) => {
          const list = read('scores') || []
          list.push({ userId: 'local', name: 'You', best: val })
          list.sort((a, b) => a.best - b.best)
          write('scores', list.slice(0, 10))
        },
        top: async (n = 10) => (read('scores') || []).slice(0, n),
      },
    },
  }
}
const palcade = await initPalcade()
const text = await palcade.i18n.create({ messages })
const { save, scores } = palcade.gameservice

if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('is-touch')
addEventListener('touchstart', () => { if (!document.body.classList.contains('is-touch')) { document.body.classList.add('is-touch'); ui.renderText() } }, { passive: true })
const isTouch = () => document.body.classList.contains('is-touch')

const audio = createAudio()
let world = null
let sim = createSim(null)
let mode = 'loading'   // loading | title | story | flyover | play | pause | modal | ending | result
let saved = null
let clearedLoop = 0
let ending = null
let saveT = 20
let tool = null        // { type: 'place', id, def, step, x1, z1, move } | { type: 'target', dev }
let selected = null    // the device whose card is open
let story = null
let awake = null
let guide = null
let fly = null
const ptr = { cx: 0, cy: 0, live: false, t: 0 }
let marks = null   // glowing spots: valid destinations while wiring
const NEEDS_TO = new Set(['carrier', 'cannon', 'longCannon', 'hyperCannon', 'crane', 'bigCrane', 'hyperCrane', 'robovac', 'press', 'assembler', 'decL'])
let focusT = 0   // seconds the camera keeps looking at newly opened mountains
const funnelDone = new Set()
const funnel = (n, name) => { if (!funnelDone.has(n)) { funnelDone.add(n); palcade.world.analytics.logOnboardingFunnelStep(n, name) } }

const ui = createUI(text, {
  toScreen: (x, y, z) => world && world.toScreen(x, y, z),
  build: (id) => startBuild(id),
  showGuide: (id) => openGuide(id, { action: 'close', manual: true }),
  select: (d, focus) => select(d, focus),
  deselect: () => { selected = null; if (world) { world.cam.focus = null; world.cam.focusZoom = 0 } },
  setFilter: (d, m, on) => { setFilter(sim, d, m, on); audio.sfx('click', 1) },
  setTo: (d, v) => { if (v === 0) { d.to = 0; sim.dirty = true } else setTo(sim, d, v); sim.stats.wired++; audio.sfx('click', 1) },
  setMountain: (d, m) => { setMountain(sim, d, m); audio.sfx('click', 1) },
  setRecipe: (d, r) => { setRecipe(sim, d, r); audio.sfx('click', 1) },
  pickTarget: (d) => startTarget(d),
  move: (d) => { ui.showDevice(null); selected = null; world.cam.focus = null; tool = { type: 'place', id: d.kind, def: { place: isBelt(d) ? 'line' : 'spot' }, step: 0, move: d }; ptr.live = false },
  remove: (d) => { const name = ui.devName(d); if (removeDev(sim, d)) { ui.toast('toast_removed', { name }); select(null) } },
  setTab: (tab) => { ui.setBuildTab(tab, sim); audio.sfx('click', 1) },
  buyPsi: (id) => {
    if (buyPsiUpgrade(sim, id)) {
      audio.sfx('curse', 0.85)
      ui.toast('toast_psi_up', { name: text.t('psi_' + id) }, 'psi')
      ui.state.psig = ''
      saveT = Math.min(saveT, 1)
      if (id === 'infuse' && sim.guides && !sim.guides.psiInfuse) {
        sim.guides.psiInfuse = true
        ui.closePanels()
        openGuide('psiInfuse', { action: 'close' })
      }
    } else audio.sfx('error', 0.7)
  },
  infuse: (d) => {
    if (infuseDev(sim, d)) {
      ui.toast('toast_infuse', { name: ui.devName(d) }, 'psi')
      ui.state.dsig = ''
      saveT = Math.min(saveT, 1)
    } else audio.sfx('error', 0.7)
  },
  hireWorker: (idx, count = 1) => {
    const hired = count > 1 ? hireWorkers(sim, idx, count) : (hireWorker(sim, idx) ? 1 : 0)
    if (hired > 0) {
      handleEvents()
      ui.state.asig = ''
      ui.state.dsig = ''
      saveT = Math.min(saveT, 1)
      const gkey = allyGuideKeyOf(idx)
      if (gkey && sim.guides && !sim.guides[gkey]) {
        sim.guides[gkey] = true
        ui.closePanels()
        openGuide(gkey, { action: 'close' })
      }
    } else audio.sfx('error', 0.7)
  },
  roboize: (wid) => {
    if (roboizeWorker(sim, wid)) {
      handleEvents()
      ui.state.asig = ''
      saveT = Math.min(saveT, 1)
    } else audio.sfx('error', 0.7)
  },
  giftLove: (wid) => {
    if (giftLoveToWorker(sim, wid)) {
      handleEvents()
      ui.state.asig = ''
      saveT = Math.min(saveT, 1)
    } else audio.sfx('error', 0.7)
  },
  promptKey: () => {
    if (sim.phase === 'found' && nearButton(sim)) return { key: 'boom_prompt' }
    if (!tool && sim.aiBot && !sim.aiBot.active && nearAiBot(sim)) return { key: 'ai_prompt' }
    if (!tool && nearMystic(sim)) return { key: 'mystic_prompt' }
    if (tool || selected || isTouch()) return null
    const d = nearDevice()
    return d ? { key: 'prompt_dev', values: { name: ui.devName(d) } } : null
  },
})
ui.renderText()
text.onChange(() => { ui.renderText(); save.set('lang', text.locale) })

// ------------------------------------------------------------------ placing and wiring
function nearDevice() {
  const P = sim.player
  let best = null; let bd = 3.2
  for (const d of sim.devs) { if (d.fixed) continue; const dist = distToDev(d, P.x, P.z); if (dist < bd) { bd = dist; best = d } }
  return best
}
function select(d, focus) {
  selected = d || null
  ui.showDevice(selected)
  world.cam.focus = d && focus ? { x: isBelt(d) ? (d.x + d.x2) / 2 : d.x, z: isBelt(d) ? (d.z + d.z2) / 2 : d.z } : null
  if (d) audio.sfx('click', 1)
}
function endTool() {
  const wasFloor = tool && tool.type === 'place' && SPEC[tool.id] && SPEC[tool.id].floor
  tool = null; world.setGhost(null); ui.setTool(null, sim)
  if (wasFloor && world) { world.cam.focus = null; world.cam.focusZoom = 0 }
}
function startBuild(id) {
  const def = BUILDS.find((b) => b.id === id)
  const cost = buildCost(sim, def)
  const gkey = guideKeyOf(id)
  const firstGuide = !!(gkey && sim.guides && !sim.guides[gkey])
  if (def.place === 'none') {
    const r = build(sim, id)
    if (!r) { ui.lack(cost, sim); audio.sfx('error', 0.7); return }
    if (r !== true && r.kind) {
      ui.closePanels()
      const after = () => { if (!r.to) startTarget(r) }
      if (firstGuide) {
        sim.guides[gkey] = true
        saveT = Math.min(saveT, 1)
        openGuide(gkey, { action: r.to ? 'close' : 'target', then: after })
      } else after()
    }
    return
  }
  const enterPlace = (focusFloor = false) => {
    ui.closePanels(); selected = null
    tool = { type: 'place', id, def, step: 0, move: null }
    ptr.live = false
    if (SPEC[id] && SPEC[id].floor && (focusFloor || sim.player.z < -8)) {
      world.cam.focus = { x: 0, z: (FLOOR.z0 + FLOOR.z1) / 2 }
      world.cam.focusZoom = 1.5
    }
    audio.sfx('click', 1)
  }
  if (firstGuide) {
    sim.guides[gkey] = true
    saveT = Math.min(saveT, 1)
    ui.closePanels(); selected = null
    openGuide(gkey, { action: 'place', then: () => enterPlace(!!(SPEC[id] && SPEC[id].floor)) })
    return
  }
  enterPlace(false)
}
function openGuide(id, opts = {}) {
  const key = GUIDE_DEF[id] ? id : guideKeyOf(id)
  const def = key && GUIDE_DEF[key]
  if (!def) { if (opts.then) opts.then(); return }
  const prevMode = mode === 'guide' ? (guide ? guide.prevMode : 'play') : mode
  const startPage = opts.manual && id === 'extractor' ? 1 : opts.manual && id === 'disposer' ? 2 : 0
  const action = opts.action || 'close'
  guide = { key, def, page: startPage, action, demo: createDemo(def.pages[startPage]), floor: !!def.floor, then: opts.then || null, prevMode, manual: !!opts.manual }
  mode = 'guide'
  audio.setVacuum(false)
  audio.sfx('notice', 0.9)
  if (def.floor && world) {
    world.cam.focus = { x: 0, z: 12.5 }
    world.cam.focusZoom = 1.9
  }
  ui.showGuide(key, { action, page: startPage })
}
function nextGuide() {
  if (!guide) return
  if (guide.page < guide.def.pages.length - 1) {
    guide.page++
    guide.demo = createDemo(guide.def.pages[guide.page])
    audio.sfx('page', 1)
    ui.showGuide(guide.key, { action: guide.action, page: guide.page })
    return
  }
  closeGuide()
}
function prevGuide() {
  if (!guide || guide.page <= 0) return
  guide.page--
  guide.demo = createDemo(guide.def.pages[guide.page])
  audio.sfx('page', 1)
  ui.showGuide(guide.key, { action: guide.action, page: guide.page })
}
function closeGuide() {
  if (!guide) return
  const g = guide
  guide = null
  ui.showGuide(null)
  if (world) world.clearDemo()
  mode = g.prevMode || 'play'
  if (g.floor && world) { world.cam.focus = null; world.cam.focusZoom = 0 }
  audio.sfx('click', 1)
  if (g.then) g.then()
}
function startTarget(d) {
  ui.showDevice(null); selected = d; world.cam.focus = null
  tool = { type: 'target', dev: d }
  ptr.live = false
}
function toolPos() {
  if (ptr.live) { const g = world.groundAt(ptr.cx, ptr.cy); if (g) return g }
  const P = sim.player
  return { x: P.x + Math.sin(P.dir) * 2.8, z: P.z + Math.cos(P.dir) * 2.8 }
}
function evalPlace() {
  const T = tool; const g = toolPos(); let o
  if (T.def.place === 'line') {
    if (T.step === 0) { const h = sim.devs.filter((e) => isHopper(e) || e.kind === 'extractor').sort((a, b) => Math.hypot(a.ix - g.x, a.iz - g.z) - Math.hypot(b.ix - g.x, b.iz - g.z))[0]; o = h && Math.hypot(h.ix - g.x, h.iz - g.z) < 2.2 ? { x: h.ix, z: h.iz } : { x: g.x, z: g.z } } else {
      const n = inletAt(sim, g.x, g.z, T.move ? T.move.id : 0, 0.9)
      o = { x: T.x1, z: T.z1, x2: n ? n.ix : g.x, z2: n ? n.iz : g.z }
    }
  } else o = { x: g.x, z: g.z }
  let why = canPlace(sim, T.id, o, T.move)
  const len = o.x2 != null ? Math.hypot(o.x2 - o.x, o.z2 - o.z) : 0
  let cost = null
  if (!T.move) cost = isBeltId(T.id) ? beltCost(Math.max(SPEC[T.id].min, len), T.id) : buildCost(sim, T.def)
  else if (isBeltId(T.id) && o.x2 != null) cost = beltCost(len, T.id).map((c, m) => Math.max(0, c - T.move.paid[m]))
  if (!why && cost && !canAfford(sim, cost)) why = 'cost'
  return { o, why, cost, len }
}
function evalTarget() {
  const dev = tool.dev; const P = sim.player
  const g = ptr.live ? world.groundAt(ptr.cx, ptr.cy) : null
  const at = g || { x: P.x, z: P.z }
  const cand = inletAt(sim, at.x, at.z, dev.id, g ? 2.2 : 2.6)
  const why = cand ? canTarget(sim, dev, cand) : 'none'
  return { cand, why, at }
}
function updateTool() {
  document.body.classList.toggle('tooling', !!tool)
  if (!tool) { ui.setTool(null, sim); return null }
  if (tool.type === 'place') {
    if (tool.move && !sim.byId.has(tool.move.id)) { endTool(); return null }
    const { o, why, cost, len } = evalPlace()
    const rangeBoostable = tool.id === 'crane' || tool.id === 'bigCrane' || tool.id === 'hyperCrane' || tool.id === 'cannon'
    const baseReach = (!SPEC[tool.id] ? 0 : SPEC[tool.id].reach || (tool.id === 'cannon' ? SPEC.cannon.max : tool.id === 'extractor' ? SPEC.extractor.near : 0)) * (rangeBoostable ? researchRangeMult(sim) : 1)
    const movingCursed = !!(tool.move && tool.move.cursed)
    const reach = rangeBoostable && movingCursed ? baseReach * PSI.infuseRangeMult : baseReach
    const curseReach = rangeBoostable && !movingCursed && sim.psi && sim.psi.infuse ? baseReach * PSI.infuseRangeMult : 0
    world.setGhost({ id: tool.id, x: o.x, z: o.z, x2: o.x2, z2: o.z2, ok: !why, reach, curseReach })
    const line = tool.def.place === 'line'
    const key = line ? (tool.step ? 'tool_line1' : 'tool_line0') : tool.move ? 'tool_move' : tool.def.place === 'mount' ? 'tool_mount' : SPEC[tool.id] && SPEC[tool.id].anchored ? 'tool_spotFixed' : isTouch() ? 'tool_spotTouch' : 'tool_spot'
    ui.setTool({ key, values: key === 'tool_line1' ? { len: Math.round(len) } : key === 'tool_move' ? { name: ui.devName(tool.move) } : undefined, why: why && !(line && tool.step === 1 && why === 'short' && len < 1) ? why : '', cost }, sim)
    return null
  }
  const dev = tool.dev
  if (!sim.byId.has(dev.id)) { endTool(); return null }
  const { cand, why, at } = evalTarget()
  world.setGhost(null)
  ui.setTool({ key: 'tool_target', values: { name: ui.devName(dev) }, why: cand && why ? why : '' }, sim)
  marks = sim.devs.filter((T) => isInlet(T) && !canTarget(sim, dev, T)).map((T) => ({ x: T.ix, z: T.iz }))
  return { ax: dev.x, az: dev.z, bx: cand ? cand.ix : at.x, bz: cand ? cand.iz : at.z, ok: !!cand && !why }
}
function confirmTool() {
  if (!tool || mode !== 'play') return
  if (tool.type === 'place') {
    const { o, why } = evalPlace()
    if (why) { audio.sfx('error', 0.7); ui.toast('why_' + why, undefined, 'bad'); return }
    if (tool.def.place === 'line' && tool.step === 0) { tool.step = 1; tool.x1 = o.x; tool.z1 = o.z; audio.sfx('click', 1); return }
    let d
    if (tool.move) { d = tool.move; if (!moveDev(sim, d, o)) { audio.sfx('error', 0.7); return } } else {
      d = build(sim, tool.id, o)
      if (!d) { audio.sfx('error', 0.7); return }
    }
    endTool()
    if (d && d.kind) {
      if (d.to === AUTO) return
      if (NEEDS_TO.has(d.kind) && !d.to) startTarget(d); else select(d)
    }
    return
  }
  const { cand, why } = evalTarget()
  if (!cand || why) { audio.sfx('error', 0.7); ui.toast('why_' + why, undefined, 'bad'); return }
  const dev = tool.dev
  setTo(sim, dev, cand.id); sim.stats.wired++
  ui.toast('toast_wired', { from: ui.devName(dev), to: ui.devName(cand) }, 'good')
  world.sparkle(cand.ix, 1, cand.iz, '#6dffb0', 14, 3); world.ring(cand.ix, cand.iz, 4, 0.5, '#6dffb0')
  endTool(); select(dev)
}
function cancelTool() { if (tool) { const d = tool.type === 'target' ? tool.dev : null; endTool(); audio.sfx('click', 1); if (d && sim.byId.has(d.id)) select(d) } }
function pickDevice(cx, cy) {
  let best = null; let bd = 1e9
  for (const h of [0, 1.3, 2.6]) {
    const g = world.groundAt(cx, cy, h)
    if (!g) continue
    for (const d of sim.devs) {
      const flatThing = isBelt(d) || SPEC[d.kind].mover || d.mobile
      if (h > 0 && flatThing) continue
      const r = isBelt(d) ? 0.8 : d.mobile ? 1.3 : Math.max(1.2, (SPEC[d.kind].r || 1.2) * 0.75)
      let dist = distToDev(d, g.x, g.z)
      if (d.v) dist = Math.min(dist, Math.hypot(d.v.x - g.x, d.v.z - g.z))
      if (dist < r && dist + h * 0.2 < bd) { bd = dist + h * 0.2; best = d }
    }
  }
  return best
}

// ------------------------------------------------------------------ input
const keys = new Set()
const input = { mx: 0, mz: 0, action: false, actionPressed: false }
const held = { mouse: false, touch: false, sx: 0, sz: 0 }
let pressed = false
const ACTION_KEYS = ['Space', 'KeyE', 'Enter']
// Cheat code on the title screen: up, down, up, down, left, right, A, B -> loop 2 and loop 3 can be started right away (not saved).
const CHEAT = ['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyB']
let cheatPos = 0
let cheatOn = false
function cheatKey(code) {
  cheatPos = code === CHEAT[cheatPos] ? cheatPos + 1 : code === CHEAT[0] ? 1 : 0
  if (cheatPos < CHEAT.length) return
  cheatPos = 0
  if (cheatOn) return
  cheatOn = true
  ui.titleReady(!!saved, Math.max(clearedLoop, 2))
  document.getElementById('cheat-banner').classList.remove('hidden')
  audio.resume().then(() => audio.sfx('fanfare', 1))
}
addEventListener('keydown', (e) => {
  if (mode === 'title' && !e.repeat) cheatKey(e.code)
  if (e.target && e.target.tagName === 'SELECT') return
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (mode === 'story') { if (ACTION_KEYS.includes(e.code)) nextStory(); else if (e.code === 'Escape') endStory(); return }
  if (mode === 'awake') { if (ACTION_KEYS.includes(e.code)) nextAwake(); else if (e.code === 'Escape') endAwake(); return }
  if (mode === 'guide') {
    if (e.code === 'ArrowLeft') prevGuide()
    else if (ACTION_KEYS.includes(e.code) || e.code === 'ArrowRight') nextGuide()
    else if (e.code === 'Escape') closeGuide()
    return
  }
  if (mode === 'flyover') { if (ACTION_KEYS.includes(e.code) || e.code === 'Escape') endFlyover(); return }
  if (mode === 'play' && tool) {
    if (ACTION_KEYS.includes(e.code)) { confirmTool(); return }
    if (e.code === 'Escape') { cancelTool(); return }
  }
  if (ACTION_KEYS.includes(e.code)) pressed = true
  if (mode === 'play' || mode === 'pause') {
    if (e.code === 'KeyB' && mode === 'play') { endTool(); ui.openPanel('build', undefined, sim); audio.sfx('click', 1) }
    if (e.code === 'KeyN' && mode === 'play' && sim.psi && sim.psi.unlocked) { endTool(); ui.openPanel('psi', undefined, sim); audio.sfx('click', 1) }
    if (e.code === 'KeyC' && mode === 'play' && sim.loop >= 3) { endTool(); ui.openPanel('allies', undefined, sim); audio.sfx('click', 1) }
    if (e.code === 'KeyV' && mode === 'play') { endTool(); ui.openPanel('manage', undefined, sim); audio.sfx('click', 1) }
    if (e.code === 'KeyR' && mode === 'play' && !tool) fireMolotov()
    if (e.code === 'KeyX' && mode === 'play' && !tool && sim.psi && sim.psi.explosion) fireExplosion()
    if (e.code === 'KeyF' && mode === 'play' && !tool) { if (selected) select(null); else { const d = nearDevice(); if (d) select(d) } }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play' && ui.panelOpen && e.code === 'Escape') { ui.closePanels(); selected = null; world.cam.focus = null } else togglePause() }
  }
  if (e.code === 'KeyM') toggleMute()
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => { keys.clear(); held.mouse = false })
const canvas = $('#game')
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.live = true; ptr.t = performance.now() } })
canvas.addEventListener('pointerleave', () => { ptr.live = false })
function canvasClick(e) {
  if (mode === 'flyover') { endFlyover(); return true }
  if (mode !== 'play') return true
  ptr.cx = e.clientX; ptr.cy = e.clientY
  if (tool) { ptr.live = true; confirmTool(); if (e.pointerType !== 'mouse') ptr.live = false; return true }
  if (sim.loop >= 2) {
    const g = world.groundAt(e.clientX, e.clientY, 1.0)
    if (g && sim.loop >= 3 && sim.aiBot && Math.hypot(g.x - sim.aiBot.x, g.z - sim.aiBot.z) < 2.2 && nearAiBot(sim)) { talkAiBot(); return true }
    if (g && Math.hypot(g.x - MYSTIC_POS.hx, g.z - MYSTIC_POS.hz) < 2.2 && nearMystic(sim)) { talkMystic(); return true }
  }
  const d = pickDevice(e.clientX, e.clientY)
  if (d) { select(d === selected ? null : d); return true }
  if (selected) { select(null); return true }
  return false
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse') return
  if (e.button === 2) { if (tool) cancelTool(); else if (selected) select(null); return }
  if (e.button !== 0) return
  if (!canvasClick(e)) { held.mouse = true; pressed = true }
})
addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') held.mouse = false })
canvas.addEventListener('wheel', (e) => { if (world) world.cam.zoom = Math.min(3.2, Math.max(0.55, world.cam.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault() }, { passive: false })
{
  const stick = $('#stick'); const knob = $('#knob')
  let id = -1
  const move = (e) => {
    const r = stick.getBoundingClientRect()
    let dx = e.clientX - (r.left + r.width / 2); let dy = e.clientY - (r.top + r.height / 2)
    const d = Math.hypot(dx, dy); const max = 42
    if (d > max) { dx *= max / d; dy *= max / d }
    knob.style.transform = `translate(${dx}px, ${dy}px)`
    held.sx = dx / max; held.sz = dy / max
  }
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e) })
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e) })
  const end = (e) => { if (e.pointerId === id) { id = -1; held.sx = held.sz = 0; knob.style.transform = '' } }
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end)
  const act = $('#actbtn')
  act.addEventListener('pointerdown', (e) => { act.setPointerCapture(e.pointerId); if (tool) { ptr.live = false; confirmTool(); return } held.touch = true; pressed = true; act.classList.add('down') })
  const up = () => { held.touch = false; act.classList.remove('down') }
  act.addEventListener('pointerup', up); act.addEventListener('pointercancel', up)
  // touch on the canvas: a short tap selects or places, two fingers zoom
  const pts = new Map(); let base = 0; let tap = null
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return
    pts.set(e.pointerId, e)
    tap = pts.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null
    if (pts.size === 2) { const [a, b] = [...pts.values()]; base = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / world.cam.zoom }
  })
  canvas.addEventListener('pointermove', (e) => { if (pts.has(e.pointerId)) { pts.set(e.pointerId, e); if (pts.size === 2 && base) { const [a, b] = [...pts.values()]; world.cam.zoom = Math.min(3.2, Math.max(0.55, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / base)) } } })
  const drop = (e) => {
    if (tap && tap.id === e.pointerId && e.type === 'pointerup' && performance.now() - tap.t < 450 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 14) canvasClick(e)
    tap = null; pts.delete(e.pointerId); base = 0
  }
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop)
}
function readInput() {
  let mx = 0; let mz = 0
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1
  input.mx = mx + held.sx; input.mz = mz + held.sz
  input.action = held.mouse || held.touch || ACTION_KEYS.some((k) => keys.has(k))
  input.actionPressed = pressed
  pressed = false
  if (mx || mz) { if (performance.now() - ptr.t > 1200) ptr.live = false; if (world && world.cam.focus) { world.cam.focus = null; world.cam.focusZoom = 0 } }
}

// ------------------------------------------------------------------ buttons
function fireMolotov() {
  const why = throwMolotov(sim)
  if (why) { ui.toast('toast_' + why, undefined, 'bad'); audio.sfx('error', 0.7) }
}
function fireExplosion() {
  const why = castExplosion(sim)
  if (why) { ui.toast('toast_' + why, undefined, 'bad'); audio.sfx('error', 0.7) }
  else handleEvents()
}
function toggleMute() { audio.setMuted(!audio.muted); $('#btn-mute').classList.toggle('muted', audio.muted) }
function togglePause(on) {
  if (mode !== 'play' && mode !== 'pause') return
  const next = on ?? mode === 'play'
  mode = next ? 'pause' : 'play'
  ui.show('#pause', next)
  audio.setVacuum(false)
  if (next) saveNow()
}
async function saveNow(note) {
  if (sim.phase === 'boom') return
  saved = toSave(sim)
  try { await save.set('save', saved); if (note) ui.toast('toast_saved', undefined, 'good') } catch (e) { console.warn('save failed', e) }
}
const click = (sel, fn) => $(sel).addEventListener('click', (e) => { audio.resume(); audio.sfx('click', 1); fn(e) })
// a clicked button must not keep the focus, or Space would press it again
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (b) b.blur() }, true)
click('#btn-build', () => { endTool(); ui.openPanel('build', undefined, sim) })
click('#btn-psi', () => { endTool(); ui.openPanel('psi', undefined, sim) })
click('#btn-allies', () => { endTool(); ui.openPanel('allies', undefined, sim) })
click('#btn-manage', () => { endTool(); ui.openPanel('manage', undefined, sim) })
click('#btn-pause', () => togglePause())
click('#btn-mute', () => toggleMute())
click('#btn-resume', () => togglePause(false))
click('#btn-save', () => saveNow(true))
click('#btn-story', () => { ui.show('#pause', false); startStory(() => { mode = 'pause'; ui.show('#pause', true); ui.show('#hud', true) }) })
click('#btn-restart', () => { ui.show('#confirm', true); confirmThen = () => { ui.show('#pause', false); beginGame(null, sim.loop) } })
click('#btn-no', () => ui.show('#confirm', false))
click('#btn-like-ok', () => { ui.show('#likepop', false); if (ending && ending.likeShown && !ending.done) finishEnding() })
click('#btn-yes', () => { ui.show('#confirm', false); const f = confirmThen; confirmThen = null; if (f) f() })
click('#btn-treasure-ok', () => { ui.show('#treasure', false); mode = 'play'; audio.musicLevel(0.42) })
click('#btn-awake-ok', () => nextAwake())
click('#btn-awake-skip', () => endAwake())
$('.card.awake').addEventListener('click', (e) => { if (mode === 'awake' && !e.target.closest('button')) { audio.resume(); nextAwake() } })
click('#btn-guide-ok', () => nextGuide())
click('#btn-guide-prev', () => prevGuide())
click('#btn-guide-close', () => closeGuide())
$('#guide').addEventListener('click', (e) => { if (mode === 'guide' && e.target === $('#guide')) { audio.resume(); closeGuide() } })
click('#btn-skip', () => { if (ending && !ending.done) ending.skip = true })
click('#btn-again', () => backToTitle())
click('#btn-next-loop', () => { ui.show('#result', false); beginGame(null, sim.loop + 1) })
click('#btn-tool-cancel', () => cancelTool())
click('#btn-fire', () => { if (mode === 'play' && !tool) fireMolotov() })
click('#btn-explosion', () => { if (mode === 'play' && !tool) fireExplosion() })
click('#btn-intro-next', () => nextStory())
click('#btn-intro-skip', () => endStory())
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => { ui.closePanels(); selected = null; if (world) world.cam.focus = null; audio.sfx('click', 1) })
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => { audio.sfx('click', 1); text.setLocale(b.dataset.lang) })
let confirmThen = null
let starting = false
const startWithConfirm = (loop) => { if (saved) { ui.show('#confirm', true); confirmThen = () => beginGame(null, loop) } else beginGame(null, loop) }
click('#btn-start', () => startWithConfirm(1))
click('#btn-loop2', () => startWithConfirm(2))
click('#btn-loop3', () => startWithConfirm(3))
click('#btn-continue', () => beginGame(saved))
// the title music starts with the first touch of the page (browser audio rule)
const unlock = () => { audio.resume().then(() => { if (mode === 'title') audio.music('bgm-title') }) }
addEventListener('pointerdown', unlock, { once: true }); addEventListener('keydown', unlock, { once: true })

function startAwake(kind = 'psi') {
  mode = 'awake'
  awake = { i: 0, kind, fanfared: false }
  endTool()
  audio.setVacuum(false); audio.musicLevel(0.16)
  ui.closePanels(); selected = null
  ui.showAwake(0, kind)
}
function nextAwake() {
  if (!awake) return
  awake.i++
  if (awake.i >= 3) { endAwake(); return }
  if (awake.kind === 'psi' && awake.i === 1 && !awake.fanfared) {
    awake.fanfared = true
    audio.sfx('zelda', 1, 0)
    flash(0.55)
    world.ring(sim.player.x, sim.player.z, 12, 1.1, '#ffd166')
    world.sparkle(sim.player.x, 1.5, sim.player.z, '#ffd166', 45, 7)
    world.sparkle(sim.player.x, 1.5, sim.player.z, '#d68cff', 45, 7)
  } else if (awake.kind === 'ai' && awake.i === 1 && !awake.fanfared) {
    awake.fanfared = true
    audio.sfx('aiBoot', 1, 0)
    flash(0.35)
    world.ring(sim.aiBot.x, sim.aiBot.z, 10, 1.0, '#42d4f4')
    world.sparkle(sim.aiBot.x, 1.5, sim.aiBot.z, '#42d4f4', 40, 6)
  } else audio.sfx('page', 1)
  ui.showAwake(awake.i, awake.kind)
}
function endAwake() {
  if (!awake) return
  if (!awake.fanfared) audio.sfx(awake.kind === 'ai' ? 'aiBoot' : 'zelda', 0.9, 0)
  awake = null
  ui.showAwake(null)
  mode = 'play'
  audio.musicLevel(0.42)
}

function talkAiBot() {
  if (sim.loop < 3 || !sim.aiBot) return
  if (!sim.aiBot.active) {
    wakeAiBot(sim)
    handleEvents()
  } else {
    ui.toast('toast_ai_again', undefined, 'good')
    audio.sfx('notice', 0.7)
  }
}

function talkMystic() {
  if (sim.loop < 2) return
  if (!sim.psi.unlocked) {
    unlockPsi(sim)
    handleEvents()
  } else {
    ui.toast('toast_mystic_again', undefined, 'psi')
    audio.sfx('notice', 0.7)
  }
}

/** From the result screen back to the title: a fresh yard behind it, the loop buttons for every loop cleared so far. */
function backToTitle() {
  for (const id of ['#result', '#likepop', '#credits', '#letterbox', '#pause', '#guide']) ui.show(id, false)
  ending = null; tool = null; selected = null; story = null; fly = null; awake = null; guide = null
  sim = createSim(null)
  world.attach(sim); world.showVacpack(false); world.setGhost(null)
  ui.closePanels(); ui.setTool(null, sim); ui.caption(null)
  ui.show('#hud', false)
  mode = 'title'
  ui.show('#title', true)
  ui.titleReady(!!saved, clearedLoop)
  ui.renderText()
  audio.musicLevel(0.3); audio.music('bgm-title')
}
/** The Start action: tells Palcade play begins, then starts a new game (with the opening) or the saved one. */
async function beginGame(data, loop = 1) {
  if (starting) return
  starting = true
  try {
    await audio.resume()
    await palcade.gameservice.start()
    sim = createSim(data, { loop })
    if (!data) { saved = null; save.remove('save').catch(() => {}) }
    world.attach(sim)
    world.showVacpack(sim.vacuum)
    ending = null; tool = null; selected = null; fly = null; awake = null; guide = null
    world.setGhost(null)
    ui.closePanels(); ui.setTool(null, sim); ui.caption(null); ui.showAwake(null); ui.showGuide(null); ui.showPromoBanner(null)
    for (const id of ['#title', '#result', '#pause', '#letterbox', '#credits', '#treasure', '#awake', '#guide', '#intro']) ui.show(id, false)
    ui.renderText()
    saveT = 20
    funnel(2, 'Started')
    if (data) enterPlay()
    else startStory(() => startFlyover())
  } finally { starting = false }
}
function enterPlay() {
  mode = 'play'
  ui.show('#hud', true)
  audio.musicLevel(0.42)
  audio.music('bgm-play')
}

// ------------------------------------------------------------------ opening: story pages, then a fly-over of the yard
const STORY_PAGES = 5
function storyPages() { return sim.loop >= 2 ? 3 : STORY_PAGES }
function startStory(then) {
  mode = 'story'
  const n = storyPages()
  story = { i: 0, n, then }
  ui.show('#hud', false)
  ui.showIntro(0, n, sim.loop)
  audio.musicLevel(0.3); audio.music('bgm-title')
}
function nextStory() {
  if (!story) return
  audio.sfx('page', 1)
  story.i++
  if (story.i >= story.n) endStory(); else ui.showIntro(story.i, story.n, sim.loop)
}
function endStory() {
  if (!story) return
  const then = story.then
  story = null
  ui.showIntro(null)
  then()
}
function startFlyover() {
  mode = 'flyover'
  const P = sim.player; const z = world.cam.zoom
  fly = {
    t: 0, i: -1,
    segs: [
      { dur: 3.4, cap: 'fly_1', from: [30, 24, -4], to: [12, 17, 2], look: [0, 3, -28], rate: 0.4 },
      { dur: 3.2, cap: 'fly_2', to: [-26, 30, -4], look: [-6, 2, -22], rate: 1.1 },
      { dur: 2.2, cap: 'fly_3', to: [P.x, 1 + 11.5 * z, P.z + 14 * z], look: [P.x, 1, P.z], rate: 2.2 },
    ],
  }
  ui.show('#letterbox', true)
  world.cam.free = true
  audio.musicLevel(0.42); audio.music('bgm-play')
}
function updateFlyover(dt) {
  const F = fly; const cam = world.cam
  F.t += dt
  let i = 0; let acc = 0
  while (i < F.segs.length && F.t >= acc + F.segs[i].dur) { acc += F.segs[i].dur; i++ }
  if (i >= F.segs.length) { endFlyover(); return }
  const s = F.segs[i]
  if (i !== F.i) {
    F.i = i
    ui.caption(s.cap)
    cam.rate = s.rate
    cam.look.set(...s.look)
    if (s.from) { cam.pos.set(...s.from); cam.cut = true; F.pending = s.to } else cam.pos.set(...s.to)
  } else if (F.pending) { cam.pos.set(...F.pending); F.pending = null }
}
function endFlyover() {
  if (!fly) return
  fly = null
  world.cam.free = false; world.cam.rate = 0
  ui.caption(null); ui.show('#letterbox', false)
  enterPlay()
}

// ------------------------------------------------------------------ simulation events
let vacToastT = 0; let needT = 6
const warned = new Set()
function handleEvents() {
  for (const e of sim.events) {
    world.handleEvent(e, sim, audio, ui)
    switch (e.type) {
      case 'pick': if (e.player) funnel(3, 'First pick'); break
      case 'processed': funnel(4, 'First material'); break
      case 'bagFull': ui.toast('toast_bagFull', undefined, 'bad'); break
      case 'mismatch': ui.toast('toast_mismatch', undefined, 'bad'); break
      case 'noRoute': ui.toast('toast_noRoute', undefined, 'bad'); break
      case 'queueFull': ui.toast('toast_queueFull', undefined, 'bad'); break
      case 'build': {
        if (e.ref && e.ref !== true && e.ref.kind) ui.toast('toast_placed', { name: ui.devName(e.ref) }, 'good')
        else if (e.id !== 'blast') ui.toast('built_toast', { name: ui.buildName(e.id) }, 'good')
        if (e.id === 'carrier') funnel(5, 'Carrier built')
        if (e.id === 'vacuum') funnel(6, 'Vacuum built')
        if (e.id.startsWith('dec')) funnel(7, 'Decomposer built')
        if (e.id === 'robovac') funnel(8, 'Robo vac built')
        saveT = Math.min(saveT, 1)
        break
      }
      case 'stage': {
        ui.toast(e.stage === 2 ? 'toast_stage2' : 'toast_stage3', undefined, 'big')
        const group = sim.mountains.filter((M) => M.grp === e.stage - 1)
        world.cam.focus = { x: group.reduce((a, M) => a + M.x, 0) / group.length, z: Math.max(-60, group.reduce((a, M) => a + M.z, 0) / group.length + 22) }
        focusT = 3.2
        if (e.stage === 3) funnel(9, 'All mountains open')
        saveT = Math.min(saveT, 1)
        break
      }
      case 'cleared': ui.toast(e.aiBonus ? 'toast_cleared_ai' : 'toast_cleared', { n: e.m + 1, bonus: e.bonus, ai: e.aiBonus || 0 }, e.aiBonus ? 'ai' : 'big'); break
      case 'blast':
        flash(e.explosion ? 0.75 : e.merchant ? 0.14 : 0.45)
        if (e.explosion && (e.n || e.idxs.length)) ui.toast('toast_explosion', { n: displayCount(sim, e.n || e.idxs.length).toLocaleString() }, 'big')
        else if (!e.merchant && (e.n || e.idxs.length)) ui.toast('toast_blast', { n: displayCount(sim, e.n || e.idxs.length).toLocaleString() }, 'good')
        break
      case 'clogged': ui.toast('st_clogged', undefined, 'big'); audio.sfx('error', 1); break
      case 'vacMove': if (vacToastT <= 0) { vacToastT = 6; ui.toast('toast_vacMove', { name: ui.devName(e.vac) }) } break
      case 'vacIdle': if (vacToastT <= 0) { vacToastT = 8; ui.toast('toast_vacIdle', { name: ui.devName(e.vac) }, 'bad') } break
      case 'jam': ui.toast('toast_jam', undefined, 'big'); break
      case 'courier': ui.toast('toast_courier', { name: text.t('name_dealer' + e.dealer) }, 'big'); break
      case 'psiDrop': if (e.kind === 'ai') ui.toast('toast_psi_ai', undefined, 'ai'); break
      case 'psiAwake':
        startAwake('psi')
        saveNow()
        break
      case 'aiWake':
        startAwake('ai')
        saveNow()
        break
      case 'merchantUp': {
        const nm = e.idx === 4 ? text.t('merchant_4') : e.idx === 3 ? text.t('merchant_3') : text.t('name_dealer' + e.idx)
        const rk = text.t('rank_' + e.lv)
        ui.toast('toast_merchant_up', { name: nm, lv: e.lv, rank: rk }, 'big')
        if (!e.first && (e.lv === 4 || e.lv === 6 || e.lv === 10)) {
          flash(e.lv === 10 ? 0.65 : 0.35)
          ui.showPromoBanner(text.t('promo_mile_tag'), text.t('promo_mile_title', { name: nm, lv: e.lv, rank: rk }), text.t('promo_mile_' + e.lv), e.lv === 10)
        }
        saveT = Math.min(saveT, 1)
        break
      }
      case 'workerPromote': {
        const nm = e.shop === 4 ? text.t('merchant_4') : e.shop === 3 ? text.t('merchant_3') : text.t('name_dealer' + e.shop)
        const rk = text.t('rank_' + e.lv)
        if (e.first) {
          flash(0.7)
          world.cam.focus = { x: e.x, z: e.z }
          focusT = 2.8
          ui.showPromoBanner(text.t('promo_first_tag'), text.t('promo_first_title'), text.t('promo_first_sub', { name: nm, lv: e.lv, rank: rk }), true)
        } else if (e.lv <= sim.merchants[e.shop].lv) {
          ui.toast('toast_worker_promote', { name: nm, lv: e.lv, rank: rk }, 'good')
        }
        break
      }
      case 'workerRobo': {
        const nm = e.shop === 4 ? text.t('merchant_4') : e.shop === 3 ? text.t('merchant_3') : text.t('name_dealer' + e.shop)
        ui.toast('toast_worker_robo', { name: nm, lv: e.lv }, 'big')
        break
      }
      case 'workerLove': {
        const nm = e.shop === 4 ? text.t('merchant_4') : e.shop === 3 ? text.t('merchant_3') : text.t('name_dealer' + e.shop)
        ui.toast('toast_worker_love', { name: nm, lv: e.lv, pct: e.pct }, 'ai')
        break
      }
      case 'tankSpawn':
        flash(0.5)
        ui.toast('toast_tank_spawn', undefined, 'big')
        break
      case 'blueprint':
        ui.toast('toast_blueprint', { name: text.t('bp_' + e.id) }, 'big')
        ui.state.bsig = ''; ui.state.psig = ''
        saveT = Math.min(saveT, 1)
        break
      case 'researchUp':
        ui.toast('toast_research_up', { lv: e.lv, cap: e.lv * RESEARCH.capStep, perf: Math.round(e.lv * RESEARCH.perfStep * 100), rng: Math.round(e.lv * RESEARCH.rangeStep * 100), psi: Math.round(e.lv * RESEARCH.psiStep * 100) }, 'big')
        ui.state.bsig = ''; ui.state.psig = ''
        saveT = Math.min(saveT, 1)
        break
      case 'treasure':
        mode = 'modal'
        endTool()
        audio.setVacuum(false); audio.musicLevel(0.12); audio.sfx('fanfare', 1)
        world.sparkle(sim.player.x, 1.5, sim.player.z, '#ffd166', 60, 7); world.ring(sim.player.x, sim.player.z, 9, 1.2)
        ui.closePanels(); selected = null; ui.showTreasure(e.how, sim.courier.dealer, sim.loop)
        funnel(10, 'Treasure found')
        saveNow()
        break
    }
  }
  sim.events.length = 0
}
/** Reminds the player once about a device that was left without a destination. */
function remindTargets(dt) {
  needT -= dt
  if (needT > 0 || tool) return
  needT = 10
  const d = sim.devs.find((d) => NEEDS_TO.has(d.kind) && !d.to && !warned.has(d.id))
  if (d) { warned.add(d.id); ui.toast('toast_needTarget', { name: ui.devName(d) }, 'bad') }
}

// ------------------------------------------------------------------ ending
const CREDITS = [[null, 'credits_1'], ['credits_2', 'credits_3'], ['credits_2', 'credits_4'], ['credits_2', 'credits_5'], ['credits_6', 'credits_7'], ['credits_6', 'credits_8'], [null, 'credits_9'], [null, 'credits_10'], [null, 'credits_11']]
const WALK_Z = 17.2
function startEnding() {
  mode = 'ending'
  endTool(); selected = null
  ui.closePanels(); ui.show('#hud', false); ui.show('#letterbox', true); ui.creditLine('', ''); ui.show('#credits', true)   // the skip button is there from the first blast
  audio.setVacuum(false); audio.sfx('plunger', 1); audio.musicLevel(0.5); audio.music('ending', { loop: false })
  const stats = { time: Math.round(sim.t), items: displayCount(sim, sim.stats.picked + sim.stats.blasted), machines: sim.stats.built }
  sim.phase = 'boom'
  world.cam.free = true; world.cam.rate = 0; world.cam.pos.set(0, 44, 34); world.cam.look.set(0, 4, -50)
  world.setTod(2)
  ending = { t: 0, list: sim.mountains.map((M) => M.i), next: 1.5, walk: -1, credit: -1, px: 24, extra: 0, stats, done: false, skip: false, megaAgain: 0 }
}
function flash(v) { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = String(v); void f.offsetWidth; f.style.transition = 'opacity .7s'; f.style.opacity = '0' }
function blow(M) {
  if (mountainEmpty(M)) world.explosion(M.x, M.z, 4); else world.explodeMountain(M)
  M.alive.fill(0); M.stock.fill(0); M.remaining = 0; M.remBy = [0, 0, 0, 0]; M.treasureAlive = false; M.curR = 0
}
function updateEnding(dt) {
  const E = ending
  E.t += dt
  while (E.list.length && E.t >= E.next) {
    const M = sim.mountains[E.list.shift()]
    blow(M)
    audio.sfx('explosion', M.i === 9 ? 1 : 0.7, 0)
    flash(M.i === 9 ? 0.85 : 0.35)
    if (M.i === 9) E.megaAgain = E.t + 0.45
    E.next = E.t + (E.list.length === 1 ? 1.6 : 0.75)
    world.cam.look.set(M.x * 0.5, 4, Math.min(-28, M.z * 0.85))
    if (E.list.length === 1) { world.cam.pos.set(0, 40, -34); world.cam.look.set(0, 8, -118) }
  }
  if (E.megaAgain && E.t >= E.megaAgain) { E.megaAgain = 0; const M = sim.mountains[9]; world.explosion(M.x - 8, M.z + 5, 9); world.explosion(M.x + 9, M.z - 3, 8); world.explosion(M.x, M.z + 12, 7); audio.sfx('explosion', 0.8, 0); flash(0.6) }
  if (!E.list.length && E.walk < 0) E.walk = Math.max(E.t + 2.6, 4)
  if (E.walk >= 0 && E.t >= E.walk) {
    if (E.credit < 0) {   // cut to the walk home
      E.credit = 0; E.creditT = 0.6
      world.cam.cut = true
      ui.show('#credits', true)
      world.player.play('strut', 1)
    }
    E.px = Math.max(-24, E.px - 1.25 * dt)
    const pz = WALK_Z
    const P = world.player
    P.pivot.position.set(E.px, 0, pz); P.pivot.rotation.y = -Math.PI / 2
    if (E.px <= -24) P.play('idle', 1)
    sim.player.x = E.px; sim.player.z = pz
    world.cam.pos.set(E.px - 5.6, 1.25, pz + 3.6); world.cam.look.set(E.px + 2.1, 1.5, pz - 0.9)
    E.creditT -= dt
    if (E.creditT <= 0 && E.credit < CREDITS.length) {
      const [small, main] = CREDITS[E.credit++]
      const v = { n: main === 'credits_3' ? fmtBig(E.stats.items, text.locale) : E.stats.machines, time: fmt(E.stats.time) }
      ui.creditLine(small ? text.t(small) : '', text.t(main, main === 'credits_3' || main === 'credits_4' ? { n: v.n } : main === 'credits_5' ? { time: v.time } : undefined))
      E.creditT = 3.7
      if (main === 'credits_11') E.likeAt = E.t + THANKS_LINGER   // owner, 2026-12-02: let "Thank you for playing" sink in, then ask for a like
    }
    E.extra -= dt
    if (E.extra <= 0) { E.extra = 1.6 + Math.random() * 1.8; farBoom(0.28) }
    if (E.likeAt && E.t >= E.likeAt) { E.likeAt = 0; showLikePop() }
  }
  // the skip button: settle the blasts, then go straight to the like popup (its OK button opens the result screen)
  if (E.skip && !E.done && !E.likeShown) {
    E.skip = false
    if (E.list.length) { for (const i of E.list) blow(sim.mountains[i]); E.list.length = 0 }
    if (E.walk < 0) E.walk = 0
    ui.show('#credits', false)
    showLikePop()
  }
}
const THANKS_LINGER = 9   // seconds "Thank you for playing!" stays alone on screen before the like popup
/** "Please like the game on the TOP page" popup, once per ending, every loop. Its OK button opens the result screen. */
function showLikePop() {
  if (!ending || ending.likeShown) return
  ending.likeShown = true
  ui.show('#likepop', true)
  audio.sfx('click', 1)
}
/** An extra blast somewhere behind the walk home. */
function farBoom(vol) {
  const E = ending
  world.explosion(E.px + 6 + Math.random() * 26, -18 - Math.random() * 46, 3 + Math.random() * 4)
  if (vol) audio.sfx('explosion', vol, 0.5)
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`
async function finishEnding() {
  const E = ending
  E.done = true
  if (E.list.length) { for (const i of E.list) blow(sim.mountains[i]); E.list.length = 0 }
  if (E.walk < 0 || E.credit < 0) { E.walk = 0; E.t = Math.max(E.t, 0) }
  ui.show('#credits', false)
  mode = 'result'
  funnel(11, 'Ending watched')
  saved = null
  clearedLoop = Math.max(clearedLoop, sim.loop)
  try { localStorage.setItem('autoscavenger_clearedLoop', String(clearedLoop)) } catch (e) { /* ignore */ }
  let rank = []
  let record = null
  try {
    await save.set('clearedLoop', clearedLoop)
    await save.remove('save')
    if (sim.loop === 1) {
      // owner, 2026-12-02: rankings are per loop. Palcade keeps one scoreboard per game, so it holds loop 1 only;
      // loops 2+ keep the player's own best time per loop in the save data.
      await scores.submit(E.stats.time, { order: 'asc' })
      rank = (await scores.top(10, { order: 'asc' })) || []
    } else {
      const bests = (await save.get('bestTimes')) || {}
      const prev = bests[sim.loop]
      record = { best: prev == null ? E.stats.time : Math.min(prev, E.stats.time), isNew: prev == null || E.stats.time < prev }
      if (record.isNew) { bests[sim.loop] = E.stats.time; await save.set('bestTimes', bests) }
    }
  } catch (e) { console.warn('score failed', e) }
  ui.showResult(E.stats, rank, palcade.player && palcade.player.id, sim.loop, record)
  await palcade.gameservice.finish()
}

// ------------------------------------------------------------------ frame loop
let last = performance.now()
let slow = 0
function frame(now) {
  requestAnimationFrame(frame)
  const real = (now - last) / 1000
  const dt = Math.min(0.1, real)
  const simDt = Math.min(0.25, real)   // the simulation keeps real time even when frames are slow
  last = now
  if (!world) return
  if (mode === 'play') {
    slow = real > 0.05 ? slow + real : Math.max(0, slow - real * 2)
    if (slow > 3) { slow = 0; world.lowerQuality() }
  }
  readInput()
  let preview = null
  marks = null
  if (mode === 'play') {
    if (tool) { input.action = false; input.actionPressed = false }
    if (focusT > 0) { focusT -= real; if (focusT <= 0 && world.cam.focus && !selected) world.cam.focus = null }
    if (sim.phase === 'found' && input.actionPressed && nearButton(sim)) startEnding()
    else if (!tool && input.actionPressed && sim.aiBot && !sim.aiBot.active && nearAiBot(sim)) talkAiBot()
    else if (!tool && input.actionPressed && nearMystic(sim)) talkMystic()
    else {
      let left = simDt; let first = true
      while (left > 0.0001) {
        const h = Math.min(left, 1 / 30)
        step(sim, first ? input : { ...input, actionPressed: false }, h)
        left -= h; first = false
      }
      audio.setVacuum(sim.player.sucking && sim.bag.length < (sim.pack2 ? 48 : 24))
      handleEvents()
      preview = updateTool()
      remindTargets(dt)
      vacToastT -= dt
      saveT -= dt
      if (saveT <= 0) { saveT = 20; saveNow() }
    }
  } else if (mode === 'flyover') updateFlyover(simDt)
  if (mode === 'ending' || mode === 'result') { if (ending) { if (mode === 'ending') updateEnding(simDt); else if (ending.walk >= 0) updateEndingWalkOnly(simDt) } }
  const cinematic = mode === 'ending' || mode === 'result'
  const showAll = !!tool || ui.state.build || ui.state.manage
  const floorGuide = (mode === 'guide' && !!(guide && guide.floor)) || (mode === 'play' && !!tool && tool.type === 'place' && !!(SPEC[tool.id] && SPEC[tool.id].floor))
  if (mode === 'guide' && guide && guide.demo) {
    stepDemo(guide.demo, dt)
    world.renderDemo($('#guide-canvas'), guide.demo, (k) => text.t(k), dt)
  }
  world.update(sim, mode === 'pause' ? 0 : cinematic ? simDt : dt, { cinematic, audio, links: mode === 'play' && showAll ? 'all' : 'none', selected: mode === 'play' ? selected : null, preview, marks, floorGuide })
  world.render()
  { const fb = document.getElementById('btn-fire'); const n = sim.mats[6] | 0; if (fb.dataset.n !== String(n)) { fb.dataset.n = n; fb.textContent = '🔥 ' + n } fb.classList.toggle('hidden', !(mode === 'play' && (n > 0 || sim.stage >= 3))) }
  ui.update(sim, world, dt, mode === 'play' || mode === 'pause' || mode === 'modal' || mode === 'awake' || mode === 'guide' || mode === 'flyover', mode !== 'flyover', { floorGuide })
}
function updateEndingWalkOnly(dt) {
  const E = ending
  E.extra -= dt
  if (E.extra <= 0) { E.extra = 3 + Math.random() * 3; farBoom(0) }
}
addEventListener('resize', () => world && world.resize())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (mode === 'play') { togglePause(true) } audio.suspend() } else audio.resume()
})

// ------------------------------------------------------------------ boot
ui.setLoading(0)
requestAnimationFrame(frame)
let pw = 0; let pa = 0
const prog = () => ui.setLoading(pw * 0.8 + pa * 0.2)
const [w, , data, lang, cleared] = await Promise.all([
  createWorld(canvas, (p) => { pw = Math.max(pw, p); prog() }),
  audio.load((p) => { pa = p; prog() }),
  save.get('save').catch(() => null),
  save.get('lang').catch(() => null),
  save.get('clearedLoop').catch(() => 0),
])
// the title uses the display font in both languages: wait for it (briefly) so the logo does not flash in a fallback
await Promise.race([Promise.all([document.fonts.load('400 40px "Dela Gothic One"', messages.ja.title + messages.en.title), document.fonts.load('700 14px "M PLUS Rounded 1c"', messages.ja.story)]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {})
world = w
world.resize()
world.attach(sim)
world.showVacpack(false)
if (lang === 'ja' || lang === 'en') { if (lang !== text.locale) text.setLocale(lang) }
saved = data && data.v === 5 && Array.isArray(data.ms) && Array.isArray(data.devs) ? data : null
let localCleared = 0
try { localCleared = parseInt(localStorage.getItem('autoscavenger_clearedLoop') || '0', 10) || 0 } catch (e) { /* ignore */ }
if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  const q = new URLSearchParams(location.search)
  const qc = parseInt(q.get('cleared') || '0', 10)
  if (qc > 0) localCleared = Math.max(localCleared, qc)
}
clearedLoop = Math.max(cleared | 0, localCleared)   // (the title cheat code only shows the buttons; it is never saved)
mode = 'title'
ui.setLoading(1)
ui.titleReady(!!saved, clearedLoop)
ui.renderText()
for (let i = 1; i <= STORY_PAGES; i++) { const im = new Image(); im.src = `assets/story${i}.jpg` }   // warm the opening pictures
funnel(1, 'Loaded')
if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  // test hooks for the local preview harness only
  window.__game = {
    get sim() { return sim }, get world() { return world }, get mode() { return mode }, get tool() { return tool }, get selected() { return selected }, ui, audio,
    build: (id, o) => build(sim, id, { free: true, ...o }),
    api: { setTo, setFilter, setMountain, setRecipe, moveDev, removeDev, canPlace, canTarget, AUTO, unlockPsi, buyPsiUpgrade, infuseDev, wakeAiBot, hireWorker, hireWorkers, roboizeWorker, giftLoveToWorker, castExplosion },
    select, startBuild, confirmTool, beginGame, talkMystic, talkAiBot, startEnding, openGuide, closeGuide, get ending() { return ending },
    setClearedLoop: (n) => { clearedLoop = n; ui.titleReady(!!saved, clearedLoop) },
    reloadFromSave: () => beginGame(JSON.parse(JSON.stringify(toSave(sim)))),
    skip: (sec) => { const idle = { mx: 0, mz: 0, action: false, actionPressed: false }; for (let i = 0; i < sec * 30 && mode === 'play'; i++) { step(sim, idle, 1 / 30); handleEvents() } },
  }
}
await palcade.ready()
