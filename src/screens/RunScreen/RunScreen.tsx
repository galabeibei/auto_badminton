import React, { useMemo, useState } from 'react';
import { BarChart2, History, PlusCircle, SlidersHorizontal, Undo2, UserCog, Volume2, VolumeX } from 'lucide-react';
import { getCourtsideStatuses, getMatchPlayerIds, getMatchPlayers, plannedSequence, RestPreference } from '../../domain';
import type { Match, MatchOutcome, QueueSlot } from '../../domain';
import { Button } from '../../components/ui/Button';
import { MessageModal } from '../../components/ui/MessageModal';
import type { MessageType } from '../../components/ui/MessageModal';
import { CourtGrid } from '../../components/match/CourtGrid';
import { WaitingList } from '../../components/match/WaitingList';
import { PlayerSelectModal } from '../../components/player/PlayerSelectModal';
import { PlayerReplaceModal } from '../../components/player/PlayerReplaceModal';
import { PlayerActionSheet } from '../../components/modals/PlayerActionSheet';
import { StatsModal } from '../../components/modals/StatsModal';
import { HistoryModal } from '../../components/modals/HistoryModal';
import { ResultModal } from '../../components/modals/ResultModal';
import { NoScoreConfirmModal } from '../../components/modals/NoScoreConfirmModal';
import { FinishConfirmModal } from '../../components/modals/FinishConfirmModal';
import { useAppState } from '../../hooks/useAppState';
import { useLobbyPlan } from '../../hooks/useLobbyPlan';
import { useRunLobbyActions } from '../../hooks/useRunLobbyActions';
import type { MatchResultSummary } from '../../hooks/useRunLobbyActions';
import { Stage } from '../../state/appState';
import { useCopy } from '../../hooks/useCopy';
import { NextUpPanel, UpcomingPanel } from './GroupPanels';

