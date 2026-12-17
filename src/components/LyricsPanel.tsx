import React, { useEffect, useRef } from 'react';
import { Plus, Search, Triangle } from 'lucide-react';
import { fmtMmss } from '../core/lyrics';
import type { LyricRow } from '../core/types';

export interface LyricsPanelProps {
  tab: 'rows' | 'raw';
  onTabChange: (tab: 'rows' | 'raw') => void;
  rows: LyricRow[];
  rawLyrics: string;
  onRawLyricsChange: (val: string) => void;
  activeLine: number;
  onSelectLine: (line: number, switchToRaw?: boolean) => void;
  onAddLine: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  offset: string;
  onOffsetChange: (val: string) => void;
  beatPanelOpen: boolean;
  onToggleBeatPanel: () => void;
  beatActive: boolean;
  onToggleBeatTap: () => void;
  onBeatPlayToggle: () => void;
  onBeatPlayHere: () => void;
  lead: string;
  onLeadChange: (val: string) => void;
  beatStatusText: string;
  isPlaying: boolean;
  onPauseForEdit: () => void;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  tab,
  onTabChange,
  rows,
  rawLyrics,
  onRawLyricsChange,
  activeLine,
  onSelectLine,
  onAddLine,
  searchOpen,
  onToggleSearch,
  searchQuery,
  onSearchQueryChange,
  offset,
  onOffsetChange,
  beatPanelOpen,
  onToggleBeatPanel,
  beatActive,
  onToggleBeatTap,
  onBeatPlayToggle,
  onBeatPlayHere,
  lead,
  onLeadChange,
  beatStatusText,
  isPlaying,
  onPauseForEdit,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  const offsetNum = Number.isFinite(parseFloat(offset)) ? parseFloat(offset) : 0;
  const q = searchQuery.trim().toLowerCase();
  const filteredRows = q ? rows.filter((r) => r.text.toLowerCase().includes(q)) : rows;

  const handleTextareaSelect = () => {
    const el = textareaRef.current;
    if (!el) return;
    const before = el.value.slice(0, el.selectionStart);
    const lineNo = before.split('\n').length;
    if (lineNo !== activeLine) {
      onSelectLine(lineNo, false);
    }
  };

