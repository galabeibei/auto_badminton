import React, { useState } from 'react';
import { ArrowRightLeft, PlayCircle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useAppState } from '../hooks/useAppState';
import { useTheme } from '../hooks/useTheme';
import { Stage } from '../state/appState';
import { convertClassicSave, readClassicSave } from '../state/classicImport';
import { useCopy } from '../hooks/useCopy';

/**
 * While both editions are published, someone switching over mid-evening can
 * bring the classic edition's game along: the roster with tonight's stats,
 * finished matches and anything still on court. The classic save is only read.
 */
const ClassicImportCard: React.FC = () => {
  const { dispatch } = useAppState();
  const [save] = useState(readClassicSave);
  if (!save) return null;

  const { players, history, activeMatches } = save.state;
  const savedAt = save.savedAt
    ? new Date(save.savedAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="mt-10 w-full max-w-lg bg-white border border-amber-200 rounded-xl p-5 text-left shadow-sm">
      <h3 className="font-bold text-slate-800 flex items-center gap-2">
        <ArrowRightLeft size={18} className="text-amber-500" /> 偵測到舊版的資料
      </h3>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">
        {players.length} 位選手，已打 {history.length} 場
        {activeMatches.length > 0 && `，場上還有 ${activeMatches.length} 場`}
        {savedAt && `（${savedAt} 存檔）`}。可以帶到新版繼續，舊版的資料不會被改動。
      </p>
      <Button
        className="mt-4 w-full"
        variant="outline"
        onClick={() => dispatch({ type: 'STATE_RESTORED', state: convertClassicSave(save) })}
      >
        帶入舊版的名單和紀錄
      </Button>
    </div>
  );
};

export const HomeScreen: React.FC = () => {
  const { dispatch } = useAppState();
  const { theme } = useTheme();
  const copy = useCopy();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
      <div className="relative bg-gradient-to-br from-badminton-green to-emerald-400 w-32 h-32 rounded-full flex items-center justify-center shadow-2xl mb-8 transform hover:scale-105 transition-transform">
        <span className="text-6xl select-none">🏸</span>
        {theme.heroBadge && (
          <span
            className="absolute -top-1 -right-2 text-4xl select-none drop-shadow"
            aria-hidden="true"
          >
            {theme.heroBadge}
          </span>
        )}
      </div>

      <h1 className="text-5xl font-black text-slate-800 mb-4 tracking-tight">羽中遨翔</h1>

      <p className="text-xl text-slate-500 mb-12 max-w-lg leading-relaxed">{copy.home.tagline}</p>

      <Button
        size="lg"
        className="text-xl px-12 py-4 rounded-full shadow-xl hover:shadow-2xl transition-all hover:-translate-y-1 flex items-center gap-3"
        onClick={() => dispatch({ type: 'STAGE_CHANGED', stage: Stage.COURTS })}
      >
        <PlayCircle size={28} />
        {copy.home.start}
      </Button>

      <ClassicImportCard />
    </div>
  );
};
