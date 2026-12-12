/**
 * Thin Electron 45 Desktop Main Process (`apps/desktop/src/main.ts` — ~95 lines).
 *
 * Strictly zero Electron APIs leak into `packages/` or `apps/player/`.
 * Electron simply:
 * 1. Boots `@table/host` + `@table/ai-dm` (`/mcp`) inside Main Process using `userData` SQLite
 * 2. Enables WebGL2 + WebAudio autoplay without gesture nagging
 * 3. Opens a crisp 16:9 frameless Chromium 156 window pointed at `http://127.0.0.1:<port>`
 * 4. Flushes SQLite cleanly on quit
 */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDesktopBackend, type RunningDesktopBackend } from './backend';

interface ElectronAppLike {
  commandLine: { appendSwitch(flag: string, value?: string): void };
  getPath(name: 'userData'): string;
  whenReady(): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  quit(): void;
}

interface ElectronBrowserWindowLike {
  loadURL(url: string): Promise<void>;
  on(event: string, listener: () => void): void;
  setMenuBarVisibility?(visible: boolean): void;
}

interface ElectronModuleLike {
  app: ElectronAppLike;
  BrowserWindow: new (options: Record<string, unknown>) => ElectronBrowserWindowLike;
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');

async function bootElectronDesktop(): Promise<void> {
  const electronModName = 'electron';
  const { app, BrowserWindow } = (await import(electronModName)) as unknown as ElectronModuleLike;

  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('enable-webgl2-compute-context');

  let backend: RunningDesktopBackend | null = null;
  let win: ElectronBrowserWindowLike | null = null;

  await app.whenReady();

  const devUrl = process.env.PLAYER_DEV_URL?.trim();
  const playerDist = resolve(repoRoot, 'apps/player/dist');
  const assetsDir = resolve(repoRoot, 'assets');

  backend = await startDesktopBackend({
    dataDir: app.getPath('userData'),
    port: Number(process.env.PORT ?? 4173),
    assetsDir,
    staticDir: !devUrl && existsSync(playerDist) ? playerDist : undefined,
  });

  win = new BrowserWindow({
    title: 'Solo Tabletop — Living Painting 5e',
    width: 1600,
    height: 900,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#120e0b',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility?.(false);
  await win.loadURL(devUrl || backend.server.url);

  win.on('closed', () => {
    win = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (backend) {
      const closing = backend;
      backend = null;
      void closing.close();
    }
  });
}

void bootElectronDesktop();
