// Test page that proved the three playback routes (native, mpegts.js, WASM audio). Copy the technique, not the harness:
// run(), the frequency check and the globals are test code. Results are in CLAUDE.md, under Player.
import '@videojs/html/video/player'
import '@videojs/html/video/skin'
import mpegts from 'mpegts.js'
import { Input, UrlSource, ALL_FORMATS, Output, StreamTarget, Mp4OutputFormat, Conversion } from 'mediabunny'
import { registerAc3Decoder } from '@mediabunny/ac3'
globalThis[Symbol.for('@mediabunny/ac3:workerUrl')] = new URL('./ac3.worker.js', document.baseURI).href
registerAc3Decoder()
const wait = ms => new Promise(r => setTimeout(r, ms))
const host = document.getElementById('host'); let clean = async () => {}
const viol = []; document.addEventListener('securitypolicyviolation', e => viol.push(e.violatedDirective + ' ' + e.blockedURI))

async function wasmAudio(video, url) {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS })
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack()
  const duration = await input.computeDuration(), info = { video: await v.getCodecParameterString(), audio: await a?.getCodecParameterString(), canDecode: await a?.canDecode() }
  const ms = new MediaSource(); video.src = URL.createObjectURL(ms); await new Promise(r => ms.addEventListener('sourceopen', r, { once: true })); ms.duration = duration
  const sb = ms.addSourceBuffer(`video/mp4; codecs="${info.video},opus"`)
  let conv = null, gen = 0
  const idle = () => sb.updating ? new Promise(r => sb.addEventListener('updateend', r, { once: true })) : null
  async function from(t) {
    const my = ++gen; if (conv) await conv.cancel().catch(() => {}); await idle(); if (my !== gen) return
    if (ms.readyState === 'open') sb.abort(); if (sb.buffered.length) { sb.remove(0, Infinity); await idle() }
    sb.timestampOffset = t
    const w = new WritableStream({ async write(c) { if (my !== gen) return
      while (my === gen && sb.buffered.length && sb.buffered.end(sb.buffered.length - 1) - video.currentTime > 30) await wait(100)
      if (my !== gen) return; await idle(); sb.appendBuffer(c.data); await idle() } })
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.5 }), target: new StreamTarget(w) })
    conv = await Conversion.init({ input, output, tracks: 'primary', trim: t ? { start: t } : undefined, audio: { codec: 'opus', bitrate: 160000, numberOfChannels: 2, sampleRate: 48000 } })
    if (!conv.isValid) throw new Error('invalid: ' + conv.discardedTracks.map(d => d.reason))
    conv.execute().then(() => my === gen && ms.readyState === 'open' && ms.endOfStream(), e => my === gen && console.log('conv', e.message))
  }
  video.addEventListener('seeking', () => { const t = video.currentTime, b = video.buffered; for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t <= b.end(i)) return; from(t) })
  clean = async () => { gen++; await conv?.cancel().catch(() => {}); input.dispose?.() }
  await from(0); return info
}
window.run = async (url, route) => {
  await clean(); clean = async () => {}; viol.length = 0; host.innerHTML = '<video-player><video-skin style="display:block;width:100%;height:100%"><video playsinline crossorigin="anonymous"></video></video-skin></video-player>'
  const video = host.querySelector('video'), out = { route }; let err = null; video.onerror = () => err = 'media ' + video.error.code + ' ' + video.error.message.slice(0, 300)
  try {
    if (route === 'native') video.src = url
    if (route === 'mpegts') { const p = mpegts.createPlayer({ type: /flv$/.test(url) ? 'flv' : 'mpegts', url, isLive: false, cors: true }, { enableWorker: false }); p.on(mpegts.Events.ERROR, (a, b, c) => err = [a, b, c?.msg].join(' ').slice(0, 140)); p.on(mpegts.Events.MEDIA_INFO, i => out.info = { v: i.videoCodec, a: i.audioCodec, dur: i.duration }); p.attachMediaElement(video); p.load(); clean = async () => p.destroy() }
    if (route === 'wasm') out.info = await wasmAudio(video, url)
    const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 8192; ac.createMediaElementSource(video).connect(an)
    const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (err) return false; if (f()) return true; await wait(50) } return false }
    const hz = () => { const d = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(d); let k = 0; d.forEach((x, i) => { if (x > d[k]) k = i }); return d[k] > -80 ? Math.round(k * ac.sampleRate / an.fftSize) : 'silent' }
    const t0 = performance.now(); video.play().catch(e => out.play = e.message)
    out.plays = await until(() => video.currentTime > 1.5); out.startMs = Math.round(performance.now() - t0 - 1500); out.hz = hz(); out.duration = +video.duration?.toFixed?.(1)
    if (out.plays) { video.currentTime = 8; out.seek = await until(() => video.currentTime > 9 && !video.seeking); out.hzAfterSeek = hz(); out.frames = video.getVideoPlaybackQuality().totalVideoFrames }
    ac.close()
  } catch (e) { err = String(e.message || e) }
  if (err) out.err = err; if (viol.length) out.csp = [...new Set(viol)]; return out
}
