import React from 'react';

/**
 * The Pages workflow publishes main at the site root and a branch on trial at
 * /beta/, and tells each build where the other one is and what to call the
 * link to it (see docs/REDESIGN.md, section 8). Both pieces below stay hidden
 * when the build wasn't told (local dev, tests).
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

interface EditionLinkProps {
  /** Defaults to the build-time `VITE_SWITCH_URL`; renders nothing when empty. */
  url?: string;
  /** Defaults to the build-time `VITE_SWITCH_LABEL` (試用新版 at the root, 回到正式版 on the trial). */
  label?: string;
}

export const EditionLink: React.FC<EditionLinkProps> = ({
  url = import.meta.env.VITE_SWITCH_URL ?? '',
  label = import.meta.env.VITE_SWITCH_LABEL || '切換版本',
}) =>
  url ? (
    <a
      href={url}
      className="inline-flex items-center rounded-full bg-white/20 hover:bg-white/30 px-3 py-1.5 text-sm font-medium text-white transition-colors whitespace-nowrap"
    >
      {label}
    </a>
  ) : null;
