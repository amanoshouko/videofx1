import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Redo2, Undo2, Upload } from 'lucide-react';
import { StudioLogo } from './StudioIcons';

export interface TopBarProps {
  projectName: string;
  canUndo: boolean;
  canRedo: boolean;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onSaveProjectAs: () => void;
  onPickVideo: () => void;
  onImportLyrics: () => void;
  onOpenExport: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleSearch: () => void;
  onValidateLyrics: () => void;
  onToggleFocus: () => void;
  onToggleChecker: () => void;
  onRefreshPreview: () => void;
  onToggleLog: () => void;
  onResetLayout: () => void;
  onOpenHelp: () => void;
}

interface MenuItem {
  label: string;
  shortcut?: string;
  action: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  canUndo,
  canRedo,
  onOpenProject,
  onSaveProject,
  onSaveProjectAs,
  onPickVideo,
  onImportLyrics,
  onOpenExport,
  onUndo,
  onRedo,
  onToggleSearch,
  onValidateLyrics,
  onToggleFocus,
  onToggleChecker,
  onRefreshPreview,
  onToggleLog,
  onResetLayout,
  onOpenHelp,
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, []);

  const menus: Record<string, MenuItem[]> = {
    文件: [
      { label: '打开工程', shortcut: 'Ctrl+O', action: onOpenProject },
      { label: '保存工程', shortcut: 'Ctrl+S', action: onSaveProject },
      { label: '另存为', shortcut: 'Ctrl+Shift+S', action: onSaveProjectAs },
      { label: '选择视频', action: onPickVideo },
      { label: '导入歌词', action: onImportLyrics },
      { label: '导出', shortcut: 'Ctrl+E', action: onOpenExport },
    ],
    编辑: [
      { label: '撤销', shortcut: 'Ctrl+Z', action: onUndo },
      { label: '重做', shortcut: 'Ctrl+Y', action: onRedo },
      { label: '查找歌词', shortcut: 'Ctrl+F', action: onToggleSearch },
      { label: '校验歌词', action: onValidateLyrics },
    ],
    视图: [
      { label: '专注预览', shortcut: 'F11', action: onToggleFocus },
      { label: '透明网格', action: onToggleChecker },
      { label: '重画预览', action: onRefreshPreview },
      { label: '显示或隐藏日志', action: onToggleLog },
      { label: '恢复布局', action: onResetLayout },
    ],
  };

  return (
    <header className="relative z-30 flex h-[44px] shrink-0 items-center justify-between border-b border-[#393a45] bg-[#191a20] px-3.5 select-none">
      {/* Left: Brand + Menus + Undo/Redo */}
      <div ref={menuRef} className="flex items-center gap-1">
        <div className="mr-3 flex items-center gap-2">
          <StudioLogo className="w-[22px] h-[22px]" />
          <span className="text-[15px] font-bold tracking-tight text-[#e6e6ec]">字幕工具</span>
        </div>

        {Object.entries(menus).map(([title, items]) => (
          <div key={title} className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((cur) => (cur === title ? null : title))}
              aria-expanded={openMenu === title}
              className={`rounded-[3px] px-2.5 py-1 text-[13px] transition-colors cursor-pointer ${
                openMenu === title
                  ? 'bg-[#343540] text-white'
                  : 'text-[#e6e6ec] hover:bg-[#24252e]'
              }`}
            >
              {title}
            </button>
            {openMenu === title && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-1 min-w-[180px] rounded-[3px] border border-[#393a45] bg-[#24252e] py-1 shadow-xl"
              >
                {items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      item.action();
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] text-[#e6e6ec] hover:bg-[#655198] hover:text-white cursor-pointer"
                  >
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <span className="ml-4 font-mono text-[11px] text-[#acadbb]">
                        {item.shortcut}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={onOpenHelp}
          className="rounded-[3px] px-2.5 py-1 text-[13px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
        >
          帮助
        </button>

        <div className="ml-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="撤销"
            title="撤销 (Ctrl+Z)"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] disabled:text-[#5f5f6d] disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="重做"
            title="重做 (Ctrl+Y)"
            className="rounded-[3px] p-1.5 text-[#e6e6ec] hover:bg-[#24252e] disabled:text-[#5f5f6d] disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center: Project title */}
      <button
        type="button"
        onClick={onOpenProject}
        title="点击打开工程 JSON"
        className="hidden sm:inline-flex items-center gap-1 rounded-[3px] px-3 py-1 text-[13px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
      >
        <span className="max-w-[200px] truncate">{projectName}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[#acadbb]" />
      </button>

      {/* Right: Video picker + Primary Export CTA */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPickVideo}
          className="rounded-[3px] px-3 py-1.5 text-[13px] text-[#e6e6ec] hover:bg-[#24252e] cursor-pointer"
        >
          选择视频
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#ab95ff] px-3.5 py-1.5 text-[13px] font-bold text-[#161320] hover:bg-[#9b82ff] active:bg-[#655198] active:text-white transition-colors cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5 stroke-[2.3]" />
          <span>导出</span>
        </button>
      </div>
    </header>
  );
};
