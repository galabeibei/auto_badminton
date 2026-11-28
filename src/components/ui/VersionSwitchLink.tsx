import React from 'react';

interface VersionSwitchLinkProps {
  /** Defaults to the build-time `VITE_SWITCH_URL`; renders nothing when empty. */
  url?: string;
}

/**
 * Header link to the new edition of the app, which the Pages workflow
 * publishes next to this one. Hidden whenever the build wasn't told where
 * that is (local dev, tests, forks).
 */
export const VersionSwitchLink: React.FC<VersionSwitchLinkProps> = ({
  url = import.meta.env.VITE_SWITCH_URL ?? '',
}) => {
  if (!url) return null;

  return (
    <a
      href={url}
      className="inline-flex items-center rounded-full bg-amber-300 hover:bg-amber-200 px-3 py-1.5 text-sm font-bold text-slate-900 transition-colors whitespace-nowrap"
    >
      試用新版
    </a>
  );
};
