// The door to the real game: the local host, over HTTP and one socket. Nothing else in the player knows there is a network.
// A command is only acknowledged here. What it caused arrives once, in order, on the socket.
import type { CommandResult, GameView, HostMessage, PlaceSummary, PlayerCommand, SessionHost } from '@table/stage';

export class HostClient implements SessionHost {
  assetBase: string;
  private base: string; private subs = new Set<(m: HostMessage) => void>(); private ws: WebSocket | null = null; private retry = 500; private closed = false;
  /** @param base where the host is, ending in a slash. Left out, it is wherever this page came from. */
  constructor(base = '/') { this.base = base; this.assetBase = `${base}api/assets/`; }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const r = await fetch(this.base + path, init); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json() as Promise<T>;
  }
  /** is a host there at all? */
  async alive(ms = 1500): Promise<boolean> { try { const r = await fetch(`${this.base}api/health`, { signal: AbortSignal.timeout(ms) }); return r.ok; } catch { return false; } }
  state(): Promise<GameView> { return this.json<GameView>('api/state'); }
  places(): Promise<PlaceSummary[]> { return this.json<PlaceSummary[]>('api/places'); }
  async command(c: PlayerCommand): Promise<CommandResult> {
    try { return await this.json<CommandResult>('api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) }); }
    catch (e) { return { ok: false, error: `The table did not answer (${String((e as Error).message)}).` }; }
  }
  subscribe(on: (m: HostMessage) => void): () => void {
    this.subs.add(on); if (!this.ws) this.connect();
    return () => { this.subs.delete(on); if (!this.subs.size) { this.closed = true; this.ws?.close(); this.ws = null; } };
  }
  private emit(m: HostMessage): void { for (const s of this.subs) s(m); }
  private connect(): void {
    this.closed = false; const url = new URL(`${this.base}ws`, location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url); this.ws = ws;
    // every time the line comes up, start from the whole truth: whatever was missed while it was down does not matter then
    ws.onopen = () => { this.retry = 500; this.state().then((view) => this.emit({ type: 'snapshot', view })).catch(() => ws.close()); };
    ws.onmessage = (e) => { try { this.emit(JSON.parse(String(e.data)) as HostMessage); } catch { /* not ours */ } };
    ws.onclose = () => { if (this.closed || this.ws !== ws) return; this.ws = null; setTimeout(() => { if (!this.closed && this.subs.size) this.connect(); }, this.retry); this.retry = Math.min(5000, this.retry*1.7); };
  }
}
