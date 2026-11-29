import React from 'react';
import { ArrowRight, Coffee, Scale, Shuffle, SlidersHorizontal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { RestPreference } from '../domain';
import { Button } from '../components/ui/Button';
import { useAppState } from '../hooks/useAppState';
import { Stage } from '../state/appState';
import { useCopy } from '../hooks/useCopy';

/**
 * Step 2-2: what to do when resting and mixing people up conflict - which
 * happens when the roster is exactly (courts + 1) x 4 and the only rested
 * players are four who just played together.
 *
 * Class strings are written out in full so Tailwind's content scanner finds them.
 */
const SELECTED = 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200';

interface OptionCardProps {
  isSelected: boolean;
  title: string;
  description: string;
  icon: LucideIcon;
  onClick: () => void;
}

const OptionCard: React.FC<OptionCardProps> = ({ isSelected, title, description, icon: Icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={isSelected}
    className={`text-left cursor-pointer p-5 rounded-xl border-2 transition-all flex flex-col gap-3 ${
      isSelected ? SELECTED : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
    }`}
  >
    <div className="flex items-center gap-3">
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center ${
          isSelected ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-500'
        }`}
      >
        <Icon size={22} />
      </div>
      <h3 className={`font-bold text-lg ${isSelected ? 'text-indigo-800' : 'text-slate-800'}`}>{title}</h3>
    </div>
    <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
  </button>
);

export const SettingsScreen: React.FC = () => {
  const { state, dispatch } = useAppState();
  const copy = useCopy();
  const choose = (preference: RestPreference) => dispatch({ type: 'REST_PREFERENCE_CHANGED', preference });

  const options: Array<{ preference: RestPreference; title: string; description: string; icon: LucideIcon }> = [
    { preference: RestPreference.REST, title: copy.settings.restTitle, description: copy.settings.restDescription, icon: Coffee },
    { preference: RestPreference.BALANCED, title: copy.settings.balancedTitle, description: copy.settings.balancedDescription, icon: Scale },
    { preference: RestPreference.MIX, title: copy.settings.mixTitle, description: copy.settings.mixDescription, icon: Shuffle },
  ];

  return (
    <div className="max-w-4xl mx-auto p-6 bg-white rounded-xl shadow-lg border border-slate-100">
      <div className="flex items-center gap-3 mb-8 border-b pb-4">
        <div className="bg-indigo-100 p-2 rounded-lg text-indigo-600">
          <SlidersHorizontal size={24} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-800">{copy.settings.title}</h2>
          <p className="text-slate-500 text-sm">{copy.settings.subtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {options.map((option) => (
          <OptionCard
            key={option.preference}
            isSelected={state.restPreference === option.preference}
            title={option.title}
            description={option.description}
            icon={option.icon}
            onClick={() => choose(option.preference)}
          />
        ))}
      </div>

      <div className="flex justify-between">
        <Button variant="secondary" onClick={() => dispatch({ type: 'STAGE_CHANGED', stage: Stage.MODE })}>
          {copy.steps.back}
        </Button>
        <Button
          size="lg"
          onClick={() => dispatch({ type: 'STAGE_CHANGED', stage: Stage.PLAYER_LIST })}
          className="flex items-center gap-2"
        >
          {copy.settings.next} <ArrowRight size={18} />
        </Button>
      </div>
    </div>
  );
};
