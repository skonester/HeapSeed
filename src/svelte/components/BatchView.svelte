<script>
  import { classify } from '../../downloads/inputs.js';

  let { call, getApi, addInputs, formatDataSize } = $props();

  let mode = $state('list'); // 'list' | 'pattern'
  let text = $state('');
  let pattern = $state('');
  let start = $state(1);
  let padding = $state(1);
  let scanning = $state(false);
  let progress = $state.raw(null);
  let note = $state('');
  let items = $state([]); // { url, name, size, picked }

  const picked = $derived(items.filter((item) => item.picked));
  const example = $derived(pattern.replace('*', String(start || 0).padStart(padding || 1, '0')));

  $effect(() => {
    return getApi().onScanProgress?.((next) => { progress = next; });
  });

  function show(links) {
    items = links.map((link) => ({ size: 0, name: '', ...link, picked: true }));
  }

  async function findLinks() {
    const links = await call(getApi().batch.parse(text));
    if (!links) return;
    note = links.length ? '' : 'No http or https links were found.';
    show(links.map((url) => ({ url })));
  }

  async function importFile() {
    const result = await call(getApi().batch.import());
    if (!result) return;
    note = `${result.links.length} links found in ${result.name}.`;
    show(result.links.map((url) => ({ url })));
  }

  async function scan() {
    scanning = true;
    progress = null;
    note = '';
    items = [];
    const result = await call(getApi().batch.scan({ pattern, start, padding }));
    scanning = false;
    if (!result) return;
    note = `${result.items.length} files found, ${result.checked} numbers checked. ${result.reason}`;
    show(result.items);
  }

  function download() {
    addInputs(picked.map((item) => item.url));
    items = [];
    text = '';
    note = '';
  }

  function pickAll(event) {
    const { checked } = event.currentTarget;
    items.forEach((item) => { item.picked = checked; });
  }
</script>

<section class="page">
  <div class="page-head">
    <h2>Batch download</h2>
    <div class="chip-row">
      <button type="button" class="chip" class:active={mode === 'list'} onclick={() => mode = 'list'}>List of links</button>
      <button type="button" class="chip" class:active={mode === 'pattern'} onclick={() => mode = 'pattern'}>Numbered files</button>
    </div>
  </div>

  {#if mode === 'list'}
    <textarea class="field-input" rows="5" bind:value={text} placeholder="Paste any text with links in it" aria-label="Text with links"></textarea>
    <div class="page-actions">
      <button type="button" class="primary-btn small" disabled={!text.trim()} onclick={findLinks}>Find links</button>
      <button type="button" class="secondary-btn small" onclick={importFile}>Import from a file</button>
    </div>
  {:else}
    <p class="page-note">Put a * where the number goes, such as https://example.com/part*.zip. HeapSeed checks which files exist and lists them. Nothing downloads until you choose.</p>
    <input class="field-input" type="text" bind:value={pattern} placeholder="https://example.com/part*.zip" aria-label="Address pattern" />
    <div class="page-actions">
      <label class="number">First number <input class="field-input" type="number" min="0" bind:value={start} /></label>
      <label class="number">Digits <input class="field-input" type="number" min="1" max="10" bind:value={padding} /></label>
      {#if scanning}
        <button type="button" class="secondary-btn small" onclick={() => getApi().batch['cancel-scan']()}>Stop</button>
        <span class="page-note">{progress ? `${progress.checked} checked, ${progress.found} found` : 'Starting'}</span>
      {:else}
        <button type="button" class="primary-btn small" disabled={!pattern.includes('*')} onclick={scan}>Find files</button>
        {#if pattern.includes('*')}<span class="page-note example" title={example}>Starts with {example}</span>{/if}
      {/if}
    </div>
  {/if}

  {#if note}<p class="page-note" role="status">{note}</p>{/if}

  <div class="page-scroll">
    {#if items.length}
      <div class="page-head results-head">
        <label class="pick"><input type="checkbox" checked={picked.length === items.length} onchange={pickAll} /> {picked.length} of {items.length} selected</label>
        <button type="button" class="primary-btn small" disabled={!picked.length} onclick={download}>Download {picked.length}</button>
      </div>
      {#each items as item (item.url)}
        <label class="list-row">
          <input type="checkbox" bind:checked={item.picked} />
          <span class="list-main">
            <span class="list-title block">{item.name || item.url}</span>
            <span class="list-detail block">
              {[classify(item.url) === 'torrent' ? 'Torrent' : '', item.size ? formatDataSize(item.size) : '', item.name ? item.url : ''].filter(Boolean).join(' · ')}
            </span>
          </span>
        </label>
      {/each}
    {/if}
  </div>
</section>

<style>
  .number,
  .pick {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 700;
  }

  .number input {
    width: 84px;
  }

  .example {
    max-width: 340px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .results-head {
    position: sticky;
    top: 0;
    z-index: 1;
    flex-shrink: 0;
    padding: 6px 0;
    background: var(--bg);
  }

  .block {
    display: block;
  }

  .primary-btn:disabled {
    transform: none;
  }
</style>
