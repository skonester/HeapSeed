<script>
  import { onMount } from 'svelte';
  import { groups, days, categories } from '../settingsSchema.js';

  let { getApi, showToast } = $props();

  let active = $state('general');
  let settings = $state.raw(null);
  let info = $state.raw({});
  let checking = $state(false);

  const group = $derived(groups.find((entry) => entry.id === active));
  const fields = $derived(group.fields.filter((field) => (!field.needs || info[field.needs]) && (!field.when || settings?.[field.when])));

  onMount(() => {
    getApi().getSettings().then(({ settings: current, ...rest }) => {
      settings = current;
      info = rest;
    });
    return getApi().onSettings((next) => { settings = next; });
  });

  async function save(patch) {
    try {
      const next = await getApi().setSettings(patch);
      settings = next;
      return next;
    } catch (err) {
      showToast(err?.message || 'Could not save this setting.', 'error');
    }
  }

  /** The app corrects values that are out of range, so show what was really saved. */
  async function saveInput(key, input, value = input.value) {
    const next = await save({ [key]: value });
    if (!next) return;
    if (key === 'proxy_url' && value.trim() && !next.proxy_url) showToast('Use an address such as socks5://127.0.0.1:1080.', 'error');
    input.value = next[key];
  }

  async function chooseFolder(field) {
    const folder = await getApi().pickFolder();
    if (!folder) return;
    save(field.category ? { category_dirs: { ...settings.category_dirs, [field.category]: folder } } : { [field.key]: folder });
  }

  function resetFolder(category) {
    const { [category]: _removed, ...rest } = settings.category_dirs;
    save({ category_dirs: rest });
  }

  function toggleDay(day) {
    const chosen = settings.schedule_days;
    save({ schedule_days: chosen.includes(day) ? chosen.filter((entry) => entry !== day) : [...chosen, day] });
  }

  async function runAction(action) {
    checking = true;
    try {
      if (action === 'updates') showToast(await getApi().checkForUpdates());
      if (action === 'handler') {
        await getApi().registerDefaultHandler();
        showToast('Registered. Windows may ask you to confirm.', 'success');
      }
    } catch (err) {
      showToast(err?.message || 'That did not work.', 'error');
    } finally {
      checking = false;
    }
  }
</script>

<section class="page">
  <div class="page-head"><h2>Settings</h2></div>
  <div class="layout">
    <nav aria-label="Settings groups">
      {#each groups as entry}
        <button type="button" class:active={active === entry.id} onclick={() => active = entry.id}>{entry.label}</button>
      {/each}
    </nav>

    <div class="page-scroll fields">
      {#if group.note}<p class="page-note">{group.note}</p>{/if}
      {#if settings}
        {#each fields as field (field.key || field.label)}
          <div class="field" class:is-stacked={['folder', 'days', 'categories'].includes(field.type)}>
            <div class="about">
              <label for={field.key}>{field.label}</label>
              {#if field.help}<p class="page-note">{field.help}</p>{/if}
            </div>

            {#if field.type === 'toggle'}
              <input id={field.key} class="switch" type="checkbox" role="switch" checked={settings[field.key]} onchange={(e) => save({ [field.key]: e.currentTarget.checked })} />
            {:else if field.type === 'select'}
              <select id={field.key} class="field-input" value={settings[field.key]} onchange={(e) => save({ [field.key]: e.currentTarget.value })}>
                {#each field.options as [value, label]}<option {value}>{label}</option>{/each}
              </select>
            {:else if field.type === 'number'}
              <div class="number">
                {#if field.presets}
                  {#each field.presets as [value, label]}
                    <button type="button" class="chip" class:active={settings[field.key] === value} onclick={() => save({ [field.key]: value })}>{label}</button>
                  {/each}
                {/if}
                <input id={field.key} class="field-input" type="number" min={field.min ?? 0} max={field.max} value={settings[field.key]} onchange={(e) => saveInput(field.key, e.currentTarget, Number(e.currentTarget.value))} />
                {#if field.unit}<span class="page-note">{field.unit}</span>{/if}
              </div>
            {:else if field.type === 'time'}
              <input id={field.key} class="field-input" type="time" value={settings[field.key]} onchange={(e) => saveInput(field.key, e.currentTarget)} />
            {:else if field.type === 'text'}
              <input id={field.key} class="field-input wide" type="text" placeholder={field.placeholder} value={settings[field.key]} onchange={(e) => saveInput(field.key, e.currentTarget)} />
            {:else if field.type === 'folder'}
              <div class="folder">
                <input id={field.key} class="field-input" type="text" readonly value={settings[field.key]} />
                <button type="button" class="secondary-btn small" onclick={() => chooseFolder(field)}>Change</button>
              </div>
            {:else if field.type === 'days'}
              <div class="chip-row">
                {#each days as name, day}
                  <button type="button" class="chip" class:active={settings.schedule_days.includes(day)} aria-pressed={settings.schedule_days.includes(day)} onclick={() => toggleDay(day)}>{name}</button>
                {/each}
              </div>
            {:else if field.type === 'categories'}
              {#each categories as category}
                <div class="folder">
                  <span class="category">{category}</span>
                  <input class="field-input" type="text" readonly value={settings.category_dirs[category] || `${category} folder inside the download folder`} aria-label="{category} folder" />
                  <button type="button" class="secondary-btn small" onclick={() => chooseFolder({ category })}>Change</button>
                  {#if settings.category_dirs[category]}<button type="button" class="secondary-btn small" onclick={() => resetFolder(category)}>Reset</button>{/if}
                </div>
              {/each}
            {:else if field.type === 'action'}
              <button type="button" class="secondary-btn small" disabled={checking} onclick={() => runAction(field.action)}>{field.button}</button>
            {:else if field.type === 'version'}
              <span class="page-note">{info.version}</span>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>
</section>

<style>
  .layout {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 18px;
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 130px;
    flex-shrink: 0;
  }

  nav button {
    padding: 8px 11px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12.5px;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }

  nav button:hover {
    color: var(--text);
    background: var(--surface-2);
  }

  nav button.active {
    color: var(--accent);
    background: var(--surface-2);
  }

  .fields {
    gap: 0;
  }

  .field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }

  .field:last-child {
    border-bottom: none;
  }

  .field.is-stacked {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .about {
    min-width: 0;
  }

  .about label {
    font-size: 13px;
    font-weight: 700;
  }

  .about .page-note {
    margin-top: 2px;
  }

  .number,
  .folder {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
  }

  .number {
    flex-wrap: nowrap;
    flex-shrink: 0;
  }

  .number .chip {
    padding: 5px 9px;
    white-space: nowrap;
  }

  .number .field-input {
    width: 82px;
  }

  .folder {
    flex-wrap: nowrap;
  }

  .folder .field-input {
    flex: 1;
    min-width: 0;
    text-overflow: ellipsis;
  }

  .category {
    width: 84px;
    font-size: 12px;
    font-weight: 700;
  }

  .wide {
    width: 230px;
  }

  .switch {
    appearance: none;
    position: relative;
    width: 38px;
    height: 21px;
    margin: 0;
    flex-shrink: 0;
    border-radius: 11px;
    background: var(--soft);
    cursor: pointer;
    transition: background 0.15s;
  }

  .switch::before {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }

  .switch:checked {
    background: var(--accent);
  }

  .switch:checked::before {
    transform: translateX(17px);
  }

  .switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
