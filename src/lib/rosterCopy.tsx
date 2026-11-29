import React from 'react';
import type { Player } from '../domain';
import type { MessageType } from '../components/ui/MessageModal';

/** `姓名, 性別, 積分` per line, strongest first - the format 批量匯入 reads back (in either edition). */
export const formatRosterText = (players: Player[]): string =>
  [...players]
    .sort((a, b) => b.mmr - a.mmr)
    .map((p) => `${p.name}, ${p.gender}, ${Math.round(p.mmr)}`)
    .join('\n');

export interface RosterCopyMessage {
  title: string;
  content: React.ReactNode;
  type: MessageType;
}

/**
 * Copies the roster to the clipboard and returns what to tell the user.
 * When the browser refuses (no HTTPS, permission denied, no clipboard API)
 * the text is offered for copying by hand instead of claiming success.
 */
export const copyRoster = async (players: Player[], successContent: string): Promise<RosterCopyMessage> => {
  const text = formatRosterText(players);
  try {
    await navigator.clipboard.writeText(text);
    return { title: '複製成功', content: successContent, type: 'success' };
  } catch {
    return {
      title: '無法自動複製',
      content: (
        <>
          這個瀏覽器不允許自動複製（常見於非 HTTPS 連線）。請選取下方的資料手動複製：
          <textarea
            readOnly
            value={text}
            aria-label="選手資料"
            onFocus={(e) => e.currentTarget.select()}
            className="mt-3 w-full h-40 p-2 text-left text-xs font-mono bg-slate-50 text-slate-700 border border-slate-200 rounded"
          />
        </>
      ),
      type: 'warning',
    };
  }
};
