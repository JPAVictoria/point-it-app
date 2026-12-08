import { useEffect, useState } from "react";
import { FieldPosition, LayoutConfig } from "@/lib/print-on-top/types";
import { exportFieldPositionsToJson } from "@/lib/print-on-top/export";
import { buildInstructions } from "@/lib/print-on-top/export-instructions";
import { CONTROL_CLASS, LABEL_CLASS } from "./ui/styles";
import { computeFieldPositions } from "@/lib/print-on-top/pdf-renderer";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";
import { SegmentedControl } from "./ui/SegmentedControl";
import { TextField } from "./ui/TextField";

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  layout: LayoutConfig;
}

type InstructionMode = "off" | "generated" | "manual";

const MODE_OPTIONS: { value: InstructionMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "generated", label: "Generated" },
  { value: "manual", label: "Manual" },
];

const isMode = (v: unknown): v is InstructionMode => v === "off" || v === "generated" || v === "manual";
const isString = (v: unknown): v is string => typeof v === "string";

function settingKey(layoutId: string, name: string) {
  return `print-on-top:export:${layoutId}:${name}`;
}

/** Reads a remembered setting; storage can be missing or blocked, so any failure falls back. */
function loadSetting<T>(layoutId: string, name: string, check: (v: unknown) => v is T, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(settingKey(layoutId, name));
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return check(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(layoutId: string, name: string, value: string) {
  try {
    window.localStorage.setItem(settingKey(layoutId, name), JSON.stringify(value));
  } catch {
    // Not remembered; the export still works.
  }
}

function ExportSection({ layout }: { layout: LayoutConfig }) {
  const [positions, setPositions] = useState<FieldPosition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<InstructionMode>(() => loadSetting(layout.id, "mode", isMode, "generated"));
  const [dataName, setDataName] = useState("");
  const [manualText, setManualText] = useState(() => loadSetting(layout.id, "manual", isString, ""));

  // The typed instructions and the chosen mode are remembered per layout, in this browser.
  useEffect(() => {
    saveSetting(layout.id, "mode", mode);
  }, [layout.id, mode]);
  useEffect(() => {
    saveSetting(layout.id, "manual", manualText);
  }, [layout.id, manualText]);

  useEffect(() => {
    let cancelled = false;
    computeFieldPositions(layout)
      .then((result) => {
        if (!cancelled) setPositions(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not compute positions.");
      });
    return () => {
      cancelled = true;
    };
  }, [layout]);

  const json = positions
    ? exportFieldPositionsToJson(positions, {
        includeInstructions: mode !== "off",
        dataName,
        manualInstructions: mode === "manual" ? manualText : undefined,
      })
    : "";

  function handleDownload() {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${layout.name.replace(/[^a-z0-9-_]+/gi, "_") || "layout"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopy() {
    navigator.clipboard
      .writeText(json)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => setError("Clipboard access was blocked by the browser."));
  }

  return (
    <section>
      <p className="mb-3 text-xs leading-relaxed text-zinc-500">
        Each field&apos;s text with x / y in PDF points (bottom-left origin, baseline) — the values{" "}
        <code className="font-mono text-[11px] text-zinc-700">page.drawText</code> expects. Formats, templates,
        repeating rows and line wrapping appear as extra keys on the fields that use them.
      </p>
      <div className="mb-3 flex flex-col gap-3 rounded-lg border border-zinc-200 p-3">
        <SegmentedControl label="Instructions" value={mode} options={MODE_OPTIONS} onChange={setMode} />
        {mode === "off" ? (
          <p className="text-[11px] leading-snug text-zinc-400">Exports just the list of fields.</p>
        ) : null}
        {mode === "generated" ? (
          <>
            <p className="text-[11px] leading-snug text-zinc-400">
              Adds an instructions block first, written from this layout, so an AI knows how to read the fields. The
              JSON becomes {"{ instructions, fields }"}.
            </p>
            <TextField
              label="Data object name (optional)"
              mono
              value={dataName}
              placeholder="data"
              onChange={setDataName}
            />
            <p className="text-[11px] leading-snug text-zinc-400">
              Used for keys without a dot. Keys with a dot, like order.orderItems or customer.deliveryAddress, carry
              their own path and are used as written.
            </p>
          </>
        ) : null}
        {mode === "manual" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="manual-instructions" className={LABEL_CLASS}>
                Your instructions
              </label>
              <textarea
                id="manual-instructions"
                rows={7}
                spellCheck={false}
                className={`${CONTROL_CLASS} h-auto resize-y py-2 leading-relaxed`}
                value={manualText}
                placeholder="Type the instructions the reader should follow. Each line becomes one entry."
                onChange={(e) => setManualText(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] leading-snug text-zinc-400">
                One entry per line. Leave empty to export just the fields. Saved in this browser.
              </p>
              <Button
                size="sm"
                disabled={!positions}
                onClick={() => {
                  if (!positions) return;
                  const generated = buildInstructions(positions, { dataName }).join("\n");
                  // Never overwrite what's been typed: add the generated text after it.
                  setManualText((text) => (text.trim() === "" ? generated : `${text.trimEnd()}\n${generated}`));
                }}
              >
                Add generated text
              </Button>
            </div>
          </>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-lg border border-zinc-200">
        <pre className="max-h-96 overflow-auto bg-zinc-50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-zinc-700">
          {error ? <span className="text-red-600">{error}</span> : positions ? json : "Computing…"}
        </pre>
        <div className="flex items-center justify-between border-t border-zinc-200 bg-white px-2 py-1.5">
          <span className="pl-1 text-[11px] text-zinc-400">
            {positions ? `${positions.length} field${positions.length === 1 ? "" : "s"}` : ""}
          </span>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" disabled={!positions} onClick={handleCopy}>
              <Icon name={copied ? "check" : "copy"} size={13} />
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button size="sm" disabled={!positions} onClick={handleDownload}>
              <Icon name="download" size={13} />
              Download
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ExportDialog({ open, onClose, layout }: ExportDialogProps) {
  return (
    <Dialog
      title="Export JSON"
      open={open}
      onClose={onClose}
      widthClassName="max-w-3xl"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      {open ? <ExportSection layout={layout} /> : null}
    </Dialog>
  );
}
