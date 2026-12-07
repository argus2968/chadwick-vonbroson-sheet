import { defineConfig } from 'vitest/config';

// Reviewer-only config: runs the proof scripts under scripts/checks/proof (not part of npm test).
export default defineConfig({
  test: {
    include: ['scripts/checks/proof/**/*.proof.test.ts'],
    environment: 'node',
  },
});
