import Image from "next/image";
import { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject, useEffect, useRef, useState } from "react";
import { ImageFrame, LayoutConfig, TextField } from "@/lib/print-on-top/types";
import { displayText, sampleValues, wrapByChars } from "@/lib/print-on-top/field-text";
import { expandLinked, linkedIds } from "@/lib/print-on-top/linking";
import { canvasFollowOffset } from "@/lib/print-on-top/follow";
import { AlignMode, alignDeltas, Box, boxesIntersect, Guides, snapBox, unionBox } from "@/lib/print-on-top/snapping";
import { fromPoints, roundForUnit } from "@/lib/print-on-top/units";
import { resolveImageFrame } from "@/lib/print-on-top/image-frame";
import { FieldBox } from "./FieldBox";
import { ImageTransformer } from "./ImageTransformer";
import { Ruler, RULER_THICKNESS } from "./Ruler";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";

interface CanvasProps {
  containerRef: RefObject<HTMLDivElement | null>;
  layout: LayoutConfig;
  /** Displayable URL for the layout's reference image; null if it couldn't be loaded. */
  imageSrc: string | null;
  zoom: number;
  selectedFieldIds: string[];
  onSelectFields: (ids: string[]) => void;
  isPlacingField: boolean;
  onPlaceField: (xPt: number, yPt: number) => void;
  onCancelPlacing: () => void;
  isEditingImage: boolean;
  onStartImageEdit: () => void;
  onImageFrameChange: (frame: ImageFrame) => void;
  onImageFit: (mode: "contain" | "stretch") => void;
  onImageEditCancel: () => void;
  onImageEditDone: () => void;
  /** Saves the adjustment and locks the image in one step. */
  onImageLock: () => void;
  /** Called once per move or resize of the image, just before it changes, to record an undo step. */
  onImageDragStart: () => void;
  canUndoImage: boolean;
  canRedoImage: boolean;
  onImageUndo: () => void;
  onImageRedo: () => void;
  onImageDelete: () => void;
  onFieldDragStart: () => void;
  /** New absolute positions (points) for the fields being dragged. */
  onFieldsMove: (positions: Record<string, { x: number; y: number }>) => void;
  onFieldDragEnd: () => void;
  /** How far each field must move to align with the selected group. */
  onAlign: (deltas: Record<string, { dx: number; dy: number }>) => void;
  /** Makes the selected fields repeat down the page as a group. */
  onRepeatDown: () => void;
  /** Takes the selected fields out of their repeating group. */
  onStopRepeating: () => void;
  /** Groups the selected fields so they select and move together, like Canva. */
  onGroup: () => void;
  /** Splits the selected fields out of their editor group. */
  onUngroup: () => void;
}

/** How close (screen px) a dragged field must get to a guide before it snaps. */
const SNAP_THRESHOLD_PX = 6;
/** Pointer travel (px) before a press on empty page becomes a drag-select rather than a click. */
const MARQUEE_MIN_PX = 4;
/** Pointer travel (px) before a press on a field becomes a drag rather than a click. */
const DRAG_MIN_PX = 3;

const ALIGN_ACTIONS: { mode: AlignMode; icon: "alignLeft" | "alignCenter" | "alignRight" | "alignTop" | "alignMiddle" | "alignBottom"; label: string }[] = [
  { mode: "left", icon: "alignLeft", label: "Align left" },
  { mode: "center", icon: "alignCenter", label: "Align centers" },
  { mode: "right", icon: "alignRight", label: "Align right" },
  { mode: "top", icon: "alignTop", label: "Align top" },
  { mode: "middle", icon: "alignMiddle", label: "Align middles" },
  { mode: "bottom", icon: "alignBottom", label: "Align bottom" },
];

interface DragState {
  startX: number;
  startY: number;
  moved: boolean;
  fieldId: string;
  /** The pressed field was already part of a multi-selection; a plain click then narrows to just it. */
  narrowOnClick: boolean;
  origins: Record<string, { x: number; y: number }>;
  group: Box;
  others: Box[];
  zoom: number;
  pageWidthPt: number;
  pageHeightPt: number;
}

