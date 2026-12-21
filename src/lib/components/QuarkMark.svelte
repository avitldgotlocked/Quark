<script lang="ts">
  let { size = 18 }: { size?: number } = $props();
</script>

<svg class="quark-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <circle class="ring" cx="12" cy="12" r="10.25" />
  <circle class="charge one" cx="12" cy="7.6" r="2.7" />
  <circle class="charge two" cx="7.9" cy="14.6" r="2.7" />
  <circle class="charge three" cx="16.1" cy="14.6" r="2.7" />
</svg>

<style>
  .quark-mark {
    display: block;
    flex: none;
  }

  .ring {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    opacity: 0.35;
  }

  .one {
    fill: var(--charge-red);
  }

  .two {
    fill: var(--charge-green);
  }

  .three {
    fill: var(--charge-blue);
  }
</style>
