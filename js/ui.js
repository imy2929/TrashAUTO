// HUD, build menu, device card, manage panel, world labels and overlays. DOM only; text always comes from the dictionary.
import { ITEM_TYPES, MAT_IDS, MAT_COLORS, CAT_COLORS, GOOD_ICONS, BUILDS, SPEC, AUTO, NM, NS, FLOOR, MYSTIC_POS, AI_STALL_POS, PSI, MERCHANT, RESEARCH, GUIDE_DEF, guideKeyOf, allyGuideKeyOf, devColor, recipesOf, isCrane, isCannon, isHopper, isBelt, isBeltId, infuseCostOf } from './data.js'
import { aiBotBoost, bagCap, buildCost, buildCount, buildMax, buildVisible, canAfford, canTarget, isInlet, mountainEmpty, totalRemaining, beltCost, displayCount, psiMaxEnergy, psiReach, psiRate, psiLevel, psiUpgradeCost, psiUpgradeVisible, psiUpgradeMax, canAffordPsi, maxTotalWorkers, totalWorkerCount, shopWorkerCount, maxHireLv, hireLevel, hireCost, canHireWorker, promoteChance, workerLoveBonus, workerPromoteChance, canGiftLove, roboCost, canRoboizeWorker } from './sim.js'

const $ = (s) => document.querySelector(s)
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
const fmtNum = (n) => Math.round(n).toLocaleString()
/**
 * Big counts with units (owner, 2026-12-01: the ending shows 万 / 億 ...). ja: 1億2345万, 3兆500億; en: 12.3 million, 4.56 billion.
 * Below 10,000 (ja) / 1,000,000 (en) the plain number with separators is used.
 */
export function fmtBig(n, locale) {
  n = Math.max(0, Math.round(n))
  if (locale === 'ja') {
    const units = [['京', 1e16], ['兆', 1e12], ['億', 1e8], ['万', 1e4]]
    let out = ''; let rest = n; let used = 0
    for (const [u, v] of units) {
      if (used >= 2) break
      const k = Math.floor(rest / v)
      if (k > 0) { out += String(k) + u; rest -= k * v; used++ } else if (used) used++
    }
    if (!out) return n.toLocaleString('ja-JP')
    if (used < 2 && rest > 0 && n < 1e8) out += String(rest)   // e.g. 3万4567
    return out
  }
  const units = [['quadrillion', 1e15], ['trillion', 1e12], ['billion', 1e9], ['million', 1e6]]
  for (const [u, v] of units) {
    if (n >= v) { const x = n / v; return `${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/\.?0+$/, '')} ${u}` }
  }
  return n.toLocaleString('en-US')
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec)); const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}
const ICON = { disposer: 'disposer', decS: 'decomposer', decC: 'decomposer', decP: 'decomposer', decL: 'refinery', autoCarrier: 'carrier', omniVac: 'robovac', bigCrane: 'crane', hyperCrane: 'crane', longCannon: 'cannon', hyperCannon: 'cannon', hopper2: 'hopper', belt2: 'belt', boots2: 'boots', pack2: 'vacuum', extractor: 'extractor' }
const GOLD = new Set(['autoCarrier', 'omniVac', 'bigCrane', 'hyperCrane', 'longCannon', 'hyperCannon', 'hopper2', 'belt2', 'boots2', 'pack2'])
const DEC_MAT = { decS: 0, decC: 1, decP: 2, decL: 3 }
const HINT = { carrier: 'carrier', autoCarrier: 'carrier', drone: 'carrier', belt: 'belt', belt2: 'belt', hopper: 'hopper', hopper2: 'hopper2', extractor: 'extractor', crane: 'crane', bigCrane: 'crane', hyperCrane: 'crane', cannon: 'cannon', longCannon: 'cannon', hyperCannon: 'cannon', robovac: 'vac', omniVac: 'vac', press: 'mach', assembler: 'mach' }
const WARN = new Set(['noTarget', 'noAccept', 'noReach', 'noItems', 'queueFull', 'clogged', 'noHopper'])
const HAS_FILTER = new Set(['carrier', 'autoCarrier', 'drone', 'belt', 'belt2', 'cannon', 'longCannon', 'hyperCannon', 'crane', 'bigCrane', 'hyperCrane', 'robovac', 'omniVac'])
const HAS_TO = new Set(['carrier', 'autoCarrier', 'cannon', 'longCannon', 'hyperCannon', 'crane', 'bigCrane', 'hyperCrane', 'robovac', 'omniVac', 'press', 'assembler', 'decL'])
const INTRO_GOALS = new Set(['goal_pick', 'goal_give', 'goal_carrier', 'goal_wire', 'goal_feed', 'goal_vacuum', 'goal_dec', 'goal_robovac', 'goal_mystic', 'goal_aibot'])

