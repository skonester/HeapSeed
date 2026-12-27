<script>
  import { onMount, tick } from 'svelte';
  import Toast from './components/Toast.svelte';
  import Topbar from './components/Topbar.svelte';
  import SearchPane from './components/SearchPane.svelte';
  import NavRail from './components/NavRail.svelte';
  import TransfersHub from './components/TransfersHub.svelte';
  import TelemetryHub from './components/TelemetryHub.svelte';
  import AddTorrentModal from './components/AddTorrentModal.svelte';
  import DownloadsView from './components/DownloadsView.svelte';
  import BatchView from './components/BatchView.svelte';
  import HistoryView from './components/HistoryView.svelte';
  import DashboardView from './components/DashboardView.svelte';
  import N13Host from './components/N13Host.svelte';
  import SettingsView from './components/SettingsView.svelte';
  import DuplicateDialog from './components/DuplicateDialog.svelte';
  import { classify } from '../downloads/inputs.js';
  import { App as N13 } from './n13/app.js';
  import RemoveDialog from './components/RemoveDialog.svelte';
  import FilePicker from './components/FilePicker.svelte';

  const BYTE_GB = 1073741824;
  const BYTE_MB = 1048576;
  const BYTE_KB = 1024;
  const MAX_HISTORY_POINTS = 60;
  const NO_TRANSFERS = 'No active peer connections.';

  const categories = [
    { value: 'all', label: 'All' },
    { value: 'movies', label: 'Movies' },
    { value: 'tv', label: 'TV' },
    { value: 'music', label: 'Music' },
    { value: 'software', label: 'Software' }
  ];

  const sortModes = [
    { value: 'seeders', label: 'Seeders' },
    { value: 'size', label: 'Size' },
    { value: 'name', label: 'Name' }
  ];

  const sources = ['YTS', 'Nyaa', 'LimeTorrents', 'TorrentDownloads'];
  const sourceLabels = { LimeTorrents: 'Lime', TorrentDownloads: 'TorrentDL' };
  const themeModes = ['system', 'light', 'dark'];

  let query = $state('');
  // Backend snapshots are replaced as a whole; their fields do not need proxies.
  let allResults = $state.raw([]);
  let activeTorrents = $state.raw([]);
  let category = $state('all');
  let sortMode = $state('seeders');
  let enabledSources = $state([...sources]);
  let searchHistory = $state([]);
  let showHistoryMenu = $state(false);
  let showCommandMenu = $state(false);
  let isSearching = $state(false);
  let searchError = $state('');
  let message = $state('Loading your transfers...');
  let torrentsLoaded = false;
  let selectedInfoHash = $state('');
  let platform = $state('');
  let themeMode = $state('system');
  let isDarkMode = $state(true);
  let videoVisible = $state(false);
  let activeStream = $state.raw(null);
  let Player = $state.raw(null);
  let downloads = $state.raw({ tasks: [], waitingForSchedule: false });
  let settings = $state.raw(null);
  let duplicateUrls = $state.raw([]);
  let removeRequest = $state([]);
  let pickQueue = $state([]);
  let activeView = $state('transfers');
  let addModalOpen = $state(false);
  let searchPane = $state();
  let downSpeedHistory = $state([]);
  let upSpeedHistory = $state([]);
  let toastMessage = $state('');
  let toastType = $state('info');
  let toastTimer = null;

  const currentPick = $derived(pickQueue[0] || null);

  const effectiveTheme = $derived(
    themeMode === 'system' ? (isDarkMode ? 'dark' : 'light') : themeMode
  );

  const filteredResults = $derived.by(() => {
    return getFilteredResults(allResults, enabledSources, category, sortMode);
  });

  const selectedTorrent = $derived.by(() => {
    const hash = selectedInfoHash;
    const list = activeTorrents;
    if (hash) {
      for (let i = 0; i < list.length; i++) {
        if (list[i].infoHash === hash) return list[i];
      }
    }
    return list[0] || null;
  });

  const transferStats = $derived.by(() => {
    return getTransferStats(activeTorrents);
  });

  const activeDownloads = $derived(downloads.tasks.filter((task) => task.status === 'downloading').length);
  // Bandwidth figures cover torrents and direct downloads together
  const networkStats = $derived({
    ...transferStats,
    downSpeed: transferStats.downSpeed + downloads.tasks.reduce((sum, task) => sum + task.speed, 0)
  });

  N13.connect({
    showToast, addDownloads, addInputs, openAddModal, setview,
    addTorrentFiles: (files) => {
      getApi().openTorrentFiles?.(files);
      setview('transfers');
    }
  });
  $effect(() => N13.setPage(activeView));
  $effect(() => N13.setDownloads(downloads));
  $effect(() => N13.setTorrents(activeTorrents));
  $effect(() => { if (settings) N13.setSettings(settings); });
  $effect(() => { if (effectiveTheme) N13.themeChanged(); });

  // Video.js is half of the interface's code, so it is loaded when the player is first opened
  $effect(() => {
    if (Player || (activeView !== 'player' && !videoVisible)) return;
    import('./components/Player.svelte')
      .then((module) => { Player = module.default; })
      .catch(() => showToast('The video player could not be loaded.', 'error'));
  });

  function getApi() {
    return window.api || {};
  }

  function setview(view) {
    activeView = view;
    showCommandMenu = false;
    showHistoryMenu = false;
  }

  async function focusSearch() {
    setview('search');
    await tick();
    searchPane?.focusInput();
  }

  function openAddModal() {
    showCommandMenu = false;
    addModalOpen = true;
  }

  function showToast(text, type = 'info') {
    clearTimeout(toastTimer);
    toastMessage = text;
    toastType = type;
    toastTimer = setTimeout(() => toastMessage = '', 6000);
  }

  function handleShortcut(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (duplicateUrls.length || addModalOpen || removeRequest.length || currentPick) return;
    if (document.querySelector('#modalOverlay.open')) return;
    const key = event.key.toLowerCase();
    if (key === 'k') {
      event.preventDefault();
      focusSearch();
    } else if (key === 'n') {
      event.preventDefault();
      openAddModal();
    } else if (key === ',') {
      event.preventDefault();
      openSettings();
    }
  }

  // Optimized Filter & Sort with pre-calculated numeric bytes
  function getFilteredResults(results, enabled, selectedCategory, selectedSort) {
    if (!results || !results.length) return [];
    const enabledSet = new Set(enabled);
    const isAll = selectedCategory === 'all';

    const filtered = [];
    for (let i = 0; i < results.length; i++) {
      const t = results[i];
      if (!enabledSet.has(t.source)) continue;
      if (!isAll && t.category !== selectedCategory && t.category !== 'mixed') continue;
      filtered.push(t);
    }

    if (selectedSort === 'seeders') {
      return filtered.sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
    }
    if (selectedSort === 'name') {
      return filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    if (selectedSort === 'size') {
      return filtered.sort((a, b) => (b.parsedBytes || 0) - (a.parsedBytes || 0));
    }
    return filtered;
  }

  // Aggregate transfer statistics in one pass.
  function getTransferStats(torrents) {
    let count = 0;
    let downloading = 0;
    let seeding = 0;
    let downSpeed = 0;
    let upSpeed = 0;
    let peers = 0;

    for (let i = 0; i < torrents.length; i++) {
      const torrent = torrents[i];
      count++;
      const isDown = !torrent.paused && !torrent.done;
      const isSeed = !torrent.paused && torrent.done;
      if (isDown) downloading++;
      if (isSeed) seeding++;
      downSpeed += Number(torrent.downloadSpeed) || 0;
      upSpeed += Number(torrent.uploadSpeed) || 0;
      peers += Number(torrent.numPeers) || 0;
    }

    return { count, downloading, seeding, downSpeed, upSpeed, peers };
  }

  function loadHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem('searchHistory') || '[]');
      searchHistory = Array.isArray(saved) ? saved.filter((item) => typeof item === 'string').slice(0, 15) : [];
    } catch {
      searchHistory = [];
    }
  }

  function saveToHistory(value) {
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('magnet:')) return;
    const filtered = [trimmed];
    for (let i = 0; i < searchHistory.length; i++) {
      if (searchHistory[i] !== trimmed && filtered.length < 15) {
        filtered.push(searchHistory[i]);
      }
    }
    searchHistory = filtered;
    localStorage.setItem('searchHistory', JSON.stringify(searchHistory));
  }

  function clearHistory() {
    searchHistory = [];
    localStorage.removeItem('searchHistory');
    showHistoryMenu = false;
  }

  function selectHistoryItem(item) {
    query = item;
    showHistoryMenu = false;
    handleSearch();
  }

  async function handleSearch() {
    const input = query.trim();
    if (!input) return;

    if (classify(input)) {
      addInputs([input]);
      query = '';
      return;
    }

    saveToHistory(input);
    isSearching = true;
    searchError = '';

    try {
      const result = await getApi().searchTorrents?.(input, category);
      if (result?.success) {
        // Pre-parse byte size once so sort/render never evaluates regex repeatedly
        const raw = result.torrents || [];
        const processed = new Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
          const item = raw[i];
          processed[i] = {
            ...item,
            parsedBytes: parseSize(item.size)
          };
        }
        allResults = processed;
      } else {
        allResults = [];
        searchError = result?.error || 'Unknown search backend failure';
      }
    } catch (err) {
      allResults = [];
      searchError = err?.message || 'Fatal IPC communication error';
    } finally {
      isSearching = false;
    }
  }

  function resetSearch() {
    query = '';
    allResults = [];
    searchError = '';
  }

  function toggleSource(source) {
    enabledSources = enabledSources.includes(source)
      ? enabledSources.filter((item) => item !== source)
      : [...enabledSources, source];
  }

  function setTheme(mode) {
    themeMode = mode;
    getApi().setAppearance?.(mode);
    applyThemeClasses(mode);
  }

  function getEffectiveTheme(mode = themeMode) {
    return mode === 'system' ? (isDarkMode ? 'dark' : 'light') : mode;
  }

  function applyThemeClasses(mode = themeMode) {
    const theme = getEffectiveTheme(mode);
    document.body.dataset.theme = theme;
    document.body.dataset.themeMode = mode;
    document.body.classList.toggle('dark', theme === 'dark');
    document.body.classList.toggle('light', theme === 'light');
    if (platform) document.body.classList.add(platform);
  }

  function showNativeAppOptions(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    getApi().showAppOptions?.({ x: rect.x, y: rect.bottom });
    showCommandMenu = false;
  }

  function openSettings() {
    setview('settings');
  }

  function closeRemove(result) {
    removeRequest = [];
    if (!result) return;
    if (result.error) {
      message = result.error;
    } else if (result.failed?.length) {
      message = `${result.failed.length} file(s) could not be moved and are still on disk.`;
    } else if (result.moved) {
      message = `Removed. ${result.moved} file(s) moved to the trash${result.kept ? `, ${result.kept} kept` : ''}.`;
    }
  }

  function closePick() {
    pickQueue = pickQueue.slice(1);
  }

  function openDownloads() {
    getApi().openDownloadsFolder?.();
    showCommandMenu = false;
  }

  async function pasteFromClipboard() {
    try {
      const text = (await getApi().readClipboard?.() || '').trim();
      if (!text) return;
      query = text;
      focusSearch();
    } catch {
      showToast('Unable to read the clipboard.', 'error');
    }
  }

  /** Unwrap { ok, value } from the downloads API, showing any error. */
  async function call(promise) {
    const result = await promise;
    if (result?.ok) return result.value;
    showToast(result?.error || 'Something went wrong.', 'error');
    return undefined;
  }

  function addInputs(values) {
    values.filter((value) => classify(value) === 'torrent').forEach(initiatePayload);
    const links = values.filter((value) => classify(value) === 'download');
    if (links.length) addDownloads(links);
  }

  async function addDownloads(urls, policy) {
    const result = await call(getApi().downloads.add($state.snapshot(urls), policy));
    if (!result) return;
    duplicateUrls = result.duplicates;
    if (result.added) {
      setview('downloads');
      showToast(result.added === 1 ? 'Download added.' : `${result.added} downloads added.`, 'success');
    } else if (!result.duplicates.length) {
      showToast('Nothing new to download.');
    }
  }

  function initiatePayload(magnet) {
    getApi().addTorrent?.(magnet);
    message = 'Adding transfer...';
    setview('transfers');
    showToast('Transfer submitted to the swarm queue.');
  }

  async function copyMagnet(magnet) {
    try {
      await navigator.clipboard.writeText(magnet);
      showToast('Magnet link copied to clipboard.', 'success');
    } catch {
      showToast('Unable to copy the magnet link.', 'error');
    }
  }

  function openTorrent(torrent) {
    if (torrent) {
      selectedInfoHash = torrent.infoHash;
      getApi().openTorrent?.($state.snapshot(torrent));
    }
  }

  function patchTorrent(infoHash, updates) {
    if (!infoHash) return;
    activeTorrents = activeTorrents.map((torrent) => (
      torrent.infoHash === infoHash ? { ...torrent, ...updates } : torrent
    ));
  }

  function showTorrentOptions(event, torrent) {
    event.preventDefault();
    selectedInfoHash = torrent.infoHash;
    getApi().showTorrentOptions?.($state.snapshot(torrent), { x: event.clientX, y: event.clientY });
  }

  function parseSize(size) {
    if (!size) return 0;
    const units = { B: 1, KB: BYTE_KB, KIB: BYTE_KB, MB: BYTE_MB, MIB: BYTE_MB, GB: BYTE_GB, GIB: BYTE_GB, TB: 1099511627776, TIB: 1099511627776 };
    const match = String(size).match(/([0-9.]+)\s*([A-Z]+)/i);
    return match ? parseFloat(match[1]) * (units[match[2].toUpperCase()] || 0) : 0;
  }

  function formatDataSize(bytes) {
    const n = Number(bytes) || 0;
    if (n >= BYTE_GB) return (n / BYTE_GB).toFixed(2) + ' GiB';
    if (n >= BYTE_MB) return (n / BYTE_MB).toFixed(2) + ' MiB';
    if (n >= BYTE_KB) return (n / BYTE_KB).toFixed(2) + ' KiB';
    return n + ' B';
  }

  function calculateTimeRemaining(ms) {
    if (ms === undefined || ms === null || ms === Infinity) return '---';
    const totalSeconds = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function getResultType(result) {
    const name = (result.name || '').toLowerCase();
    if (['movies', 'tv', 'anime'].includes(result.category) || name.includes('.mp4') || name.includes('1080p') || name.includes('720p')) return 'video';
    if (result.category === 'software' || name.includes('.exe') || name.includes('crack') || name.includes('patch') || name.includes('vst')) return 'app';
    if (result.category === 'music' || name.includes('flac') || name.includes('mp3')) return 'audio';
    if (name.includes('.zip') || name.includes('.iso')) return 'archive';
    return 'file';
  }

  function torrentTone(torrent) {
    const hasMetadata = torrent.name && Number(torrent.length) > 0;
    if (torrent.error && hasMetadata) return 'error';
    if (torrent.paused) return 'paused';
    if (torrent.done) return 'seed';
    return 'active';
  }

  function torrentStatus(torrent) {
    const hasMetadata = torrent.name && Number(torrent.length) > 0;
    const progress = Math.max(0, Math.min(1, Number(torrent.progress) || 0));
    const completionRatio = (progress * 100).toFixed(1);

    if (torrent.error && hasMetadata) return `Missing target: ${torrent.error}`;
    if (torrent.paused && torrent.done && torrent.autoPaused) return 'Finished';
    if (torrent.paused) return torrent.done ? 'Seeding paused' : `Paused at ${completionRatio}%`;
    if (torrent.done) return 'Seeding';
    if (!hasMetadata) return 'Resolving metadata';
    if (torrent.pickPending) return 'Choose files';
    return `Downloading ${completionRatio}%`;
  }

  function torrentDetail(torrent) {
    const hasMetadata = torrent.name && Number(torrent.length) > 0;
    if (!hasMetadata) return 'Waiting for swarm metadata and peer discovery.';
    if (torrent.done) {
      const ratio = ((torrent.uploaded || 0) / (torrent.length || 1)).toFixed(2);
      return `Ratio ${ratio} | Upload ${formatDataSize(torrent.uploadSpeed || 0)}/s | ${formatDataSize(torrent.length || 0)}`;
    }
    const timeRemaining = typeof torrent.timeRemaining === 'number' && torrent.timeRemaining > 1000
      ? torrent.timeRemaining
      : typeof torrent.timeRemaining === 'number'
        ? torrent.timeRemaining * 1000
        : undefined;
    return `${formatDataSize(torrent.downloadSpeed || 0)}/s down | ${torrent.numPeers || 0} peers | ETR ${calculateTimeRemaining(timeRemaining)}`;
  }

  onMount(() => {
    loadHistory();
    applyThemeClasses();
    const api = getApi();

    api.onPlatform?.(({ osPlatform, isDarkMode: dark, appearance }) => {
      platform = osPlatform || '';
      isDarkMode = !!dark;
      if (appearance) themeMode = appearance;
      applyThemeClasses();
    });

    api.onStartStream?.(({ streamUrl, mimeType, infoHash }) => {
      videoVisible = true;
      activeStream = { url: streamUrl, mime: mimeType, infoHash };
      setview('player');
    });

    api.onUpdateTorrents?.((torrents) => {
      activeTorrents = Array.isArray(torrents) ? torrents : [];
      if (activeTorrents.length) message = '';
      else if (!torrentsLoaded) message = NO_TRANSFERS;
      torrentsLoaded = true;
      if (!activeTorrents.some((torrent) => torrent.infoHash === selectedInfoHash)) {
        selectedInfoHash = activeTorrents[0]?.infoHash || '';
      }
    });

    api.onRemoveTorrent?.((infoHash) => {
      activeTorrents = activeTorrents.filter((torrent) => torrent.infoHash !== infoHash);
      pickQueue = pickQueue.filter((pick) => pick.infoHash !== infoHash);
      if (selectedInfoHash === infoHash) selectedInfoHash = activeTorrents[0]?.infoHash || '';
      if (activeStream?.infoHash === infoHash) {
        videoVisible = false;
        activeStream = null;
      }
    });

    api.onAddingTorrent?.((_event, detail) => {
      message = 'Connecting to peer swarm...';
      if (detail?.fromLink) {
        setview('transfers');
        showToast('That link was a torrent. It is now in Transfers.', 'success');
      }
    });

    api.onOptionsClosed?.(() => {
      showCommandMenu = false;
    });

    api.onTorrentError?.(({ infoHash, error }) => {
      message = error || 'Torrent failed.';
      showToast(message, 'error');
      patchTorrent(infoHash, { error: error || 'Torrent failed' });
    });

    api.onPauseTorrent?.((infoHash) => {
      patchTorrent(infoHash, { paused: true });
    });

    api.onResumeTorrent?.((infoHash) => {
      patchTorrent(infoHash, { paused: false });
    });

    api.onTorrentDone?.(({ infoHash, length }) => {
      patchTorrent(infoHash, { done: true, progress: 1, length });
      message = 'Transfer complete.';
      showToast(message, 'success');
    });

    api.onOpenSettings?.(() => {
      setview('settings');
    });

    api.onConfirmRemove?.((torrents) => {
      removeRequest = Array.isArray(torrents) ? torrents : [];
    });

    api.onDownloads?.((snapshot) => { downloads = snapshot; });
    api.downloads?.list().then((result) => { if (result.ok) downloads = result.value; });
    api.onHistory?.((entries) => N13.setHistory(entries));
    api.history?.list().then((result) => { if (result.ok) N13.setHistory(result.value); });
    api.onSettings?.((next) => { settings = next; });
    api.getSettings?.().then((result) => { settings = result.settings; });

    api.onClipboardLink?.(() => {
      if (!addModalOpen && !duplicateUrls.length && !removeRequest.length && !currentPick) openAddModal();
    });

    api.onPickFiles?.((request) => {
      pickQueue = [...pickQueue.filter((pick) => pick.infoHash !== request.infoHash), request];
    });

    const sampleBandwidth = setInterval(() => {
      downSpeedHistory = [...downSpeedHistory.slice(-(MAX_HISTORY_POINTS - 1)), networkStats.downSpeed];
      upSpeedHistory = [...upSpeedHistory.slice(-(MAX_HISTORY_POINTS - 1)), networkStats.upSpeed];
    }, 1000);

    return () => {
      clearInterval(sampleBandwidth);
      if (toastTimer) clearTimeout(toastTimer);
    };
  });
</script>

<svelte:head>
  <title>HeapSeed — Streaming BitTorrent Studio</title>
</svelte:head>

<svelte:window onkeydown={handleShortcut} />

<div class="app-shell" data-theme={effectiveTheme}>
  <Topbar
    transferStats={networkStats}
    {themeMode}
    {setTheme}
    {themeModes}
    bind:showCommandMenu
    {pasteFromClipboard}
    {openDownloads}
    {openSettings}
    {showNativeAppOptions}
    {getApi}
    {formatDataSize}
    {openAddModal}
    {focusSearch}
    {downSpeedHistory}
    {upSpeedHistory}
  />

  <div class="app-content">
    <NavRail
      {activeView}
      {setview}
      {transferStats}
      {videoVisible}
      {activeDownloads}
      {openAddModal}
      {openDownloads}
      {openSettings}
    />

    <main class="view-workspace" aria-label="{activeView} workspace">
      <div class="view-panel" hidden={activeView !== 'transfers'}>
        <TransfersHub
          {activeTorrents}
          bind:selectedInfoHash
          {selectedTorrent}
          {message}
          {formatDataSize}
          {openDownloads}
          {openTorrent}
          {showTorrentOptions}
          {torrentTone}
          {torrentStatus}
          {torrentDetail}
          {openAddModal}
          {setview}
          {getApi}
        />
      </div>

      <div class="view-panel" hidden={activeView !== 'search'}>
        <SearchPane
          bind:this={searchPane}
          bind:query
          bind:showHistoryMenu
          {searchHistory}
          {isSearching}
          bind:category
          bind:sortMode
          bind:enabledSources
          {categories}
          {sortModes}
          {sources}
          {sourceLabels}
          {filteredResults}
          {searchError}
          {handleSearch}
          {selectHistoryItem}
          {clearHistory}
          {pasteFromClipboard}
          {resetSearch}
          {toggleSource}
          {getResultType}
          {initiatePayload}
          {copyMagnet}
        />
      </div>

      <div class="view-panel" hidden={activeView !== 'player'}>
        {#if Player}
          <Player
            bind:videoVisible
            {selectedTorrent}
            {openTorrent}
            {activeStream}
            openExternal={(infoHash) => getApi().openExternal?.(infoHash)}
            {formatDataSize}
          />
        {/if}
      </div>

      <div class="view-panel" hidden={activeView !== 'downloads'}>
        <DownloadsView {settings} {getApi} {openAddModal} {openDownloads} />
      </div>

      <div class="view-panel" hidden={activeView !== 'batch'}>
        <BatchView {call} {getApi} {addInputs} {formatDataSize} />
      </div>

      <div class="view-panel" hidden={activeView !== 'history'}>
        <HistoryView />
      </div>

      <div class="view-panel" hidden={activeView !== 'dashboard'}>
        <DashboardView {setview} />
      </div>

      <div class="view-panel" hidden={activeView !== 'settings'}>
        {#if activeView === 'settings'}
          <SettingsView {getApi} {showToast} />
        {/if}
      </div>

      <div class="view-panel" hidden={activeView !== 'telemetry'}>
        {#if activeView === 'telemetry'}
        <TelemetryHub
          transferStats={networkStats}
          {activeTorrents}
          {selectedTorrent}
          {formatDataSize}
          {openTorrent}
          {downSpeedHistory}
          {upSpeedHistory}
        />
        {/if}
      </div>
    </main>
  </div>

  <AddTorrentModal
    open={addModalOpen}
    onclose={() => addModalOpen = false}
    onadd={addInputs}
    readClipboard={() => getApi().readClipboard?.() || ''}
  />
  <DuplicateDialog urls={duplicateUrls} onclose={() => duplicateUrls = []} onchoose={(policy) => { const urls = duplicateUrls; duplicateUrls = []; addDownloads(urls, policy); }} />
  <RemoveDialog torrents={removeRequest} {platform} onclose={closeRemove} {getApi} />
  <FilePicker request={currentPick} onclose={closePick} {getApi} {formatDataSize} />
  <N13Host />
  <Toast message={toastMessage} type={toastType} visible={!!toastMessage} onclose={() => toastMessage = ''} />
</div>