function isInsideFrame(frame: ImageFrame, xPt: number, yPt: number): boolean {
  return xPt >= frame.x && xPt <= frame.x + frame.width && yPt >= frame.y && yPt <= frame.y + frame.height;
}

export function Canvas({
  containerRef,
  layout,
  imageSrc,
  zoom,
  selectedFieldIds,
  onSelectFields,
  isPlacingField,
  onPlaceField,
  onCancelPlacing,
  isEditingImage,
  onStartImageEdit,
  onImageFrameChange,
  onImageFit,
  onImageEditCancel,
  onImageEditDone,
  onImageLock,
  onImageDragStart,
  canUndoImage,
  canRedoImage,
  onImageUndo,
  onImageRedo,
  onImageDelete,
  onFieldDragStart,
  onFieldsMove,
  onFieldDragEnd,
  onAlign,
  onRepeatDown,
  onStopRepeating,
  onGroup,
  onUngroup,
}: CanvasProps) {
  const [hoveringImage, setHoveringImage] = useState(false);
  const [guides, setGuides] = useState<Guides>({ xs: [], ys: [] });
  /** Top-left of the group being dragged, in points; null when not dragging. */
  const [dragReadout, setDragReadout] = useState<{ x: number; y: number } | null>(null);
  /** Drag-select rectangle in page pixels. */
  const [marquee, setMarquee] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const cleanupGesture = useRef<(() => void) | null>(null);
  /** Set when a drag-select just ended, so the click the browser fires afterwards doesn't clear the selection. */
  const suppressNextClick = useRef(false);

  // Drop any in-flight drag listeners if the canvas goes away mid-gesture.
  useEffect(() => () => cleanupGesture.current?.(), []);
  const { widthPt, heightPt, displayUnit } = layout.page;
  const pageWidthPx = widthPt * zoom;
  const pageHeightPx = heightPt * zoom;

  const soleSelectedField =
    selectedFieldIds.length === 1 ? (layout.fields.find((f) => f.id === selectedFieldIds[0]) ?? null) : null;
  const samples = sampleValues(layout.fields);
  const anySelectedGrouped = layout.fields.some((f) => f.linkId && selectedFieldIds.includes(f.id));
  const anySelectedRepeating = layout.fields.some((f) => f.group && selectedFieldIds.includes(f.id));
  const imageLocked = layout.background?.locked === true;
  const imageFrame = layout.background ? resolveImageFrame(widthPt, heightPt, layout.background) : null;
  const frameStyle = imageFrame
    ? {
        left: imageFrame.x * zoom,
        top: imageFrame.y * zoom,
        width: imageFrame.width * zoom,
        height: imageFrame.height * zoom,
      }
    : undefined;

  /** Every on-page field's box in points, measured from the DOM since text width isn't stored. */
  function measureFieldBoxes(): Record<string, Box> {
    const page = pageRef.current;
    const boxes: Record<string, Box> = {};
    if (!page) return boxes;
    const pageRect = page.getBoundingClientRect();
    page.querySelectorAll<HTMLElement>("[data-field-id]").forEach((el) => {
      const r = el.getBoundingClientRect();
      boxes[el.dataset.fieldId as string] = {
        x: (r.left - pageRect.left) / zoom,
        y: (r.top - pageRect.top) / zoom,
        width: r.width / zoom,
        height: r.height / zoom,
      };
    });
    return boxes;
  }

  /** Runs `onMove`/`onUp` for the rest of a pointer gesture, even if the pointer leaves the page. */
  function trackGesture(onMove: (e: PointerEvent) => void, onUp: () => void) {
    cleanupGesture.current?.();
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      cleanupGesture.current = null;
    };
    function handleUp() {
      stop();
      onUp();
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    cleanupGesture.current = stop;
  }

  function handleFieldPointerDown(e: ReactPointerEvent<HTMLDivElement>, field: TextField) {
    if (e.button !== 0) return;
    e.stopPropagation();

    // A grouped field always brings its group with it, whether it's picked, added or removed.
    const members = linkedIds(layout.fields, field.id);

    // Shift-click adds/removes a field (or its whole group) from the selection without moving anything.
    if (e.shiftKey) {
      onSelectFields(
        selectedFieldIds.includes(field.id)
          ? selectedFieldIds.filter((id) => !members.includes(id))
          : [...selectedFieldIds, ...members.filter((id) => !selectedFieldIds.includes(id))]
      );
      return;
    }

    const alreadySelected = selectedFieldIds.includes(field.id);
    const dragIds = alreadySelected ? selectedFieldIds : members;
    if (!alreadySelected) onSelectFields(dragIds);

    const boxes = measureFieldBoxes();
    const dragBoxes = dragIds.flatMap((id) => (boxes[id] ? [boxes[id]] : []));
    if (dragBoxes.length === 0) return;
    const drag: DragState = {
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      fieldId: field.id,
      narrowOnClick: alreadySelected && dragIds.length > 1,
      origins: Object.fromEntries(
        layout.fields.filter((f) => dragIds.includes(f.id)).map((f) => [f.id, { x: f.x, y: f.y }])
      ),
      group: unionBox(dragBoxes),
      others: Object.entries(boxes)
        .filter(([id]) => !dragIds.includes(id))
        .map(([, box]) => box),
      zoom,
      pageWidthPt: widthPt,
      pageHeightPt: heightPt,
    };
    onFieldDragStart();

    trackGesture(
      (ev) => {
        const dxPx = ev.clientX - drag.startX;
        const dyPx = ev.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dxPx, dyPx) < DRAG_MIN_PX) return;
        drag.moved = true;

        let dx = dxPx / drag.zoom;
        let dy = dyPx / drag.zoom;
        // Hold Alt/Option to move freely without snapping.
        if (ev.altKey) {
          setGuides({ xs: [], ys: [] });
        } else {
          const snap = snapBox(
            { ...drag.group, x: drag.group.x + dx, y: drag.group.y + dy },
            drag.others,
            { width: drag.pageWidthPt, height: drag.pageHeightPt },
            SNAP_THRESHOLD_PX / drag.zoom
          );
          dx += snap.dx;
          dy += snap.dy;
          setGuides(snap.guides);
        }

        // Keep every dragged field on the page.
        const maxX = Math.max(0, drag.pageWidthPt - 4);
        const maxY = Math.max(0, drag.pageHeightPt - 4);
        const origins = Object.values(drag.origins);
        dx = Math.max(Math.max(...origins.map((o) => -o.x)), Math.min(Math.min(...origins.map((o) => maxX - o.x)), dx));
        dy = Math.max(Math.max(...origins.map((o) => -o.y)), Math.min(Math.min(...origins.map((o) => maxY - o.y)), dy));

        setDragReadout({ x: drag.group.x + dx, y: drag.group.y + dy });
        onFieldsMove(
          Object.fromEntries(Object.entries(drag.origins).map(([id, o]) => [id, { x: o.x + dx, y: o.y + dy }]))
        );
      },
      () => {
        setGuides({ xs: [], ys: [] });
        setDragReadout(null);
        if (!drag.moved && drag.narrowOnClick) onSelectFields(members);
        onFieldDragEnd();
      }
    );
  }

  function handlePagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    // Fields stop propagation, so this is a press on empty page (or on the reference image).
    if (e.button !== 0 || isEditingImage || isPlacingField) return;
    const pageRect = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX - pageRect.left;
    const startY = e.clientY - pageRect.top;
    const base = e.shiftKey ? selectedFieldIds : [];
    const boxes = measureFieldBoxes();
    const maxX = pageRect.width;
    const maxY = pageRect.height;
    let moved = false;

    trackGesture(
      (ev) => {
        const curX = Math.min(Math.max(ev.clientX - pageRect.left, 0), maxX);
        const curY = Math.min(Math.max(ev.clientY - pageRect.top, 0), maxY);
        if (!moved && Math.hypot(curX - startX, curY - startY) < MARQUEE_MIN_PX) return;
        moved = true;
        const rect = {
          left: Math.min(startX, curX),
          top: Math.min(startY, curY),
          width: Math.abs(curX - startX),
          height: Math.abs(curY - startY),
        };
        setMarquee(rect);
        const area: Box = { x: rect.left / zoom, y: rect.top / zoom, width: rect.width / zoom, height: rect.height / zoom };
        const hits = Object.entries(boxes)
          .filter(([, box]) => boxesIntersect(area, box))
          .map(([id]) => id);
        onSelectFields(expandLinked(layout.fields, [...base, ...hits]));
      },
      () => {
        setMarquee(null);
        if (!moved) return;
        suppressNextClick.current = true;
        setTimeout(() => {
          suppressNextClick.current = false;
        }, 0);
      }
    );
  }

  function handleAlign(mode: AlignMode) {
    const boxes = measureFieldBoxes();
    const selected = Object.fromEntries(selectedFieldIds.flatMap((id) => (boxes[id] ? [[id, boxes[id]]] : [])));
    if (Object.keys(selected).length < 2) return;
    onAlign(alignDeltas(selected, mode));
  }

  function handlePageClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (suppressNextClick.current) return;
    // Clicks on the image itself are swallowed by the transformer, so this is a click outside it.
    if (isEditingImage) {
      onImageEditDone();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const xPt = (e.clientX - rect.left) / zoom;
    const yPt = (e.clientY - rect.top) / zoom;
    if (isPlacingField) {
      onPlaceField(xPt, yPt);
      return;
    }
    if (!e.shiftKey) onSelectFields([]);
    // Like Canva: clicking the image selects it and shows its resize handles.
    if (imageFrame && !imageLocked && isInsideFrame(imageFrame, xPt, yPt)) onStartImageEdit();
  }

  const isOverImage = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!imageFrame || imageLocked) return false;
    const rect = e.currentTarget.getBoundingClientRect();
    return isInsideFrame(imageFrame, (e.clientX - rect.left) / zoom, (e.clientY - rect.top) / zoom);
  };

  function formatCoord(pt: number): string {
    return roundForUnit(fromPoints(pt, displayUnit), displayUnit).toString();
  }

  return (
    <div className="relative min-w-0 flex-1">
      <div ref={containerRef} className="absolute inset-0 overflow-auto bg-zinc-100">
        <div className="grid min-h-full min-w-max place-items-center p-10">
          <div
            className="grid"
            style={{ gridTemplateColumns: `${RULER_THICKNESS}px auto`, gridTemplateRows: `${RULER_THICKNESS}px auto` }}
          >
            <div className="border-r border-b border-zinc-200 bg-white" />
            <Ruler
              orientation="horizontal"
              lengthPt={widthPt}
              scale={zoom}
              unit={displayUnit}
              markerPt={soleSelectedField?.x}
            />
            <Ruler
              orientation="vertical"
              lengthPt={heightPt}
              scale={zoom}
              unit={displayUnit}
              markerPt={soleSelectedField ? soleSelectedField.y + canvasFollowOffset(soleSelectedField, layout.fields) : undefined}
            />
            <div
              ref={pageRef}
              onPointerDown={handlePagePointerDown}
              onClick={handlePageClick}
              onMouseMove={(e) => {
                const over = !isPlacingField && !isEditingImage && isOverImage(e);
                if (over !== hoveringImage) setHoveringImage(over);
              }}
              onMouseLeave={() => setHoveringImage(false)}
              className="relative bg-white select-none shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_28px_-6px_rgba(0,0,0,0.12)] ring-1 ring-zinc-900/5"
              style={{
                width: pageWidthPx,
                height: pageHeightPx,
                cursor: isPlacingField ? "crosshair" : hoveringImage ? "pointer" : "default",
              }}
            >
              {layout.background ? (
                <>
                  {hoveringImage ? (
                    <div
                      className="pointer-events-none absolute z-10 outline-2 outline-blue-400/70 outline-solid"
                      style={frameStyle}
                    />
                  ) : null}
                  {/* While adjusting, show the part of the image that falls outside the page, faded. */}
                  {isEditingImage && imageSrc ? (
                    <div className="pointer-events-none absolute opacity-25" style={frameStyle}>
                      <Image
                        src={imageSrc}
                        alt=""
                        fill
                        unoptimized
                        draggable={false}
                        className="select-none"
                        style={{ objectFit: "fill" }}
                      />
                    </div>
                  ) : null}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    <div className="absolute" style={frameStyle}>
                      {imageSrc ? (
                        <Image
                          src={imageSrc}
                          alt="Form background reference"
                          fill
                          unoptimized
                          draggable={false}
                          className="select-none"
                          style={{ objectFit: "fill" }}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-50 text-xs text-zinc-400">
                          Image unavailable — try reloading
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-300">
                  <Icon name="image" size={28} />
                  <span className="text-xs text-zinc-400">Upload a scan of the form to trace over</span>
                </div>
              )}

              <div className={isEditingImage ? "pointer-events-none opacity-40" : undefined}>
                {/* Demo rows of repeating fields; the PDF preview also shows continuation pages. */}
                {layout.fields.flatMap((field) => {
                  const group = field.group;
                  if (!group || !field.enabled) return [];
                  const rows = Math.min(group.previewRows, group.maxRows ?? group.previewRows);
                  return Array.from({ length: Math.max(0, rows - 1) }, (_, i) => (
                    <FieldBox
                      key={`${field.id}-row${i + 1}`}
                      ghost
                      field={{ ...field, y: field.y + (i + 1) * group.rowSpacing }}
                      text={wrapByChars(displayText(field, samples), field.maxChars).join("\n")}
                      scale={zoom}
                      selected={false}
                    />
                  ));
                })}
                {layout.fields.map((field) => (
                  <FieldBox
                    key={field.id}
                    // Fields that follow a repeating group sit lower as the group's demo rows grow.
                    field={{ ...field, y: field.y + canvasFollowOffset(field, layout.fields) }}
                    text={wrapByChars(displayText(field, samples), field.maxChars).join("\n")}
                    scale={zoom}
                    selected={selectedFieldIds.includes(field.id)}
                    grouped={field.linkId !== undefined}
                    onPointerDown={(e) => handleFieldPointerDown(e, field)}
                    // Like Canva: double-click a grouped field to work on just that one.
                    onDoubleClick={() => onSelectFields([field.id])}
                  />
                ))}
              </div>

              {isEditingImage && imageFrame ? (
                <ImageTransformer
                  frame={imageFrame}
                  scale={zoom}
                  unit={displayUnit}
                  onChange={onImageFrameChange}
                  onDragStart={onImageDragStart}
                />
              ) : null}

              {guides.xs.map((x) => (
                <div
                  key={`gx${x}`}
                  className="pointer-events-none absolute top-0 z-10 h-full w-px bg-pink-500"
                  style={{ left: x * zoom }}
                />
              ))}
              {guides.ys.map((y) => (
                <div
                  key={`gy${y}`}
                  className="pointer-events-none absolute left-0 z-10 h-px w-full bg-pink-500"
                  style={{ top: y * zoom }}
                />
              ))}

              {marquee ? (
                <div
                  className="pointer-events-none absolute z-10 border border-blue-500 bg-blue-500/10"
                  style={marquee}
                />
              ) : null}

              {dragReadout ? (
                <div
                  className="pointer-events-none absolute z-10 rounded-md bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap text-white tabular-nums shadow-md"
                  style={{
                    left: dragReadout.x * zoom,
                    top: Math.max(0, dragReadout.y * zoom - 22),
                  }}
                >
                  {formatCoord(dragReadout.x)}, {formatCoord(dragReadout.y)} {displayUnit}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {isEditingImage ? (
        <div className="animate-pop-in absolute top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-zinc-200 bg-white py-1.5 pr-1.5 pl-3 text-[13px] whitespace-nowrap text-zinc-700 shadow-lg shadow-zinc-900/10">
          <span className="mr-2 flex items-center gap-2">
            <Icon name="crop" size={14} className="text-zinc-400" />
            Drag to move, handles to resize
            <span className="text-[11px] text-zinc-400">Shift = free resize</span>
          </span>
          <Button size="icon" variant="ghost" className="h-7 w-7" tooltip="Undo  ⌘Z" disabled={!canUndoImage} onClick={onImageUndo}>
            <Icon name="undo" size={14} />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" tooltip="Redo  ⇧⌘Z" disabled={!canRedoImage} onClick={onImageRedo}>
            <Icon name="redo" size={14} />
          </Button>
          <div className="mx-1 h-4 w-px bg-zinc-200" />
          <Button size="sm" variant="ghost" onClick={() => onImageFit("contain")}>
            Fit page
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onImageFit("stretch")}>
            Fill page
          </Button>
          <Button size="sm" variant="ghost-danger" onClick={onImageDelete}>
            <Icon name="trash" size={13} />
            Delete
          </Button>
          <div className="mx-1 h-4 w-px bg-zinc-200" />
          <Button size="sm" onClick={onImageEditCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={onImageLock}>
            <Icon name="lock" size={13} />
            Lock
          </Button>
          <Button size="sm" variant="primary" onClick={onImageEditDone}>
            Done
          </Button>
        </div>
      ) : null}

      {selectedFieldIds.length > 1 && !isEditingImage && !isPlacingField ? (
        <div className="animate-pop-in absolute top-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-zinc-200 bg-white py-1 pr-1 pl-3 text-[13px] whitespace-nowrap text-zinc-700 shadow-lg shadow-zinc-900/10">
          <span className="mr-2">{selectedFieldIds.length} selected</span>
          {ALIGN_ACTIONS.map(({ mode, icon, label }, i) => (
            <span key={mode} className="flex items-center gap-0.5">
              {i === 3 ? <span className="mx-1 h-4 w-px bg-zinc-200" /> : null}
              <Button size="icon" variant="ghost" className="h-7 w-7" tooltip={label} onClick={() => handleAlign(mode)}>
                <Icon name={icon} size={15} />
              </Button>
            </span>
          ))}
          <span className="mx-1 h-4 w-px bg-zinc-200" />
          <Button size="sm" variant="ghost" tooltip="Move and select these together  ⌘G" onClick={onGroup}>
            <Icon name="group" size={14} />
            Group
          </Button>
          {anySelectedGrouped ? (
            <Button size="sm" variant="ghost" tooltip="⇧⌘G" onClick={onUngroup}>
              Ungroup
            </Button>
          ) : null}
          <span className="mx-1 h-4 w-px bg-zinc-200" />
          <Button size="sm" variant="ghost" tooltip="Show these fields on every row" onClick={onRepeatDown}>
            <Icon name="repeatDown" size={14} />
            Repeat down
          </Button>
          {anySelectedRepeating ? (
            <Button size="sm" variant="ghost" onClick={onStopRepeating}>
              Stop repeating
            </Button>
          ) : null}
        </div>
      ) : null}

      {isPlacingField ? (
        <div className="animate-pop-in absolute top-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-zinc-200 bg-white py-1.5 pr-1.5 pl-3 text-[13px] text-zinc-700 shadow-lg shadow-zinc-900/10">
          <Icon name="cursor" size={14} className="text-zinc-400" />
          Click on the page to place text
          <Button size="sm" variant="secondary" onClick={onCancelPlacing}>
            Cancel
            <kbd className="font-mono text-[10px] text-zinc-400">Esc</kbd>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
