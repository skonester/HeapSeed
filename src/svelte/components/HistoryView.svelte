<script>
  import { onMount } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import ExternalLink from '@lucide/svelte/icons/external-link';

  let { call, getApi, addDownloads, formatDataSize } = $props();

  let entries = $state.raw([]);
  let filter = $state('all');
  let search = $state('');
  let confirming = $state(false);

  const filters = { all: 'All', completed: 'Finished', failed: 'Failed' };
  const shown = $derived(entries.filter((entry) => (filter === 'all' || entry.status === filter)
    && `${entry.name} ${entry.url}`.toLowerCase().includes(search.trim().toLowerCase())));

  onMount(() => {
    call(getApi().history.list()).then((list) => { entries = list || []; });
    return getApi().onHistory((list) => { entries = list; });
  });

  async function clearAll() {
    if (confirming) await call(getApi().history.clear());
    confirming = !confirming;
  }
</script>

<section class="page">
  <div class="page-head">
    <h2>History</h2>
    <div class="page-actions">
      <input class="field-input" type="search" placeholder="Search" aria-label="Search history" bind:value={search} />
      <button type="button" class="secondary-btn small" disabled={!entries.length} onclick={clearAll} onblur={() => confirming = false}>
        {confirming ? 'Click again to clear' : 'Clear history'}
      </button>
    </div>
  </div>
  <p class="page-note">Finished and failed direct downloads. Clearing the history never deletes files.</p>

  <div class="chip-row">
    {#each Object.entries(filters) as [key, label]}
      <button type="button" class="chip" class:active={filter === key} onclick={() => filter = key}>{label}</button>
    {/each}
  </div>

  <div class="page-scroll">
    {#each shown as entry (entry.id)}
      <article class="list-row">
        <div class="list-main">
          <div class="list-title" title={entry.url}>{entry.name}</div>
          <div class="list-detail" class:is-error={entry.status === 'failed'}>
            {entry.status === 'failed' ? entry.error : `${formatDataSize(entry.size)} · ${entry.category}`} · {new Date(entry.finishedAt).toLocaleString()}
          </div>
        </div>
        {#if entry.status === 'completed'}
          <button type="button" class="icon-btn" title="Open" aria-label="Open" onclick={() => call(getApi().downloads.open(entry.id))}><ExternalLink size={15} /></button>
          <button type="button" class="icon-btn" title="Show in folder" aria-label="Show in folder" onclick={() => call(getApi().downloads.show(entry.id))}><FolderOpen size={15} /></button>
        {/if}
        <button type="button" class="icon-btn" title="Download again" aria-label="Download again" onclick={() => addDownloads([entry.url])}><RotateCw size={15} /></button>
        <button type="button" class="icon-btn" title="Remove from history" aria-label="Remove from history" onclick={() => call(getApi().history.remove(entry.id))}><X size={15} /></button>
      </article>
    {:else}
      <div class="page-empty">{entries.length ? 'Nothing matches.' : 'Downloads you finish will be listed here.'}</div>
    {/each}
  </div>
</section>
