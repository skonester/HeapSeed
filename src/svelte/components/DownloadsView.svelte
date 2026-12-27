<script>
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import X from '@lucide/svelte/icons/x';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import ChevronUp from '@lucide/svelte/icons/chevron-up';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Modal from './Modal.svelte';

  let { downloads, call, getApi, openAddModal, formatDataSize, openDownloads } = $props();

  const states = {
    all: ['All', () => true],
    active: ['Active', (task) => ['downloading', 'retrying'].includes(task.status)],
    queued: ['Queued', (task) => task.status === 'queued'],
    paused: ['Paused', (task) => task.status === 'paused'],
    completed: ['Finished', (task) => task.status === 'completed'],
    failed: ['Failed', (task) => task.status === 'failed']
  };

  let filter = $state('all');
  let category = $state('');
  let removing = $state(null);
  let limit = $state(3);

  const tasks = $derived(downloads.tasks);
  const categories = $derived([...new Set(tasks.map((task) => task.category))].sort());
  const shown = $derived(tasks.filter((task) => states[filter][1](task) && (!category || task.category === category)));
  const canPause = $derived(tasks.some((task) => ['downloading', 'queued', 'retrying'].includes(task.status)));
  const canResume = $derived(tasks.some((task) => task.status === 'paused'));
  const canClear = $derived(tasks.some((task) => task.status === 'completed'));

  $effect(() => {
    if (category && !categories.includes(category)) category = '';
  });

  $effect(() => {
    getApi().getSettings?.().then((result) => { limit = result.settings.max_concurrent; });
    return getApi().onSettings?.((settings) => { limit = settings.max_concurrent; });
  });

  const run = (name, ...args) => call(getApi().downloads[name](...args));

  function setLimit(event) {
    getApi().setSettings({ max_concurrent: Number(event.currentTarget.value) });
  }

  function duration(seconds) {
    const s = Math.round(seconds);
    if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`;
    return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s left` : `${s}s left`;
  }

  function detail(task) {
    const size = task.total ? `${formatDataSize(task.received)} of ${formatDataSize(task.total)}` : formatDataSize(task.received);
    if (task.status === 'completed') return `${formatDataSize(task.total)} · Finished ${new Date(task.finishedAt).toLocaleString()}`;
    if (task.status === 'failed') return task.error;
    if (task.status === 'retrying') return `${task.error} Trying again at ${new Date(task.retryAt).toLocaleTimeString()}.`;
    if (task.status === 'paused') return `Paused · ${size}`;
    if (task.status === 'queued') return `${downloads.waitingForSchedule ? 'Waiting for the schedule' : 'Queued'}${task.received ? ` · ${size}` : ''}`;
    return [size, task.speed ? `${formatDataSize(task.speed)}/s` : 'Connecting', task.eta ? duration(task.eta) : ''].filter(Boolean).join(' · ');
  }

  function remove(task) {
    if (task.status === 'completed' || task.received) removing = task;
    else run('remove', task.id);
  }

  function confirmRemove(trash) {
    run('remove', removing.id, trash);
    removing = null;
  }
</script>

