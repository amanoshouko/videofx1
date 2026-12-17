import React, { useEffect } from 'react';
import { X } from 'lucide-react';

const HELP_SECTIONS: Array<[string, string]> = [
  [
    '工程与编辑',
    'Ctrl+O  打开工程      Ctrl+S  保存      Ctrl+Shift+S  另存为\nCtrl+Z / Ctrl+Y  撤销与重做歌词和样式      F1  帮助\nF5  播放或暂停      Alt+↑ / ↓  上句或下句',
  ],
  [
    '工作台',
    '双击逐句列表进入原文。Ctrl+F 查找，Ctrl+E 导出，F11 专注预览。\n在画面上拖动本句。时间轴点击定位，拖动色块改起点，滚轮平移，Ctrl+滚轮缩放。\n分割按播放头比例拆字，吸附靠近播放头或声音起点。自动对齐仅找本句附近的声音突增。',
  ],
  [
    '风格库',
    'Ctrl+G 选择风格，悬停看动画。套用后可改字体、排版、入场、退场和质感。\n强调词填写要变色的原文片段。自由排版会错开各行，字面 \\n 指定换行。',
  ],
  [
    '手写与逐笔',
    '日记、夏日、情绪只替换笔迹和字体。内置 6,697 字 KanjiVG 真实笔顺逐笔书写。\n自然运笔按笔程调速，干笔在小字时自动弱化。浅色背景上可开启柔影或描边。勾选「循环本句」后播放，反复检查这一句。',
  ],
  [
    '一行一句',
    '[00:12.40] だから僕は音楽を辞めた @x=0.6 @y=0.4 @size=96\n时间也可写 00:12.40 或 12.4 加空格。# 开头为注释，\\n 强制换行。\n点歌词行，在右侧「本句」填位置和字号，留空继承全局。\n横向从左到右，纵向从上到下，均填 0~1。竖排从右向左分列。',
  ],
  [
    '点拍与偏移',
    '点左下「点拍」并开始点拍。空格打点，Backspace 退一句，Esc 结束。\n提前量用来抵消反应时间。整体偏移对所有打点生效，填 0 复原。\n两句之间按重叠秒数衔接，末句默认持续 2.8 秒。',
  ],
  [
    '样式与导出',
    '跨字连笔会挑选顺笔的相邻字。取消勾选可单独关闭字间牵丝。\n预设框输入名称后点「存为预设」，下拉选择即可套用。\n默认交付透明层（PNG 序列 / VP9 WebM Alpha / ProRes 4444 CLI 配置）。',
  ],
];

export const HelpModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-[620px] flex-col rounded-[4px] border border-[#393a45] bg-[#191a20] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#393a45] px-5 py-3.5">
          <h2 id="help-dialog-title" className="text-[16px] font-bold text-[#e6e6ec]">
            字幕工具 · 帮助与快捷键
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭帮助"
            className="rounded-[3px] p-1 text-[#acadbb] hover:bg-[#24252e] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {HELP_SECTIONS.map(([title, body]) => (
            <div key={title}>
              <h3 className="mb-1 text-[14px] font-bold text-[#ab95ff]">{title}</h3>
              <p className="whitespace-pre-line text-[12.5px] leading-relaxed text-[#e6e6ec]">
                {body}
              </p>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-[#393a45] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[3px] bg-[#24252e] px-4 py-1.5 text-[13px] text-[#e6e6ec] hover:bg-[#343540] cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
