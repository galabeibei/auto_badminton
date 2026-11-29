import type { Player } from './types';

/**
 * Pairs `playerId` with `partnerId` as 固定搭檔 (or unpairs them when
 * `partnerId` is null). Pairing is always mutual and one-to-one, so anyone
 * either of them was paired with before is released.
 */
export const setFixedPartner = (players: Player[], playerId: string, partnerId: string | null): Player[] => {
  if (partnerId === playerId) return players;
  const player = players.find((p) => p.id === playerId);
  if (!player) return players;
  if (partnerId !== null && !players.some((p) => p.id === partnerId)) return players;

  const affected = new Set([playerId, player.partnerId, partnerId].filter((id): id is string => !!id));
  const formerPartnerOfNew = partnerId ? players.find((p) => p.id === partnerId)?.partnerId : undefined;
  if (formerPartnerOfNew) affected.add(formerPartnerOfNew);

  return players.map((p) => {
    if (p.id === playerId) return { ...p, partnerId: partnerId ?? undefined };
    if (partnerId && p.id === partnerId) return { ...p, partnerId: playerId };
    if (affected.has(p.id) && p.partnerId && (p.partnerId === playerId || p.partnerId === partnerId)) {
      return { ...p, partnerId: undefined };
    }
    return p;
  });
};

/** Drops a removed player from whoever was paired with them. */
export const releasePartnerOf = (players: Player[], removedId: string): Player[] =>
  players.map((p) => (p.partnerId === removedId ? { ...p, partnerId: undefined } : p));
