<script>
  // Markup adapted from N13 Download Manager (MIT, see THIRD-PARTY-NOTICES.md). src/svelte/n13/ draws the list and runs the buttons.
  import { onMount } from 'svelte';
  import { App } from '../n13/app.js';
  import { DownloadsActions } from '../n13/downloads-actions.js';
  import { Utils } from '../n13/utils.js';

  let { settings, getApi, openAddModal, openDownloads } = $props();

  const summary = [
    ['active', 'Active', 'download', 'dlSumActive'],
    ['completed', 'Completed', 'check', 'dlSumCompleted'],
    ['paused', 'Paused', 'pause', 'dlSumPaused'],
    ['failed', 'Failed', 'alert', 'dlSumFailed']
  ];
  const stateFilters = { all: 'All states', active: 'Active', queued: 'Queued', paused: 'Paused', completed: 'Completed', failed: 'Failed' };
  const sorts = {
    'newest:-1': 'Newest first', 'newest:1': 'Oldest first', 'queue:1': 'Queue order', 'name:1': 'Name A-Z', 'name:-1': 'Name Z-A',
    'size:-1': 'Largest first', 'size:1': 'Smallest first', 'progress:-1': 'Most complete', 'speed:-1': 'Fastest first'
  };

  function search(event) {
    App.state.search = event.currentTarget.value.trim().toLowerCase();
    App._renderDownloads(true);
  }

  onMount(() => DownloadsActions.bindPage(App));
</script>

{#snippet menuItem(id, icon, label)}
  <button class="dl-menu-item" {id} type="button" role="menuitem">{@html Utils.icon(icon, 15)}<span>{label}</span></button>
{/snippet}

{#snippet bulk(id, icon, label)}
  <button class="dl-bulk-btn" {id} type="button">{@html Utils.icon(icon, 14)}<span>{label}</span></button>
{/snippet}

<div class="n13">
  <section class="page" id="page-downloads">
    <div class="page-head">
      <h2>Downloads</h2>
      <div class="page-actions">
        <input class="input search-input" id="globalSearch" type="search" placeholder="Search" aria-label="Search downloads" oninput={search} />
        <button type="button" class="btn btn-ghost btn-sm" onclick={openDownloads}>{@html Utils.icon('folderOpen', 15)}<span>Folder</span></button>
        <button type="button" class="btn btn-primary btn-sm" onclick={openAddModal}>{@html Utils.icon('plus', 15)}<span>Add link</span></button>
      </div>
    </div>

    <div class="page-scroll">
      <div class="dl-summary" id="dlSummary" role="group" aria-label="Download summary">
        {#each summary as [filter, label, icon, id]}
          <button class="dl-sumcard" type="button" data-sum-filter={filter} aria-pressed="false">
            <span class="dl-sum-ico sum-{filter}" aria-hidden="true">{@html Utils.icon(icon)}</span>
            <span class="dl-sum-copy"><strong {id}>0</strong><span>{label}</span></span>
            <span class="dl-sum-bars" id="{id}Bars" aria-hidden="true"></span>
            <span class="dl-sum-meter" aria-hidden="true"><i id="{id}Bar"></i></span>
          </button>
        {/each}
      </div>

      <div class="dl-heading dl-filters">
        <div class="dl-automation" role="group" aria-label="Download automation">
          <button class="dl-auto-row" id="qsSchedBtn" type="button" aria-haspopup="dialog">
            <span class="dl-auto-ico" aria-hidden="true">{@html Utils.icon('clock', 15)}</span>
            <span class="dl-auto-label">Schedule</span>
            <span class="dl-auto-value" id="qsSchedValue">Off</span>
          </button>
        </div>

        <div class="dl-heading-actions">
          <label class="sort-wrap dl-state-wrap">
            {@html Utils.icon('filter', 14)}
            <select id="stateFilterSelect" aria-label="Show">
              {#each Object.entries(stateFilters) as [value, label]}<option {value}>{label}</option>{/each}
            </select>
          </label>
          <label class="sort-wrap">
            {@html Utils.icon('sortAsc', 14)}
            <select id="sortSelect" aria-label="Sort by">
              {#each Object.entries(sorts) as [value, label]}<option {value}>{label}</option>{/each}
            </select>
          </label>
          <div class="dl-menu-wrap">
            <button class="icon-btn" id="dlQueueMenuBtn" type="button" aria-haspopup="menu" aria-expanded="false" title="Queue actions" aria-label="Queue actions">
              {@html Utils.icon('more', 16)}
            </button>
            <div class="dl-picker-menu dl-queue-menu" id="dlQueueMenu" role="menu" hidden>
              {@render menuItem('btnResumeAll', 'play', 'Resume all')}
              {@render menuItem('btnPauseAll', 'pause', 'Pause all')}
              {@render menuItem('btnPauseQueue', 'stop', 'Hold the queue')}
              <div class="dl-menu-sep" role="separator"></div>
              {@render menuItem('btnClearFinished', 'check', 'Clear finished')}
              {@render menuItem('dlBulkClearFailed', 'x', 'Clear failed')}
              <button class="dl-menu-item" id="qsRetryFailed" type="button" role="menuitem" hidden>
                {@html Utils.icon('retry', 15)}<span id="qsRetryLabel">Retry failed</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="queue-strip" id="queueStrip" role="group" aria-label="Queue settings" hidden>
        <div class="qs-item">
          {@html Utils.icon('gauge', 14)}
          <span class="qs-lbl">Speed limit</span>
          <button class="qs-btn" id="qsLimitBtn" type="button">Unlimited</button>
        </div>
        <label class="qs-item">
          <span class="qs-lbl">At once</span>
          <select class="qs-btn" aria-label="Downloads at once" value={settings?.max_concurrent}
            onchange={(event) => getApi().setSettings({ max_concurrent: Number(event.currentTarget.value) })}>
            {#each Array.from({ length: 10 }, (_, i) => i + 1) as n}<option value={n}>{n}</option>{/each}
          </select>
        </label>
        <span class="qs-spacer"></span>
      </div>

      <div class="shutdown-banner queue-banner" id="qsQueuePausedBanner" role="status" hidden>
        {@html Utils.icon('pause')}
        <div class="sb-text">
          <strong>Queue on hold</strong>
          <span>Running downloads carry on. No new ones start until you resume the queue.</span>
        </div>
        <button class="btn btn-ghost btn-sm" id="qsQueueResume" type="button">Resume queue</button>
      </div>

      <div class="cat-strip" id="catStrip" role="group" aria-label="Categories" hidden></div>

      <div class="dl-bulkbar" id="dlBulkBar" role="toolbar" aria-label="Actions for the selected downloads" hidden>
        <span class="dl-bulk-count"><b id="dlBulkCount">0</b> <span>selected</span></span>
        <span class="dl-bulk-sep" aria-hidden="true"></span>
        {@render bulk('dlBulkResume', 'play', 'Resume')}
        {@render bulk('dlBulkPause', 'pause', 'Pause')}
        {@render bulk('dlBulkCancel', 'xCircle', 'Cancel')}
        {@render bulk('dlBulkRemove', 'trash', 'Remove')}
      </div>

      <div class="dl-head dl-select-head" id="downloadHead" hidden>
        <label class="dl-selectall"><input type="checkbox" id="dlSelectAll" /><span>Select all</span></label>
      </div>
      <div class="dl-list" id="downloadList" role="listbox" aria-multiselectable="true" aria-label="Download list"></div>
      <div id="downloadsEmpty" hidden></div>
    </div>
  </section>
</div>
