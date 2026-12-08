import { FormEvent, ReactNode, useState } from "react";
import {
  LengthUnit,
  StandardFontFamily,
  TextAlignment,
  TextField as TextFieldModel,
  FieldGroup,
} from "@/lib/print-on-top/types";
import { createFieldGroup } from "@/lib/print-on-top/factory";
import { fromPoints, roundForUnit, toPoints } from "@/lib/print-on-top/units";
import {
  DATE_FORMAT_PRESETS,
  DEFAULT_DATE_FORMAT,
  formatDate,
  isIsoDate,
  todayIso,
} from "@/lib/print-on-top/date-format";
import { displayText, resolveFieldText, sampleValues } from "@/lib/print-on-top/field-text";
import {
  KINDS_WITH_SYMBOL,
  MAX_DECIMALS,
  NUMBER_FORMAT_KINDS,
  NUMBER_FORMAT_LABELS,
  NumberFormatKind,
  formatNumber,
} from "@/lib/print-on-top/number-format";
import { visibleRows } from "@/lib/print-on-top/follow";
import { STANDARD_FONT_FAMILIES } from "@/lib/print-on-top/pdf-renderer";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { NumberField } from "./ui/NumberField";
import { SegmentedControl } from "./ui/SegmentedControl";
import { SelectField, SelectOption } from "./ui/SelectField";
import { Switch } from "./ui/Switch";
import { TextField } from "./ui/TextField";

interface PropertiesPanelProps {
  fields: TextFieldModel[];
  selectedField: TextFieldModel | null;
  /** Every selected field's id; more than one when several are selected on the canvas. */
  selectedIds: string[];
  unit: LengthUnit;
  /** `additive` is true when Shift was held, to add to or remove from the selection. */
  onSelectField: (id: string, additive: boolean) => void;
  onChange: (patch: Partial<TextFieldModel>) => void;
  onDelete: () => void;
}

const ALIGNMENTS: { value: TextAlignment; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

const FONT_OPTIONS = STANDARD_FONT_FAMILIES.map((f) => ({
  value: f,
  label: f.replace("-", " "),
  group: f.startsWith("Times") ? "Times" : f.startsWith("Courier") ? "Courier" : "Helvetica",
}));

const CUSTOM_FORMAT = "__custom__";
const FORMAT_NONE = "none";
const FORMAT_DATE = "date";
const FOLLOW_NONE = "__stay__";

/** A sample for each kind in the Format menu, e.g. "1,000.12" next to Number. */
function numberExample(kind: NumberFormatKind): string {
  return formatNumber(kind === "percent" ? "0.1012" : "1000.12", { kind }) ?? "";
}

const KIND_GROUP: Record<NumberFormatKind, string> = {
  number: "Numbers",
  percent: "Numbers",
  scientific: "Numbers",
  accounting: "Currency",
  financial: "Currency",
  currency: "Currency",
  currencyRounded: "Currency",
  php: "Peso and dollar",
  usd: "Peso and dollar",
};

/** The Format menu: Automatic, number and currency kinds, then Date, in the same order as a spreadsheet's. */
const FORMAT_OPTIONS: SelectOption[] = [
  { value: FORMAT_NONE, label: "Automatic", group: "General" },
  ...NUMBER_FORMAT_KINDS.filter((k) => KIND_GROUP[k] !== "Peso and dollar").map((kind) => ({
    value: kind,
    label: NUMBER_FORMAT_LABELS[kind],
    hint: numberExample(kind),
    group: KIND_GROUP[kind],
  })),
  { value: FORMAT_DATE, label: "Date", hint: "12/07/2026", group: "Date" },
  ...NUMBER_FORMAT_KINDS.filter((k) => KIND_GROUP[k] === "Peso and dollar").map((kind) => ({
    value: kind,
    label: NUMBER_FORMAT_LABELS[kind],
    hint: numberExample(kind),
    group: "Peso and dollar",
  })),
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-zinc-100 px-4 py-4 last:border-b-0">
      <h4 className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">{title}</h4>
      {children}
    </section>
  );
}