export function createUI(text, actions) {
  const t = (k, v) => text.t(k, v)
  const state = { build: false, buildTab: 'build', manage: false, sig: '', bsig: '', psig: '', asig: '', dsig: '', goal: '', hudT: 0, panelT: 0, gains: 0, lastMats: new Array(NS).fill(-1), lastOmoi: -1, lastAi: -1, prompt: '', dev: null, tool: '' }
  const labels = new Map()
  const labelsRoot = $('#labels'); const gainsRoot = $('#gains')
  const matEls = [...document.querySelectorAll('#mats .mat')]
  // oil and the four goods get their chips here: they only show once the last mountains are open
  for (let m = 3; m < NS; m++) {
    const chip = el('div', 'mat extra hidden'); chip.dataset.m = m
    const icon = m === 3 ? el('i', 'ingot') : el('i', 'gicon', GOOD_ICONS[m - 4])
    chip.append(icon, el('b', '', '0')); if (m === 6) chip.append(el('kbd', 'rkey', 'R')); $('#mats').append(chip); matEls.push(chip)
  }

  // ---------------- names
  const devName = (d) => (d.kind === 'dealer' ? t('name_dealer' + d.mat) : d.kind === 'furnace' ? t('name_furnace') + (d.no > 1 ? ' ' + d.no : '') : d.kind === 'autoCarrier' ? t('name_autoCarrier', { n: d.no }) : d.kind === 'robovac' ? t('name_robovac', { n: d.no }) : d.kind === 'omniVac' ? t('name_omniVac', { n: d.no }) : t('name_' + d.kind, { n: d.no }))
  const mountainName = (i) => (i === 9 ? t('name_mountainMega') : t('name_mountain', { n: i + 1 }))
  const buildName = (id) => t('build_' + id)
  const toName = (sim, d) => { if (d.to === AUTO) return t('manage_auto'); const T = sim.byId.get(d.to); return T ? devName(T) : t('dev_unset') }
  const colorOf = devColor
  const catName = (c) => t('cat_' + c)
  const recipeLabel = (d) => { const R = recipesOf(d.kind)[d.recipe]; return catName(ITEM_TYPES[R.out].mat) }
  const needsText = (R) => R.in.map(([c, n]) => `${catName(c)}×${n}`).join(' + ')
  function routeText(sim, d) {
    if (d.kind === 'drone') return '→ ' + t('dev_droneAuto')
    if (d.proc || isHopper(d)) return ''
    if (d.kind === 'extractor') { const H = sim.byId.get(d.src); return H ? `${devName(H)} → ${t('cat_3')}` : t('st_noHopper') }
    if (d.mach) return `${recipeLabel(d)} → ${toName(sim, d)}`
    if (isBelt(d)) { const F = sim.byId.get(d.from); return `${F ? devName(F) : t('name_intake')} → ${toName(sim, d)}` }
    if (d.mobile || isCrane(d)) { const M = sim.mountains[d.m]; return `${M ? mountainName(M.i) : t('dev_reachNone')} → ${toName(sim, d)}` }
    return `→ ${toName(sim, d)}`
  }

  // ---------------- static text
  function renderText() {
    document.documentElement.lang = text.locale
    document.title = t('title')
    for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t)
    for (const n of document.querySelectorAll('[data-title]')) { n.title = t(n.dataset.title); n.setAttribute('aria-label', t(n.dataset.title)) }
    for (const n of document.querySelectorAll('[data-lang]')) n.classList.toggle('on', n.dataset.lang === text.locale)
    const logo = $('#logo'); logo.textContent = ''
    for (const part of t('title').split(/(?<=[・ ])/)) { const sp = el('span', '', part.trim()); logo.append(sp) }
    $('#tagline').textContent = t('tagline'); $('#story').textContent = t('story')
    $('#controls').textContent = document.body.classList.contains('is-touch') ? t('controlsTouch') : t('controlsLine')
    $('#btn-start').textContent = $('#btn-continue').classList.contains('hidden') ? t('start') : t('newGame')
    $('#btn-continue').textContent = t('continue')
    state.sig = ''; state.bsig = ''; state.psig = ''; state.asig = ''; state.dsig = ''; state.goal = ''; state.prompt = '\u0000'; state.tool = '\u0000'; state.bagKey = ''
    for (const l of labels.values()) l.key = ''
    medalEl.title = t('medal_title')
    matEls.forEach((c, m) => { c.title = m < 3 ? t('mat_' + MAT_IDS[m]) : m === 3 ? t('mat_oil') : catName(m) })
    if (state.intro) showIntro(state.intro.i, state.intro.n, state.intro.loop)
    if (state.awake != null) showAwake(state.awake.i, state.awake.kind)
    if (state.guide) showGuide(state.guide.key, state.guide.opts)
    if (state.caption) caption(state.caption)
  }

  // ---------------- toasts and gains
  function toast(key, values, cls = '') {
    const root = $('#toasts')
    while (root.children.length >= 3) root.firstChild.remove()
    const n = el('div', 'toast ' + cls, t(key, values))
    root.append(n)
    setTimeout(() => n.remove(), 3400)
  }
  function gain(m, n, pos) {
    matEls[m].classList.remove('bump'); void matEls[m].offsetWidth; matEls[m].classList.add('bump')
    if (!pos || state.gains > 14 || !actions.toScreen) return
    const s = actions.toScreen(pos.x, pos.y, pos.z)
    if (!s) return
    const g = el('div', 'gain', '+' + n)
    g.style.setProperty('--c', MAT_COLORS[m])
    g.style.transform = `translate(${Math.round(s.x + (m - 1) * 34)}px, ${Math.round(s.y)}px)`
    gainsRoot.append(g); state.gains++
    setTimeout(() => { g.remove(); state.gains-- }, 950)
  }
  // What a curse-shop / AI-stall worker just made: a short row of icons that floats up above the worker's head
  const MADE_ICON = { mats: '🧱', omoi: '💭', good4: GOOD_ICONS[0], good5: GOOD_ICONS[1], good6: GOOD_ICONS[2], good7: GOOD_ICONS[3], ai: '♥', bp: '📜', medal: '🏅' }
  function popMade(made, pos) {
    if (!pos || state.gains > 24 || !actions.toScreen) return
    const s = actions.toScreen(pos.x, pos.y, pos.z)
    if (!s) return
    const g = el('div', 'made')
    for (const m of made) { const c = el('span', 'mk ' + m.k); c.append(el('i', '', MADE_ICON[m.k] || '★'), document.createTextNode('+' + m.n)); g.append(c) }
    g.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`
    gainsRoot.append(g); state.gains++
    setTimeout(() => { g.remove(); state.gains-- }, 1500)
  }
  const medalEl = (() => { const c = el('div', 'mat extra medalchip hidden'); c.append(el('i', 'gicon', '🏅'), el('b', '', '0')); $('#mats').append(c); return c })()
  function lack(cost, sim) { cost.forEach((c, m) => { if (sim.mats[m] < c) { matEls[m].classList.remove('lack'); void matEls[m].offsetWidth; matEls[m].classList.add('lack') } }) }
  function costChips(cost, sim) {
    const costs = el('div', 'costs')
    cost.forEach((c, m) => {
      if (m >= 3 && !c) return   // oil and goods only show where they are needed
      const chip = el('span', 'cost'); chip.dataset.m = m; chip.dataset.c = c
      chip.append(m < 4 ? el('i', 'ingot') : el('i', 'gicon', GOOD_ICONS[m - 4]), document.createTextNode(String(c)))
      if (m >= 4) chip.style.setProperty('--c', CAT_COLORS[m])
      if (sim && sim.mats[m] < c) chip.classList.add('lack')
      costs.append(chip)
    })
    return costs
  }

  // ---------------- goal line
  function goalKey(sim) {
    const s = sim.stats
    const carriers = sim.devs.filter((d) => d.kind === 'carrier')
    if (sim.phase !== 'play') return 'goal_boom'
    if (sim.loop >= 3 && sim.aiBot && !sim.aiBot.active) return 'goal_aibot'
    if (sim.loop >= 2 && !sim.psi.unlocked) return 'goal_mystic'
    if (s.picked === 0) return 'goal_pick'
    if (s.given === 0 && s.fed === 0 && s.processed === 0) return 'goal_give'
    if (!carriers.length) return 'goal_carrier'
    if (carriers.every((c) => !c.to) && s.fed === 0) return 'goal_wire'
    if (s.fed === 0 && sim.loop === 1) return 'goal_feed'
    if (!sim.vacuum) return 'goal_vacuum'
    if (buildCount(sim, 'dec') === 0) return 'goal_dec'
    if (buildCount(sim, 'robovac') === 0) return 'goal_robovac'
    if (!s.manage) return 'goal_manage'
    if (sim.stage < 3) return buildCount(sim, 'crane') === 0 || buildCount(sim, 'cannon') === 0 ? 'goal_free' : 'goal_clear'
    if (buildCount(sim, 'decL') === 0) return 'goal_oil'
    if (buildCount(sim, 'press') === 0 || sim.stats.made === 0) return 'goal_factory'
    return sim.loop >= 3 ? 'goal_treasure3' : sim.loop === 2 ? 'goal_treasure2' : 'goal_treasure'
  }

  // ---------------- labels in the world
  function label(id, cls) {
    let l = labels.get(id)
    if (!l) { l = { e: el('div', 'label ' + (cls || '')), key: '', shown: true }; labelsRoot.append(l.e); labels.set(id, l) }
    l.seen = true
    return l
  }
  function place(l, s, key, html) {
    if (!s) { if (l.shown) { l.e.style.display = 'none'; l.shown = false } return }
    if (!l.shown) { l.e.style.display = ''; l.shown = true }
    l.e.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, -100%)`
    if (l.key !== key) { l.key = key; html(l.e) }
  }
  function setLines(e, a, b, strong) {
    e.textContent = a
    if (strong) { const s = el('b', '', strong); e.append(s) }
    if (b) e.append(el('small', '', b))
  }
  function updateLabels(sim, world, opts = {}) {
    for (const l of labels.values()) l.seen = false
    const P = sim.player
    const all = state.build || state.manage || !!state.tool   // while building or managing, every device shows its name and route
    if (opts.floorGuide) {
      const l = label('floor-here', 'floor-here')
      const cz = (FLOOR.z0 + FLOOR.z1) / 2
      let s = world.toScreen(0, 1.4, cz)
      if (s) {
        const W = window.innerWidth; const H = window.innerHeight
        s = { x: Math.min(W - 140, Math.max(140, s.x)), y: Math.min(H - 120, Math.max(120, s.y)) }
      }
      place(l, s, `fh|${text.locale}`, (e) => { setLines(e, t('floor_here_main'), t('floor_here_sub')) })
    }
    for (const M of sim.mountains) {
      const l = label('m' + M.i, M.i === 9 ? 'mega' : '')
      if (mountainEmpty(M) || !M.unlocked) { place(l, null); continue }
      const disp = displayCount(sim, M.remaining)
      const key = `${disp}|${text.locale}`
      const s = world.toScreen(M.x, M.h * world.pileScale(M) + 1.2, M.z)
      place(l, s, key, (e) => { setLines(e, mountainName(M.i), t('left', { n: fmtNum(disp) })) })
    }
    if (sim.loop >= 2) {
      const mr3 = sim.loop >= 3 && sim.merchants ? sim.merchants[3] : null
      const dist = Math.hypot(P.x - MYSTIC_POS.hx, P.z - MYSTIC_POS.hz)
      if (!sim.psi.unlocked || dist < 35) {
        const l = label('mystic', 'mystic')
        const s = world.toScreen(MYSTIC_POS.hx, 3.2, MYSTIC_POS.hz)
        const lvTag = mr3 && mr3.lv > 1 ? ` Lv${mr3.lv}` : ''
        place(l, s, `${sim.psi.unlocked ? 1 : 0}|${lvTag}|${text.locale}`, (e) => {
          setLines(e, t('mystic_name') + lvTag, t(sim.psi.unlocked ? 'mystic_sub1' : 'mystic_sub0'))
        })
      }
    }
    if (sim.loop >= 3 && sim.merchants && sim.merchants[4]) {
      const mr4 = sim.merchants[4]
      const dist = Math.hypot(P.x - AI_STALL_POS.x, P.z - AI_STALL_POS.z)
      if (dist < 42) {
        const l = label('aistall', 'ai')
        const s = world.toScreen(AI_STALL_POS.x, 4.1, AI_STALL_POS.z)
        place(l, s, `${mr4.lv}|${sim.roboMedals}|${text.locale}`, (e) => {
          setLines(e, `${t('ai_stall_label')} Lv${mr4.lv}`, `🏅 ${sim.roboMedals}`)
        })
      }
    }
    if (sim.loop >= 3 && sim.aiBot) {
      const A = sim.aiBot
      const l = label('aibot', 'ai')
      const s = world.toScreen(A.x, 2.7, A.z)
      const b = aiBotBoost(sim)
      const cap = Math.round(bagCap(sim) * b)
      const pct = Math.round((b - 1) * 100)
      place(l, s, `${A.active ? 1 : 0}|${A.cargo.length}|${cap}|${pct}|${text.locale}`, (e) => {
        setLines(e, t('ai_name'), A.active ? t(pct > 0 ? 'ai_sub2' : 'ai_sub1', { n: A.cargo.length, cap, pct }) : t('ai_sub0'))
      })
    }
    for (const d of sim.devs) {
      const warn = WARN.has(d.reason) && d.reason !== 'queueFull' && d.reason !== 'noItems'
      const x = isBelt(d) ? (d.x + d.x2) / 2 : d.x; const z = isBelt(d) ? (d.z + d.z2) / 2 : d.z
      const dist = Math.hypot(P.x - x, P.z - z)
      if (!(state.dev === d || warn || (d.proc || d.mach ? dist < 60 : dist < (all ? 40 : 7)))) continue
      const l = label('d' + d.id)
      const S = SPEC[d.kind]
      const n = d.buf.length + (d.items ? d.items.length : 0)
      const dLv = d.kind === 'dealer' && sim.loop >= 3 && sim.merchants ? sim.merchants[d.mat].lv : 0
      const key = `${d.reason}|${n}|${d.cap}|${dLv}|${d.to}|${d.m}|${d.cursed ? 1 : 0}|${d.filter.join('')}|${text.locale}`
      const h = d.proc || d.mach ? (d.kind === 'dealer' ? 3.9 : d.kind === 'furnace' ? 4.9 : d.kind === 'decL' || d.mach ? 3.9 : 3.1) : d.kind === 'hyperCrane' ? 7.6 : d.kind === 'bigCrane' ? 6.4 : d.kind === 'crane' ? 4.6 : d.kind === 'hyperCannon' ? 4.5 : d.kind === 'longCannon' || d.kind === 'hopper2' ? 3.8 : isHopper(d) || isCannon(d) || d.kind === 'extractor' ? 3.1 : isBelt(d) ? 1.5 : d.mobile ? 1.5 : 0.1
      let s = world.toScreen(x, h, S.mover ? z + 2.0 : z)
      if (s && d.reason === 'clogged') {
        // keep the clog alarm on screen and below the top bar, even when the hopper is near an edge
        const W = window.innerWidth; const H = window.innerHeight
        s = { x: Math.min(W - 190, Math.max(190, s.x)), y: Math.min(H - 120, Math.max(window.innerWidth < 760 ? 230 : 190, s.y)) }
      }
      place(l, s, key + (d.mach ? `|${d.recipe}|${d.obuf.length}` : ''), (e) => {
        e.style.setProperty('--c', d.cursed ? '#c77dff' : colorOf(d))
        e.classList.toggle('warn', warn || (d.proc && d.buf.length >= d.cap))
        e.classList.toggle('alarm', d.reason === 'clogged')
        e.classList.toggle('cursed', !!d.cursed)
        const nm = (d.cursed ? '✦ ' : '') + devName(d) + (dLv > 1 ? ` Lv${dLv}` : '')
        if (d.reason === 'clogged') setLines(e, t('st_clogged'), nm)   // a big red call to action above the hopper
        else if (d.proc) setLines(e, nm, t('queue', { n: d.buf.length, cap: d.cap }))
        else if (d.mach) setLines(e, nm, warn ? t('st_' + d.reason) : routeText(sim, d), n ? String(n) : '')
        else setLines(e, nm, warn ? t('st_' + d.reason) : routeText(sim, d), n ? String(n) : '')
      })
    }
    // AI-stall workers: a medal above the head, ringed by a gauge that fills up until the next medal
    if (sim.workers) for (const w of sim.workers) {
      if (w.shop !== 4) continue
      const l = label('wm' + w.id, 'medalring')
      const s = world.toScreen(w.x, 3.15, w.z)
      place(l, s, 'm', (e) => { e.textContent = ''; e.append(el('i', '', '🏅')) })
      const iv = MERCHANT.aiMedalInterval[Math.max(0, Math.min(9, w.lv - 1))]
      l.e.style.setProperty('--p', Math.max(0, Math.min(1, 1 - w.actT / iv)).toFixed(3))
    }
    for (const [id, l] of labels) if (!l.seen) { l.e.remove(); labels.delete(id) }
  }
  function hideLabels() { for (const l of labels.values()) { l.e.style.display = 'none'; l.shown = false } }

  // ---------------- build panel
  function renderBuild(sim) {
    const list = $('#build-list')
    const rLv = sim.research ? sim.research.lv : 0
    const sig = text.locale + sim.stage + '|' + rLv + '|' + (sim.blueprints ? Object.values(sim.blueprints).map((v) => (v ? 1 : 0)).join('') : '') + '|' + BUILDS.map((b) => `${buildVisible(sim, b) ? 1 : 0}${buildCount(sim, b.id)}`).join('')
    if (sig !== state.bsig) {
      state.bsig = sig
      const scroll = list.scrollTop
      list.textContent = ''
      let teaser = false
      for (const b of BUILDS) {
        if (!buildVisible(sim, b)) {
          if (!b.req || (b.stage && sim.stage < b.stage)) continue   // closed until the last mountains open: no teaser
          if (!teaser) { teaser = true; list.append(el('div', 'bcard locked', t('build_locked', { name: buildName(b.req[0] === 'dec' ? 'decS' : b.req[0]) }))) }
          continue
        }
        const n = buildCount(sim, b.id); const lim = buildMax(sim, b); const max = n >= lim
        const card = el('div', 'bcard'); card.dataset.id = b.id
        const img = el('img', 'ico' + (GOLD.has(b.id) ? ' gold' : '')); img.src = `assets/icons/${ICON[b.id] || b.id}.jpg`; img.alt = ''
        if (b.id in DEC_MAT) img.style.borderColor = MAT_COLORS[DEC_MAT[b.id]]
        const h = el('h3', '', buildName(b.id))
        if (lim > 1 && lim < 90) h.append(el('small', '', `${n}/${lim}`))
        if (guideKeyOf(b.id)) {
          const hb = el('button', 'helpbtn', '?')
          hb.title = t('guide_help_tip')
          hb.setAttribute('aria-label', t('guide_help_tip'))
          hb.onclick = (ev) => { ev.stopPropagation(); actions.showGuide && actions.showGuide(b.id) }
          h.append(hb)
        }
        const btn = el('button', 'build-go', max ? t('build_max') : t('build_btn'))
        btn.disabled = max
        btn.onclick = () => actions.build(b.id)
        const desc = b.id in DEC_MAT ? t('build_dec_d', { mat: t('mat_' + MAT_IDS[DEC_MAT[b.id]]) }) : t('build_' + b.id + '_d')
        card.append(img, h, btn, el('p', '', desc))
        if (!max) {
          const costs = costChips(isBeltId(b.id) ? beltCost(10, b.id) : buildCost(sim, b)); costs.classList.add('wide')
          if (isBeltId(b.id)) costs.append(el('em', '', t('build_belt_note')))
          card.append(costs)
        }
        list.append(card)
      }
      list.scrollTop = scroll
    }
    for (const card of list.querySelectorAll('.bcard[data-id]')) {
      const b = BUILDS.find((x) => x.id === card.dataset.id)
      const max = buildCount(sim, b.id) >= buildMax(sim, b)
      const cost = isBeltId(b.id) ? beltCost(SPEC[b.id].min, b.id) : buildCost(sim, b)
      const ok = !max && canAfford(sim, cost)
      card.classList.toggle('can', ok)
      const btn = card.querySelector('button.build-go'); if (btn && !max) btn.disabled = !ok
      for (const chip of card.querySelectorAll('.cost')) chip.classList.toggle('lack', sim.mats[+chip.dataset.m] < +chip.dataset.c)
    }
  }
  function anyAffordable(sim) {
    return BUILDS.some((b) => !isBeltId(b.id) && b.id !== 'blast' && buildVisible(sim, b) && buildCount(sim, b.id) < buildMax(sim, b) && canAfford(sim, buildCost(sim, b)))
  }
  function anyPsiAffordable(sim) {
    return sim.psi && sim.psi.unlocked && PSI.upgrades.some((u) => canAffordPsi(sim, u.id))
  }
  function anyMerchantAffordable(sim) {
    return sim.loop >= 3 && sim.merchants && [0, 1, 2, 3, 4].some((i) => canHireWorker(sim, i))
  }
  const merchantName = (i) => (i === 4 ? t('merchant_4') : i === 3 ? t('merchant_3') : t('name_dealer' + i))
  function merchantCostChips(c, sim) {
    const box = el('div', 'costs')
    for (let m = 0; m < 3; m++) {
      const chip = el('span', 'cost'); chip.dataset.m = m; chip.dataset.c = c.mat
      chip.append(el('i', 'ingot'), document.createTextNode(String(c.mat)))
      if (sim.mats[m] < c.mat) chip.classList.add('lack')
      box.append(chip)
    }
    if (c.omoi > 0) {
      const pc = el('span', 'pcost' + (sim.psi.omoi < c.omoi ? ' lack' : ''), `✦ ${t('psi_omoi')} × ${c.omoi}`)
      box.append(pc)
    }
    return box
  }
  function renderAllies(sim) {
    const list = $('#allies-list')
    const shops = [0, 1, 2, 3, 4]
    const wCounts = shops.map((i) => shopWorkerCount(sim, i))
    const tot = totalWorkerCount(sim)
    const maxTot = maxTotalWorkers(sim)
    const pPct = Math.round(promoteChance(sim) * 100)
    const hMax = maxHireLv(sim)
    const wMinLife = shops.map((i) => {
      const ws = (sim.workers || []).filter((w) => w.shop === i && !w.robo && Number.isFinite(w.life))
      return ws.length ? Math.ceil(Math.min(...ws.map((w) => w.life))) : -1
    })
    const rosterSig = (sim.workers || []).map((w) => `${w.id}:${w.lv}:${w.robo ? 'R' : Math.ceil(w.life)}:${Math.round((w.loveBoost || 0) * 100)}`).join(',')
    const R = sim.research
    const sig = [
      text.locale, sim.loop, sim.vacuum ? 1 : 0, sim.pack2 ? 1 : 0, sim.boots ? 1 : 0, sim.boots2 ? 1 : 0,
      sim.aiBot && sim.aiBot.active ? 1 : 0,
      tot, maxTot, sim.roboMedals || 0, sim.psi ? sim.psi.ai : 0, pPct, hMax,
      ...(sim.merchants || []).map((m) => m.lv),
      ...wCounts, ...wMinLife, rosterSig,
      shops.map((i) => (canHireWorker(sim, i) ? 1 : 0)).join(''),
      R ? `${R.lv}:${Math.floor(R.prog)}` : '',
    ].join('|')
    if (sig === state.asig) return
    state.asig = sig
    const scroll = list.scrollTop
    list.textContent = ''
    // Shared Global Cap + Robo-Medal + AI Education Summary Card
    const sum = el('div', 'acard sumcard')
    sum.append(
      el('h3', '', t('allies_summary', { cur: tot, max: maxTot, medals: sim.roboMedals || 0 })),
      el('div', 'astat', t('allies_edu', { pct: pPct, hlv: hMax })),
      el('p', '', t('worker_hire_cap_note', { hlv: hMax })),
    )
    list.append(sum)
    // AI Robot card
    if (sim.aiBot) {
      const A = sim.aiBot
      const card = el('div', 'acard'); card.style.setProperty('--c', '#42d4f4')
      card.append(el('h3', '', `🤖 ${t('ai_name')}`))
      card.append(el('div', 'astat', A.active ? t('ai_status_on', { cap: bagCap(sim), gear: t(sim.vacuum ? 'ai_gear_vac' : 'ai_gear_hand') }) : t('ai_status_wait')))
      card.append(el('p', '', t('ai_card_d')))
      list.append(card)
    }
    // Research card (visible once Lv 6+ Curse/AI or any research progress exists)
    if (R && (R.lv > 0 || R.prog > 0 || (sim.merchants && (sim.merchants[3].lv >= 6 || sim.merchants[4].lv >= 6)))) {
      const rc = el('div', 'acard rcard')
      const capAdd = R.lv * RESEARCH.capStep
      const perfPct = Math.round(R.lv * RESEARCH.perfStep * 100)
      const rngPct = Math.round(R.lv * RESEARCH.rangeStep * 100)
      const psiPct = Math.round(R.lv * RESEARCH.psiStep * 100)
      rc.append(el('h3', '', t('research_title', { lv: R.lv })))
      rc.append(el('div', 'astat', R.lv >= RESEARCH.maxLv ? t('research_max', { cap: capAdd, perf: perfPct, rng: rngPct, psi: psiPct }) : t('research_bonus', { cap: capAdd, perf: perfPct, rng: rngPct, psi: psiPct })))
      if (R.lv < RESEARCH.maxLv) {
        const bar = el('div', 'rbar'); const fill = el('i')
        fill.style.width = Math.min(100, Math.round((R.prog / R.need) * 100)) + '%'
        bar.append(fill)
        rc.append(bar, el('p', '', t('research_prog', { p: Math.floor(R.prog), need: R.need })))
      }
      list.append(rc)
    }
    // 5 Shops (Silver, Copper, Plastic, Curse, AI Stall)
    const colors = [MAT_COLORS[0], MAT_COLORS[1], MAT_COLORS[2], '#b56bff', '#21b8d8']
    const full = tot >= maxTot
    for (const i of shops) {
      const mr = sim.merchants[i]
      const hLv = hireLevel(sim, i)
      const c = hireCost(sim, i)
      const n = wCounts[i]
      const ok = canHireWorker(sim, i)
      const card = el('div', 'acard' + (full ? ' max' : ok ? ' can' : ''))
      card.style.setProperty('--c', colors[i])
      const h = el('h3', '', merchantName(i))
      h.append(el('small', '', `Lv ${mr.lv}/${MERCHANT.maxLv}`))
      const agk = allyGuideKeyOf(i)
      if (agk) {
        const hb = el('button', 'helpbtn', '?')
        hb.title = t('guide_help_tip')
        hb.setAttribute('aria-label', t('guide_help_tip'))
        hb.onclick = (ev) => { ev.stopPropagation(); actions.showGuide && actions.showGuide(agk) }
        h.append(hb)
      }
      const btns = el('div', 'hire-btns')
      const btn = el('button', '', full ? t('worker_full') : t('worker_hire_btn', { lv: hLv }))
      btn.disabled = !ok
      btn.onclick = () => actions.hireWorker && actions.hireWorker(i, 1)
      btns.append(btn)
      if (!full) {
        const b5 = el('button', 'multi', t('worker_hire5_btn'))
        b5.disabled = !ok
        b5.onclick = () => actions.hireWorker && actions.hireWorker(i, 5)
        btns.append(b5)
      }
      const rank = t('rank_' + mr.lv)
      const stat = i < 3
        ? t('worker_stat', { n, lv: mr.lv, cap: MERCHANT.caps[mr.lv - 1], rank })
        : i === 3 ? t('worker_stat_curse', { n, lv: mr.lv, rank })
        : t('worker_stat_ai', { n, lv: mr.lv, rank })
      card.append(h, btns, el('div', 'astat', stat), el('p', '', t('merchant_m' + i + '_d')))
      if (wMinLife[i] >= 0) {
        // the worker whose shift ends first, with its own level's promotion chance
        const nw = (sim.workers || []).filter((w) => w.shop === i && !w.robo && Number.isFinite(w.life)).sort((a, b) => a.life - b.life)[0]
        card.append(el('div', 'amilestone', t('worker_shift_left', { s: wMinLife[i], pct: Math.round(workerPromoteChance(sim, nw) * 100) })))
      }
      // Roster of active workers at this shop: gift Love (Lv 1..9) to raise promotion %, or Robo-ize (Lv 3+) for eternal life!
      const elig = (sim.workers || []).filter((w) => w.shop === i).sort((a, b) => (b.robo ? 1 : 0) - (a.robo ? 1 : 0) || b.lv - a.lv)
      if (elig.length) {
        const roster = el('div', 'wroster')
        for (const w of elig.slice(0, 18)) {
          const ch = el('span', 'wchip' + (w.robo ? ' robo' : w.lv >= 4 ? ' hi' : ''))
          if (w.robo) {
            ch.textContent = `${t('robo_tag')} Lv${w.lv}`
          } else {
            const wPct = Math.round(workerPromoteChance(sim, w) * 100)
            ch.append(document.createTextNode(`Lv${w.lv}(${Math.ceil(w.life)}s)${w.lv < 10 ? ` ${wPct}%` : ''}`))
            // shift time left as a small gauge
            const g = el('i', 'wtime'); const fr = Math.max(0, Math.min(1, w.life / (w.maxLife || 45)))
            g.style.setProperty('--f', fr.toFixed(3)); g.classList.toggle('low', fr < 0.25); ch.append(g)
            if (w.lv < 10) {
              const addPct = Math.round(workerLoveBonus(w.lv) * 100)
              const lb = el('button', 'lovebtn', t('love_btn', { p: addPct }))
              lb.disabled = !canGiftLove(sim, w)
              lb.onclick = () => actions.giftLove && actions.giftLove(w.id)
              ch.append(lb)
            }
            if (w.lv >= 3) {
              const rc = roboCost(w)
              const rb = el('button', 'robobtn', t('robo_btn', { m: rc.medals }))
              rb.disabled = !canRoboizeWorker(sim, w)
              rb.onclick = () => actions.roboize && actions.roboize(w.id)
              ch.append(rb)
            }
          }
          roster.append(ch)
        }
        card.append(roster)
      }
      if (c && !full) card.append(merchantCostChips(c, sim))
      list.append(card)
    }
    list.scrollTop = scroll
  }
  function renderPsi(sim) {
    const P = sim.psi
    const sum = $('#psi-summary')
    const list = $('#psi-list')
    const rLv = sim.research ? sim.research.lv : 0
    const bpSig = sim.blueprints ? `${sim.blueprints.explosion ? 1 : 0}${sim.blueprints.tank ? 1 : 0}${sim.blueprints.psiBook ? 1 : 0}` : ''
    const tkN = sim.tanks ? sim.tanks.length : 0
    const sig = [text.locale, P.omoi, P.ai, P.lvDur, P.lvPow, P.lvRng, P.lvSpd || 0, P.infuse ? 1 : 0, P.overdrive ? 1 : 0, P.auto ? 1 : 0, P.explosion ? 1 : 0, tkN, rLv, bpSig].join('|')
    if (sig === state.psig) return
    state.psig = sig
    sum.textContent = ''
    const top = el('div', 'psi-sum-top')
    top.append(
      el('span', 'psi-chip omoi', `✦ ${t('psi_omoi')} ${P.omoi}`),
      el('span', 'psi-chip ai', `♥ ${t('psi_ai')} ${P.ai}`),
    )
    const stats = el('div', 'psi-sum-stats')
    const reach = psiReach(sim)
    stats.append(
      el('span', '', t('psi_stat_rate', { n: fmtNum(Math.round(psiRate(sim) * 60)) })),
      el('span', '', Number.isFinite(reach) ? t('psi_stat_reach', { r: reach }) : t('psi_stat_reach_inf')),
      el('span', '', P.auto ? t('psi_auto_tag') : t('psi_stat_dur', { s: Math.round(psiMaxEnergy(sim)) })),
    )
    sum.append(top, stats)

    const scroll = list.scrollTop
    list.textContent = ''
    const addSection = (titleKey, cur) => {
      list.append(el('div', 'sec', t(titleKey)))
      for (const u of PSI.upgrades.filter((x) => x.cur === cur && psiUpgradeVisible(sim, x))) {
        const lv = psiLevel(sim, u.id)
        const lim = psiUpgradeMax(sim, u.id)
        const max = lv >= lim
        const c = psiUpgradeCost(sim, u.id)
        const ok = !max && canAffordPsi(sim, u.id)
        const card = el('div', 'pcard' + (cur === 'ai' ? ' ai-card' : '') + (max ? ' done' : ok ? ' can' : ''))
        const h = el('h3', '', t('psi_' + u.id))
        if (!Number.isFinite(lim)) h.append(el('small', '', `Lv ${lv} (∞)`))
        else if (lim > 1) h.append(el('small', '', `Lv ${lv}/${lim}`))
        if (u.id === 'infuse') {
          const hb = el('button', 'helpbtn', '?')
          hb.title = t('guide_help_tip')
          hb.setAttribute('aria-label', t('guide_help_tip'))
          hb.onclick = (ev) => { ev.stopPropagation(); actions.showGuide && actions.showGuide('psiInfuse') }
          h.append(hb)
        }
        const btn = el('button', '', max ? t('psi_btn_done') : cur === 'ai' ? t('psi_btn_learn') : t('psi_btn_up'))
        btn.disabled = !ok
        btn.onclick = () => actions.buyPsi && actions.buyPsi(u.id)
        card.append(h, btn, el('p', '', t('psi_' + u.id + '_d')))
        if (c) {
          const pc = el('span', 'pcost' + (cur === 'ai' ? ' ai' : '') + (ok ? '' : ' lack'), `${cur === 'ai' ? '♥ ' + t('psi_ai') : '✦ ' + t('psi_omoi')} × ${c.cost}`)
          card.append(pc)
        }
        list.append(card)
      }
    }
    addSection('psi_sec_omoi', 'omoi')
    addSection('psi_sec_ai', 'ai')
    list.scrollTop = scroll
  }
  function setBuildTab(tab, sim) {
    const canPsi = !!(sim && sim.psi && sim.psi.unlocked)
    const canAllies = !!(sim && sim.loop >= 3)
    state.buildTab = tab === 'psi' && canPsi ? 'psi' : tab === 'allies' && canAllies ? 'allies' : 'build'
    for (const b of document.querySelectorAll('#build-tabs .tab')) b.classList.toggle('on', b.dataset.tab === state.buildTab)
    $('#build-pane').classList.toggle('hidden', state.buildTab !== 'build')
    $('#psi-pane').classList.toggle('hidden', state.buildTab !== 'psi')
    $('#allies-pane').classList.toggle('hidden', state.buildTab !== 'allies')
    $('#build-panel-title').textContent = t(state.buildTab === 'psi' ? 'psi_title' : state.buildTab === 'allies' ? 'allies_title' : 'build_title')
    $('#btn-build').classList.toggle('on', state.build && state.buildTab === 'build')
    $('#btn-psi').classList.toggle('on', state.build && state.buildTab === 'psi')
    $('#btn-allies').classList.toggle('on', state.build && state.buildTab === 'allies')
    state.bsig = ''; state.psig = ''; state.asig = ''; state.panelT = 0
  }
  for (const b of document.querySelectorAll('#build-tabs .tab')) b.addEventListener('click', () => { if (actions.setTab) actions.setTab(b.dataset.tab) })

  // ---------------- shared controls
  function select(options, value, onChange) {
    const s = el('select')
    for (const [v, name] of options) { const o = el('option', '', name); o.value = v; s.append(o) }
    s.value = String(value)
    s.onchange = () => { onChange(+s.value); s.blur() }
    return s
  }
  function meter(name, cls) {
    const m = el('div', 'meter'); const bar = el('div', 'bar ' + (cls || '')); const i = el('i'); bar.append(i); const b = el('b')
    m.append(el('span', '', name), bar, b)
    return { m, i, b }
  }
  const setSt = (s, d) => {
    const reason = d.reason || 'idle'
    const k = 'st_' + reason
    if (s.dataset.k !== k + text.locale) { s.dataset.k = k + text.locale; s.textContent = t(k) }
    s.className = 'st ' + (WARN.has(reason) ? 'warn' : reason === 'idle' ? 'idle' : '')
  }
  const setBar = (mt, v) => { mt.i.style.width = Math.round(v * 100) + '%'; mt.i.className = v < 0.35 ? 'low' : ''; const txt = Math.round(v * 100) + '%'; if (mt.b.textContent !== txt) mt.b.textContent = txt }
  const setQueue = (q, d) => {
    const full = d.buf.length >= d.cap
    q.i.style.width = Math.round((d.buf.length / d.cap) * 100) + '%'; q.i.className = full ? 'hot' : ''
    const txt = `${d.buf.length}/${d.cap}`; if (q.b.textContent !== txt) q.b.textContent = txt
  }

  // ---------------- manage panel
  const dyn = []   // updaters for the live parts of the manage panel
  function renderManage(sim) {
    const list = $('#manage-list')
    const sig = [text.locale, sim.devs.map((d) => `${d.id}${d.to}${d.m ?? ''}${d.filter.join('')}`).join(','), sim.mountains.map((M) => (M.unlocked ? 1 : 0)).join('')].join('|')
    if (sig !== state.sig) {
      state.sig = sig
      const scroll = list.scrollTop
      list.textContent = ''; dyn.length = 0
      const row = (d) => {
        const r = el('div', 'mrow'); r.style.setProperty('--c', colorOf(d))
        const top = el('div', 'top'); const s = el('span', 'st')
        const go = el('button', 'mini', t('dev_focus')); go.onclick = () => actions.select(d, true)
        top.append(el('span', 'name', devName(d)), s, go); r.append(top)
        const rt = routeText(sim, d)
        if (rt) r.append(el('div', 'route', rt))
        const u = meter(t('manage_util'))
        if (d.cap && !isBelt(d)) { const q = meter(t('manage_queue'), 'q'); r.append(q.m); dyn.push(() => setQueue(q, d)) }
        r.append(u.m)
        dyn.push(() => { setSt(s, d); setBar(u, d.util) })
        return r
      }
      const groups = [
        ['manage_movers', (d) => SPEC[d.kind].mover || isBelt(d) || isCannon(d)],
        ['manage_collect', (d) => d.mobile || isCrane(d)],
        ['manage_factory', (d) => d.mach],
        ['manage_procs', (d) => d.proc || isHopper(d) || d.kind === 'extractor'],
      ]
      for (const [title, test] of groups) {
        list.append(el('div', 'sec', t(title)))
        const devs = sim.devs.filter(test)
        if (!devs.length) list.append(el('p', 'none', t('manage_none')))
        for (const d of devs) list.append(row(d))
      }
      list.scrollTop = scroll
    }
    for (const f of dyn) f()
    $('#manage-rate').textContent = t('hud_rate', { n: Math.round(sim.stats.rate) })
  }

  // ---------------- device card
  const ddyn = []
  function renderDevice(sim) {
    const d = state.dev
    if (!d) return
    if (!sim.byId.has(d.id)) { showDevice(null); return }
    const body = $('#dev-body')
    const targets = HAS_TO.has(d.kind) ? sim.devs.filter((T) => isInlet(T) && !canTarget(sim, d, T)) : []
    const icost = infuseCostOf(d)
    const canInfuse = sim.psi && sim.psi.infuse && !d.fixed && !d.cursed && sim.psi.omoi >= icost ? 1 : 0
    const mLv = d.kind === 'dealer' && sim.loop >= 3 && sim.merchants ? sim.merchants[d.mat].lv : 0
    const mWc = d.kind === 'dealer' && sim.loop >= 3 ? shopWorkerCount(sim, d.mat) : 0
    const mCan = d.kind === 'dealer' && sim.loop >= 3 ? (canHireWorker(sim, d.mat) ? 1 : 0) : 0
    const sig = [text.locale, sim.stage, d.recipe, d.id, d.to, d.m, d.from, d.cursed ? 1 : 0, sim.psi && sim.psi.infuse ? 1 : 0, canInfuse, mLv, mWc, mCan, d.filter.join(''), d.acc.join(''), targets.map((T) => T.id).join(), sim.mountains.map((M) => (M.unlocked && !mountainEmpty(M) ? 1 : 0)).join(''), Math.round(d.x), Math.round(d.z)].join('|')
    if (sig !== state.dsig) {
      state.dsig = sig
      body.textContent = ''; ddyn.length = 0
      $('#dev-name').textContent = (d.cursed ? '✦ ' : '') + devName(d) + (mLv > 0 ? ` Lv${mLv}` : '')
      $('#panel-dev').style.setProperty('--c', d.cursed ? '#c77dff' : colorOf(d))
      const devHelp = $('#btn-dev-help')
      const devGuide = d.kind === 'dealer' && sim.loop >= 3 ? 'allyHaul' : guideKeyOf(d.kind)
      devHelp.classList.toggle('hidden', !devGuide)
      devHelp.onclick = devGuide ? () => actions.showGuide && actions.showGuide(devGuide) : null
      const s = el('span', 'st'); const head = el('div', 'devhead'); head.append(s, el('span', 'hintline', t(d.kind === 'dealer' ? 'dev_dealer' : d.kind === 'depot' ? 'dev_hint_depot' : d.kind === 'disposer' ? 'dev_hint_disposer' : d.kind === 'drone' ? 'dev_hint_drone' : d.proc || (isInlet(d) && !HINT[d.kind]) ? 'dev_hint_proc' : 'dev_hint_' + HINT[d.kind])))
      body.append(head)
      ddyn.push(() => setSt(s, d))
      const field = (name, ...nodes) => { const f = el('div', 'field'); f.append(el('span', 'fname', name)); const box = el('div', 'fbox'); box.append(...nodes); f.append(box); body.append(f); return f }
      if (HAS_FILTER.has(d.kind)) {
        const chips = [0, 1, 2, 3].filter((m) => m < 3 || sim.stage >= 3).map((m) => { const c = el('button', 'chip' + (d.filter[m] ? ' on' : ''), t('mat_' + MAT_IDS[m])); c.dataset.m = m; c.onclick = () => actions.setFilter(d, m, !d.filter[m]); return c })
        field(t('dev_filter'), ...chips)
      }
      if (d.mach) {
        const list = recipesOf(d.kind)
        const names = list.map((R, i) => [i, d.kind === 'press' ? `${catName(R.in[0][0])} → ${catName(ITEM_TYPES[R.out].mat)}` : catName(ITEM_TYPES[R.out].mat)])
        field(t('dev_recipe'), select(names, d.recipe, (v) => actions.setRecipe(d, v)))
        body.append(el('div', 'recipe', `${needsText(list[d.recipe])}  →  ${catName(ITEM_TYPES[list[d.recipe].out].mat)}`))
      }
      if (HAS_TO.has(d.kind)) {
        const opts = [[0, t('dev_unset')]]
        if (d.kind === 'autoCarrier' || d.kind === 'omniVac') opts.push([AUTO, t('manage_auto')])
        targets.sort((a, b) => Math.hypot(a.ix - d.x, a.iz - d.z) - Math.hypot(b.ix - d.x, b.iz - d.z))
        for (const T of targets) opts.push([T.id, `${devName(T)}  ${Math.round(Math.hypot(T.ix - d.x, T.iz - d.z))} m`])
        const pick = el('button', 'mini pick', t('dev_pick')); pick.onclick = () => actions.pickTarget(d)
        const f = field(t('dev_to'), select(opts, d.to, (v) => actions.setTo(d, v)), pick)
        if (!d.to) f.classList.add('need')
      }
      if (isBelt(d)) {
        const F = sim.byId.get(d.from); const T = sim.byId.get(d.to)
        field(t('dev_from'), el('span', 'val', F ? devName(F) : t('name_intake')))
        const f = field(t('dev_end'), el('span', 'val', T ? devName(T) : t('dev_endNone')))
        if (!T) f.classList.add('need')
      }
      if (d.mobile) {
        const mo = sim.mountains.filter((M) => M.unlocked && !mountainEmpty(M)).map((M) => [M.i, mountainName(M.i)])
        if (!mo.some(([i]) => i === d.m) && sim.mountains[d.m]) mo.unshift([d.m, mountainName(d.m)])
        field(t('dev_mountain'), select(mo, d.m, (v) => actions.setMountain(d, v)))
      }
      if (isCrane(d)) { const M = sim.mountains[d.m]; field(t('dev_reach'), el('span', 'val', M ? mountainName(M.i) : t('dev_reachNone'))) }
      if (isInlet(d) && !d.proc && !d.mach) {
        const any = d.acc.some(Boolean)
        const nodes = any ? d.acc.map((v, c) => (v ? c : -1)).filter((c) => c >= 0).map((c) => { const k = el('span', 'chip on ro', catName(c)); k.style.setProperty('--c', CAT_COLORS[c]); return k }) : [el('span', 'val bad', t('dev_acceptsNone'))]
        field(t('dev_accepts'), ...nodes)
      }
      if (d.cap && !isBelt(d)) { const q = meter(t('manage_queue'), 'q'); body.append(q.m); ddyn.push(() => setQueue(q, d)) }
      const u = meter(t('manage_util')); body.append(u.m); ddyn.push(() => setBar(u, d.util))
      if (d.kind === 'dealer' && sim.loop >= 3 && sim.merchants) {
        const mr = sim.merchants[d.mat]
        const hLv = hireLevel(sim, d.mat)
        const c = hireCost(sim, d.mat)
        const n = shopWorkerCount(sim, d.mat)
        const full = totalWorkerCount(sim) >= maxTotalWorkers(sim)
        const ok = canHireWorker(sim, d.mat)
        body.append(el('div', 'astat', t('worker_stat', { n, lv: mr.lv, cap: MERCHANT.caps[mr.lv - 1], rank: t('rank_' + mr.lv) })))
        body.append(el('div', 'hintline', t('merchant_m' + d.mat + '_d')))
        if (c && !full) body.append(merchantCostChips(c, sim))
        const rowH = el('div', 'devbtns')
        const hb = el('button', 'cursed-btn', full ? t('worker_full') : t('worker_hire_btn', { lv: hLv }))
        hb.disabled = !ok
        hb.onclick = () => actions.hireWorker && actions.hireWorker(d.mat, 1)
        rowH.append(hb)
        if (!full) {
          const hb5 = el('button', 'cursed-btn', t('worker_hire5_btn'))
          hb5.disabled = !ok
          hb5.onclick = () => actions.hireWorker && actions.hireWorker(d.mat, 5)
          rowH.append(hb5)
        }
        body.append(rowH)
      }
      if (!d.fixed && sim.psi && sim.psi.infuse) {
        const bonusKey = isCrane(d) || isCannon(d) ? 'cursed_b_range'
          : d.kind === 'drone' ? 'cursed_b_drone'
          : d.kind === 'carrier' || d.kind === 'autoCarrier' ? 'cursed_b_carrier'
          : isBelt(d) ? 'cursed_b_belt'
          : isHopper(d) ? 'cursed_b_hopper'
          : (d.proc && !d.goods && !d.dispose) || d.kind === 'decL' || d.kind === 'press' ? 'cursed_b_proc'
          : 'cursed_b_def'
        const bonus = t(bonusKey)
        if (d.cursed) body.append(el('div', 'cursed-badge', t('dev_cursed_done', { bonus })))
        else {
          const cb = el('button', 'cursed-btn', t('dev_cursed_btn', { bonus, cost: icost }))
          cb.disabled = sim.psi.omoi < icost
          cb.onclick = () => actions.infuse && actions.infuse(d)
          body.append(cb)
        }
      }
      if (!d.fixed) {
        const rowB = el('div', 'devbtns')
        if (!d.mobile && !SPEC[d.kind].anchored) { const mv = el('button', 'mid', t('dev_move')); mv.onclick = () => actions.move(d); rowB.append(mv) }
        if (SPEC[d.kind].anchored) body.append(el('div', 'anchored', t('dev_anchored')))
        const rm = el('button', 'mid danger', t('dev_remove')); rm.onclick = () => actions.remove(d)
        rowB.append(rm)
        body.append(rowB)
        if (d.paid[0] + d.paid[1] + d.paid[2] > 0) { const back = el('div', 'refund'); back.append(costChips(d.paid), el('span', '', t('dev_refund'))); body.append(back) }
      }
    }
    for (const f of ddyn) f()
  }
  function showDevice(d) {
    state.dev = d; state.dsig = ''
    $('#panel-dev').classList.toggle('hidden', !d)
    if (d) { state.build = false; state.manage = false; $('#panel-build').classList.add('hidden'); $('#panel-manage').classList.add('hidden'); $('#btn-build').classList.remove('on'); $('#btn-psi').classList.remove('on'); $('#btn-allies').classList.remove('on'); $('#btn-manage').classList.remove('on'); state.panelT = 0 }
  }

  // ---------------- placing / wiring bar
  /** bar = null or { key, values, why, cost } */
  function setTool(bar, sim) {
    const sig = bar ? [bar.key, JSON.stringify(bar.values || {}), bar.why || '', (bar.cost || []).join(), text.locale, bar.cost ? bar.cost.map((c, m) => sim.mats[m] < c).join() : ''].join('|') : ''
    if (sig === state.tool) return
    state.tool = sig
    const box = $('#tool')
    box.classList.toggle('hidden', !bar)
    if (!bar) return
    $('#tool-text').textContent = t(bar.key, bar.values)
    const why = $('#tool-why'); why.textContent = bar.why ? t('why_' + bar.why) : ''; why.classList.toggle('hidden', !bar.why)
    const c = $('#tool-cost'); c.textContent = ''
    if (bar.cost) c.append(costChips(bar.cost, sim))
  }

  // ---------------- per-frame
  function update(sim, world, dt, show, hudOn = true, opts = {}) {
    if (!show) { hideLabels(); return }
    updateLabels(sim, world, opts)
    if (!hudOn) return
    state.hudT -= dt
    if (state.hudT <= 0) {
      state.hudT = 0.1
      sim.mats.forEach((v, m) => {
        if (state.lastMats[m] !== v) { state.lastMats[m] = v; matEls[m].querySelector('b').textContent = String(v) }
        if (m >= 3) matEls[m].classList.toggle('hidden', m === 3 || !(sim.stage >= 3 || v > 0))   // oil is never stocked
      })
      document.body.classList.toggle('has-goods', sim.stage >= 3 || sim.loop >= 3 || sim.mats.slice(3).some((v) => v > 0))   // loop 3 shows the medal chip on the second row
      // robo-medals sit in the stock list from loop 3 on
      medalEl.classList.toggle('hidden', !(sim.loop >= 3))
      const mv = sim.roboMedals || 0
      if (state.lastMedals !== mv) { state.lastMedals = mv; medalEl.querySelector('b').textContent = String(mv); medalEl.classList.remove('bump'); void medalEl.offsetWidth; medalEl.classList.add('bump') }
      const gk = goalKey(sim)
      if (gk !== state.goal) {
        state.goal = gk
        $('#goal-text').textContent = t(gk)
        const g = $('#goal')
        g.classList.toggle('intro', INTRO_GOALS.has(gk))
        g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop')
      }
      const cap = bagCap(sim)
      const bagKey = sim.bag.join('') + '|' + cap + text.locale
      if (state.bagKey !== bagKey) {
        state.bagKey = bagKey
        $('#bag-text').textContent = t('hud_bag', { n: sim.bag.length, cap })
        const dots = $('#bag-dots'); dots.textContent = ''
        for (let i = 0; i < cap; i++) { const d = el('i', i < sim.bag.length ? '' : 'e'); if (i < sim.bag.length) d.style.setProperty('--c', MAT_COLORS[ITEM_TYPES[sim.bag[i]].mat]); dots.append(d) }
        $('#bag').classList.toggle('full', sim.bag.length >= cap); dots.classList.toggle('many', cap > 12)
      }
      const open = sim.mountains.filter((M) => M.unlocked).length
      $('#progress').textContent = t('hud_progress', { open, left: fmtNum(displayCount(sim, totalRemaining(sim))) })
      const lb = $('#loop-badge')
      lb.classList.toggle('hidden', sim.loop < 2)
      document.body.classList.toggle('has-loop', sim.loop >= 2)
      if (sim.loop >= 2) lb.textContent = sim.loop === 2 ? t('loop_badge2') : sim.loop === 3 ? t('loop_badge3') : t('loop_badgeN', { n: sim.loop })
      $('#clock').textContent = t('hud_time', { time: fmtTime(sim.t) })
      const rate = Math.round(sim.stats.rate)
      $('#rate').textContent = t('hud_rate_short', { n: rate }); $('#rate').classList.toggle('hot', rate >= 200)
      $('#btn-build').classList.toggle('attn', !state.build && !state.dev && !state.tool && anyAffordable(sim))
      $('#btn-manage').classList.toggle('attn', !state.manage && buildCount(sim, 'robovac') > 0 && !sim.stats.manage)

      // Curse Power & Loop 3 Allies HUD
      const psiOn = !!(sim.psi && sim.psi.unlocked)
      const alliesOn = sim.loop >= 3
      $('#btn-psi').classList.toggle('hidden', !psiOn)
      $('#btn-allies').classList.toggle('hidden', !alliesOn)
      $('#build-tabs').classList.toggle('hidden', !psiOn && !alliesOn)
      $('#build-tabs [data-tab="psi"]').classList.toggle('hidden', !psiOn)
      $('#build-tabs [data-tab="allies"]').classList.toggle('hidden', !alliesOn)
      $('#psi-hud').classList.toggle('hidden', !psiOn)
      if (alliesOn) $('#btn-allies').classList.toggle('attn', !(state.build && state.buildTab === 'allies') && !state.dev && !state.tool && anyMerchantAffordable(sim))
      if (psiOn) {
        const P = sim.psi
        const maxE = psiMaxEnergy(sim)
        const pct = P.auto ? 100 : Math.max(0, Math.min(100, (P.energy / maxE) * 100))
        $('#psi-label').textContent = P.auto ? t('psi_auto_tag') : P.exhausted ? t('psi_recharging') : t('psi_gauge')
        $('#psi-fill').style.width = pct.toFixed(1) + '%'
        $('#psi-val').textContent = P.auto ? '∞' : `${Math.ceil(P.energy)}/${maxE}`
        const hud = $('#psi-hud')
        hud.classList.toggle('active', !!P.active)
        hud.classList.toggle('auto', !!P.auto)
        hud.classList.toggle('exhausted', !!P.exhausted && !P.auto)
        if (state.lastOmoi !== P.omoi) {
          state.lastOmoi = P.omoi; $('#psi-omoi').textContent = String(P.omoi)
          const c = $('.psi-chip.omoi'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump')
        }
        if (state.lastAi !== P.ai) {
          state.lastAi = P.ai; $('#psi-ai').textContent = String(P.ai)
          const c = $('.psi-chip.ai'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump')
        }
        const eb = $('#btn-explosion')
        eb.classList.toggle('hidden', !P.explosion)
        if (P.explosion) {
          const cd = Math.ceil(P.exCd || 0)
          eb.disabled = cd > 0
          eb.textContent = cd > 0 ? t('exp_cd', { s: cd }) : t('exp_ready')
        }
        $('#btn-psi').classList.toggle('attn', !(state.build && state.buildTab === 'psi') && !state.dev && !state.tool && anyPsiAffordable(sim))
      }

      let prompt = ''; let values
      if (actions.promptKey) { const p = actions.promptKey(); if (p) { prompt = p.key; values = p.values } }
      const pk = prompt + JSON.stringify(values || '')
      if (pk !== state.prompt) {
        state.prompt = pk
        const p = $('#prompt'); p.classList.toggle('hidden', !prompt)
        if (prompt) p.textContent = t(prompt, values)
        $('#actbtn').textContent = t(prompt === 'boom_prompt' ? 'action_push' : (prompt === 'mystic_prompt' || prompt === 'ai_prompt') ? 'action_talk' : sim.vacuum ? 'action_suck' : 'action_pick')
      }
    }
    state.panelT -= dt
    if (state.panelT <= 0) {
      state.panelT = 0.2
      if (state.build) {
        if (state.buildTab === 'psi' && sim.psi && sim.psi.unlocked) renderPsi(sim)
        else if (state.buildTab === 'allies' && sim.loop >= 3) renderAllies(sim)
        else renderBuild(sim)
      }
      if (state.manage) renderManage(sim)
      if (state.dev) renderDevice(sim)
    }
  }

  function openPanel(which, on, sim) {
    if (which === 'psi' || which === 'allies' || which === 'build') {
      if (which === 'psi' && (!sim || !sim.psi || !sim.psi.unlocked)) return
      if (which === 'allies' && (!sim || sim.loop < 3)) return
      const already = state.build && state.buildTab === which
      const next = on ?? !already
      state.build = next
      state.manage = false
      if (next && state.dev) { state.dev = null; $('#panel-dev').classList.add('hidden'); if (actions.deselect) actions.deselect() }
      $('#panel-build').classList.toggle('hidden', !state.build); $('#panel-manage').classList.add('hidden')
      $('#btn-manage').classList.remove('on')
      setBuildTab(which, sim)
      return
    }
    const next = on ?? !state[which]
    state.build = false
    state.manage = which === 'manage' ? next : false
    if (next && state.dev) { state.dev = null; $('#panel-dev').classList.add('hidden'); if (actions.deselect) actions.deselect() }
    $('#panel-build').classList.add('hidden'); $('#panel-manage').classList.toggle('hidden', !state.manage)
    $('#btn-build').classList.remove('on'); $('#btn-psi').classList.remove('on'); $('#btn-allies').classList.remove('on'); $('#btn-manage').classList.toggle('on', state.manage)
    state.panelT = 0; state.sig = ''; state.bsig = ''; state.psig = ''; state.asig = ''
    if (state.manage && sim) sim.stats.manage = 1
  }
  function closePanels() { openPanel('build', false); showDevice(null) }

  const show = (id, on) => $(id).classList.toggle('hidden', !on)
  function setLoading(p) { $('#loadbar i').style.width = Math.round(p * 100) + '%'; $('#loadtext').textContent = t('loading', { pct: Math.round(p * 100) }) }
  function titleReady(hasSave, clearedLoop = 0) {
    show('#loadbar', false); show('#title-buttons', true)
    $('#btn-continue').classList.toggle('hidden', !hasSave)
    $('#btn-loop2').classList.toggle('hidden', clearedLoop < 1)
    $('#btn-loop3').classList.toggle('hidden', clearedLoop < 2)
    $('#btn-start').classList.toggle('second', hasSave || clearedLoop >= 1)
    $('#btn-start').textContent = hasSave ? t('newGame') : t('start')
  }
  function showIntro(i, n, loop = 1) {
    state.intro = i == null ? null : { i, n, loop }
    show('#intro', i != null)
    if (i == null) return
    const art = $('#intro-art')
    // loop 2: the sister (pendant) -> the mega mountain -> the mysterious old man; loop 3: the sister (hair tie) -> the mountain -> a strange robot
    const pic = loop >= 3 ? ['_l3_1', '3', '_l3_3'][i % 3] : loop === 2 ? ['_l2_1', '3', '_l2_3'][i % 3] : String(i + 1)
    if (art.dataset.i !== `${loop}-${i}`) { art.dataset.i = `${loop}-${i}`; art.style.backgroundImage = `url(assets/story${pic}.jpg)`; art.classList.remove('in'); void art.offsetWidth; art.classList.add('in') }
    const prefix = loop >= 3 ? 'intro3_' : loop === 2 ? 'intro2_' : 'intro_'
    const p = $('#intro-text'); p.textContent = t(prefix + (i + 1)); p.classList.remove('in'); void p.offsetWidth; p.classList.add('in')
    $('#intro-page').textContent = `${i + 1} / ${n}`
    $('#btn-intro-next').textContent = t(i === n - 1 ? 'intro_start' : 'intro_next')
  }
  function caption(key) {
    state.caption = key || null
    const c = $('#caption')
    c.classList.toggle('hidden', !key)
    if (key) { c.textContent = t(key); c.classList.remove('in'); void c.offsetWidth; c.classList.add('in') }
  }
  function showTreasure(how, dealer, loop = 1) {
    const suf = loop >= 3 ? '3' : loop === 2 ? '2' : ''
    $('#treasure-name').textContent = t('treasure_name' + suf)
    $('#treasure-how').textContent = how === 'dealer' ? t('treasure_dealer' + suf, { name: t('name_dealer' + dealer) }) : t('treasure_self' + suf)
    show('#treasure', true)
  }
  const AWAKE_ORBS = { psi: ['🔮', '✨', '💜'], ai: ['🤖', '⚡', '👑'] }
  function showAwake(page, kind = 'psi') {
    if (page == null || page === false) { state.awake = null; show('#awake', false); return }
    const i = Math.max(0, Math.min(2, page | 0))
    state.awake = { i, kind }
    show('#awake', true)
    const stage = $('#awake-stage')
    stage.className = 'awake-stage ' + (kind === 'ai' ? 'ai' + i : 'p' + i)
    $('#awake-orb').textContent = (AWAKE_ORBS[kind] || AWAKE_ORBS.psi)[i]
    const pfx = kind === 'ai' ? 'ai_awake_' : 'awake_'
    $('#awake-tag').textContent = t(pfx + 'tag_' + (i + 1))
    const h = $('#awake-title'); h.textContent = t(pfx + 'title_' + (i + 1)); h.classList.remove('in'); void h.offsetWidth; h.classList.add('in')
    const p = $('#awake-text'); p.textContent = t(pfx + 'text_' + (i + 1)); p.classList.remove('in'); void p.offsetWidth; p.classList.add('in')
    $('#awake-page').textContent = `${i + 1} / 3`
    $('#btn-awake-ok').textContent = t(i === 2 ? (kind === 'ai' ? 'ai_ok' : 'awake_ok') : 'intro_next')
  }
  function showGuide(key, opts = {}) {
    if (!key || !GUIDE_DEF[key]) {
      state.guide = null
      show('#guide', false)
      return
    }
    const def = GUIDE_DEF[key]
    const pages = def.pages
    const page = Math.max(0, Math.min(pages.length - 1, opts.page | 0))
    const pageKey = pages[page]
    state.guide = { key, opts: { ...opts, page } }
    const ov = $('#guide')
    ov.classList.toggle('floor-mode', !!def.floor)
    ov.classList.toggle('large', !!def.large)
    $('#guide-title').textContent = t(`guide_${key}_title`)
    const pg = $('#guide-page')
    pg.classList.toggle('hidden', pages.length <= 1)
    if (pages.length > 1) pg.textContent = `${page + 1} / ${pages.length}`
    const em = $('#guide-em')
    em.classList.toggle('hidden', !def.em)
    em.classList.toggle('psi', def.em === 'psi')
    if (def.em) em.textContent = t(`guide_${key}_em`)
    $('#guide-one').textContent = t(`guide_${pageKey}_one`)
    $('#btn-guide-prev').classList.toggle('hidden', !(pages.length > 1 && page > 0))
    const isLast = page >= pages.length - 1
    const okKey = !isLast ? 'guide_next' : opts.action === 'place' ? 'guide_ok_place' : opts.action === 'target' ? 'guide_ok_target' : 'guide_ok'
    $('#btn-guide-ok').textContent = t(okKey)
    show('#guide', true)
  }
  function creditLine(small, main) {
    const c = $('#credit-line')
    c.classList.remove('on')
    setTimeout(() => {
      c.textContent = ''
      if (small) c.append(el('small', '', small))
      c.append(document.createTextNode(main))
      c.classList.add('on')
    }, 700)
  }
  function showResult(stats, rank, meId, loop = 1, record = null) {
    $('#res-time').textContent = fmtTime(stats.time); $('#res-items').textContent = fmtBig(stats.items, text.locale) + t('result_unit'); $('#res-machines').textContent = String(stats.machines)
    // per loop: loop 1 shows Palcade's ranking, loops 2+ the player's own best time of that loop
    $('#res-best-h').textContent = loop === 1 ? t('result_best_l1') : t('result_best_own', { n: loop })
    const ol = $('#res-rank'); ol.textContent = ''
    if (loop > 1) {
      if (record) {
        const li = el('li', record.isNew ? 'me' : ''); li.append(el('span', '', t('result_own_best')), el('span', '', fmtTime(record.best) + (record.isNew ? ' ' + t('result_new_record') : '')))
        ol.append(li)
      } else ol.append(el('li', '', t('result_noRank')))
    } else if (!rank || !rank.length) ol.append(el('li', '', t('result_noRank')))
    else rank.forEach((r, i) => { const li = el('li', r.userId === meId ? 'me' : ''); li.append(el('span', '', `${i + 1}. ${r.name}`), el('span', '', fmtTime(r.best))); ol.append(li) })
    const next = loop + 1
    $('#btn-next-loop').textContent = next === 2 ? t('nextLoop2') : next === 3 ? t('nextLoop3') : t('nextLoopN', { n: next })
    show('#result', true)
  }

  let promoTimer = null
  function showPromoBanner(tag, title, sub, isFirst = false) {
    const b = $('#promo-banner')
    if (!tag) { b.classList.add('hidden'); return }
    b.classList.toggle('first', !!isFirst)
    $('#promo-tag').textContent = tag
    $('#promo-title').textContent = title
    $('#promo-sub').textContent = sub || ''
    b.classList.remove('hidden')
    const box = b.querySelector('.promo-box')
    box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''
    if (promoTimer) clearTimeout(promoTimer)
    promoTimer = setTimeout(() => { b.classList.add('hidden'); promoTimer = null }, isFirst ? 4400 : 3200)
  }

  return {
    renderText, toast, gain, popMade, lack, update, openPanel, closePanels, setBuildTab, show, setLoading, titleReady, showTreasure, showAwake, showGuide, showPromoBanner, creditLine, showResult,
    showDevice, setTool, showIntro, caption, devName, mountainName, buildName,
    get panelOpen() { return state.build || state.manage || !!state.dev },
    get device() { return state.dev },
    get state() { return state },
  }
}
