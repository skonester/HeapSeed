<script>
  // Markup adapted from N13 Download Manager (MIT, see THIRD-PARTY-NOTICES.md). src/svelte/n13/history.js fills in the table.
  import { onMount } from 'svelte';
  import { App } from '../n13/app.js';
  import { HistoryPage } from '../n13/history.js';
  import { Utils } from '../n13/utils.js';

  const filters = { all: 'All', Complete: 'Completed', Failed: 'Failed', Cancelled: 'Cancelled' };

  onMount(() => HistoryPage.bind(App));
</script>

<div class="n13">
  <section class="page" id="page-history">
    <div class="page-head">
      <h2>History</h2>
      <div class="page-actions">
        <input class="input search-input" id="historySearch" type="search" placeholder="Search" aria-label="Search history" />
        <button type="button" class="btn btn-ghost btn-sm" id="btnClearHistory">{@html Utils.icon('trash', 15)}<span>Clear history</span></button>
      </div>
    </div>
    <div class="page-scroll">
      <div class="analytics" id="historyStats" hidden></div>
      <div class="chips" id="historyFilterChips" role="group" aria-label="Filter history">
        {#each Object.entries(filters) as [value, label]}
          <button type="button" class="chip" class:active={value === 'all'} aria-pressed={value === 'all'} data-hfilter={value}>{label}</button>
        {/each}
      </div>
      <div class="table-card">
        <table class="table" id="historyTable" hidden>
          <thead>
            <tr>
              <th class="h-date">Date</th><th class="h-name">File</th><th class="h-size">Size</th><th class="h-cat">Category</th>
              <th class="h-status">Status</th><th class="h-dir">Location</th><th class="h-actions" aria-label="Actions"></th>
            </tr>
          </thead>
          <tbody id="historyBody"></tbody>
        </table>
        <div id="historyEmpty" hidden></div>
      </div>
    </div>
  </section>
</div>
