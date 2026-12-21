<!-- App shell: the front door or the table (a View Transition slides between them), and the open sheet. -->
<script lang="ts">
  import {leaveTable, openTable, startNewGame, table} from './app/table.svelte.ts';
  import {closeSheet, openSheet, ui} from './app/ui.svelte.ts';
  import {viewTransition} from './lib/motion.ts';
  import Sheet from './ui/parts/Sheet.svelte';
  import Home from './ui/screens/Home.svelte';
  import Table from './ui/screens/Table.svelte';
  import HomeScreenGuideSheet from './ui/sheets/HomeScreenGuideSheet.svelte';
  import HowToSheet from './ui/sheets/HowToSheet.svelte';
  import MenuSheet from './ui/sheets/MenuSheet.svelte';
  import SvgDefs from './ui/table/SvgDefs.svelte';

  let sheet: Sheet | undefined = $state();

  const toTable = (go: () => void) => viewTransition('push', go);
  function goHome() {
    // an open sheet (the menu) leaves with the table in the same slide, not closing again over the home screen
    viewTransition('pop', () => {
      closeSheet();
      leaveTable();
    });
  }
</script>

<SvgDefs />

{#if table.screen === 'table' && table.game}
  <Table ongohome={goHome} />
{:else}
  <Home
    onresume={() => toTable(openTable)}
    onnew={() => toTable(() => startNewGame())}
    onhowto={() => openSheet('howTo')}
  />
{/if}

{#if ui.sheet === 'menu'}
  <Sheet title="Menu" onclose={closeSheet} bind:this={sheet}>
    <MenuSheet
      onnewgame={() => {
        startNewGame();
        sheet?.close();
      }}
      onhowto={() => (ui.sheet = 'howTo')}
      onaddtohomescreen={() => (ui.sheet = 'addToHomeScreen')}
      onhome={goHome}
    />
  </Sheet>
{:else if ui.sheet === 'howTo'}
  <Sheet title="How to play" onclose={closeSheet} bind:this={sheet}>
    <HowToSheet onaddtohomescreen={() => (ui.sheet = 'addToHomeScreen')} />
  </Sheet>
{:else if ui.sheet === 'addToHomeScreen'}
  <Sheet title="Add to Home Screen" onclose={closeSheet} bind:this={sheet}>
    <HomeScreenGuideSheet ondone={() => sheet?.close()} />
  </Sheet>
{/if}
