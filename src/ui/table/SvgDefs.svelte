<!-- Shared SVG art, defined once and used by every card, coaster and stamp: the four suit pips, the card back's
     lattice, the chalk and stamp grain. Hand-drawn paths on a 100×100 box. -->
<svg class="defs" width="0" height="0" aria-hidden="true">
  <defs>
    <symbol id="suit-H" viewBox="0 0 100 100">
      <path
        d="M50 91C46 84 30 70 18 57 7 45 3 36 3 27 3 14 13 5 26 5c10 0 18 6 24 16C56 11 64 5 74 5c13 0 23 9 23 22 0 9-4 18-15 30C70 70 54 84 50 91Z"
      />
    </symbol>
    <symbol id="suit-D" viewBox="0 0 100 100">
      <path d="M50 2C59 20 72 36 90 50 72 64 59 80 50 98 41 80 28 64 10 50 28 36 41 20 50 2Z" />
    </symbol>
    <symbol id="suit-S" viewBox="0 0 100 100">
      <path
        d="M50 4C56 16 70 28 82 39c10 9 15 17 15 27 0 12-9 21-21 21-9 0-16-4-21-11 1 9 5 16 13 21v1H32v-1c8-5 12-12 13-21-5 7-12 11-21 11C12 87 3 78 3 66c0-10 5-18 15-27C30 28 44 16 50 4Z"
      />
    </symbol>
    <symbol id="suit-C" viewBox="0 0 100 100">
      <circle cx="50" cy="27" r="21" />
      <circle cx="25" cy="58" r="21" />
      <circle cx="75" cy="58" r="21" />
      <path d="M44 40h12l1 20c1 14 6 24 15 33v2H28v-2c9-9 14-19 15-33Z" />
    </symbol>
    <pattern id="lattice" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="10" height="10" fill="#a92f25" />
      <path d="M0 5h10M5 0v10" stroke="#c7493a" stroke-width="1.4" />
      <circle cx="5" cy="5" r="1.5" fill="#e9c16a" />
    </pattern>
    <filter id="inkGrain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4" result="noise" />
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 1.15" result="mask" />
      <feComposite in="SourceGraphic" in2="mask" operator="in" />
    </filter>
  </defs>
</svg>

<style>
  .defs {
    position: absolute;
    pointer-events: none;
  }
</style>
