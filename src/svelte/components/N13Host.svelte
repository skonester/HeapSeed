<script>
  // The menu, dialogs and drop target shared by every page that uses N13's interface code
  import { onMount } from 'svelte';
  import { App } from '../n13/app.js';
  import { Shortcuts } from '../n13/shortcuts.js';
  import { Utils } from '../n13/utils.js';

  onMount(() => {
    Shortcuts.bind(App);
    Shortcuts.bindContextMenuDismissal();
    Shortcuts.bindLinkDnd(App);
  });
</script>

<div class="n13">
  <div id="dropOverlay" aria-hidden="true">
    <div class="drop-box">
      {@html Utils.icon('download', 44)}
      <h2>Drop to download</h2>
      <p>Links, lists of links and .torrent files</p>
    </div>
  </div>
  <div id="contextMenu" role="menu" aria-hidden="true"></div>
  <div id="modalOverlay" aria-hidden="true">
    <div class="modal" id="modal" role="dialog" aria-modal="true"></div>
  </div>
</div>
