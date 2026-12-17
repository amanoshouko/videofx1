import React from 'react';

export function StudioLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.5 3.5L3 20.5M10.5 3.5L7 20.5M17.5 3.5L14 20.5M21 3.5L17.5 20.5M4.5 6.5H20.5M3.5 12H19.5M2.5 17.5H18.5"
        stroke="#ab95ff"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CheckerIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <rect x="1" y="1" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
      <rect x="1.5" y="1.5" width="3.2" height="3.2" fill="currentColor" />
      <rect x="8" y="1.5" width="3.2" height="3.2" fill="currentColor" />
      <rect x="4.75" y="4.75" width="3.25" height="3.25" fill="currentColor" />
      <rect x="11.25" y="4.75" width="3.25" height="3.25" fill="currentColor" />
      <rect x="1.5" y="8" width="3.2" height="3.2" fill="currentColor" />
      <rect x="8" y="8" width="3.2" height="3.2" fill="currentColor" />
      <rect x="4.75" y="11.25" width="3.25" height="3.25" fill="currentColor" />
      <rect x="11.25" y="11.25" width="3.25" height="3.25" fill="currentColor" />
    </svg>
  );
}

export function StudioSwitch({
  checked,
  onChange,
  label,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 text-[13px] text-[#e6e6ec] hover:text-white cursor-pointer select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#ab95ff] rounded"
    >
      {label && <span>{label}</span>}
      <span
        className={`relative inline-flex h-[18px] w-[34px] shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#ab95ff]' : 'bg-[#474854]'
        }`}
      >
        <span
          className={`inline-block h-[14px] w-[14px] rounded-full bg-[#faf9ff] shadow transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
          }`}
        />
      </span>
    </button>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly T[];
  value: T;
  onChange: (val: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="flex flex-1 overflow-hidden rounded-[2px] border border-[#393a45] bg-[#24252e]"
    >
      {options.map((opt, idx) => {
        const active = opt === value;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt)}
            className={`flex-1 py-[5px] px-1.5 text-[12.5px] leading-none transition-colors cursor-pointer select-none ${
              idx > 0 ? 'border-l border-[#393a45]' : ''
            } ${
              active
                ? 'bg-[#514575] text-[#ffffff] ring-1 ring-inset ring-[#ab95ff]'
                : 'bg-[#24252e] text-[#e6e6ec] hover:bg-[#343540]'
            }`}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

export function ColorSwatch({
  hex,
  onChange,
  ariaLabel,
}: {
  hex: string;
  onChange: (hex: string) => void;
  ariaLabel: string;
}) {
  return (
    <label
      aria-label={ariaLabel}
      className="relative inline-flex items-center gap-1.5 rounded-[2px] border border-[#50515e] bg-[#24252e] px-1.5 py-1 cursor-pointer hover:bg-[#343540]"
    >
      <span
        className="inline-block w-4 h-4 rounded-[1px] border border-white/15"
        style={{ backgroundColor: hex }}
      />
      <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 text-[#acadbb]" fill="none" aria-hidden="true">
        <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        type="color"
        value={hex}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className="sr-only"
      />
    </label>
  );
}
