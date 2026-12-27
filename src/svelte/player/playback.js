// Chooses how to play a stream. Every route drives the same <video> element; Video.js supplies the controls.
//   native  - what Chromium plays by itself
//   remux   - MPEG-TS, and Dolby or other audio Chromium cannot decode (mediabunny + WASM)
//   mpegts  - FLV, and MPEG-TS that mediabunny cannot read (mpegts.js)

const MPEG_TS = 'video/mp2t';
const FLV = 'video/x-flv';
const AVI = 'video/x-msvideo';

const unsupported = (detail) => ({
  title: 'HeapSeed cannot play this video',
  text: `${detail} You can open it in your default video player instead.`,
  blocking: true
});

function playNative(video, url, signal, onProblem) {
  video.addEventListener('error', () => {
    onProblem(video.error?.code === MediaError.MEDIA_ERR_NETWORK
      ? { title: 'Playback stopped', text: 'The stream was interrupted. Start it again to continue.', blocking: true }
      : unsupported('Its video format is not supported.'));
  }, { signal });
  video.src = url;
}

async function playMpegts(video, url, type, signal, onProblem) {
  const { default: mpegts } = await import('mpegts.js');
  if (signal.aborted) return;
  // Its worker loads from a blob: URL, which the app's security policy does not allow
  const player = mpegts.createPlayer({ type, url, isLive: false, cors: true }, { enableWorker: false });
  let canSeek = false;
  player.on(mpegts.Events.MEDIA_INFO, (info) => { canSeek = info.hasKeyframesIndex === true; });
  player.on(mpegts.Events.ERROR, (kind) => {
    onProblem(kind === mpegts.ErrorTypes.NETWORK_ERROR
      ? { title: 'Playback stopped', text: 'The stream was interrupted. Start it again to continue.', blocking: true }
      : unsupported('Its video or audio format is not supported.'));
  });

  // Without an index in the file, mpegts.js empties its buffer on a long seek and never refills it
  video.addEventListener('seeking', (event) => {
    if (canSeek || !video.buffered.length || isBuffered(video, video.currentTime)) return;
    event.stopImmediatePropagation();
    video.currentTime = Math.max(0, video.buffered.end(video.buffered.length - 1) - 1);
    onProblem({ title: 'Cannot skip that far yet', text: 'This file has no seek index, so you can only move within the part already loaded.' });
  }, { signal });

  signal.addEventListener('abort', () => player.destroy(), { once: true });
  player.attachMediaElement(video);
  player.load();
}

export function isBuffered(video, time) {
  const { buffered } = video;
  for (let i = 0; i < buffered.length; i++) {
    if (time >= buffered.start(i) - 0.1 && time <= buffered.end(i)) return true;
  }
  return false;
}

async function route(video, { url, mime }, signal, onProblem) {
  if (mime === AVI) return onProblem(unsupported('AVI files are not supported.'));
  if (mime === FLV) return playMpegts(video, url, 'flv', signal, onProblem);

  const { inspect, playRemuxed } = await import('./remux.js');
  const media = await inspect(url, signal).catch(() => null);
  if (signal.aborted) return;
  if (!media) {
    return mime === MPEG_TS
      ? playMpegts(video, url, 'mpegts', signal, onProblem)
      : playNative(video, url, signal, onProblem);
  }
  if (media.audioProblem) {
    onProblem({
      title: 'This video will play without sound',
      text: `${media.audioProblem} You can open it in your default video player instead.`,
      external: true
    });
  }
  if (mime !== MPEG_TS && media.playsNatively) return playNative(video, url, signal, onProblem);
  if (!media.videoType) return onProblem(unsupported('Its video format is not supported.'));
  return playRemuxed(video, media, signal, onProblem);
}

/**
 * Play a stream, replacing whatever the element was playing.
 * @param {{ url: string, mime: string }} stream
 * @param {(problem: { title: string, text: string, blocking?: boolean, external?: boolean }) => void} onProblem
 * @returns {() => void} stops playback and releases the stream
 */
export function startPlayback(video, stream, onProblem) {
  const controller = new AbortController();
  const { signal } = controller;
  const report = (problem) => {
    if (!signal.aborted) onProblem({ external: problem.blocking, ...problem });
  };

  route(video, stream, signal, report)
    .then(() => { if (!signal.aborted && video.src) return video.play(); })
    .catch((error) => {
      // play() rejects with AbortError when it is interrupted, and with NotSupportedError after an
      // 'error' event that has already been reported
      if (['AbortError', 'NotSupportedError', 'NotAllowedError'].includes(error?.name)) return;
      if (!signal.aborted) console.error('[Player]', error?.message || error);
      report(unsupported('The file could not be read.'));
    });

  return () => {
    controller.abort();
    video.pause();
    video.removeAttribute('src');
    video.load();
  };
}
