import React from 'react';
import { Sparkles } from 'lucide-react';
import type { Match, QueueSlot } from '../../domain';
import { Button } from '../ui/Button';
import { PlayerIcon } from '../player/PlayerIcon';
import { useCopy } from '../../hooks/useCopy';

export type MatchCardAccent = 'purple' | 'orange' | 'blue';

interface AccentClasses {
  cardBorder: string;
  labelText: string;
  labelBg: string;
  button: string;
}

const ACCENT_CLASSES: Record<MatchCardAccent, AccentClasses> = {
  purple: {
    cardBorder: 'border-purple-200',
    labelText: 'text-purple-600',
    labelBg: 'bg-purple-50',
    button: 'bg-purple-600 hover:bg-purple-700',
  },
  orange: {
    cardBorder: 'border-orange-200',
    labelText: 'text-orange-600',
    labelBg: 'bg-orange-50',
    button: 'bg-orange-600 hover:bg-orange-700',
  },
  blue: {
    cardBorder: 'border-blue-200 hover:border-blue-300',
    labelText: 'text-blue-600',
    labelBg: 'bg-blue-50',
    button: 'bg-blue-600 hover:bg-blue-700',
  },
};

const RECOMMENDED_CLASSES: AccentClasses = {
  cardBorder: 'border-emerald-500 ring-2 ring-emerald-500 shadow-lg scale-[1.02] z-10',
  labelText: 'text-emerald-700',
  labelBg: 'bg-emerald-50',
  button: 'bg-emerald-600 hover:bg-emerald-700',
};

interface MatchCardProps {
  match: Match;
  accent: MatchCardAccent;
  /** Text/content shown top-left, e.g. "Manual Match" or the mode label. */
  headerLabel: React.ReactNode;
  /** Optional control shown top-right (delete button, "換一組" refresh button, ...). */
  headerAction?: React.ReactNode;
  /** Auto mode only: highlights this card as the one to send to a court next. */
  isRecommended?: boolean;
  recommendedButtonLabel?: string;
  /** Manual groupings show their header as plain uppercase text instead of a coloured pill. */
  plainLabel?: boolean;
  selection: QueueSlot | null;
  onPlayerClick: (teamId: 'team1' | 'team2', index: number) => void;
  /** Press-and-hold on a player - opens the modify/swap action menu for that slot. */
  onPlayerLongPress: (teamId: 'team1' | 'team2', index: number) => void;
  /** A preview that may still change: drawn with a dashed outline. */
  tentative?: boolean;
  /** A short status to show beside a player's name, if any. */
  playerTag?: (playerId: string) => string | undefined;
  /** Omitted for groups that can't take a court yet; `footer` is shown instead. */
  onGoToCourt?: () => void;
  /** Shown under the teams, e.g. when the group is expected to get a court. */
  footer?: React.ReactNode;
}

/**
 * A single group of four: two teams of PlayerIcons plus a "go to court"
 * action (or, for a group that has to wait, a footer saying when). Shared by
 * locked groups and the engine's suggestions - only the accent colour, header
 * content and "recommended" highlight differ between them.
 */
export const MatchCard: React.FC<MatchCardProps> = ({
  match,
  accent,
  headerLabel,
  headerAction,
  isRecommended = false,
  recommendedButtonLabel,
  plainLabel = false,
  selection,
  onPlayerClick,
  onPlayerLongPress,
  tentative = false,
  playerTag,
  onGoToCourt,
  footer,
}) => {
  const copy = useCopy();
  const classes = isRecommended ? RECOMMENDED_CLASSES : ACCENT_CLASSES[accent];

  return (
    <div
      className={`relative min-w-0 bg-white border rounded-xl p-4 shadow-sm flex flex-col gap-3 transition-all duration-300 ${classes.cardBorder} ${
        tentative ? 'border-dashed' : ''
      }`}
    >
      {isRecommended && (
        <div className="absolute -top-3 -right-3 bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow flex items-center gap-1 animate-bounce">
          <Sparkles size={12} /> {copy.match.recommended}
        </div>
      )}

      {/* On a narrow screen the controls wrap under the label rather than widen the card. */}
      <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-1 text-xs">
        {plainLabel ? (
          <span className={`font-bold uppercase tracking-wider ${classes.labelText}`}>{headerLabel}</span>
        ) : (
          <span className={`font-bold px-2 py-0.5 rounded ${classes.labelText} ${classes.labelBg}`}>{headerLabel}</span>
        )}
        {headerAction && <div className="ml-auto">{headerAction}</div>}
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1 flex flex-col gap-1">
          {match.team1.players.map((p, idx) => (
            <PlayerIcon
              key={p.id}
              player={p}
              isSelected={selection?.matchId === match.id && selection?.teamId === 'team1' && selection?.index === idx}
              onClick={() => onPlayerClick('team1', idx)}
              onLongPress={() => onPlayerLongPress('team1', idx)}
              tag={playerTag?.(p.id)}
            />
          ))}
        </div>
        <div className="font-black text-slate-200">VS</div>
        <div className="flex-1 flex flex-col gap-1">
          {match.team2.players.map((p, idx) => (
            <PlayerIcon
              key={p.id}
              player={p}
              isSelected={selection?.matchId === match.id && selection?.teamId === 'team2' && selection?.index === idx}
              onClick={() => onPlayerClick('team2', idx)}
              onLongPress={() => onPlayerLongPress('team2', idx)}
              tag={playerTag?.(p.id)}
            />
          ))}
        </div>
      </div>

      {footer && <div className="text-xs text-slate-500 text-center">{footer}</div>}

      {onGoToCourt && (
        <Button onClick={onGoToCourt} className={`w-full text-white ${classes.button}`}>
          {isRecommended ? (recommendedButtonLabel ?? copy.match.goNow) : copy.match.goToCourt}
        </Button>
      )}
    </div>
  );
};
