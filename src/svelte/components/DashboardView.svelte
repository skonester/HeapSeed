<script>
  // Markup adapted from N13 Download Manager (MIT, see THIRD-PARTY-NOTICES.md). src/svelte/n13/ fills in the figures.
  import { App } from '../n13/app.js';
  import { Utils } from '../n13/utils.js';

  let { setview } = $props();
</script>

{#snippet stat(id, label, icon, tint, delay, sub = '', subId = undefined)}
  <article class="stat" style="--d:{delay}ms">
    <span class="stat-ico tint-{tint}">{@html Utils.icon(icon)}</span>
    <div class="stat-info">
      <span class="stat-value" {id}>0</span>
      <span class="stat-label">{label}</span>
      <span class="stat-sub" id={subId}>{sub}</span>
    </div>
    {#if id === 'stSpeed'}
      <div class="speed-flow stat-speed-flow" id="dashSpeedFlow" data-state="idle" aria-hidden="true">
        <canvas class="speed-flow-canvas"></canvas>
        <span class="speed-flow-fallback"></span>
      </div>
    {:else if id === 'stDisk'}
      <span class="ring" id="diskRing" style="--p:0" aria-hidden="true"></span>
    {/if}
  </article>
{/snippet}

<div class="n13">
  <section class="page" id="page-dashboard">
    <div class="page-head"><h2>Dashboard</h2></div>
    <div class="page-scroll">
      <div class="ov-grid" role="group" aria-label="Overview">
        <section class="ov-group ov-group--downloads" aria-label="Downloads">
          <header class="ov-group-head">
            <span class="ov-group-title">Downloads</span>
            <span class="ov-group-hint" id="stTodaySub">0 B downloaded</span>
          </header>
          <div class="ov-tiles ov-tiles--4">
            {@render stat('stToday', 'Downloads today', 'calendar', 'accent', 0)}
            {@render stat('stActive', 'Active downloads', 'download', 'blue', 40, '0 in queue', 'stActiveSub')}
            {@render stat('stDone', 'Completed', 'check', 'green', 80, 'this session')}
            {@render stat('stFailed', 'Failed', 'alert', 'red', 120, 'retry available')}
          </div>
        </section>

        <section class="ov-group ov-group--transfer" aria-label="Speed and network">
          <header class="ov-group-head"><span class="ov-group-title">Speed & network</span></header>
          <div class="ov-tiles ov-tiles--1">
            {@render stat('stSpeed', 'Download speed', 'gauge', 'cyan', 160, '0 connections live', 'stSpeedPeak')}
            {@render stat('stNetwork', 'Downloaded', 'activity', 'violet', 200, 'this session')}
          </div>
        </section>

        <section class="ov-group ov-group--storage" aria-label="Storage">
          <header class="ov-group-head"><span class="ov-group-title">Storage</span></header>
          <div class="ov-tiles ov-tiles--1">
            {@render stat('stDisk', 'Disk free', 'disk', 'amber', 240, '', 'stDiskSub')}
          </div>
        </section>
      </div>

      <div class="dash-cols">
        <section class="panel" id="dashActive" aria-label="Current downloads">
          <header class="panel-head">
            <h2>Current downloads</h2>
            <span class="panel-count" id="dashActiveCount"></span>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => App.showActive()}>View all</button>
          </header>
          <div class="panel-body"></div>
        </section>
        <section class="panel" id="dashRecent" aria-label="Recent activity">
          <header class="panel-head">
            <h2>Recent activity</h2>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => setview('history')}>History</button>
          </header>
          <div class="panel-body"></div>
        </section>
      </div>
    </div>
  </section>
</div>
