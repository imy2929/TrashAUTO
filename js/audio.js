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

  /** Plays an effect. minGap (s) stops machine-gun repeats of the same sound. */
  function sfx(name, volume = 1, minGap = 0.04, rate = 1) {
    const buffer = buffers[name]
    if (!buffer || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (last[name] && now - last[name] < minGap) return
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
