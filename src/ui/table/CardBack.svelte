<!-- The house card back: brick-red lattice, mustard double frame, a cream oval with the tavern's script mark. -->
<svg class="back" viewBox="0 0 100 140" aria-hidden="true">
  <rect x="0.5" y="0.5" width="99" height="139" rx="8" fill="var(--card-stock)" />
  <rect x="5" y="5" width="90" height="130" rx="5" fill="url(#lattice)" />
  <rect x="5" y="5" width="90" height="130" rx="5" class="rule" />
  <rect x="9" y="9" width="82" height="122" rx="3" class="rule thin" />
  <ellipse cx="50" cy="70" rx="25" ry="17" fill="var(--card-stock)" class="rule" />
  <text x="50" y="78" text-anchor="middle" class="mark">Em</text>
</svg>

<style>
  .back {
    display: block;
    width: 100%;
    height: 100%;
  }
  .rule {
    fill: none;
    stroke: var(--mustard);
    stroke-width: 2.2;
  }
  ellipse.rule {
    fill: var(--card-stock);
  }
  .thin {
    stroke-width: 0.8;
  }
  .mark {
    font: 26px var(--font-script);
    fill: var(--brick);
  }
</style>
