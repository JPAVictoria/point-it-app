"use client";

import { useEffect, useRef, useState } from "react";
import {
  BackgroundImage,
  ImageFrame,
  LayoutConfig,
  PageSize,
  TextField as TextFieldModel,
} from "@/lib/print-on-top/types";
import { createFieldGroup, createLinkId, createTextField, duplicateTextFields } from "@/lib/print-on-top/factory";
import { linkedIds } from "@/lib/print-on-top/linking";
import { emptyFrameHistory, FrameHistory, FrameValue, recordFrame, redoFrame, undoFrame } from "@/lib/print-on-top/frame-history";
import { clampZoom, computeFitZoom, ZOOM_STEP } from "@/lib/print-on-top/zoom";
import { findPreset } from "@/lib/print-on-top/paper-sizes";
import { formatDimensions } from "@/lib/print-on-top/units";
import { fitImageFrame } from "@/lib/print-on-top/image-frame";
import { renderLayoutPreview } from "@/lib/print-on-top/pdf-renderer";
import { printPdf } from "@/lib/print-on-top/print-pdf";
import { checkImageFile, LoadedImage, loadImage, makeThumbnail, uploadToSignedUrl } from "@/lib/print-on-top/image-upload";
import { createImageUploadAction } from "@/app/actions/layouts";
import { useLayoutHistory } from "./useLayoutHistory";
import { Toolbar } from "./Toolbar";
import { Canvas } from "./Canvas";
import { PropertiesPanel } from "./PropertiesPanel";
import { PageSizeDialog } from "./PageSizeDialog";
import { ExportDialog } from "./ExportDialog";
import { useAutosave } from "./useAutosave";
import { Button } from "./ui/Button";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { RULER_THICKNESS } from "./Ruler";
import { HelpDialog } from "./HelpDialog";
import { isTypingTarget } from "./shortcuts";

const NUDGE_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The copied field. Module-level so it survives opening another layout in the
 * same tab; `pastes` counts pastes since the copy so each one lands offset
 * from the last instead of stacking.
 */
let fieldClipboard: { fields: TextFieldModel[]; pastes: number } | null = null;

/** Canvas padding (p-10 on each side) plus the ruler, subtracted before fitting the page. */
const CANVAS_CHROME_PX = 80 + RULER_THICKNESS;

function fitZoomFor(container: HTMLElement, pageWidthPt: number, pageHeightPt: number): number {
  return computeFitZoom(
    container.clientWidth - CANVAS_CHROME_PX,
    container.clientHeight - CANVAS_CHROME_PX,
    pageWidthPt,
    pageHeightPt
  );
}

interface EditorProps {
  initialLayout: LayoutConfig;
  /** Signed URL of the stored reference image, if the layout has one. */
  initialImageUrl: string | null;
}

