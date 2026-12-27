<script>
  import Sparkline from './Sparkline.svelte';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Users from '@lucide/svelte/icons/users';
  import Search from '@lucide/svelte/icons/search';
  import Plus from '@lucide/svelte/icons/plus';
  import Monitor from '@lucide/svelte/icons/monitor';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import Menu from '@lucide/svelte/icons/menu';
  import Minus from '@lucide/svelte/icons/minus';
  import Square from '@lucide/svelte/icons/square';
  import X from '@lucide/svelte/icons/x';
  import Settings from '@lucide/svelte/icons/settings';
  import ClipboardPaste from '@lucide/svelte/icons/clipboard-paste';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';

  let {
    transferStats = { count: 0, downloading: 0, seeding: 0, downSpeed: 0, upSpeed: 0, peers: 0 },
    themeMode = 'dark',
    setTheme = (mode) => {},
    themeModes = ['system', 'light', 'dark'],
    showCommandMenu = $bindable(false),
    openAddModal = () => {},
    pasteFromClipboard = () => {},
    openDownloads = () => {},
    openSettings = () => {},
    showNativeAppOptions = () => {},
    focusSearch = () => {},
    getApi = () => ({}),
    formatDataSize = (n) => `${n} B`,
    downSpeedHistory = [],
    upSpeedHistory = []
  } = $props();

  const isDownloading = $derived(transferStats.downSpeed > 1024);
  const isSeeding = $derived(transferStats.upSpeed > 1024);
  const isStreaming = $derived(transferStats.downloading > 0);
</script>

