import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type TunnelState = 'idle' | 'starting' | 'active' | 'stopped' | 'unavailable' | 'error';

export interface TunnelStatus {
  state: TunnelState;
  url: string | null;
  available: boolean;
  lanUrls: string[];
  installHint?: string;
  error?: string;
}

const TRYCLOUDFLARE_RE = /(https:\/\/[a-z0-9-]+\.trycloudflare\.com)/i;

export function getLanUrls(port: number): string[] {
  const urls = new Set<string>();
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        urls.add(`http://${info.address}:${port}`);
      }
    }
  }
  urls.add(`http://127.0.0.1:${port}`);
  return [...urls];
}

export function resolveCloudflaredBinary(overrideBin?: string): string | null {
  const configured = (overrideBin ?? process.env.CLOUDFLARED_BIN ?? '').trim();
  if (configured) {
    if (configured.includes('/') || configured.includes('\\')) {
      return existsSync(configured) ? configured : null;
    }
    return findBinaryOnPath(configured);
  }
  return findBinaryOnPath('cloudflared');
}

function findBinaryOnPath(name: string): string | null {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean)
      : [''];
  for (const dir of dirs) {
    if (existsSync(path.join(dir, name))) {
      return path.join(dir, name);
    }
    if (process.platform === 'win32') {
      for (const ext of exts) {
        const candidate = path.join(dir, `${name}${ext.toLowerCase()}`);
        if (existsSync(candidate)) return candidate;
        const candidateUpper = path.join(dir, `${name}${ext.toUpperCase()}`);
        if (existsSync(candidateUpper)) return candidateUpper;
      }
    }
  }
  return null;
}

export interface TunnelControllerOptions {
  cloudflaredBin?: string;
  getPort: () => number;
}

export class CloudflaredTunnelController {
  private readonly binOverride?: string;
  private getPort: () => number;
  private child: ChildProcess | null = null;
  private state: TunnelState = 'idle';
  private activeUrl: string | null = null;
  private lastError: string | undefined;
  private startPromise: Promise<TunnelStatus> | null = null;
  private stopPromise: Promise<void> | null = null;

  constructor(opts: TunnelControllerOptions) {
    this.binOverride = opts.cloudflaredBin;
    this.getPort = opts.getPort;
  }

  isAvailable(): boolean {
    return resolveCloudflaredBinary(this.binOverride) !== null;
  }

  getStatus(): TunnelStatus {
    const port = this.getPort();
    const lanUrls = getLanUrls(port);
    const available = this.isAvailable();
    if (!available && (this.state === 'idle' || this.state === 'unavailable')) {
      return {
        state: 'unavailable',
        url: null,
        available: false,
        lanUrls,
        installHint:
          'Install cloudflared (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) or set CLOUDFLARED_BIN, or configure Tailscale Serve/Funnel via PUBLIC_BASE_URL.',
      };
    }
    return {
      state: this.state,
      url: this.activeUrl,
      available,
      lanUrls,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  async start(localUrl?: string): Promise<TunnelStatus> {
    if (this.state === 'active' && this.activeUrl && this.child && this.child.exitCode === null) {
      return this.getStatus();
    }
    if (this.startPromise) {
      return this.startPromise;
    }

    const bin = resolveCloudflaredBinary(this.binOverride);
    const port = this.getPort();
    const lanUrls = getLanUrls(port);

    if (!bin) {
      this.state = 'unavailable';
      this.activeUrl = null;
      return {
        state: 'unavailable',
        url: null,
        available: false,
        lanUrls,
        installHint:
          'Install cloudflared (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) or set CLOUDFLARED_BIN, or configure Tailscale Serve/Funnel via PUBLIC_BASE_URL.',
      };
    }

    const targetUrl = localUrl || `http://127.0.0.1:${port}`;
    this.startPromise = this.spawnTunnel(bin, targetUrl, lanUrls).finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  private async spawnTunnel(bin: string, targetUrl: string, lanUrls: string[]): Promise<TunnelStatus> {
    await this.stop();

    this.state = 'starting';
    this.activeUrl = null;
    this.lastError = undefined;

    const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
    const child = spawn(bin, ['tunnel', '--url', targetUrl], {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: useShell,
      windowsHide: true,
    });
    this.child = child;

    return new Promise<TunnelStatus>((resolve) => {
      let settled = false;
      const outputChunks: string[] = [];

      const finish = (status: TunnelStatus) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(status);
      };

      const checkChunk = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        outputChunks.push(text);
        const match = TRYCLOUDFLARE_RE.exec(outputChunks.join(''));
        if (match && match[1]) {
          this.activeUrl = match[1];
          this.state = 'active';
          finish({
            state: 'active',
            url: this.activeUrl,
            available: true,
            lanUrls,
          });
        }
      };

      child.stdout?.on('data', checkChunk);
      child.stderr?.on('data', checkChunk);

      child.on('error', (err) => {
        this.lastError = err.message;
        this.state = 'error';
        this.activeUrl = null;
        if (this.child === child) this.child = null;
        finish({
          state: 'error',
          url: null,
          available: this.isAvailable(),
          lanUrls,
          error: err.message,
        });
      });

      child.on('exit', (code, signal) => {
        if (this.child === child) this.child = null;
        if (this.state !== 'stopped') {
          this.state = code === 0 ? 'stopped' : 'error';
          if (code !== 0) {
            this.lastError = `cloudflared exited with code=${code}, signal=${signal}`;
          }
          this.activeUrl = null;
        }
        finish({
          state: this.state,
          url: null,
          available: this.isAvailable(),
          lanUrls,
          ...(this.lastError ? { error: this.lastError } : {}),
        });
      });

      const timer = setTimeout(() => {
        if (!settled) {
          this.lastError = 'Timed out waiting for trycloudflare.com tunnel URL.';
          this.state = 'error';
          finish({
            state: 'error',
            url: null,
            available: true,
            lanUrls,
            error: this.lastError,
          });
        }
      }, 12_000);
    });
  }

  async stop(): Promise<TunnelStatus> {
    if (this.stopPromise) {
      await this.stopPromise;
      return this.getStatus();
    }

    const child = this.child;
    this.state = 'stopped';
    this.activeUrl = null;

    if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) {
      this.child = null;
      return this.getStatus();
    }

    this.stopPromise = new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (this.child === child) this.child = null;
        resolve();
      };

      child.once('exit', finish);

      // Close stdin so Windows .cmd/Node mocks see EOF and exit cleanly
      try {
        child.stdin?.end();
      } catch {
        // ignore
      }

      if (process.platform === 'win32') {
        const pid = child.pid!;
        setTimeout(() => {
          if (done) return;
          execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {
            setTimeout(finish, 150);
          });
        }, 250);
      } else {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        setTimeout(() => {
          if (done) return;
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          setTimeout(finish, 150);
        }, 1500);
      }

      setTimeout(finish, 3000);
    }).finally(() => {
      this.stopPromise = null;
    });

    await this.stopPromise;
    return this.getStatus();
  }
}