  return (
    <aside className="flex h-full min-h-0 flex-col border-r border-[#393a45] bg-[#191a20]">
      {/* Tab header */}
      <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-[#393a45] px-2.5">
        <div role="tablist" aria-label="歌词视图" className="flex h-full items-stretch gap-5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rows'}
            onClick={() => !beatActive && onTabChange('rows')}
            className={`relative flex items-center px-1 text-[13.5px] font-bold transition-colors cursor-pointer ${
              tab === 'rows' ? 'text-[#ab95ff]' : 'text-[#acadbb] hover:text-[#e6e6ec]'
            }`}
          >
            逐句
            {tab === 'rows' && (
              <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#ab95ff]" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'raw'}
            onClick={() => onTabChange('raw')}
            className={`relative flex items-center px-1 text-[13.5px] font-bold transition-colors cursor-pointer ${
              tab === 'raw' ? 'text-[#ab95ff]' : 'text-[#acadbb] hover:text-[#e6e6ec]'
            }`}
          >
            原文
            {tab === 'raw' && (
              <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#ab95ff]" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleSearch}
            aria-label="查找歌词"
            title="查找歌词 (Ctrl+F)"
            className={`rounded-[3px] p-1.5 cursor-pointer ${
              searchOpen
                ? 'bg-[#343540] text-[#ab95ff]'
                : 'text-[#e6e6ec] hover:bg-[#24252e]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onAddLine}
            aria-label="添加歌词行"
            title="在播放头位置插入新行"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Collapsible search input */}
      {searchOpen && (
        <div className="border-b border-[#393a45] px-2.5 py-1.5">
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onToggleSearch();
            }}
            placeholder="搜索歌词..."
            aria-label="搜索歌词"
            className="w-full rounded-[2px] border border-[#50515e] bg-[#24252e] px-2 py-1 text-[12.5px] text-[#e6e6ec] placeholder-[#5f5f6d] focus:border-[#ab95ff] focus:outline-none"
          />
        </div>
      )}

      {/* Main list / raw editor */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'rows' ? (
          filteredRows.length === 0 ? (
            <div className="px-4 py-6 text-[13px] text-[#acadbb]">
              {q ? '没有匹配的歌词' : '点击 + 添加歌词'}
            </div>
          ) : (
            <ul className="divide-y divide-[#393a45]/70" aria-label="逐句歌词列表">
              {filteredRows.map((row) => {
                const active = row.line === activeLine;
                let stamp = '待点拍';
                if (row.t0 !== null) {
                  const adj = row.t0 + offsetNum;
                  stamp = (adj < 0 ? '−' : '') + fmtMmss(Math.abs(adj));
                }
                return (
                  <li key={row.line}>
                    <button
                      type="button"
                      onClick={() => onSelectLine(row.line, false)}
                      onDoubleClick={() => onSelectLine(row.line, true)}
                      className={`relative flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        active ? 'bg-[#332e47]' : 'bg-[#191a20] hover:bg-[#24252e]/70'
                      }`}
                    >
                      {active && (
                        <span className="absolute inset-y-0 left-0 w-[3.5px] bg-[#ab95ff]" />
                      )}
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-[11.5px] ${
                            active ? 'text-[#ab95ff]' : 'text-[#acadbb]'
                          }`}
                        >
                          {stamp}
                        </span>
                        {row.style && row.style !== 'D' && (
                          <span className="font-mono text-[11px] font-semibold text-[#ab95ff]">
                            @{row.style}
                          </span>
                        )}
                      </div>
                      <span className="truncate text-[13.5px] text-[#e6e6ec]">
                        {row.text.replace(/\\n/g, ' ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <textarea
            ref={textareaRef}
            value={rawLyrics}
            disabled={beatActive}
            onFocus={onPauseForEdit}
            onClick={handleTextareaSelect}
            onKeyUp={handleTextareaSelect}
            onChange={(e) => onRawLyricsChange(e.target.value)}
            aria-label="歌词原文编辑器"
            spellCheck={false}
            className="h-full w-full resize-none bg-[#191a20] p-3 font-sans text-[13px] leading-relaxed text-[#e6e6ec] focus:outline-none disabled:opacity-60"
          />
        )}
      </div>

      {/* Collapsible Beat Tapper Drawer (点拍器) */}
      {beatPanelOpen && (
        <div className="shrink-0 border-t border-[#393a45] bg-[#1f2029] px-2.5 py-2 space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBeatPlayToggle}
              className="flex-1 rounded-[2px] bg-[#24252e] px-2 py-1 text-[12px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
            >
              {isPlaying ? '暂停' : '播放'}
            </button>
            <button
              type="button"
              onClick={onBeatPlayHere}
              className="flex-1 rounded-[2px] bg-[#24252e] px-2 py-1 text-[12px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
            >
              本句
            </button>
            <button
              type="button"
              onClick={onToggleBeatTap}
              className={`flex-1 rounded-[2px] px-2 py-1 text-[12px] font-semibold cursor-pointer ${
                beatActive
                  ? 'bg-[#ab95ff] text-[#161320]'
                  : 'bg-[#514575] text-white hover:bg-[#655198]'
              }`}
            >
              {beatActive ? '结束点拍' : '开始点拍'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[12px] text-[#acadbb]">
            <label htmlFor="beat-lead-input">提前量 (秒)</label>
            <input
              id="beat-lead-input"
              type="number"
              step="0.01"
              min="0"
              max="2"
              value={lead}
              onChange={(e) => onLeadChange(e.target.value)}
              className="w-16 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-0.5 font-mono text-[12px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
            />
          </div>
          <p className="text-[11.5px] leading-snug text-[#acadbb]">
            {beatStatusText || '空格打下一句 · Backspace 退一句 · Esc 结束'}
          </p>
        </div>
      )}

      {/* Left footer: 点拍 & 偏移(秒) */}
      <div className="flex h-[40px] shrink-0 items-center justify-between border-t border-[#393a45] bg-[#191a20] px-2.5">
        <button
          type="button"
          onClick={onToggleBeatPanel}
          className={`inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[12.5px] cursor-pointer ${
            beatPanelOpen
              ? 'bg-[#332e47] text-[#ab95ff]'
              : 'text-[#e6e6ec] hover:bg-[#24252e]'
          }`}
        >
          <Triangle className="h-3.5 w-3.5" />
          <span>点拍</span>
        </button>

        <div className="flex items-center gap-1.5">
          <label htmlFor="global-offset-input" className="text-[12px] text-[#acadbb]">
            偏移 (秒)
          </label>
          <input
            id="global-offset-input"
            type="number"
            step="0.05"
            value={offset}
            onChange={(e) => onOffsetChange(e.target.value)}
            className="w-[62px] rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-0.5 font-mono text-[12px] text-[#e6e6ec] focus:border-[#ab95ff] focus:outline-none"
          />
        </div>
      </div>
    </aside>
  );
};
