import React from 'react';
import { ChevronDown, ChevronUp, Clock, ListOrdered, Lock, PlayCircle, RefreshCw, Trash2 } from 'lucide-react';
import type { Match, PlannedGroup, QueueSlot } from '../../domain';
import { MatchCard } from '../../components/match/MatchCard';
import { useCopy } from '../../hooks/useCopy';

export interface GroupInteractionProps {
  selection: QueueSlot | null;
  onPlayerClick: (match: Match, teamId: 'team1' | 'team2', index: number) => void;
  onPlayerLongPress: (match: Match, teamId: 'team1' | 'team2', index: number) => void;
  /** Pins a suggestion as a locked group. */
  onLock: (match: Match) => void;
  onDelete: (matchId: string) => void;
}

const iconButton = 'text-slate-400 p-1 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed';

interface NextUpPanelProps extends GroupInteractionProps {
  groups: PlannedGroup[];
  onGoToCourt: (match: Match) => void;
  /** 換一組 on a suggestion. */
  onVeto: (match: Match) => void;
}

/** "下一組上場": one group per free court, locked groups first, ready to go now. */
export const NextUpPanel: React.FC<NextUpPanelProps> = ({
  groups,
  selection,
  onPlayerClick,
  onPlayerLongPress,
  onGoToCourt,
  onLock,
  onVeto,
  onDelete,
}) => {
  const copy = useCopy();

  return (
    <section className="space-y-3">
      <h3 className="font-bold text-slate-700 flex items-center gap-2">
        <PlayCircle size={18} className="text-emerald-600" /> {copy.lobby.upNext}
      </h3>
      {groups.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center text-slate-400">
          {copy.lobby.notEnoughPlayers}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map(({ match, source }, index) => (
            <MatchCard
              key={match.id}
              match={match}
              accent={source === 'locked' ? 'purple' : 'blue'}
              plainLabel={source === 'locked'}
              headerLabel={source === 'locked' ? 'Manual Match' : match.modeLabel}
              isRecommended={index === 0}
              headerAction={
                source === 'locked' ? (
                  <button onClick={() => onDelete(match.id)} className={`${iconButton} hover:text-red-500`} aria-label="刪除此分組">
                    <Trash2 size={16} />
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onLock(match)}
                      className="text-slate-400 hover:text-purple-600 flex items-center gap-1 hover:bg-purple-50 px-2 py-1 rounded transition-colors"
                      title="鎖定這一組，之後不會再被系統換掉"
                    >
                      <Lock size={14} /> {copy.lobby.lock}
                    </button>
                    <button
                      onClick={() => onVeto(match)}
                      className="text-slate-400 hover:text-orange-600 flex items-center gap-1 hover:bg-orange-50 px-2 py-1 rounded transition-colors"
                      title="改看系統的下一個建議"
                    >
                      <RefreshCw size={14} /> {copy.lobby.reshuffle}
                    </button>
                  </div>
                )
              }
              selection={selection}
              onPlayerClick={(teamId, i) => onPlayerClick(match, teamId, i)}
              onPlayerLongPress={(teamId, i) => onPlayerLongPress(match, teamId, i)}
              onGoToCourt={() => onGoToCourt(match)}
            />
          ))}
        </div>
      )}
    </section>
  );
};

const POSITION_LABELS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
const positionLabel = (index: number) => POSITION_LABELS[index] ?? `#${index + 1}`;

interface UpcomingPanelProps extends GroupInteractionProps {
  groups: PlannedGroup[];
  now: number;
  /** Reorders a locked group. */
  onMove: (matchId: string, direction: 'up' | 'down') => void;
  /** Ids of locked groups, in queue order, so up/down can be disabled at the ends. */
  lockedOrder: string[];
}

/**
 * "預排上場順序": what follows once courts free up - the admin's remaining
 * locked groups in their order, then the engine's preview - each with a
 * rough start time.
 */
export const UpcomingPanel: React.FC<UpcomingPanelProps> = ({
  groups,
  now,
  selection,
  onPlayerClick,
  onPlayerLongPress,
  onLock,
  onDelete,
  onMove,
  lockedOrder,
}) => {
  const copy = useCopy();
  if (groups.length === 0) return null;

  return (
    <section className="space-y-3">
      <h3 className="font-bold text-slate-700 flex flex-wrap items-center gap-2">
        <ListOrdered size={18} className="text-blue-600" /> {copy.planned.title}
        <span className="text-xs text-slate-400 font-normal">{copy.planned.hint}</span>
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {groups.map(({ match, source, eta, waitingOn }, index) => {
          const minutes = Math.max(0, Math.round((eta - now) / 60_000));
          const lockedIndex = lockedOrder.indexOf(match.id);
          return (
            <MatchCard
              key={match.id}
              match={match}
              accent={source === 'locked' ? 'purple' : 'blue'}
              plainLabel={source === 'locked'}
              headerLabel={`${positionLabel(index)} ${source === 'locked' ? 'Manual Match' : match.modeLabel}`}
              headerAction={
                source === 'locked' ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onMove(match.id, 'up')}
                      disabled={lockedIndex <= 0}
                      className={`${iconButton} hover:text-slate-700`}
                      aria-label="上移"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => onMove(match.id, 'down')}
                      disabled={lockedIndex === -1 || lockedIndex >= lockedOrder.length - 1}
                      className={`${iconButton} hover:text-slate-700`}
                      aria-label="下移"
                    >
                      <ChevronDown size={16} />
                    </button>
                    <button onClick={() => onDelete(match.id)} className={`${iconButton} hover:text-red-500`} aria-label="刪除此分組">
                      <Trash2 size={16} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onLock(match)}
                    className="text-slate-400 hover:text-purple-600 flex items-center gap-1 hover:bg-purple-50 px-2 py-1 rounded transition-colors"
                    title="鎖定這一組，之後不會再被系統換掉"
                  >
                    <Lock size={14} /> {copy.lobby.lock}
                  </button>
                )
              }
              footer={
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {copy.waiting.eta(minutes)}
                  {waitingOn.length > 0 && `（等 ${waitingOn.map((p) => p.name).join('、')} 下場）`}
                </span>
              }
              selection={selection}
              onPlayerClick={(teamId, i) => onPlayerClick(match, teamId, i)}
              onPlayerLongPress={(teamId, i) => onPlayerLongPress(match, teamId, i)}
            />
          );
        })}
      </div>
    </section>
  );
};
