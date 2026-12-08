import { useState } from "react";
import { HELP_SECTIONS } from "./help-content";
import { shortcutParts, SHORTCUTS, useIsMac } from "./shortcuts";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";

interface HelpDialogProps {
  open: boolean;
  onClose: () => void;
}

type Tab = "shortcuts" | "info";

const TABS: { id: Tab; label: string }[] = [
  { id: "shortcuts", label: "Shortcuts" },
  { id: "info", label: "Info" },
];

function ShortcutsTab() {
  const isMac = useIsMac();
  return (
    <>
      <p className="mb-4 text-xs text-zinc-500">
        {isMac ? "Shown for Mac. On Windows, use Ctrl instead of ⌘." : "Shown for Windows. On Mac, use ⌘ instead of Ctrl."}
      </p>
      <div className="grid grid-cols-2 gap-x-8 gap-y-6">
        {SHORTCUTS.map(({ group, items }) => (
          <section key={group}>
            <h3 className="mb-2 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">{group}</h3>
            <ul className="flex flex-col">
              {items.map(({ label, keys }) => (
                <li
                  key={label}
                  className="flex items-center justify-between gap-3 border-b border-zinc-100 py-1.5 last:border-b-0"
                >
                  <span className="text-[13px] text-zinc-700">{label}</span>
                  <span className="flex items-center gap-1.5">
                    {keys.map((combo, i) => (
                      <span key={i} className="flex items-center gap-1">
                        {i > 0 ? <span className="text-[10px] text-zinc-400">or</span> : null}
                        {shortcutParts(combo, isMac).map((part) => (
                          <kbd
                            key={part}
                            className="min-w-5 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-center font-mono text-[10px] text-zinc-600 shadow-[0_1px_0_rgba(0,0,0,0.06)]"
                          >
                            {part}
                          </kbd>
                        ))}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function InfoTab() {
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-6">
      {HELP_SECTIONS.map(({ title, items }) => (
        <section key={title}>
          <h3 className="mb-2 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">{title}</h3>
          <ul className="flex flex-col gap-2">
            {items.map(({ term, text }) => (
              <li key={term} className="text-[13px] leading-snug text-zinc-600">
                <span className="font-medium text-zinc-900">{term}</span>
                {" — "}
                {text}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function HelpContent({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("shortcuts");

  return (
    <Dialog
      title="Help"
      open
      onClose={onClose}
      widthClassName="max-w-2xl"
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div role="tablist" aria-label="Help sections" className="mb-4 flex gap-1 border-b border-zinc-200">
        {TABS.map(({ id, label }) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(id)}
              className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-[13px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 ${
                selected ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel">{tab === "shortcuts" ? <ShortcutsTab /> : <InfoTab />}</div>
    </Dialog>
  );
}

/** Help with two tabs: keyboard shortcuts, and a short "how it works" for each feature. Opens on Shortcuts. */
export function HelpDialog({ open, onClose }: HelpDialogProps) {
  return open ? <HelpContent onClose={onClose} /> : null;
}
