import React from 'react';

/**
 * While the redesigned matchmaker is on trial, the Pages workflow publishes it
 * next to the classic edition and tells each build where the other one is.
 * Both pieces below stay hidden when the build wasn't told (local dev, tests).
 */

interface BetaBadgeProps {
  /** Defaults to the build-time `VITE_BETA` flag. */
  show?: boolean;
}

export const BetaBadge: React.FC<BetaBadgeProps> = ({ show = import.meta.env.VITE_BETA === 'true' }) =>
  show ? (
    <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-300 text-slate-900 text-xs font-bold tracking-wider">
      Beta
    </span>
  ) : null;

interface ClassicLinkProps {
  /** Defaults to the build-time `VITE_SWITCH_URL`; renders nothing when empty. */
  url?: string;
}

export const ClassicLink: React.FC<ClassicLinkProps> = ({ url = import.meta.env.VITE_SWITCH_URL ?? '' }) =>
  url ? (
    <a
      href={url}
      className="inline-flex items-center rounded-full bg-white/20 hover:bg-white/30 px-3 py-1.5 text-sm font-medium text-white transition-colors whitespace-nowrap"
    >
      回到舊版
    </a>
  ) : null;
