<script lang="ts">
  import { COMPENDIUM_PACKAGE_VERSION } from '@chadwick/compendium';
  import { makeDefaultCharacter } from '@chadwick/core';
  import { GRAPHICS_PACKAGE_VERSION, type ThemeId } from '@chadwick/graphics';
  import { INDEXEDDB_DATABASE_NAME } from '@chadwick/storage/indexeddb';

  const THEMES: readonly ThemeId[] = ['dark', 'paper', 'grimoire', 'vellum'];

  let themeIndex = $state(0);
  const theme = $derived<ThemeId>(THEMES[themeIndex] ?? 'dark');
  const hero = $derived(makeDefaultCharacter());

  function cycleTheme(): void {
    themeIndex = (themeIndex + 1) % THEMES.length;
  }
</script>

<main class="shell" data-theme={theme}>
  <h1>{hero.identity.name}</h1>
  <p>
    Compendium v{COMPENDIUM_PACKAGE_VERSION} · Graphics v{GRAPHICS_PACKAGE_VERSION} · Local DB
    <code>{INDEXEDDB_DATABASE_NAME}</code>
  </p>
  <button class="theme-btn" type="button" onclick={cycleTheme}>
    Theme: {theme}
  </button>
</main>

<style>
  .shell {
    min-height: 100dvh;
    display: grid;
    place-content: center;
    justify-items: start;
    gap: 0.75rem;
    padding: 2rem;
    font-family: system-ui, sans-serif;
    background: #0f0f13;
    color: #f4efe6;
  }

  h1 {
    margin: 0;
    font-size: 1.75rem;
  }

  p {
    margin: 0;
    opacity: 0.85;
  }

  .theme-btn {
    padding: 0.5rem 0.9rem;
    border: 1px solid #d4af37;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
</style>