<section class="page">
  <div class="page-head">
    <h2>Downloads</h2>
    <div class="page-actions">
      <label class="limit">
        At once
        <select class="field-input" value={limit} onchange={setLimit} aria-label="Downloads at once">
          {#each Array.from({ length: 10 }, (_, i) => i + 1) as n}<option value={n}>{n}</option>{/each}
        </select>
      </label>
      <button type="button" class="secondary-btn small" disabled={!canPause} onclick={() => run('pause-all')}>Pause all</button>
      <button type="button" class="secondary-btn small" disabled={!canResume} onclick={() => run('resume-all')}>Resume all</button>
      <button type="button" class="secondary-btn small" disabled={!canClear} onclick={() => run('clear-finished')}>Clear finished</button>
      <button type="button" class="secondary-btn small" onclick={openDownloads}>Folder</button>
      <button type="button" class="primary-btn small" onclick={openAddModal}>Add link</button>
    </div>
  </div>

  {#if tasks.length}
    <div class="chip-row">
      {#each Object.entries(states) as [key, [label, matches]]}
        <button type="button" class="chip" class:active={filter === key} onclick={() => filter = key}>
          {label} {tasks.filter(matches).length}
        </button>
      {/each}
      {#if categories.length > 1}
        <select class="field-input category" bind:value={category} aria-label="Category">
          <option value="">All categories</option>
          {#each categories as name}<option value={name}>{name}</option>{/each}
        </select>
      {/if}
    </div>
  {/if}

  <div class="page-scroll">
    {#each shown as task (task.id)}
      <article class="list-row">
        <div class="list-main">
          <div class="list-title" title={task.url}>{task.name}</div>
          <div class="list-detail" class:is-error={task.status === 'failed'} title={task.error || ''}>{detail(task)}</div>
          {#if task.status !== 'completed'}
            <div
              class="bar"
              class:is-active={task.status === 'downloading'}
              class:is-unknown={task.status === 'downloading' && !task.total}
              role="progressbar"
              aria-label={task.name}
              aria-valuenow={task.total ? Math.floor((task.received / task.total) * 100) : undefined}
            >
              <span style:width="{task.total ? (task.received / task.total) * 100 : 0}%"></span>
            </div>
          {/if}
        </div>

        {#if task.status === 'completed'}
          <button type="button" class="icon-btn" title="Open" aria-label="Open" onclick={() => run('open', task.id)}><ExternalLink size={15} /></button>
          <button type="button" class="icon-btn" title="Show in folder" aria-label="Show in folder" onclick={() => run('show', task.id)}><FolderOpen size={15} /></button>
        {:else}
          {#if filter === 'all' && !category && task.status !== 'failed'}
            <button type="button" class="icon-btn" title="Move up" aria-label="Move up" onclick={() => run('move', task.id, -1)}><ChevronUp size={15} /></button>
            <button type="button" class="icon-btn" title="Move down" aria-label="Move down" onclick={() => run('move', task.id, 1)}><ChevronDown size={15} /></button>
          {/if}
          {#if task.status === 'failed' || task.status === 'retrying'}
            <button type="button" class="icon-btn" title="Try again now" aria-label="Try again now" onclick={() => run('resume', task.id)}><RotateCw size={15} /></button>
          {:else if task.status === 'paused'}
            <button type="button" class="icon-btn" title="Resume" aria-label="Resume" onclick={() => run('resume', task.id)}><Play size={15} /></button>
          {:else}
            <button type="button" class="icon-btn" title="Pause" aria-label="Pause" onclick={() => run('pause', task.id)}><Pause size={15} /></button>
          {/if}
        {/if}
        <button type="button" class="icon-btn" title="Remove" aria-label="Remove" onclick={() => remove(task)}>
          {#if task.status === 'completed'}<X size={15} />{:else}<Trash2 size={15} />{/if}
        </button>
      </article>
    {:else}
      <div class="page-empty">
        {#if tasks.length}
          Nothing matches this filter.
        {:else}
          <strong>No downloads yet</strong>
          Add a link to any file and it downloads here. Torrents stay in Transfers.
        {/if}
      </div>
    {/each}
  </div>
</section>

<Modal open={!!removing} title="Remove download" onclose={() => removing = null}>
  {#if removing?.status === 'completed'}
    <p class="page-note">Remove “{removing.name}” from the list only, or also move the file to the trash?</p>
  {:else if removing}
    <p class="page-note">“{removing.name}” is not finished. Removing it deletes the {formatDataSize(removing.received)} downloaded so far.</p>
  {/if}
  {#snippet footer()}
    <button type="button" class="secondary-btn small" onclick={() => removing = null}>Cancel</button>
    {#if removing?.status === 'completed'}
      <button type="button" class="secondary-btn small" onclick={() => confirmRemove(true)}>Move file to trash</button>
    {/if}
    <button type="button" class="primary-btn small" onclick={() => confirmRemove(false)}>{removing?.status === 'completed' ? 'Remove from list' : 'Remove'}</button>
  {/snippet}
</Modal>

<style>
  .limit {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 700;
  }

  .limit .field-input,
  .category {
    height: 30px;
  }

  .secondary-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .bar {
    position: relative;
    height: 4px;
    margin-top: 8px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--surface-3);
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--soft);
    transition: width 0.4s linear;
  }

  .bar.is-active span {
    background: var(--accent);
  }

  .bar.is-unknown span {
    width: 30% !important;
    animation: sweep 1.4s infinite ease-in-out;
  }

  @keyframes sweep {
    from { transform: translateX(-100%); }
    to { transform: translateX(340%); }
  }
</style>