<header class="topbar glass-panel">
  <!-- Draggable Region Anchor -->
  <div class="drag-zone"></div>

  <!-- Left: Brand Block & Status -->
  <div class="brand-block no-drag">
    <div class="brand-logo-container">
      <img src="icon.png" alt="HeapSeed Logo" class="brand-icon">
      <div class="brand-glow" class:active-glow={isStreaming}></div>
    </div>
    <div class="brand-info">
      <div class="title-row">
        <h1 class="brand-title">HeapSeed</h1>
        <span class="badge-engine">ENGINE</span>
        {#if isStreaming}
          <span class="status-beacon active">STREAMING</span>
        {:else if transferStats.count > 0}
          <span class="status-beacon idle">SWARM CONNECTED</span>
        {:else}
          <span class="status-beacon standby">STANDBY</span>
        {/if}
      </div>
    </div>
  </div>

  <!-- Center: Real-Time Live Bandwidth HUD with Sparklines -->
  <div class="telemetry-hud no-drag">
    <!-- Download Stream Meter -->
    <div class="telemetry-pill dl-pill" class:active={isDownloading} title="Current Aggregate Download Rate">
      <div class="pill-left">
        <ArrowDown class="hud-icon dl-icon" size={13} />
        <span class="rate-val">{formatDataSize(transferStats.downSpeed)}/s</span>
      </div>
      <div class="sparkline-container">
        <Sparkline data={downSpeedHistory} color="#00f2fe" width={56} height={18} strokeWidth={1.5} />
      </div>
    </div>

    <!-- Upload Stream Meter -->
    <div class="telemetry-pill ul-pill" class:active={isSeeding} title="Current Aggregate Upload Rate">
      <div class="pill-left">
        <ArrowUp class="hud-icon ul-icon" size={13} />
        <span class="rate-val">{formatDataSize(transferStats.upSpeed)}/s</span>
      </div>
      <div class="sparkline-container">
        <Sparkline data={upSpeedHistory} color="#8b5cf6" width={56} height={18} strokeWidth={1.5} />
      </div>
    </div>

    <!-- Swarm Peers Pill -->
    <div class="telemetry-pill peers-pill" title="Total Connected Swarm Peers">
      <Users class="hud-icon peers-icon" size={13} />
      <span class="rate-val">{transferStats.peers} peers</span>
    </div>

    <!-- Global Quick Search Key Command Trigger -->
    <button type="button" class="search-quick-trigger" onclick={focusSearch} title="Search / Command Palette (Ctrl+K)">
      <Search class="trigger-icon" size={12} />
      <span class="trigger-text">Search Torrents...</span>
      <kbd class="kbd-badge">Ctrl K</kbd>
    </button>
  </div>

  <!-- Right: Actions, Theme Switch & Windows Controls -->
  <div class="top-actions no-drag">
    <!-- Quick Add Button -->
    <button class="topbar-btn add-btn" type="button" onclick={openAddModal} title="Add Magnet URI or Torrent File">
      <Plus size={14} class="btn-icon" />
      <span class="btn-label">New Transfer</span>
    </button>

    <!-- Modern Segmented Theme Selector -->
    <div class="theme-switch" aria-label="Theme selector">
      {#each themeModes as mode}
        <button 
          class:active={themeMode === mode} 
          type="button" 
          onclick={() => setTheme(mode)}
          title={`Set appearance to ${mode}`}
          aria-label={`Set appearance to ${mode}`}
        >
          {#if mode === 'system'}
            <Monitor size={13} class="theme-icon" />
          {:else if mode === 'light'}
            <Sun size={13} class="theme-icon" />
          {:else}
            <Moon size={13} class="theme-icon" />
          {/if}
        </button>
      {/each}
    </div>

    <!-- Application Menu Anchored Dropdown -->
    <div class="menu-anchor">
      <button 
        class="topbar-btn icon-btn" 
        class:active={showCommandMenu} 
        type="button" 
        title="App Menu" 
        aria-label="App Menu" 
        onclick={() => showCommandMenu = !showCommandMenu}
      >
        <Menu size={14} aria-hidden="true" />
      </button>

      {#if showCommandMenu}
        <div class="command-menu dropdown-glow animate-fade-in">
          <button type="button" onclick={openSettings} class="dropdown-item">
            <Settings class="menu-item-icon" size={14} />
            Preferences & Settings
          </button>
          <button type="button" onclick={pasteFromClipboard} class="dropdown-item">
            <ClipboardPaste class="menu-item-icon" size={14} />
            Paste Magnet from Clipboard
          </button>
          <button type="button" onclick={openDownloads} class="dropdown-item">
            <FolderOpen class="menu-item-icon" size={14} />
            Open Downloads Folder
          </button>
          <button type="button" onclick={showNativeAppOptions} class="dropdown-item">
            <SlidersHorizontal class="menu-item-icon" size={14} />
            Native Context Options
          </button>
        </div>
      {/if}
    </div>

    <!-- Window Control Buttons (Frameless Window) -->
    <div class="window-controls-group">
      <button 
        class="window-ctrl-btn minimize-btn" 
        type="button" 
        title="Minimize" 
        aria-label="Minimize" 
        onclick={() => getApi().minimize?.()}
      >
        <Minus size={12} aria-hidden="true" />
      </button>
      <button 
        class="window-ctrl-btn maximize-btn" 
        type="button" 
        title="Maximize/Restore" 
        aria-label="Maximize/Restore" 
        onclick={() => getApi().maximize?.()}
      >
        <Square size={11} aria-hidden="true" />
      </button>
      <button 
        class="window-ctrl-btn danger close-btn" 
        type="button" 
        title="Close" 
        aria-label="Close" 
        onclick={() => getApi().closeWindow?.()}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  </div>
</header>

<style>
  .topbar {
    position: relative;
    height: 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 12px 0 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    backdrop-filter: blur(24px);
    z-index: 100;
    user-select: none;
    flex-shrink: 0;
  }

  /* Draggable zone across the entire topbar */
  .drag-zone {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    -webkit-app-region: drag;
    pointer-events: none;
  }

  .no-drag {
    -webkit-app-region: no-drag;
    position: relative;
    z-index: 2;
  }

  /* Brand Block */
  .brand-block {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand-logo-container {
    position: relative;
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .brand-icon {
    width: 24px;
    height: 24px;
    object-fit: contain;
    position: relative;
    z-index: 2;
  }

  .brand-glow {
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(0, 242, 254, 0.45) 0%, transparent 70%);
    opacity: 0.5;
    transition: all 0.3s ease;
  }

  .brand-glow.active-glow {
    opacity: 1;
    background: radial-gradient(circle, rgba(16, 185, 129, 0.6) 0%, transparent 70%);
    animation: breathingGlow 2.5s infinite alternate;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .brand-title {
    font-size: 14px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--text);
    margin: 0;
    font-family: 'Montserrat', sans-serif;
  }

  .badge-engine {
    font-size: 8.5px;
    font-weight: 800;
    letter-spacing: 0.08em;
    padding: 1.5px 5px;
    border-radius: 4px;
    background: linear-gradient(135deg, #00f2fe 0%, #4facfe 100%);
    color: #04121a;
  }

  .status-beacon {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.05em;
    padding: 1.5px 6px;
    border-radius: 12px;
  }

  .status-beacon.active {
    background: rgba(16, 185, 129, 0.15);
    color: var(--green);
    border: 1px solid rgba(16, 185, 129, 0.3);
  }

  .status-beacon.idle {
    background: rgba(0, 242, 254, 0.1);
    color: var(--accent);
    border: 1px solid rgba(0, 242, 254, 0.25);
  }

  .status-beacon.standby {
    background: rgba(255, 255, 255, 0.06);
    color: var(--muted);
  }

  /* Telemetry HUD */
  .telemetry-hud {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .telemetry-pill {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 9px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    font-size: 11.5px;
    font-weight: 700;
    color: var(--muted);
    transition: all 0.2s ease;
  }

  .telemetry-pill.active {
    border-color: var(--border-hover);
    color: var(--text);
  }

  .pill-left {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .pill-left :global(.hud-icon),
  .telemetry-pill :global(.hud-icon) {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }

  .telemetry-pill :global(.dl-icon) { color: var(--accent); }
  .telemetry-pill :global(.ul-icon) { color: #a855f7; }
  .telemetry-pill :global(.peers-icon) { color: var(--blue); }

  .rate-val {
    font-variant-numeric: tabular-nums;
  }

  .sparkline-container {
    display: flex;
    align-items: center;
  }

  /* Quick search trigger button */
  .search-quick-trigger {
    display: flex;
    align-items: center;
    gap: 7px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    padding: 4px 10px;
    border-radius: 8px;
    color: var(--muted);
    cursor: pointer;
    font-size: 11.5px;
    transition: all 0.2s ease;
  }

  .search-quick-trigger:hover {
    color: var(--text);
    border-color: var(--border-hover);
    background: var(--surface-3);
  }

  .search-quick-trigger :global(.trigger-icon) {
    width: 12px;
    height: 12px;
  }

  .kbd-badge {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 1px 4px;
    font-size: 9.5px;
    font-family: inherit;
    font-weight: 700;
    color: var(--muted);
  }

  /* Top Actions */
  .top-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .topbar-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    transition: all 0.2s ease;
  }

  .topbar-btn:hover {
    background: var(--surface-3);
    border-color: var(--border-hover);
  }

  .topbar-btn.add-btn {
    background: linear-gradient(135deg, rgba(0, 242, 254, 0.18) 0%, rgba(79, 172, 254, 0.18) 100%);
    border-color: rgba(0, 242, 254, 0.35);
    color: var(--accent);
  }

  .topbar-btn.add-btn:hover {
    background: linear-gradient(135deg, rgba(0, 242, 254, 0.28) 0%, rgba(79, 172, 254, 0.28) 100%);
    box-shadow: 0 0 10px rgba(0, 242, 254, 0.3);
  }

  .add-btn :global(.btn-icon) {
    width: 14px;
    height: 14px;
  }

  .topbar-btn.icon-btn {
    padding: 6px;
    width: 30px;
    height: 30px;
    justify-content: center;
  }
  .topbar-btn.icon-btn :global(svg) {
    width: 14px;
    height: 14px;
  }

  /* Segmented Theme Switch */
  .theme-switch {
    display: flex;
    align-items: center;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 2px;
    gap: 1px;
  }

  .theme-switch button {
    background: transparent;
    border: none;
    color: var(--muted);
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.15s ease;
  }

  .theme-switch button:hover {
    color: var(--text);
  }

  .theme-switch button.active {
    background: var(--surface-3);
    color: var(--accent);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  }

  .theme-switch :global(.theme-icon) {
    width: 13px;
    height: 13px;
  }

  /* Dropdown Menu */
  .menu-anchor {
    position: relative;
  }

  .command-menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    width: 220px;
    background: var(--surface-3);
    border: 1px solid var(--border-hover);
    border-radius: 12px;
    padding: 6px;
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.45);
    z-index: 1000;
  }

  .dropdown-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 10px;
    border-radius: 8px;
    background: transparent;
    border: none;
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .dropdown-item:hover {
    background: rgba(255, 255, 255, 0.08);
    color: var(--accent);
  }

  .dropdown-item :global(.menu-item-icon) {
    width: 15px;
    height: 15px;
    color: var(--muted);
  }
  .dropdown-item:hover :global(.menu-item-icon) {
    color: var(--accent);
  }

  /* Windows Window Controls */
  .window-controls-group {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 4px;
  }

  .window-ctrl-btn {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: transparent;
    border: none;
    color: var(--muted);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.15s ease;
  }

  .window-ctrl-btn :global(svg) {
    width: 12px;
    height: 12px;
  }

  .window-ctrl-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    color: var(--text);
  }

  .window-ctrl-btn.danger:hover {
    background: var(--red);
    color: #fff;
  }

  @keyframes breathingGlow {
    from { opacity: 0.6; filter: blur(2px); }
    to { opacity: 1; filter: blur(4px); }
  }

  @media (max-width: 900px) {
    .telemetry-hud .sparkline-container {
      display: none;
    }
    .search-quick-trigger {
      display: none;
    }
    .badge-engine,
    .status-beacon,
    .btn-label,
    .peers-pill {
      display: none;
    }
    .telemetry-hud {
      gap: 6px;
    }
    .top-actions {
      gap: 6px;
    }
  }
</style>
