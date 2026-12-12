import type { WebSocket } from 'ws';
import type { MissionControlEvent } from '@vantage/shared';

/**
 * Broadcasts real-time agent activity, background job progress, and email status updates
 * to connected Mission Control browser clients for a specific user.
 */
export class MissionControlWsHub {
  private readonly clients = new Map<string, Set<WebSocket>>();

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

  public emitToUser(userId: string, event: MissionControlEvent): void {
    const set = this.clients.get(userId);
    if (!set || set.size === 0) return;

    const payload = JSON.stringify(event);
    for (const socket of set) {
      if (socket.readyState === socket.OPEN) {
        socket.send(payload);
      }
    }
  }
}

export const wsHub = new MissionControlWsHub();
