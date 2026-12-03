import React from 'react';
import { ChevronDown, ChevronUp, Clock, ListOrdered, Lock, PlayCircle, RefreshCw, Trash2, Unlock } from 'lucide-react';
import { isHandMadeGroup } from '../../domain';
import type { Match, PlannedGroup, QueueSlot } from '../../domain';
import { MatchCard } from '../../components/match/MatchCard';
import { useCopy } from '../../hooks/useCopy';

export interface GroupInteractionProps {
  selection: QueueSlot | null;
  onPlayerClick: (match: Match, teamId: 'team1' | 'team2', index: number) => void;
  onPlayerLongPress: (match: Match, teamId: 'team1' | 'team2', index: number) => void;
  /** 鎖定: fixes a suggested group - its players, its teams and its place in the order. */
  onLock: (match: Match) => void;
  /**
   * Takes a fixed group out of the queue. A hand-made group is simply
   * deleted; a fixed suggestion hands its place back to the engine.
   */
  onRelease: (matchId: string) => void;
}

const iconButton = 'text-slate-400 p-1 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed';
const textButton = 'text-slate-400 flex items-center gap-1 px-2 py-1 rounded transition-colors whitespace-nowrap';

/** Header text of a fixed group: "Manual Match" for a hand-made one, a lock and its mode for a fixed suggestion. */
const FixedLabel: React.FC<{ match: Match; position?: string }> = ({ match, position }) => {
  const copy = useCopy();
  if (isHandMadeGroup(match)) return <>{position ? `${position} Manual Match` : 'Manual Match'}</>;
  return (
    <span className="inline-flex items-center gap-1">
      {position}
      <Lock size={12} aria-hidden="true" />
      {copy.lobby.locked}・{match.modeLabel}
    </span>
  );
};

const LockButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const copy = useCopy();
  return (
    <button
      onClick={onClick}
      className={`${textButton} hover:text-purple-600 hover:bg-purple-50`}
      title="固定這一組的人和順位，系統不會再更換"
    >
      <Lock size={14} /> {copy.lobby.lock}
    </button>
  );
};

const ReleaseButton: React.FC<{ match: Match; onRelease: (matchId: string) => void }> = ({ match, onRelease }) => {
  const copy = useCopy();
  if (isHandMadeGroup(match)) {
    return (
      <button onClick={() => onRelease(match.id)} className={`${iconButton} hover:text-red-500`} aria-label="刪除此分組">
        <Trash2 size={16} />
      </button>
    );
  }
  return (
    <button
      onClick={() => onRelease(match.id)}
      className={`${textButton} hover:text-purple-600 hover:bg-purple-50`}
      title="解除後，這個順位交還給系統重新安排"
    >
      <Unlock size={14} /> {copy.lobby.unlock}
    </button>
  );
};

interface NextUpPanelProps extends GroupInteractionProps {
  groups: PlannedGroup[];
  /** No group can start although a court is free, because fixed groups are holding players who are still on court. */
  heldUpByFixedGroups: boolean;
  onGoToCourt: (match: Match) => void;
  /** 換一組 on a suggestion. */
  onVeto: (match: Match) => void;
}

