<script>
  let {
    data = [],
    color = '#00f5ff',
    gradientId = 'spark-grad-' + Math.random().toString(36).slice(2, 8),
    width = 80,
    height = 24,
    strokeWidth = 1.75
  } = $props();

  // Ultra-efficient single-pass SVG path computation (0 intermediate arrays)
  const pathData = $derived.by(() => {
    const len = data.length;
    if (!len) return { points: '', areaPoints: '' };

    let maxVal = 1;
    for (let i = 0; i < len; i++) {
      if (data[i] > maxVal) maxVal = data[i];
    }

    const step = len > 1 ? width / (len - 1) : width;
    const hRange = height - 4;
    let pts = '';

    for (let i = 0; i < len; i++) {
      const x = (i * step).toFixed(1);
      const normalized = data[i] / maxVal;
      const y = (height - (normalized * hRange + 2)).toFixed(1);
      pts += (i === 0 ? '' : ' ') + `${x},${y}`;
    }

    const lastX = ((len - 1) * step).toFixed(1);
    const area = `0,${height} ${pts} ${lastX},${height}`;

    return { points: pts, areaPoints: area };
  });
</script>

<div class="sparkline-wrap" style="width: {width}px; height: {height}px;">
  <svg {width} {height} class="sparkline-svg" viewBox="0 0 {width} {height}">
    <defs>
      <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color={color} stop-opacity="0.35" />
        <stop offset="100%" stop-color={color} stop-opacity="0.0" />
      </linearGradient>
    </defs>
    {#if pathData.points}
      <polygon points={pathData.areaPoints} fill="url(#{gradientId})" />
      <polyline
        points={pathData.points}
        fill="none"
        stroke={color}
        stroke-width={strokeWidth}
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    {:else}
      <line x1="0" y1={height - 2} x2={width} y2={height - 2} stroke={color} stroke-opacity="0.2" stroke-width="1" />
    {/if}
  </svg>
</div>

<style>
  .sparkline-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    contain: strict;
    will-change: transform;
  }
  .sparkline-svg {
    display: block;
    overflow: visible;
  }
</style>
