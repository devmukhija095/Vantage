import { Client } from 'pg';
import type { WebSocket } from 'ws';
import type { PulseRealtimeEvent } from '@vantage/shared';
import { env } from '../config/env.js';
import { getPgPool, shouldUseRelaxedSsl } from '../db/postgres.js';

const PG_CHANNEL = 'graviton_pulse_events';

/**
 * Broadcasts live incidents, HTTP 200 drift alerts, deploy events, and repo scan updates
 * to connected Graviton Pulse browsers (bridged via Postgres LISTEN/NOTIFY across processes).
 */
export class PulseWsHub {
  private readonly clients = new Map<string, Set<WebSocket>>();
  private listenerClient: Client | null = null;

  public register(userId: string, socket: WebSocket): void {
    let set = this.clients.get(userId);
    if (!set) {
      set = new Set<WebSocket>();
      this.clients.set(userId, set);
    }
    set.add(socket);

    socket.on('close', () => {
      set?.delete(socket);
      if (set && set.size === 0) {
        this.clients.delete(userId);
      }
    });
  }

  public emitLocal(userId: string, event: PulseRealtimeEvent): void {
    const set = this.clients.get(userId);
    if (!set || set.size === 0) return;

    const payload = JSON.stringify(event);
    for (const socket of set) {
      if (socket.readyState === socket.OPEN) {
        socket.send(payload);
      }
    }
  }

  public emitToUser(userId: string, event: PulseRealtimeEvent): void {
    this.emitLocal(userId, event);

    const pool = getPgPool();
    if (pool && !this.listenerClient) {
      const envelope = JSON.stringify({ userId, event });
      if (envelope.length < 7500) {
        void pool.query('SELECT pg_notify($1, $2)', [PG_CHANNEL, envelope]).catch(() => undefined);
      }
    }
  }

  public async startPgListener(): Promise<void> {
    if (!env.DATABASE_URL || this.listenerClient) return;

    const client = new Client({
      connectionString: env.DATABASE_URL,
      ssl: shouldUseRelaxedSsl(env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
    });
    await client.connect();
    await client.query(`LISTEN ${PG_CHANNEL}`);
    client.on('notification', (msg) => {
      if (!msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as {
          userId: string;
          event: PulseRealtimeEvent;
        };
        this.emitLocal(parsed.userId, parsed.event);
      } catch {
        // Ignore malformed payload
      }
    });
    this.listenerClient = client;
  }

  public async stopPgListener(): Promise<void> {
    if (this.listenerClient) {
      await this.listenerClient.end().catch(() => undefined);
      this.listenerClient = null;
    }
  }
}

export const wsHub = new PulseWsHub();