/** "下一組上場": the groups that can take a free court right now, in order. */
export const NextUpPanel: React.FC<NextUpPanelProps> = ({
  groups,
  heldUpByFixedGroups,
  selection,
  onPlayerClick,
  onPlayerLongPress,
  onGoToCourt,
  onLock,
  onVeto,
  onRelease,
}) => {
  const copy = useCopy();

  return (
    <section className="space-y-3">
      <h3 className="font-bold text-slate-700 flex items-center gap-2">
        <PlayCircle size={18} className="text-emerald-600" /> {copy.lobby.upNext}
      </h3>
      {groups.length === 0 ? (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center text-slate-400">
          {heldUpByFixedGroups ? copy.lobby.fixedWaiting : copy.lobby.notEnoughPlayers}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map(({ match, source }, index) => (
            <MatchCard
              key={match.id}
              match={match}
              accent={source === 'locked' ? 'purple' : 'blue'}
              plainLabel={source === 'locked' && isHandMadeGroup(match)}
              headerLabel={source === 'locked' ? <FixedLabel match={match} /> : match.modeLabel}
              isRecommended={index === 0}
              headerAction={
                source === 'locked' ? (
                  <ReleaseButton match={match} onRelease={onRelease} />
                ) : (
                  <div className="flex items-center gap-1">
                    <LockButton onClick={() => onLock(match)} />
                    <button
                      onClick={() => onVeto(match)}
                      className={`${textButton} hover:text-orange-600 hover:bg-orange-50`}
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
  /** Moves a fixed group one place earlier or later. */
  onMove: (matchId: string, direction: 'up' | 'down') => void;
  /** The court a player is on right now, if any. */
  courtOf: (playerId: string) => number | undefined;
  /** Whether any group is ready to go on now - the first group here can then move up past it. */
  hasReadyGroups: boolean;
}

/** When a group is expected on, which court it should take, and whom it is waiting for. */
const UpcomingFooter: React.FC<{ group: PlannedGroup; now: number; courtOf: UpcomingPanelProps['courtOf'] }> = ({
  group,
  now,
  courtOf,
}) => {
  const copy = useCopy();
  const minutes = Math.max(0, Math.round((group.eta - now) / 60_000));

  const namesByCourt = new Map<number, string[]>();
  group.waitingOn.forEach((player) => {
    const courtId = courtOf(player.id);
    if (courtId === undefined) return;
    namesByCourt.set(courtId, [...(namesByCourt.get(courtId) ?? []), player.name]);
  });
  const waitingFor = [...namesByCourt.entries()]
    .sort(([a], [b]) => a - b)
    .map(([courtId, names]) => `${copy.court.name(courtId)} 的 ${names.join('、')}`)
    .join('，');

  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-1">
      <Clock size={12} aria-hidden="true" />
      {copy.waiting.eta(minutes)}
      {group.courtId !== null && `・接${copy.court.name(group.courtId)}`}
      {waitingFor && <span className="w-full">（等{waitingFor} 下場）</span>}
    </span>
  );
};

/**
 * "預排上場順序": the groups after the ones that can start now, in order.
 * Suggested ones are previews - the engine's best guess, redrawn as the
 * night unfolds - until the admin fixes them (鎖定). Each shows roughly when
 * it is on and whom it is waiting for.
 */
export const UpcomingPanel: React.FC<UpcomingPanelProps> = ({
  groups,
  now,
  selection,
  onPlayerClick,
  onPlayerLongPress,
  onLock,
  onRelease,
  onMove,
  courtOf,
  hasReadyGroups,
}) => {
  const copy = useCopy();
  if (groups.length === 0) return null;

  const hasPreviews = groups.some((group) => group.source === 'suggested');

  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-bold text-slate-700 flex flex-wrap items-center gap-2">
          <ListOrdered size={18} className="text-blue-600" /> {copy.planned.title}
          <span className="text-xs text-slate-400 font-normal">{copy.planned.hint}</span>
        </h3>
        {hasPreviews && <p className="text-xs text-slate-400 mt-1">{copy.lobby.previewNote}</p>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {groups.map((group, index) => {
          const { match, source } = group;
          const position = positionLabel(index);
          return (
            <MatchCard
              key={match.id}
              match={match}
              accent={source === 'locked' ? 'purple' : 'blue'}
              tentative={source === 'suggested'}
              plainLabel={source === 'locked' && isHandMadeGroup(match)}
              headerLabel={
                source === 'locked' ? (
                  <FixedLabel match={match} position={position} />
                ) : (
                  `${position} ${copy.lobby.preview}・${match.modeLabel}`
                )
              }
              headerAction={
                source === 'locked' ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onMove(match.id, 'up')}
                      disabled={index === 0 && !hasReadyGroups}
                      className={`${iconButton} hover:text-slate-700`}
                      aria-label="上移"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button onClick={() => onMove(match.id, 'down')} className={`${iconButton} hover:text-slate-700`} aria-label="下移">
                      <ChevronDown size={16} />
                    </button>
                    <ReleaseButton match={match} onRelease={onRelease} />
                  </div>
                ) : (
                  <LockButton onClick={() => onLock(match)} />
                )
              }
              playerTag={(playerId) => (courtOf(playerId) !== undefined ? copy.match.onCourt : undefined)}
              footer={<UpcomingFooter group={group} now={now} courtOf={courtOf} />}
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
