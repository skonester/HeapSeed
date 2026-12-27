// Plays files Chromium cannot open by itself: the video is copied untouched, and audio that Chromium cannot
// decode is decoded (Dolby with WASM) and re-encoded as Opus. The result is fed to the element as it is made.
import { ALL_FORMATS, Conversion, Input, MPEG_TS, Mp4OutputFormat, Output, StreamTarget, UrlSource } from 'mediabunny';
import { registerAc3Decoder } from '@mediabunny/ac3';
import ac3WorkerUrl from '../../../node_modules/@mediabunny/ac3/dist/bundles/mediabunny-ac3.worker.js?url';
import { isBuffered } from './playback.js';

// The decoder otherwise builds its worker from a blob: URL, which the security policy does not allow
globalThis[Symbol.for('@mediabunny/ac3:workerUrl')] = new URL(ac3WorkerUrl, import.meta.url).href;
registerAc3Decoder();

const NATIVE_AUDIO = ['aac', 'opus', 'mp3', 'vorbis', 'flac'];
const AHEAD_SECONDS = 30;
const SLICE_BYTES = 2 ** 22;

const AUDIO_NAMES = [[/dts/i, 'DTS'], [/truehd|mlp/i, 'Dolby TrueHD'], [/mpeg\/l2/i, 'MP2']];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isNativeAudio = (track) => NATIVE_AUDIO.includes(track.codec) || Boolean(track.codec?.startsWith('pcm-'));

function audioProblem(tracks, playable, codecName, format) {
  if (playable) return '';
  if (tracks.length) return codecName ? `Its ${codecName} audio is not supported.` : 'Its audio format is not supported.';
  // Audio in MPEG-TS that mediabunny does not recognise is not listed at all
  return format === MPEG_TS ? 'No supported audio was found in it.' : '';
}

/** Read what is inside the file. The returned input stays open until `signal` aborts. */
export async function inspect(url, signal) {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  signal.addEventListener('abort', () => input.dispose(), { once: true });

  const video = await input.getPrimaryVideoTrack();
  const audioTracks = await input.getAudioTracks();
  const preferred = await input.getPrimaryAudioTrack();

  // Keep the file's default audio track when it can be played, otherwise use the first one that can
  let audio = null;
  for (const track of [preferred, ...audioTracks]) {
    if (track?.codec && (isNativeAudio(track) || await track.canDecode())) { audio = track; break; }
  }
  const codecId = `${preferred?.codec} ${preferred?.internalCodecId}`;
  const codecName = AUDIO_NAMES.find(([pattern]) => pattern.test(codecId))?.[1];

  return {
    input,
    video,
    audio,
    videoType: video?.codec ? await video.getCodecParameterString() : null,
    playsNatively: !audio || (audio === audioTracks[0] && isNativeAudio(audio)),
    audioProblem: audioProblem(audioTracks, audio, codecName, await input.getFormat())
  };
}

export async function playRemuxed(video, media, signal, onProblem) {
  const { input, audio } = media;
  const copyAudio = audio?.codec === 'aac';
  const codecs = [media.videoType, audio && (copyAudio ? await audio.getCodecParameterString() : 'opus')];
  const type = `video/mp4; codecs="${codecs.filter(Boolean).join(',')}"`;
  if (!MediaSource.isTypeSupported(type)) throw new Error(`Unsupported media: ${type}`);
  // MPEG-TS clocks rarely start at zero; the player's timeline does
  const origin = Math.min(...await Promise.all([media.video, audio].filter(Boolean).map((track) => track.getFirstTimestamp())));
  const duration = await input.computeDuration() - origin;
  if (signal.aborted) return;

  const mediaSource = new MediaSource();
  const objectUrl = URL.createObjectURL(mediaSource);
  video.src = objectUrl;
  await new Promise((resolve) => mediaSource.addEventListener('sourceopen', resolve, { once: true }));
  URL.revokeObjectURL(objectUrl);
  if (signal.aborted) return;
  mediaSource.duration = duration;
  const buffer = mediaSource.addSourceBuffer(type);

  let conversion = null;
  let run = 0; // every seek starts a new run; older runs stop as soon as they notice
  signal.addEventListener('abort', () => { run++; conversion?.cancel().catch(() => {}); }, { once: true });

  const idle = () => (buffer.updating
    ? new Promise((resolve) => buffer.addEventListener('updateend', resolve, { once: true }))
    : null);

  async function append(data, current) {
    while (current() && isBuffered(video, video.currentTime)
      && buffer.buffered.end(buffer.buffered.length - 1) - video.currentTime > AHEAD_SECONDS) await wait(100);
    // One chunk can hold many seconds of video, so add it in slices the browser can make room for
    for (let offset = 0; offset < data.length && current();) {
      await idle();
      if (!current()) return;
      try {
        buffer.appendBuffer(data.subarray(offset, offset + SLICE_BYTES));
        offset += SLICE_BYTES;
      } catch (error) {
        if (error.name !== 'QuotaExceededError') throw error;
        // High-bitrate video fills the buffer early. Chromium drops watched video when we try again.
        await wait(250);
      }
    }
    await idle();
  }

  async function startAt(time) {
    const id = ++run;
    const current = () => id === run;
    // Not awaited: a cancelled run can be stuck waiting for pieces that have not been downloaded
    conversion?.cancel().catch(() => {});
    conversion = null;
    await idle();
    if (!current()) return;
    // abort() is only allowed while the source is open, and it is not after playback reached the end
    if (mediaSource.readyState === 'open') buffer.abort();
    if (buffer.buffered.length) {
      buffer.remove(0, Infinity);
      await idle();
      if (!current()) return;
    }
    buffer.timestampOffset = time;

    const next = await Conversion.init({
      input,
      output: new Output({
        format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 0.5 }),
        target: new StreamTarget(new WritableStream({ write: (chunk) => append(chunk.data, current) }))
      }),
      trim: { start: origin + time },
      video: (track) => (track.id === media.video.id ? {} : { discard: true }),
      audio: (track) => {
        if (track.id !== audio?.id) return { discard: true };
        // Chromium accepts Opus in MP4 only as 48 kHz
        return copyAudio ? {} : { codec: 'opus', bitrate: 160000, numberOfChannels: 2, sampleRate: 48000 };
      },
      showWarnings: false
    });
    if (!current()) return void next.cancel().catch(() => {});
    if (!next.isValid) throw new Error('The file could not be converted');
    conversion = next;
    next.execute().then(
      () => { if (current() && mediaSource.readyState === 'open') mediaSource.endOfStream(); },
      (error) => { if (current()) fail(error); }
    );
  }

  function fail(error) {
    if (signal.aborted) return;
    console.error('[Player]', error?.message || error);
    onProblem({ title: 'Playback stopped', text: 'The rest of this video could not be read. Start it again to continue.', blocking: true });
  }

  let seekTimer;
  video.addEventListener('seeking', () => {
    clearTimeout(seekTimer);
    // Dragging the slider seeks many times; only follow the position it settles on
    seekTimer = setTimeout(() => {
      if (!signal.aborted && !isBuffered(video, video.currentTime)) startAt(video.currentTime).catch(fail);
    }, 150);
  }, { signal });
  video.addEventListener('error', () => fail(video.error), { signal });

  await startAt(0);
}
