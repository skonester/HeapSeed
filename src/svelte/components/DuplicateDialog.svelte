<script>
  import Modal from './Modal.svelte';

  let { urls = [], onclose, onchoose } = $props();
</script>

<Modal open={urls.length > 0} title="Already in your downloads" {onclose}>
  <p class="page-note">{urls.length === 1 ? 'This link is' : `${urls.length} of these links are`} already in your list.</p>
  <ul>
    {#each urls.slice(0, 5) as url}<li title={url}>{url}</li>{/each}
    {#if urls.length > 5}<li>and {urls.length - 5} more</li>{/if}
  </ul>
  {#snippet footer()}
    <button type="button" class="secondary-btn small" onclick={onclose}>Skip</button>
    <button type="button" class="secondary-btn small" onclick={() => onchoose('replace')}>Replace</button>
    <button type="button" class="primary-btn small" onclick={() => onchoose('rename')}>Download a copy</button>
  {/snippet}
</Modal>

<style>
  ul {
    margin: 10px 0 0;
    padding-left: 18px;
    font-size: 12px;
  }

  li {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
