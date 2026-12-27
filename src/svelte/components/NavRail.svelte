<script>
  import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
  import Search from '@lucide/svelte/icons/search';
  import Film from '@lucide/svelte/icons/film';
  import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
  import Activity from '@lucide/svelte/icons/activity';
  import CloudDownload from '@lucide/svelte/icons/cloud-download';
  import Layers from '@lucide/svelte/icons/layers';
  import History from '@lucide/svelte/icons/history';
  import Plus from '@lucide/svelte/icons/plus';
  import FolderDown from '@lucide/svelte/icons/folder-down';
  import Settings from '@lucide/svelte/icons/settings';

  let {
    activeView = 'transfers',
    setview = (view) => {},
    transferStats = { count: 0, downloading: 0, seeding: 0 },
    videoVisible = false,
    activeDownloads = 0,
    openAddModal = () => {},
    openDownloads = () => {},
    openSettings = () => {}
  } = $props();
</script>

<nav class="nav-rail glass-panel" aria-label="Main Navigation">
  <div class="nav-rail-top">
    <!-- Transfers / Queue View -->
    <button
      type="button"
      class="nav-rail-item"
      class:active={activeView === 'transfers'}
      onclick={() => setview('transfers')}
      title="Transfers & Swarms"
      aria-label="Transfers & Swarms"
    >
      <div class="nav-icon-container">
        <ArrowDownToLine size={20} class="nav-icon" />
        {#if transferStats.downloading > 0}
          <span class="nav-badge pulse">{transferStats.downloading}</span>
        {:else if transferStats.count > 0}
          <span class="nav-badge muted">{transferStats.count}</span>
        {/if}
      </div>
      <span class="nav-label">Transfers</span>
      <div class="active-indicator"></div>
    </button>

    {#snippet item(view, label, title, Icon, badge)}
      <button
        type="button"
        class="nav-rail-item"
        class:active={activeView === view}
        onclick={() => setview(view)}
        {title}
        aria-label={title}
      >
        <div class="nav-icon-container">
          <Icon size={20} class="nav-icon" />
          {#if badge > 0}<span class="nav-badge pulse">{badge}</span>{/if}
        </div>
        <span class="nav-label">{label}</span>
        <div class="active-indicator"></div>
      </button>
    {/snippet}

    {@render item('dashboard', 'Dashboard', 'Dashboard', LayoutDashboard, 0)}
    {@render item('downloads', 'Downloads', 'Direct Downloads', CloudDownload, activeDownloads)}
    {@render item('batch', 'Batch', 'Batch Download', Layers, 0)}
    {@render item('history', 'History', 'Download History', History, 0)}

    <!-- Search / Discovery View -->
    <button
      type="button"
      class="nav-rail-item"
      class:active={activeView === 'search'}
      onclick={() => setview('search')}
      title="Discover & Metasearch"
      aria-label="Discover & Metasearch"
    >
      <div class="nav-icon-container">
        <Search size={20} class="nav-icon" />
      </div>
      <span class="nav-label">Discover</span>
      <div class="active-indicator"></div>
    </button>

    <!-- Cinema Player View -->
    <button
      type="button"
      class="nav-rail-item"
      class:active={activeView === 'player'}
      onclick={() => setview('player')}
      title="Cinema Theater"
      aria-label="Cinema Theater"
    >
      <div class="nav-icon-container">
        <Film size={20} class="nav-icon" />
        {#if videoVisible}
          <span class="nav-dot-active"></span>
        {/if}
      </div>
      <span class="nav-label">Cinema</span>
      <div class="active-indicator"></div>
    </button>

    <!-- Swarm Telemetry View -->
    <button
      type="button"
      class="nav-rail-item"
      class:active={activeView === 'telemetry'}
      onclick={() => setview('telemetry')}
      title="Swarm Telemetry & Network"
      aria-label="Swarm Telemetry & Network"
    >
      <div class="nav-icon-container">
        <Activity size={20} class="nav-icon" />
      </div>
      <span class="nav-label">Telemetry</span>
      <div class="active-indicator"></div>
    </button>
  </div>

  <div class="nav-rail-bottom">
    <!-- Quick Add Button -->
    <button
      type="button"
      class="nav-action-btn primary-glow"
      onclick={openAddModal}
      title="Add Transfer (Magnet or URL)"
      aria-label="Add Transfer"
    >
      <Plus size={20} class="nav-icon" />
    </button>

    <!-- Open Downloads -->
    <button
      type="button"
      class="nav-action-btn"
      onclick={openDownloads}
      title="Open Downloads Folder"
      aria-label="Open Downloads Folder"
    >
      <FolderDown size={20} class="nav-icon" />
    </button>

    <!-- Settings -->
    <button
      type="button"
      class="nav-action-btn"
      class:active={activeView === 'settings'}
      onclick={openSettings}
      title="Settings & Preferences"
      aria-label="Settings"
    >
      <Settings size={20} class="nav-icon" />
    </button>
  </div>
</nav>

<style>
  .nav-rail {
    width: 68px;
    height: 100%;
    background: var(--surface);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    padding: 12px 0 16px;
    flex-shrink: 0;
    z-index: 20;
    backdrop-filter: blur(20px);
  }

  .nav-rail-top,
  .nav-rail-bottom {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
  }

  .nav-rail-top {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
    padding-top: 6px;
  }

  .nav-rail-bottom {
    padding-top: 10px;
  }

  .nav-rail-item {
    flex-shrink: 0;
    position: relative;
    width: 52px;
    height: 52px;
    border-radius: 12px;
    background: transparent;
    border: none;
    color: var(--muted);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .nav-rail-item:hover {
    color: var(--text);
    background: rgba(255, 255, 255, 0.05);
  }

  .nav-rail-item.active {
    color: var(--accent);
    background: rgba(0, 242, 254, 0.1);
  }

  .nav-icon-container {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .nav-icon-container :global(.nav-icon) {
    width: 20px;
    height: 20px;
  }

  .nav-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .active-indicator {
    position: absolute;
    left: -8px;
    top: 50%;
    transform: translateY(-50%) scaleY(0);
    width: 3.5px;
    height: 24px;
    border-radius: 0 4px 4px 0;
    background: var(--accent);
    box-shadow: 0 0 8px var(--accent);
    transition: transform 0.2s ease;
  }

  .nav-rail-item.active .active-indicator {
    transform: translateY(-50%) scaleY(1);
  }

  .nav-badge {
    position: absolute;
    top: -5px;
    right: -8px;
    background: var(--blue);
    color: #fff;
    font-size: 9px;
    font-weight: 800;
    padding: 1px 5px;
    border-radius: 10px;
    line-height: 1.2;
    min-width: 14px;
    text-align: center;
  }

  .nav-badge.pulse {
    background: var(--accent);
    color: #04121a;
    box-shadow: 0 0 8px rgba(0, 242, 254, 0.6);
  }

  .nav-badge.muted {
    background: rgba(255, 255, 255, 0.15);
    color: var(--text);
  }

  .nav-dot-active {
    position: absolute;
    top: -2px;
    right: -2px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--green);
    box-shadow: 0 0 8px var(--green);
    animation: pulseActive 1.5s infinite;
  }

  .nav-action-btn {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--muted);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s ease;
  }

  .nav-action-btn:hover {
    color: var(--text);
    border-color: var(--border-hover);
    background: var(--surface-3);
  }

  .nav-action-btn.active {
    color: var(--accent);
    border-color: var(--accent);
  }

  /* Eight items do not fit the smallest window at full size */
  @media (max-height: 760px) {
    .nav-rail-top { gap: 2px; }
    .nav-rail-bottom { gap: 5px; }
    .nav-rail-item { height: 45px; }
    .nav-action-btn { height: 36px; }
  }

  .nav-action-btn.primary-glow {
    background: linear-gradient(135deg, rgba(0, 242, 254, 0.2) 0%, rgba(79, 172, 254, 0.2) 100%);
    border-color: rgba(0, 242, 254, 0.35);
    color: var(--accent);
  }

  .nav-action-btn.primary-glow:hover {
    background: linear-gradient(135deg, rgba(0, 242, 254, 0.3) 0%, rgba(79, 172, 254, 0.3) 100%);
    box-shadow: 0 0 14px rgba(0, 242, 254, 0.4);
    transform: translateY(-1px);
  }

  @keyframes pulseActive {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.6; transform: scale(1.2); }
  }
</style>
