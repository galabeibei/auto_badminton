import React from 'react';
import { Coffee, Link2 } from 'lucide-react';
import type { CourtsideStatus, Player } from '../../domain';
import { formatDurationMinutes } from '../../lib/formatTime';
import { useCopy } from '../../hooks/useCopy';

interface WaitingListProps {
  statuses: CourtsideStatus[];
  players: Player[];
  now: number;
}

/**
 * Everyone courtside, soonest on first: games played, how long they've been
 * waiting, and what the lobby plan says about them (next up / about N
 * minutes, just played, waiting for their fixed partner).
 */
export const WaitingList: React.FC<WaitingListProps> = ({ statuses, players, now }) => {
  const copy = useCopy();
  const nameOf = (id?: string) => players.find((p) => p.id === id)?.name;

  return (
    <div className="space-y-3 pt-4 border-t border-slate-200">
      <h3 className="font-bold text-slate-600 flex items-center gap-2">
        <Coffee size={20} className="text-slate-400" /> {copy.waiting.title} ({statuses.length})
      </h3>
      {statuses.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-400 text-sm">{copy.waiting.empty}</div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
          {statuses.map(({ player, justPlayed, waitingForPartner, eta }) => {
            const partnerName = nameOf(player.partnerId);
            const minutesAway = eta === null ? null : Math.max(0, Math.round((eta - now) / 60_000));
            return (
              <li key={player.id} className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col gap-1 min-w-0">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="font-bold text-sm text-slate-800 truncate">{player.name}</span>
                  {minutesAway !== null && (
                    <span
                      className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        minutesAway === 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-50 text-blue-600'
                      }`}
                    >
                      {copy.waiting.eta(minutesAway)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{copy.waiting.games(player.matchesPlayed)}</span>
                  <span>
                    {player.lastMatchEndTime > 0
                      ? `${formatDurationMinutes((now - player.lastMatchEndTime) / 60000)}前`
                      : copy.waiting.neverPlayed}
                  </span>
                </div>
                {(justPlayed || waitingForPartner || partnerName) && (
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {justPlayed && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">{copy.waiting.justPlayed}</span>}
                    {waitingForPartner && <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700">{copy.waiting.partnerBusy}</span>}
                    {partnerName && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 inline-flex items-center gap-0.5 truncate max-w-full">
                        <Link2 size={10} /> {partnerName}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
