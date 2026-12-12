<script lang="ts">
  // Shown when no game is running where this page came from. It says so plainly and offers the recorded fight.
</script>

<main>
  <h1>No game is running here.</h1>
  <p>This screen draws a game that the table's own program keeps. That program did not answer.</p>
  <p><a href="?fixture">Open the recorded fight instead</a></p>
</main>

<style>
  main { position: fixed; inset: 0; display: grid; place-content: center; text-align: center; color: #1b1114; font-family: Georgia, serif; background: #e9dfc6; }
  h1 { margin: 0 0 8px; font-size: 44px; font-style: italic; } p { margin: 6px 0; font-size: 20px; } a { color: #7a1420; }
</style>