function isDirty(draft: TextFieldModel, field: TextFieldModel): boolean {
  const keys = new Set([...Object.keys(draft), ...Object.keys(field)]) as Set<keyof TextFieldModel>;
  return [...keys].some((key) => draft[key] !== field[key]);
}

/**
 * Edits a copy of the field; nothing reaches the layout until "Apply".
 * Re-mounted (via key) whenever the committed field changes — e.g. after a
 * drag or undo — so the draft always starts from the current values.
 */
function FieldForm({
  field,
  groupKeys,
  groups,
  unit,
  onChange,
  onDelete,
}: {
  field: TextFieldModel;
  /** Keys of every repeating group in the layout, including this field's own. */
  groupKeys: string[];
  /** One entry per repeating group, for fields that should follow one. */
  groups: FieldGroup[];
  unit: LengthUnit;
  onChange: (patch: Partial<TextFieldModel>) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(field);
  /** The format dropdown shows "Custom" once chosen, or when the saved pattern isn't a preset. */
  const [customFormat, setCustomFormat] = useState(
    () => field.dateFormat !== undefined && !DATE_FORMAT_PRESETS.includes(field.dateFormat)
  );
  const dirty = isDirty(draft, field);
  const lengthStep = unit === "pt" ? 1 : 0.05;

  function update(patch: Partial<TextFieldModel>) {
    setDraft((d) => ({ ...d, ...patch }));
  }

  // Another group already using the key would merge the two, so it has to be unique.
  const otherGroupKeys = groupKeys.filter((k) => k !== field.group?.key);
  const groupKeyProblem = !draft.group
    ? null
    : draft.group.key.trim() === ""
      ? "Enter a group key."
      : otherGroupKeys.includes(draft.group.key.trim())
        ? "Another group already uses this key."
        : null;

  function updateGroup(patch: Partial<FieldGroup>) {
    if (draft.group) update({ group: { ...draft.group, ...patch } });
  }

  /** The value as it prints, without any template, so switching a format off keeps the text that was showing. */
  const shownValue = () => resolveFieldText({ ...draft, template: undefined });

  function setFormat(value: string) {
    setCustomFormat(false);
    if (value === FORMAT_DATE) {
      update({
        dateFormat: draft.dateFormat ?? DEFAULT_DATE_FORMAT,
        numberFormat: undefined,
        sampleValue: isIsoDate(draft.sampleValue) ? draft.sampleValue : todayIso(),
      });
    } else if (value === FORMAT_NONE) {
      update({ dateFormat: undefined, numberFormat: undefined, sampleValue: shownValue() });
    } else {
      const wasDate = draft.dateFormat !== undefined;
      update({
        dateFormat: undefined,
        numberFormat: { ...draft.numberFormat, kind: value as NumberFormatKind },
        sampleValue: wasDate ? "1000.12" : draft.sampleValue,
      });
    }
  }

  function updateNumberFormat(patch: { decimals?: number; symbol?: string }) {
    if (draft.numberFormat) update({ numberFormat: { ...draft.numberFormat, ...patch } });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!dirty || groupKeyProblem) return;
    onChange(draft.group ? { ...draft, group: { ...draft.group, key: draft.group.key.trim() } } : draft);
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Section title="Content">
          {draft.dateFormat !== undefined ? (
            <>
              <TextField
                label="Date"
                type="date"
                value={isIsoDate(draft.sampleValue) ? draft.sampleValue : ""}
                onChange={(sampleValue) => update({ sampleValue })}
              />
              <SelectField
                label="Date format"
                value={customFormat ? CUSTOM_FORMAT : draft.dateFormat}
                options={[
                  ...DATE_FORMAT_PRESETS.map((pattern) => ({
                    value: pattern,
                    label: pattern,
                    hint: formatDate(isIsoDate(draft.sampleValue) ? draft.sampleValue : todayIso(), pattern) ?? "",
                  })),
                  { value: CUSTOM_FORMAT, label: "Custom pattern…" },
                ]}
                onChange={(value) => {
                  if (value === CUSTOM_FORMAT) setCustomFormat(true);
                  else {
                    setCustomFormat(false);
                    update({ dateFormat: value });
                  }
                }}
              />
              {customFormat ? (
                <TextField
                  label="Pattern"
                  mono
                  value={draft.dateFormat}
                  placeholder="MMMM/DD/YY"
                  onChange={(dateFormat) => update({ dateFormat })}
                />
              ) : null}
              <p className="text-[11px] leading-snug text-zinc-400">
                Tokens: YYYY YY · MMMM MMM MM M · DD D · dddd ddd · [literal text]
              </p>
            </>
          ) : (
            <TextField label="Text" value={draft.sampleValue} onChange={(sampleValue) => update({ sampleValue })} />
          )}
          {draft.numberFormat ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Decimals"
                  value={draft.numberFormat.decimals ?? (draft.numberFormat.kind === "currencyRounded" ? 0 : 2)}
                  step={1}
                  min={0}
                  max={MAX_DECIMALS}
                  onChange={(v) => updateNumberFormat({ decimals: Math.min(MAX_DECIMALS, Math.max(0, Math.round(v))) })}
                />
                {KINDS_WITH_SYMBOL.includes(draft.numberFormat.kind) ? (
                  <TextField
                    label="Symbol"
                    value={draft.numberFormat.symbol ?? "$"}
                    onChange={(symbol) => updateNumberFormat({ symbol: symbol === "" ? undefined : symbol })}
                  />
                ) : null}
              </div>
              <p className="text-[11px] leading-snug text-zinc-400">
                Type a plain number like 1000.12 (for Percent, a fraction: 0.1012 prints 10.12%). Text that isn&apos;t a number prints as typed. PDF fonts can&apos;t draw some symbols (like ₱); those print as ?.
              </p>
            </>
          ) : null}
          <SelectField
            label="Format"
            value={draft.dateFormat !== undefined ? FORMAT_DATE : (draft.numberFormat?.kind ?? FORMAT_NONE)}
            options={FORMAT_OPTIONS}
            onChange={setFormat}
          />
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Data key" mono value={draft.name} onChange={(name) => update({ name })} />
            <TextField label="Label" value={draft.label} onChange={(label) => update({ label })} />
          </div>
          <TextField
            label="Template (optional)"
            mono
            value={draft.template ?? ""}
            placeholder={"OS#: ${" + draft.name + "}"}
            onChange={(template) => update({ template: template === "" ? undefined : template })}
          />
          <p className="text-[11px] leading-snug text-zinc-400">
            {"Prints the text inside this template. Use ${" + draft.name + "} for this field's own value, or ${otherKey} for another field's."}
            {draft.template || draft.dateFormat !== undefined || draft.numberFormat ? (
              <>
                {" "}Shows as <span className="font-medium text-zinc-600">{resolveFieldText(draft) || "—"}</span>
              </>
            ) : null}
          </p>
        </Section>

        <Section title="Position">
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="X"
              suffix={unit}
              value={roundForUnit(fromPoints(draft.x, unit), unit)}
              step={lengthStep}
              min={0}
              onChange={(v) => update({ x: toPoints(v, unit) })}
            />
            <NumberField
              label="Y"
              suffix={unit}
              value={roundForUnit(fromPoints(draft.y, unit), unit)}
              step={lengthStep}
              min={0}
              onChange={(v) => update({ y: toPoints(v, unit) })}
            />
          </div>
          <p className="text-[11px] leading-snug text-zinc-400">Top-left of the text, from the page&apos;s top-left.</p>
        </Section>

        <Section title="Typography">
          <SelectField
            label="Font"
            value={draft.fontFamily}
            options={FONT_OPTIONS}
            onChange={(fontFamily) => update({ fontFamily: fontFamily as StandardFontFamily })}
          />
          <div className="grid grid-cols-[88px_1fr] gap-2">
            <NumberField
              label="Size"
              suffix="pt"
              value={draft.fontSize}
              min={1}
              step={0.5}
              onChange={(fontSize) => update({ fontSize: Math.max(1, fontSize) })}
            />
            <SegmentedControl
              label="Align"
              value={draft.alignment}
              options={ALIGNMENTS}
              onChange={(alignment) => update({ alignment })}
            />
          </div>
        </Section>

        <Section title="Bounds">
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Max width"
              suffix={unit}
              value={draft.maxWidth ? roundForUnit(fromPoints(draft.maxWidth, unit), unit) : 0}
              step={lengthStep}
              min={0}
              onChange={(v) => update({ maxWidth: v > 0 ? toPoints(v, unit) : undefined })}
            />
            <NumberField
              label="Max height"
              suffix={unit}
              value={draft.maxHeight ? roundForUnit(fromPoints(draft.maxHeight, unit), unit) : 0}
              step={lengthStep}
              min={0}
              onChange={(v) => update({ maxHeight: v > 0 ? toPoints(v, unit) : undefined })}
            />
          </div>
          <NumberField
            label="Max characters per line"
            suffix="chars"
            value={draft.maxChars ?? 0}
            step={1}
            min={0}
            max={1000}
            onChange={(v) => update({ maxChars: v >= 1 ? Math.round(v) : undefined })}
          />
          <NumberField
            label="Line spacing"
            suffix={unit}
            value={draft.lineSpacing ? roundForUnit(fromPoints(draft.lineSpacing, unit), unit) : 0}
            step={lengthStep}
            min={0}
            onChange={(v) => update({ lineSpacing: v > 0 ? Math.max(1, toPoints(v, unit)) : undefined })}
          />
          <p className="text-[11px] leading-snug text-zinc-400">
            Line spacing is the distance between wrapped lines, to land each on a printed rule; 0 uses the font&apos;s
            natural spacing. 0 means unconstrained. Max characters moves text to the next line once a line reaches that many
            characters. Max width wraps words; max height caps the wrapped lines.
          </p>
        </Section>

        <Section title="Repeat">
          <Switch
            label="Repeat down"
            description="For lines like order items"
            checked={draft.group !== undefined}
            onChange={(on) =>
              update({ group: on ? createFieldGroup(groupKeys, draft.fontSize) : undefined, follow: undefined })
            }
          />
          {draft.group ? (
            <>
              <TextField
                label="Group key"
                mono
                value={draft.group.key}
                placeholder="orderItems"
                onChange={(key) => updateGroup({ key })}
              />
              {groupKeyProblem ? <p className="text-[11px] leading-snug text-red-600">{groupKeyProblem}</p> : null}
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Row spacing"
                  suffix={unit}
                  value={roundForUnit(fromPoints(draft.group.rowSpacing, unit), unit)}
                  step={lengthStep}
                  min={0.1}
                  onChange={(v) => updateGroup({ rowSpacing: Math.max(1, toPoints(v, unit)) })}
                />
                <NumberField
                  label="Max rows"
                  suffix="rows"
                  value={draft.group.maxRows ?? 0}
                  step={1}
                  min={0}
                  max={1000}
                  onChange={(v) => updateGroup({ maxRows: v >= 1 ? Math.round(v) : undefined })}
                />
              </div>
              <NumberField
                label="Rows to show in preview"
                suffix="rows"
                value={draft.group.previewRows}
                step={1}
                min={1}
                max={50}
                onChange={(v) => updateGroup({ previewRows: Math.min(50, Math.max(1, Math.round(v))) })}
              />
              <p className="text-[11px] leading-snug text-zinc-400">
                This field is row 1; the rest step down by the row spacing. The key is where the rows come from; write
                a path like order.orderItems if they live on an object. Group settings apply to every field in
                &ldquo;{draft.group.key}&rdquo;. Max rows 0 means no limit; more rows than that continue on another
                page. Preview rows are for demo only and aren&apos;t exported.
              </p>
            </>
          ) : groups.length > 0 ? (
            <>
              <SelectField
                label="Move down with rows"
                value={draft.follow?.key ?? FOLLOW_NONE}
                options={[
                  { value: FOLLOW_NONE, label: "Stay put" },
                  ...groups.map((g) => ({ value: g.key, label: g.key, hint: `${g.rowSpacing} pt rows` })),
                ]}
                onChange={(key) => {
                  const group = groups.find((g) => g.key === key);
                  update({ follow: group ? { key: group.key, baseRows: visibleRows(group) } : undefined });
                }}
              />
              {draft.follow ? (
                <>
                  <NumberField
                    label="Placed for rows"
                    suffix="rows"
                    value={draft.follow.baseRows}
                    step={1}
                    min={1}
                    max={1000}
                    onChange={(v) => update({ follow: { ...draft.follow!, baseRows: Math.min(1000, Math.max(1, Math.round(v))) } })}
                  />
                  <p className="text-[11px] leading-snug text-zinc-400">
                    For remarks or totals under the rows. It sits here when the group has this many rows; each extra row
                    pushes it down by the row spacing, and fewer rows pull it up. It prints once, on the last page.
                    Change the group&apos;s preview rows to see it move.
                  </p>
                </>
              ) : null}
            </>
          ) : null}
        </Section>

        <Section title="Output">
          <Switch
            label="Include in PDF and export"
            checked={draft.enabled}
            onChange={(enabled) => update({ enabled })}
          />
        </Section>
      </div>

      <div className="flex items-center gap-2 border-t border-zinc-200 bg-white px-4 py-3">
        <Button variant="ghost-danger" className="-ml-2" onClick={onDelete}>
          <Icon name="trash" size={15} />
          Delete
        </Button>
        <div className="flex-1" />
        <Button disabled={!dirty} onClick={() => setDraft(field)}>
          Discard
        </Button>
        <Button type="submit" variant="primary" disabled={!dirty || groupKeyProblem !== null}>
          Apply
        </Button>
      </div>
    </form>
  );
}

