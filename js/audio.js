// One small Web Audio mixer: music with gapless crossfade loops, effects with variation, a looping vacuum.
const FILES = {
  'bgm-title': 'audio/bgm-title.mp3', 'bgm-play': 'audio/bgm-play.mp3', ending: 'audio/ending.mp3',
  pick: 'audio/pick.mp3', vacuum: 'audio/vacuum.mp3', suck: 'audio/suck.mp3', give: 'audio/give.mp3', gain: 'audio/gain.mp3',
  build: 'audio/build.mp3', click: 'audio/click.mp3', unlock: 'audio/unlock.mp3', fanfare: 'audio/fanfare.mp3',
  explosion: 'audio/explosion.mp3', plunger: 'audio/plunger.mp3', error: 'audio/error.mp3', beep: 'audio/beep.mp3',
  crunch: 'audio/crunch.mp3', notice: 'audio/notice.mp3',
  cannon: 'audio/cannon.mp3', place: 'audio/place.mp3', cleared: 'audio/cleared.mp3', rumble: 'audio/rumble.mp3', page: 'audio/page.mp3',
}

export function createAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)()
  // Palcade measured the mix about 6 dB under its -24 LUFS target: lift the whole mix, with a gentle limiter so loud moments do not clip
  const MASTER = 1.9
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2
  limiter.connect(ctx.destination)
  const master = ctx.createGain(); master.gain.value = MASTER; master.connect(limiter)
  const musicBus = ctx.createGain(); musicBus.gain.value = 0.42; musicBus.connect(master)
  const sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master)
  const buffers = {}
  const last = {}
  let muted = false
  let stopMusic = null
  let musicName = ''
  let vac = null

  async function load(onProgress) {
    const names = Object.keys(FILES)
    let done = 0
    await Promise.all(names.map(async (name) => {
      const data = await (await fetch(FILES[name])).arrayBuffer()
      buffers[name] = await ctx.decodeAudioData(data)
      onProgress(++done / names.length)
    }))
  }

  /** Synthesized mystic / fanfare effects (routed through sfxBus). */
  function synth(name, volume = 1) {
    if (ctx.state !== 'running') return
    const now = ctx.currentTime
    const note = (freq, t0, dur, type, amp, slideTo) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, t0)
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.linearRampToValueAtTime(amp * volume, t0 + Math.min(0.025, dur * 0.25))
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(g).connect(sfxBus)
      osc.start(t0)
      osc.stop(t0 + dur + 0.03)
    }
    if (name === 'zelda') {
      // Classic adventure item-get flourish: rising G4-A4-B4-C#5 -> triumphant D major chord shimmer
      const step = 0.12
      const run = [392.0, 440.0, 493.88, 554.37]
      run.forEach((f, i) => {
        note(f, now + i * step, step * 1.15, 'triangle', 0.34)
        note(f * 2, now + i * step, step * 0.9, 'sine', 0.14)
      })
      const tChord = now + run.length * step
      for (const [f, a] of [[587.33, 0.3], [739.99, 0.22], [880.0, 0.22], [1174.66, 0.16]]) {
        note(f, tChord, 1.15, 'triangle', a)
        note(f, tChord, 1.05, 'sine', a * 0.65)
      }
      // sparkle tail
      ;[1479.98, 1760.0, 2349.32].forEach((f, i) => note(f, tChord + 0.08 + i * 0.06, 0.45, 'sine', 0.08))
      return true
    }
    if (name === 'psi') {
      const f = 320 + Math.random() * 140
      note(f, now, 0.16, 'sine', 0.14, f * 1.6)
      note(f * 1.5, now, 0.14, 'triangle', 0.07, f * 2.1)
      return true
    }
    if (name === 'psiOmoi') {
      note(659.25, now, 0.14, 'sine', 0.18)
      note(987.77, now + 0.06, 0.22, 'sine', 0.16)
      return true
    }
    if (name === 'psiAi') {
      const chord = [523.25, 659.25, 783.99, 987.77, 1318.51]
      chord.forEach((f, i) => note(f, now + i * 0.055, 0.65, 'triangle', 0.22))
      return true
    }
    if (name === 'curse') {
      ;[293.66, 440.0, 554.37, 880.0].forEach((f, i) => note(f, now + i * 0.045, 0.5, 'sawtooth', 0.09))
      note(587.33, now + 0.15, 0.6, 'sine', 0.22)
      return true
    }
    if (name === 'aiBoot') {
      ;[523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => note(f, now + i * 0.065, 0.28, 'sine', 0.22))
      return true
    }
    if (name === 'levelUp') {
      ;[440, 554.37, 659.25, 880].forEach((f, i) => {
        note(f, now + i * 0.06, 0.35, 'triangle', 0.26)
        note(f * 2, now + i * 0.06, 0.22, 'sine', 0.1)
      })
      return true
    }
    if (name === 'promoteFanfare') {
      // Grand arcade promotion fanfare: snappy rising triplet -> huge C major 9th brass/chime burst + sparkle cascade
      const intro = [[523.25, 0, 0.13], [659.25, 0.11, 0.13], [783.99, 0.22, 0.13], [1046.5, 0.34, 0.22], [987.77, 0.52, 0.14], [1046.5, 0.64, 1.35]]
      for (const [f, off, d] of intro) {
        note(f, now + off, d, 'triangle', 0.34)
        note(f * 0.5, now + off, d, 'sawtooth', 0.09)
        note(f * 2, now + off, d * 0.8, 'sine', 0.12)
      }
      const chord = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51]
      for (const f of chord) note(f, now + 0.64, 1.4, 'triangle', 0.16)
      ;[1567.98, 2093.0, 2637.02, 3135.96].forEach((f, i) => note(f, now + 0.72 + i * 0.075, 0.55, 'sine', 0.09))
      return true
    }
    return false
  }

  /** Plays an effect. minGap (s) stops machine-gun repeats of the same sound. */
  function sfx(name, volume = 1, minGap = 0.04, rate = 1) {
    if (ctx.state !== 'running') return
    const now = ctx.currentTime
    if (last[name] && now - last[name] < minGap) return
    const buffer = buffers[name]
    if (!buffer) {
      if (synth(name, volume)) last[name] = now
      return
    }
    last[name] = now
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate * (0.94 + Math.random() * 0.12)
    const gain = ctx.createGain(); gain.gain.value = volume
    source.connect(gain).connect(sfxBus)
    source.start()
  }

  function music(name, { loop = true, fade = 2 } = {}) {
    if (musicName === name) return
    if (stopMusic) stopMusic()
    musicName = name
    const buffer = buffers[name]
    if (!buffer) return
    const track = ctx.createGain(); track.connect(musicBus)
    let timer = 0
    let stopped = false
    const pass = (when, first) => {
      if (stopped) return
      const source = ctx.createBufferSource(); source.buffer = buffer
      const gain = ctx.createGain()
      if (loop) {
        gain.gain.setValueAtTime(first ? 1 : 0, when); gain.gain.linearRampToValueAtTime(1, when + fade)
        gain.gain.setValueAtTime(1, when + buffer.duration - fade); gain.gain.linearRampToValueAtTime(0, when + buffer.duration)
      }
      source.connect(gain).connect(track)
      source.start(when)
      if (!loop) return
      const next = when + buffer.duration - fade
      timer = setTimeout(() => pass(next, false), Math.max(0, (next - ctx.currentTime - 1) * 1000))
    }
    pass(ctx.currentTime + 0.05, true)
    stopMusic = () => { stopped = true; clearTimeout(timer); track.gain.setTargetAtTime(0, ctx.currentTime, 0.25); setTimeout(() => track.disconnect(), 2500) }
  }

  function setVacuum(on) {
    if (on && !vac && buffers.vacuum && ctx.state === 'running') {
      const source = ctx.createBufferSource(); source.buffer = buffers.vacuum; source.loop = true
      const gain = ctx.createGain(); gain.gain.value = 0
      gain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.08)
      source.connect(gain).connect(sfxBus); source.start()
      vac = { source, gain }
    } else if (!on && vac) {
      const v = vac; vac = null
      v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
      setTimeout(() => { try { v.source.stop() } catch (e) { /* already stopped */ } }, 500)
    }
  }

  function setMuted(m) { muted = m; master.gain.setTargetAtTime(m ? 0 : MASTER, ctx.currentTime, 0.05) }
  function duck(amount, seconds) {
    musicBus.gain.setTargetAtTime(0.42 * amount, ctx.currentTime, 0.05)
    musicBus.gain.setTargetAtTime(0.42, ctx.currentTime + seconds, 0.4)
  }
  function musicLevel(v) { musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.3) }

  return {
    ctx, load, sfx, music, setVacuum, setMuted, duck, musicLevel,
    get muted() { return muted },
    resume: () => ctx.resume(),
    suspend: () => ctx.suspend(),
  }
}