export const RunScreen: React.FC = () => {
  const { state, dispatch, undoLabel } = useAppState();
  const copy = useCopy();
  const lobby = useRunLobbyActions();
  const { plan, planInput, now, vetoSuggestion } = useLobbyPlan();

  const [selection, setSelection] = useState<QueueSlot | null>(null);
  const [actionSheetTarget, setActionSheetTarget] = useState<QueueSlot | null>(null);
  const [replaceModalTarget, setReplaceModalTarget] = useState<QueueSlot | null>(null);
  const [resultModal, setResultModal] = useState<MatchResultSummary | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [noScoreModal, setNoScoreModal] = useState<Match | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [messageData, setMessageData] = useState<{ title: string; content: React.ReactNode; type: MessageType } | null>(null);

  const showMessage = (title: string, content: React.ReactNode, type: MessageType = 'info') =>
    setMessageData({ title, content, type });

  // Every group on screen, fixed or suggested, by id - edits need the whole match.
  const shownMatches = useMemo(
    () => new Map(plannedSequence(plan).map((g) => [g.match.id, g.match] as const)),
    [plan],
  );
  const courtByPlayer = useMemo(() => {
    const courts = new Map<string, number>();
    state.activeMatches.forEach((m) =>
      getMatchPlayers(m).forEach((p) => {
        if (m.courtId) courts.set(p.id, m.courtId);
      }),
    );
    return courts;
  }, [state.activeMatches]);
  const findMatch = (id: string) => shownMatches.get(id) ?? state.queue.find((m) => m.id === id);

  const activePlayerIds = getMatchPlayerIds(state.activeMatches);
  const lockedPlayerIds = getMatchPlayerIds(state.queue);
  const suggestedPlayerIds = getMatchPlayerIds(
    plannedSequence(plan)
      .filter((g) => g.source === 'suggested')
      .map((g) => g.match),
  );
  const statuses = getCourtsideStatuses(plan, state.players, state.activeMatches, state.history, state.queue);
  const freeCourts = Math.max(0, state.courtCount - state.activeMatches.length);

  const restLabel = {
    [RestPreference.REST]: copy.settings.restTitle,
    [RestPreference.BALANCED]: copy.settings.balancedTitle,
    [RestPreference.MIX]: copy.settings.mixTitle,
  }[state.restPreference];

  const handlePlayerClick = (match: Match, teamId: 'team1' | 'team2', index: number) => {
    const slot: QueueSlot = { matchId: match.id, teamId, index };
    if (!selection) {
      setSelection(slot);
      return;
    }
    if (selection.matchId === match.id && selection.teamId === teamId && selection.index === index) {
      setSelection(null);
      return;
    }

    const source = findMatch(selection.matchId);
    setSelection(null);
    if (!source) return;
    const result = lobby.trySwapPlayers({ ...selection, match: source }, { ...slot, match });
    if (!result.ok) showMessage('無法交換', '這會導致同一場比賽出現重複選手！', 'error');
  };

  const handlePlayerLongPress = (match: Match, teamId: 'team1' | 'team2', index: number) => {
    setActionSheetTarget({ matchId: match.id, teamId, index });
  };

  const handleActionSheetSwap = () => {
    if (!actionSheetTarget) return;
    const match = findMatch(actionSheetTarget.matchId);
    const { teamId, index } = actionSheetTarget;
    setActionSheetTarget(null);
    // Reuses the exact same select/complete-swap logic a plain click uses.
    if (match) handlePlayerClick(match, teamId, index);
  };

  const handleActionSheetModify = () => {
    setReplaceModalTarget(actionSheetTarget);
    setActionSheetTarget(null);
  };

  const findPlayerAtSlot = (slot: QueueSlot) => findMatch(slot.matchId)?.[slot.teamId].players[slot.index] ?? null;

  const handleReplaceConfirm = (replacementId: string) => {
    if (!replaceModalTarget) return;
    const match = findMatch(replaceModalTarget.matchId);
    setReplaceModalTarget(null);
    if (!match) return;
    const result = lobby.replacePlayer({ ...replaceModalTarget, match }, replacementId);
    if (!result.ok) showMessage('無法替換', '這會導致同一場比賽出現重複選手！', 'error');
  };

  const handleGoToCourt = (match: Match) => {
    const result = lobby.goToCourt(match);
    if (!result.ok) {
      if (result.reason === 'NO_COURT') {
        showMessage('目前無空場', '請等待有場地空出後再安排上場。', 'warning');
      } else {
        const names = result.conflictingPlayerIds
          .map((id) => state.players.find((p) => p.id === id)?.name ?? '未知')
          .join(', ');
        showMessage('無法上場', `衝突選手: ${names}`, 'error');
      }
    }
  };

  const handleMove = (matchId: string, direction: 'up' | 'down') => {
    if (!lobby.moveLocked(planInput, matchId, direction)) {
      showMessage(
        '無法調整順序',
        '照目前的狀況，這一組排不到別的順位：可能是有人還在場上，或是其他人湊不滿一組先上。',
        'warning',
      );
    }
  };

  const handleMatchOver = (match: Match, outcome: MatchOutcome) => {
    setResultModal(lobby.matchOver(match, outcome));
  };

  const handleConfirmNoScore = () => {
    if (!noScoreModal) return;
    lobby.confirmNoScore(noScoreModal);
    setNoScoreModal(null);
  };

  const handleManualGroupConfirm = (selectedIds: string[]) => {
    lobby.addManualMatch(selectedIds);
    showMessage('手動分組成功', '已建立分組，場地空出時會優先上場。', 'success');
  };

  const unfinishedCount = state.activeMatches.length + state.queue.length;

  const actionSheetPlayer = actionSheetTarget ? findPlayerAtSlot(actionSheetTarget) : null;
  const replaceTargetPlayer = replaceModalTarget ? findPlayerAtSlot(replaceModalTarget) : null;
  const replaceTargetMatch = replaceModalTarget ? findMatch(replaceModalTarget.matchId) : undefined;
  const replaceDisabledIds = new Set(replaceTargetMatch ? getMatchPlayerIds([replaceTargetMatch]) : []);
  if (replaceTargetPlayer) replaceDisabledIds.delete(replaceTargetPlayer.id);

  const groupProps = {
    selection,
    onPlayerClick: handlePlayerClick,
    onPlayerLongPress: handlePlayerLongPress,
    onLock: lobby.lockSuggested,
    onRelease: lobby.releaseFixedGroup,
  };

  return (
    <div className="max-w-7xl mx-auto p-4 space-y-6">
      <MessageModal isOpen={!!messageData} onClose={() => setMessageData(null)} title={messageData?.title || ''} type={messageData?.type}>
        {messageData?.content}
      </MessageModal>
      <PlayerSelectModal
        isOpen={showManualModal}
        onClose={() => setShowManualModal(false)}
        players={state.players}
        activePlayerIds={activePlayerIds}
        manualQueuedIds={lockedPlayerIds}
        systemQueuedIds={suggestedPlayerIds}
        onConfirm={handleManualGroupConfirm}
      />
      <PlayerActionSheet
        isOpen={!!actionSheetTarget}
        playerName={actionSheetPlayer?.name ?? ''}
        onModify={handleActionSheetModify}
        onSwap={handleActionSheetSwap}
        onCancel={() => setActionSheetTarget(null)}
      />
      <PlayerReplaceModal
        isOpen={!!replaceModalTarget}
        onClose={() => setReplaceModalTarget(null)}
        currentPlayer={replaceTargetPlayer}
        players={state.players}
        disabledIds={replaceDisabledIds}
        activePlayerIds={activePlayerIds}
        manualQueuedIds={lockedPlayerIds}
        systemQueuedIds={suggestedPlayerIds}
        onConfirm={handleReplaceConfirm}
      />
      <StatsModal isOpen={showStats} onClose={() => setShowStats(false)} players={state.players} activeMatches={state.activeMatches} />
      <HistoryModal isOpen={showHistory} onClose={() => setShowHistory(false)} history={state.history} />
      <NoScoreConfirmModal isOpen={!!noScoreModal} onConfirm={handleConfirmNoScore} onCancel={() => setNoScoreModal(null)} />
      <FinishConfirmModal
        isOpen={showFinishModal}
        unfinishedCount={unfinishedCount}
        onConfirm={() => dispatch({ type: 'GAME_FINISHED' })}
        onCancel={() => setShowFinishModal(false)}
      />
      <ResultModal result={resultModal} onClose={() => setResultModal(null)} />

      <div className="flex flex-col md:flex-row justify-between items-center bg-white p-6 rounded-xl shadow-sm border border-slate-200 gap-4 border-l-8 border-l-emerald-500">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">{copy.lobby.title}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500 mt-1 [&>span]:whitespace-nowrap">
            <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full text-xs font-bold flex items-center gap-1">
              <SlidersHorizontal size={12} /> {restLabel}
            </span>
            <span className="w-1 h-1 rounded-full bg-slate-300" />
            <span>{copy.lobby.courts}: {state.courtCount}</span>
            <span className="w-1 h-1 rounded-full bg-slate-300" />
            <span>{copy.lobby.playing}: {state.activeMatches.length}</span>
            <span className="w-1 h-1 rounded-full bg-slate-300" />
            <span>{copy.lobby.waiting}: {statuses.length}</span>
          </div>
        </div>
        <div className="flex gap-3 flex-wrap justify-center items-center">
          <Button variant="outline" onClick={() => dispatch({ type: 'STAGE_CHANGED', stage: Stage.PLAYER_LIST })} className="flex items-center gap-2">
            <UserCog size={18} /> {copy.lobby.editRoster}
          </Button>
          <Button onClick={() => setShowManualModal(true)} className="bg-purple-600 hover:bg-purple-700 text-white shadow-md flex items-center gap-2">
            <PlusCircle size={18} /> {copy.lobby.manualMatch}
          </Button>
          {undoLabel && (
            <Button variant="outline" onClick={lobby.undo} className="flex items-center gap-2" title={`復原：${undoLabel}`}>
              <Undo2 size={16} /> {copy.lobby.undo}
              <span className="hidden sm:inline text-xs text-slate-500">（{undoLabel}）</span>
            </Button>
          )}
          <div className="w-[1px] h-8 bg-slate-200 mx-1 hidden md:block" />
          <Button
            variant="outline"
            onClick={lobby.toggleSound}
            className={`flex items-center gap-2 ${lobby.isSoundEnabled ? 'text-blue-600 border-blue-200 bg-blue-50' : 'text-slate-400'}`}
            aria-label={lobby.isSoundEnabled ? '關閉語音' : '開啟語音'}
          >
            {lobby.isSoundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </Button>
          <Button variant="secondary" onClick={() => setShowHistory(true)} aria-label="比賽紀錄">
            <History size={16} />
          </Button>
          <Button variant="secondary" onClick={() => setShowStats(true)} aria-label="選手統計">
            <BarChart2 size={16} />
          </Button>
          <Button variant="danger" onClick={() => setShowFinishModal(true)}>
            {copy.lobby.finish}
          </Button>
        </div>
      </div>

      <CourtGrid
        courtCount={state.courtCount}
        activeMatches={state.activeMatches}
        onWinTeam1={(m) => handleMatchOver(m, 'team1')}
        onWinTeam2={(m) => handleMatchOver(m, 'team2')}
        onDraw={(m) => handleMatchOver(m, 'draw')}
        onReturnToQueue={lobby.returnToQueue}
        onNoScore={setNoScoreModal}
      />

      {freeCourts > 0 ? (
        <NextUpPanel
          groups={plan.now}
          heldUpByFixedGroups={plan.upcoming.some((group) => group.source === 'locked')}
          onGoToCourt={handleGoToCourt}
          onVeto={vetoSuggestion}
          {...groupProps}
        />
      ) : (
        <p className="text-sm text-slate-400">{copy.lobby.noFreeCourt}</p>
      )}

      <UpcomingPanel
        groups={plan.upcoming}
        now={now}
        onMove={handleMove}
        courtOf={(playerId) => courtByPlayer.get(playerId)}
        hasReadyGroups={plan.now.length > 0}
        {...groupProps}
      />

      <WaitingList statuses={statuses} players={state.players} now={now} />
    </div>
  );
};