export function PropertiesPanel({
  fields,
  selectedField,
  selectedIds,
  unit,
  onSelectField,
  onChange,
  onDelete,
}: PropertiesPanelProps) {
  const samples = sampleValues(fields);
  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-zinc-200 bg-white">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h3 className="text-[13px] font-semibold tracking-tight text-zinc-900">Fields</h3>
        <span className="rounded-full bg-zinc-100 px-1.5 font-mono text-[10px] leading-4 text-zinc-500">
          {fields.length}
        </span>
      </div>

      {fields.length === 0 ? (
        <p className="px-4 pb-4 text-xs leading-relaxed text-zinc-400">
          No fields yet. Choose <span className="font-medium text-zinc-600">Add text</span>, then click on
          the page.
        </p>
      ) : (
        <ul className="flex max-h-56 flex-col gap-px overflow-y-auto px-2 pb-2">
          {fields.map((f) => {
            const active = selectedIds.includes(f.id);
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={(e) => onSelectField(f.id, e.shiftKey)}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                    active ? "bg-zinc-100" : "hover:bg-zinc-50"
                  } ${f.enabled ? "" : "opacity-50"}`}
                >
                  <Icon name="text" size={13} className="text-zinc-400" />
                  <span className="flex-1 truncate text-[13px] text-zinc-800">
                    {displayText(f, samples)}
                  </span>
                  <span className="max-w-24 truncate font-mono text-[10px] text-zinc-400">{f.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-t border-zinc-200" />

      {selectedField ? (
        <FieldForm
          key={JSON.stringify(selectedField)}
          field={selectedField}
          groupKeys={fields.flatMap((f) => (f.group ? [f.group.key] : []))}
          groups={fields.flatMap((f, i) => (f.group && fields.findIndex((o) => o.group?.key === f.group?.key) === i ? [f.group] : []))}
          unit={unit}
          onChange={onChange}
          onDelete={onDelete}
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
          <Icon name="cursor" size={18} className="text-zinc-300" />
          <p className="text-xs leading-relaxed text-zinc-400">
            {selectedIds.length > 1
              ? `${selectedIds.length} fields selected. Drag to move them together, use the align bar above the page, press ⌘G to group them, or press Delete to remove them.`
              : "Select a field to edit its properties."}
          </p>
        </div>
      )}
    </aside>
  );
}
