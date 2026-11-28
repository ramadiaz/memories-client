"use client";

type SegmentedTabsProps<T extends string> = {
  tabs: { id: T; label: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
};

export function SegmentedTabs<T extends string>({ tabs, value, onChange, ariaLabel }: SegmentedTabsProps<T>) {
  const activeIndex = tabs.findIndex((tab) => tab.id === value);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="relative grid rounded-full bg-black/5 p-1"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-1 rounded-full bg-white shadow-sm transition-transform duration-300 ease-out"
        style={{
          width: `calc((100% - 0.5rem) / ${tabs.length})`,
          translate: `${activeIndex * 100}% 0`,
        }}
      />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={`relative z-10 flex h-9 items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors pointer-coarse:h-11 ${
            tab.id === value ? "font-semibold text-accent-ink" : "text-black/60 hover:text-black/80"
          }`}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
    </div>
  );
}