export function Editor({ initialLayout, initialImageUrl }: EditorProps) {
  const history = useLayoutHistory(initialLayout);
  const { layout } = history;
  const autosave = useAutosave(layout);

  /**
   * Displayable URL per storage path: the signed URL from the server, or a
   * local object URL for images uploaded in this session. Kept for every path
   * seen so undoing back to an earlier image still shows it.
   */
  const [imageSrcs, setImageSrcs] = useState<Record<string, string>>(() =>
    initialLayout.background && initialImageUrl ? { [initialLayout.background.storagePath]: initialImageUrl } : {}
  );
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [selectedFieldIdsState, setSelectedFieldIds] = useState<string[]>([]);
  const [isPlacingField, setIsPlacingField] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pageSizeOpen, setPageSizeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"remove-image" | "delete-field" | null>(null);
  /** Layout as it was when "Adjust image" started; restored on Cancel. Non-null while adjusting. */
  const [imageEditSnapshot, setImageEditSnapshot] = useState<LayoutConfig | null>(null);
  const isEditingImage = imageEditSnapshot !== null;
  /** Undo/redo steps for moves and resizes made during this "Adjust image" session. */
  const [imageSteps, setImageSteps] = useState<FrameHistory>(emptyFrameHistory);

  const canvasContainerRef = useRef<HTMLDivElement>(null);

  // Ids can go stale after undo or delete, so only keep ones that still exist.
  const selectedFieldIds = selectedFieldIdsState.filter((id) => layout.fields.some((f) => f.id === id));
  const selectedFields = layout.fields.filter((f) => selectedFieldIds.includes(f.id));
  /** The properties panel edits one field at a time. */
  const selectedField = selectedFields.length === 1 ? selectedFields[0] : null;
  const { widthPt, heightPt, displayUnit } = layout.page;
  const imageSrc = layout.background ? imageSrcs[layout.background.storagePath] ?? null : null;
  const pageLabel = findPreset(widthPt, heightPt)?.name ?? formatDimensions(widthPt, heightPt, displayUnit);

  // The browser tab shows the layout name.
  useEffect(() => {
    document.title = `${layout.name} · Print-on-Top Layout Editor`;
  }, [layout.name]);

  // Refit whenever the page dimensions change (first load, apply page size, load layout, undo).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const container = canvasContainerRef.current;
      if (container) setZoom(fitZoomFor(container, widthPt, heightPt));
    });
    return () => cancelAnimationFrame(frame);
  }, [widthPt, heightPt]);

  function handleStartImageEdit() {
    if (!layout.background || layout.background.locked || isEditingImage) return;
    setSelectedFieldIds([]);
    setIsPlacingField(false);
    history.beginGesture();
    setImageEditSnapshot(layout);
    setImageSteps(emptyFrameHistory);
  }

  function setImageFrame(frame: FrameValue) {
    history.setLive((current) =>
      current.background ? { ...current, background: { ...current.background, frame } } : current
    );
  }

  /** Remember the image's position before it changes, so ⌘Z can put it back. */
  function recordImageStep() {
    setImageSteps((steps) => recordFrame(steps, layout.background?.frame));
  }

  function handleImageUndo() {
    const result = undoFrame(imageSteps, layout.background?.frame);
    if (!result) return;
    setImageSteps(result.history);
    setImageFrame(result.frame);
  }

  function handleImageRedo() {
    const result = redoFrame(imageSteps, layout.background?.frame);
    if (!result) return;
    setImageSteps(result.history);
    setImageFrame(result.frame);
  }

  function handleToggleImageLock() {
    if (!layout.background || isEditingImage) return;
    history.commit((current) =>
      current.background
        ? { ...current, background: { ...current.background, locked: current.background.locked ? undefined : true } }
        : current
    );
  }

  /** Keeps the adjustment and locks the image, as a single undo step. */
  function handleImageLockFromEdit() {
    history.setLive((current) =>
      current.background ? { ...current, background: { ...current.background, locked: true } } : current
    );
    handleImageEditDone();
  }

  function handleImageFrameChange(frame: ImageFrame) {
    history.setLive((current) =>
      current.background ? { ...current, background: { ...current.background, frame } } : current
    );
  }

  function handleImageFit(mode: BackgroundImage["fitMode"]) {
    recordImageStep();
    history.setLive((current) =>
      current.background
        ? {
            ...current,
            background: {
              ...current.background,
              frame: fitImageFrame(current.page.widthPt, current.page.heightPt, current.background, mode),
            },
          }
        : current
    );
  }

  /** Commits the whole adjustment as a single undo step. */
  function handleImageEditDone() {
    history.endGesture();
    setImageEditSnapshot(null);
    setImageSteps(emptyFrameHistory);
  }

  /** Keeps any adjustment made so far (so Cancel in the confirm leaves it intact), then asks to remove the image. */
  function handleDeleteImageFromEdit() {
    handleImageEditDone();
    setConfirm("remove-image");
  }

  function handleImageEditCancel() {
    if (imageEditSnapshot) history.setLive(() => imageEditSnapshot);
    history.endGesture();
    setImageEditSnapshot(null);
    setImageSteps(emptyFrameHistory);
  }

  const anyDialogOpen = pageSizeOpen || exportOpen || helpOpen || confirm !== null;

  /**
   * Canva-style shortcuts. "Mod" accepts both ⌘ (Mac) and Ctrl (Windows).
   * Dialogs handle their own keys, and while typing in an input the browser's
   * native text editing (including its own undo) wins.
   */
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (anyDialogOpen || e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (isEditingImage) {
        // ⌘Z / ⌘⇧Z step through the moves and resizes made since "Adjust image" started.
        if (mod && (key === "z" || key === "y")) {
          e.preventDefault();
          if (key === "y" || e.shiftKey) handleImageRedo();
          else handleImageUndo();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          handleImageEditCancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          handleImageEditDone();
        } else if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          handleDeleteImageFromEdit();
        }
        return;
      }

      if (e.key === "Escape" && isPlacingField) {
        setIsPlacingField(false);
        return;
      }
      if (isTypingTarget(e.target)) return;

      if (mod) {
        if (key === "z") history[e.shiftKey ? "redo" : "undo"]();
        else if (key === "y") history.redo();
        else if (key === "s") autosave.saveNow();
        else if (key === "p") handlePrintPreview();
        else if (key === "a") setSelectedFieldIds(layout.fields.filter((f) => f.enabled).map((f) => f.id));
        else if (key === "d") handleDuplicateSelected();
        else if (key === "g") {
          if (selectedFields.length < 2) return;
          if (e.shiftKey) handleUngroupSelected();
          else handleGroupSelected();
        }
        else if (key === "c") {
          if (selectedFields.length === 0) return;
          fieldClipboard = { fields: selectedFields, pastes: 0 };
        } else if (key === "v") {
          if (!fieldClipboard) return;
          handlePasteField(fieldClipboard);
        }
        else if (key === "=" || key === "+") setZoom((z) => clampZoom(z + ZOOM_STEP));
        else if (key === "-") setZoom((z) => clampZoom(z - ZOOM_STEP));
        else if (key === "0") handleZoomFit();
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;

      if (e.key === "Escape") setSelectedFieldIds([]);
      else if (e.key === "?") setHelpOpen(true);
      else if (key === "t") setIsPlacingField(true);
      else if ((e.key === "Delete" || e.key === "Backspace") && selectedFields.length > 0) setConfirm("delete-field");
      else if (NUDGE_KEYS[e.key] && selectedFields.length > 0) {
        const [dx, dy] = NUDGE_KEYS[e.key];
        const step = e.shiftKey ? 10 : 1;
        handleMoveSelectedBy(dx * step, dy * step);
      } else return;
      e.preventDefault();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  function addCopies(sources: TextFieldModel[], offsetPt: number) {
    const copies = duplicateTextFields(sources, offsetPt, layout.fields.map((f) => f.name));
    history.commit((current) => ({ ...current, fields: [...current.fields, ...copies] }));
    setSelectedFieldIds(copies.map((c) => c.id));
  }

  function handleDuplicateSelected() {
    if (selectedFields.length === 0) return;
    addCopies(selectedFields, 10);
  }

  function handlePasteField(clipboard: NonNullable<typeof fieldClipboard>) {
    clipboard.pastes += 1;
    addCopies(clipboard.fields, clipboard.pastes * 10);
  }

  /**
   * Uploads the image and a thumbnail straight to Supabase Storage through
   * signed URLs, then points the layout at them. The layout only changes once
   * both uploads succeed, so autosave never stores a path to a missing file.
   */
  async function handleUploadImage(file: File) {
    if (uploadProgress !== null || layout.background?.locked) return;
    const problem = checkImageFile(file);
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setUploadProgress(0);
    let loaded: LoadedImage | null = null;
    try {
      loaded = await loadImage(file);
      const [thumbnail, targets] = await Promise.all([
        makeThumbnail(loaded),
        createImageUploadAction(layout.id, file.type),
      ]);
      if (!targets.ok) throw new Error(targets.error);

      await uploadToSignedUrl(targets.data.image.signedUrl, file, file.type, (p) => setUploadProgress(p * 0.95));
      await uploadToSignedUrl(targets.data.thumbnail.signedUrl, thumbnail, "image/jpeg");

      const { naturalWidthPx, naturalHeightPx, objectUrl } = loaded;
      setImageSrcs((srcs) => ({ ...srcs, [targets.data.image.path]: objectUrl }));
      history.commit((current) => ({
        ...current,
        background: {
          storagePath: targets.data.image.path,
          thumbnailPath: targets.data.thumbnail.path,
          naturalWidthPx,
          naturalHeightPx,
          fitMode: "contain",
        },
      }));
    } catch (err) {
      if (loaded) URL.revokeObjectURL(loaded.objectUrl);
      setError(err instanceof Error ? err.message : "Failed to upload the image.");
    } finally {
      setUploadProgress(null);
    }
  }

  /** Renders the layout (text only) and opens the browser print dialog, like oboda-app's print-on-tops. */
  async function handlePrintPreview() {
    if (isPreparingPrint) return;
    setIsPreparingPrint(true);
    try {
      printPdf(await renderLayoutPreview(layout));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate the PDF.");
    } finally {
      setIsPreparingPrint(false);
    }
  }

  function handleRemoveImage() {
    if (layout.background?.locked) return;
    history.commit((current) => ({ ...current, background: null }));
  }

  function handlePlaceField(xPt: number, yPt: number) {
    const field = createTextField(xPt, yPt, layout.fields.map((f) => f.name));
    history.commit((current) => ({ ...current, fields: [...current.fields, field] }));
    setSelectedFieldIds([field.id]);
    setIsPlacingField(false);
  }

  function handleDeleteSelected() {
    if (selectedFieldIds.length === 0) return;
    history.commit((current) => ({
      ...current,
      fields: current.fields.filter((f) => !selectedFieldIds.includes(f.id)),
    }));
    setSelectedFieldIds([]);
  }

  function handleFieldPropertyChange(patch: Partial<TextFieldModel>) {
    if (!selectedField) return;
    const oldGroupKey = selectedField.group?.key;
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) => {
        if (f.id === selectedField.id) return { ...f, ...patch };
        // Every field in a repeating group carries the same group settings, so a change reaches all of them.
        if (oldGroupKey && patch.group && f.group?.key === oldGroupKey) return { ...f, group: patch.group };
        // Fields that follow the group keep following it if its key is renamed.
        if (oldGroupKey && patch.group && patch.group.key !== oldGroupKey && f.follow?.key === oldGroupKey) {
          return { ...f, follow: { ...f.follow, key: patch.group.key } };
        }
        return f;
      }),
    }));
  }

  function handleRepeatSelected() {
    if (selectedFields.length === 0) return;
    const group = createFieldGroup(
      layout.fields.flatMap((f) => (f.group ? [f.group.key] : [])),
      Math.max(...selectedFields.map((f) => f.fontSize))
    );
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) => (selectedFieldIds.includes(f.id) ? { ...f, group } : f)),
    }));
  }

  function handleStopRepeating() {
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) => (selectedFieldIds.includes(f.id) ? { ...f, group: undefined } : f)),
    }));
  }

  /** Moves every selected field by the same amount, as one undo step. */
  function handleMoveSelectedBy(dx: number, dy: number) {
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) =>
        selectedFieldIds.includes(f.id) ? { ...f, x: Math.max(0, f.x + dx), y: Math.max(0, f.y + dy) } : f
      ),
    }));
  }

  /** Live (not yet in history) positions while dragging; the canvas wraps the drag in a gesture. */
  function handleFieldsMove(positions: Record<string, { x: number; y: number }>) {
    history.setLive((current) => ({
      ...current,
      fields: current.fields.map((f) => (positions[f.id] ? { ...f, ...positions[f.id] } : f)),
    }));
  }

  function handleAlign(deltas: Record<string, { dx: number; dy: number }>) {
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) =>
        deltas[f.id] ? { ...f, x: Math.max(0, f.x + deltas[f.id].dx), y: Math.max(0, f.y + deltas[f.id].dy) } : f
      ),
    }));
  }

  function handleSelectFromList(id: string, additive: boolean) {
    const members = linkedIds(layout.fields, id);
    setSelectedFieldIds((ids) =>
      !additive
        ? members
        : ids.includes(id)
          ? ids.filter((i) => !members.includes(i))
          : [...ids, ...members.filter((m) => !ids.includes(m))]
    );
  }

  /** Groups the selected fields so they select and move together (a new group replaces any they were in). */
  function handleGroupSelected() {
    if (selectedFields.length < 2) return;
    const linkId = createLinkId();
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) => (selectedFieldIds.includes(f.id) ? { ...f, linkId } : f)),
    }));
  }

  function handleUngroupSelected() {
    history.commit((current) => ({
      ...current,
      fields: current.fields.map((f) => (selectedFieldIds.includes(f.id) ? { ...f, linkId: undefined } : f)),
    }));
  }

  function handleApplyPage(page: PageSize, fitMode: BackgroundImage["fitMode"] | null) {
    history.commit((current) => ({
      ...current,
      page,
      // Picking a different fit mode drops any manual adjustment so the choice takes effect.
      background:
        current.background && fitMode && !current.background.locked
          ? {
              ...current.background,
              fitMode,
              frame: fitMode === current.background.fitMode ? current.background.frame : undefined,
            }
          : current.background,
    }));
  }

  function handleRenameLayout(name: string) {
    history.setLive((current) => ({ ...current, name }));
  }

  function handleZoomFit() {
    const container = canvasContainerRef.current;
    if (!container) return;
    setZoom(fitZoomFor(container, widthPt, heightPt));
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <Toolbar
        layoutName={layout.name}
        saveStatus={autosave.status}
        uploadProgress={uploadProgress}
        onRenameLayout={handleRenameLayout}
        pageLabel={pageLabel}
        hasBackground={layout.background !== null}
        onUploadImage={handleUploadImage}
        onRemoveImage={() => setConfirm("remove-image")}
        isEditingImage={isEditingImage}
        onAdjustImage={handleStartImageEdit}
        isImageLocked={layout.background?.locked === true}
        onToggleImageLock={handleToggleImageLock}
        isPlacingField={isPlacingField}
        onToggleAddField={() => setIsPlacingField((v) => !v)}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={history.undo}
        onRedo={history.redo}
        zoom={zoom}
        onZoomIn={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
        onZoomOut={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
        onZoomReset={() => setZoom(1)}
        onZoomFit={handleZoomFit}
        onOpenPageSize={() => setPageSizeOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        isPreparingPrint={isPreparingPrint}
        onPrintPreview={handlePrintPreview}
        onOpenHelp={() => setHelpOpen(true)}
      />

      {autosave.status === "conflict" ? (
        <div className="flex items-center justify-between gap-4 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <span>
            Someone saved this layout from another tab or device. Your latest changes aren&apos;t saved yet.
          </span>
          <span className="flex shrink-0 gap-2">
            <Button size="sm" onClick={() => window.location.reload()}>
              Reload theirs
            </Button>
            <Button size="sm" variant="primary" onClick={autosave.overwrite}>
              Overwrite with mine
            </Button>
          </span>
        </div>
      ) : null}

      {autosave.error && (autosave.status === "retrying" || autosave.status === "failed") ? (
        <div className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
          {autosave.error}
          {autosave.status === "retrying" ? " Retrying in a few seconds…" : null}
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
          {error}
          <button
            type="button"
            className="cursor-pointer font-medium hover:underline"
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <Canvas
          containerRef={canvasContainerRef}
          layout={layout}
          imageSrc={imageSrc}
          zoom={zoom}
          selectedFieldIds={selectedFieldIds}
          onSelectFields={setSelectedFieldIds}
          isPlacingField={isPlacingField}
          onPlaceField={handlePlaceField}
          onCancelPlacing={() => setIsPlacingField(false)}
          isEditingImage={isEditingImage}
          onStartImageEdit={handleStartImageEdit}
          onImageFrameChange={handleImageFrameChange}
          onImageFit={handleImageFit}
          onImageEditCancel={handleImageEditCancel}
          onImageEditDone={handleImageEditDone}
          onImageLock={handleImageLockFromEdit}
          onImageDragStart={recordImageStep}
          canUndoImage={imageSteps.past.length > 0}
          canRedoImage={imageSteps.future.length > 0}
          onImageUndo={handleImageUndo}
          onImageRedo={handleImageRedo}
          onImageDelete={handleDeleteImageFromEdit}
          onFieldDragStart={history.beginGesture}
          onFieldsMove={handleFieldsMove}
          onFieldDragEnd={history.endGesture}
          onAlign={handleAlign}
          onRepeatDown={handleRepeatSelected}
          onStopRepeating={handleStopRepeating}
          onGroup={handleGroupSelected}
          onUngroup={handleUngroupSelected}
        />
        <PropertiesPanel
          fields={layout.fields}
          selectedField={selectedField}
          selectedIds={selectedFieldIds}
          unit={displayUnit}
          onSelectField={handleSelectFromList}
          onChange={handleFieldPropertyChange}
          onDelete={() => setConfirm("delete-field")}
        />
      </div>

      <PageSizeDialog
        open={pageSizeOpen}
        onClose={() => setPageSizeOpen(false)}
        page={layout.page}
        background={layout.background}
        onApply={handleApplyPage}
      />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} layout={layout} />

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />

      <ConfirmDialog
        open={confirm === "remove-image"}
        title="Remove reference image?"
        message="Field positions are kept. You can undo this."
        confirmLabel="Remove"
        tone="danger"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          handleRemoveImage();
          setConfirm(null);
        }}
      />

      <ConfirmDialog
        open={confirm === "delete-field"}
        title={selectedFields.length > 1 ? `Delete ${selectedFields.length} fields?` : "Delete field?"}
        message={
          selectedField ? (
            <>
              <span className="font-medium text-zinc-900">{selectedField.sampleValue || selectedField.label}</span>{" "}
              will be removed from the layout. You can undo this.
            </>
          ) : selectedFields.length > 1 ? (
            <>The selected fields will be removed from the layout. You can undo this.</>
          ) : null
        }
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          handleDeleteSelected();
          setConfirm(null);
        }}
      />
    </div>
  );
}
