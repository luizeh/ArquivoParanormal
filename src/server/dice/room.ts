import type { Participant } from "@/lib/dice/roll";
import { roleIn } from "../campaigns";

/**
 * Salas da mesa de dados, em memória: uma por campanha, com as conexões abertas (uma por aba).
 * Fica em globalThis porque as rotas e as ações do servidor podem carregar cópias separadas
 * deste módulo; o processo é um só (o SQLite já exige isso).
 */

export type Connection = {
  id: string;
  userId: string;
  name: string;
  role: "master" | "player";
  send: (event: string, data: unknown) => void;
  close: () => void;
};

type Rooms = Map<string, Map<string, Connection>>;
const g = globalThis as unknown as { __diceRooms?: Rooms };
const rooms: Rooms = (g.__diceRooms ??= new Map());

export function participants(campaignId: string): Participant[] {
  const byUser = new Map<string, Participant>();
  for (const c of rooms.get(campaignId)?.values() ?? []) byUser.set(c.userId, { userId: c.userId, name: c.name, role: c.role });
  return [...byUser.values()].sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "master" ? -1 : 1));
}

function announcePresence(campaignId: string) {
  publish(campaignId, "presence", participants(campaignId));
}

export function joinRoom(campaignId: string, conn: Connection): () => void {
  let room = rooms.get(campaignId);
  if (!room) rooms.set(campaignId, (room = new Map()));
  room.set(conn.id, conn);
  announcePresence(campaignId);
  return () => {
    const r = rooms.get(campaignId);
    if (!r?.delete(conn.id)) return;
    if (r.size === 0) rooms.delete(campaignId);
    announcePresence(campaignId);
  };
}

/**
 * Envia um evento às conexões da sala. O filtro roda aqui, no servidor, por conexão:
 * quem não passa nele não recebe nem um byte do evento (é assim que a rolagem secreta
 * do mestre nunca chega ao navegador dos jogadores).
 * Quem saiu da campanha enquanto estava conectado é desconectado.
 */
export function publish(campaignId: string, event: string, data: unknown, only?: (c: Connection) => boolean) {
  for (const c of [...(rooms.get(campaignId)?.values() ?? [])]) {
    if (!roleIn(c.userId, campaignId)) {
      c.close();
      continue;
    }
    if (!only || only(c)) c.send(event, data);
  }
}
