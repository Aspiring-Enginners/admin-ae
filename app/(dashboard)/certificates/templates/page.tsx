"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Eye,
  ImageUp,
  Italic,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DesignerCanvas } from "@/components/certificates/DesignerCanvas";
import {
  certificateService,
  type CertificateTemplate,
} from "@/lib/services/certificate.service";
import { handleApiError } from "@/lib/services/api.client";
import {
  FIELD_META,
  FIELD_ORDER,
  clamp01,
  type TemplateField,
  type TemplateFieldKey,
  type TemplateFontFamily,
  type TemplateTextAlign,
} from "@/lib/certificate-layout";

interface Draft {
  id: string | null;
  name: string;
  imageSrc: string | null;
  imageWidth: number;
  imageHeight: number;
  /** set when a new background was chosen but not saved yet */
  pendingImageBase64: string | null;
  fields: TemplateField[];
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  imageSrc: null,
  imageWidth: 1414,
  imageHeight: 1000,
  pendingImageBase64: null,
  fields: [],
};

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the image file"));
    reader.readAsDataURL(file);
  });

const readImageSize = (src: string) =>
  new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("This file is not a readable image"));
    img.src = src;
  });

export default function CertificateDesignerPage() {
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [dirty, setDirty] = useState(false);
  const [selectedKey, setSelectedKey] = useState<TemplateFieldKey | null>(null);
  const [busy, setBusy] = useState<null | "save" | "preview" | "activate" | string>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const selectedField = draft.fields.find((f) => f.key === selectedKey) ?? null;
  const activeTemplate = templates.find((t) => t.isActive) ?? null;
  const isDraftActive = Boolean(draft.id && activeTemplate?._id === draft.id);

  // ─── Data ────────────────────────────────────────────────────────────────

  const fetchTemplates = useCallback(async () => {
    try {
      setLoadingList(true);
      setTemplates(await certificateService.listCertificateTemplates());
    } catch (error) {
      toast.error(handleApiError(error));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void fetchTemplates();
  }, [fetchTemplates]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const confirmDiscard = () => !dirty || confirm("Discard unsaved changes to this design?");

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const updateField = useCallback((key: TemplateFieldKey, patch: Partial<TemplateField>) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)),
    }));
    setDirty(true);
  }, []);

  const removeField = useCallback((key: TemplateFieldKey) => {
    setDraft((prev) => ({ ...prev, fields: prev.fields.filter((f) => f.key !== key) }));
    setSelectedKey((current) => (current === key ? null : current));
    setDirty(true);
  }, []);

  const addField = (key: TemplateFieldKey) => {
    if (draft.fields.some((f) => f.key === key)) {
      setSelectedKey(key);
      return;
    }
    updateDraft({ fields: [...draft.fields, { key, ...FIELD_META[key].defaults }] });
    setSelectedKey(key);
  };

  // ─── Keyboard: arrows nudge, Delete removes ─────────────────────────────

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selectedKey) return;
      const target = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable) return;
      const field = draft.fields.find((f) => f.key === selectedKey);
      if (!field) return;
      const step = e.shiftKey ? 0.01 : 0.002;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (moves[e.key]) {
        e.preventDefault();
        const [dx, dy] = moves[e.key];
        updateField(selectedKey, { x: clamp01(field.x + dx), y: clamp01(field.y + dy) });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeField(selectedKey);
      } else if (e.key === "Escape") {
        setSelectedKey(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedKey, draft.fields, updateField, removeField]);

  // ─── Actions ─────────────────────────────────────────────────────────────

  const handleFile = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(file.type)) {
      toast.error("Please upload a PNG, JPG or WebP image");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Image is larger than 8 MB – export it at a smaller size");
      return;
    }
    try {
      const dataUrl = await readFile(file);
      const size = await readImageSize(dataUrl);
      const isNew = !draft.imageSrc;
      updateDraft({
        imageSrc: dataUrl,
        imageWidth: size.width,
        imageHeight: size.height,
        pendingImageBase64: dataUrl,
        name: draft.name || file.name.replace(/\.[^.]+$/, ""),
        // Start a new design with the two fields every certificate needs
        fields: isNew && draft.fields.length === 0
          ? (["userName", "courseName"] as TemplateFieldKey[]).map((key) => ({ key, ...FIELD_META[key].defaults }))
          : draft.fields,
      });
      if (isNew) setSelectedKey("userName");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load image");
    }
  };

  const openTemplate = (template: CertificateTemplate) => {
    if (!confirmDiscard()) return;
    if (template.mode !== "image") {
      toast.info("Only image designs can be edited here. You can still set this template as active.");
      return;
    }
    setDraft({
      id: template._id,
      name: template.name,
      imageSrc: template.backgroundImageUrl ?? null,
      imageWidth: template.imageWidth ?? 1200,
      imageHeight: template.imageHeight ?? 850,
      pendingImageBase64: null,
      fields: template.fields ?? [],
    });
    setSelectedKey(null);
    setDirty(false);
  };

  const newDesign = () => {
    if (!confirmDiscard()) return;
    setDraft(EMPTY_DRAFT);
    setSelectedKey(null);
    setDirty(false);
  };

  /** Create or update. Returns the saved template id. */
  const save = async (silent = false): Promise<string | null> => {
    if (!draft.imageSrc) {
      toast.error("Upload a certificate design first");
      return null;
    }
    if (!draft.fields.some((f) => f.key === "userName")) {
      toast.error("Add the learner name to the design before saving");
      return null;
    }
    const name = draft.name.trim() || "Untitled design";
    try {
      let saved: CertificateTemplate;
      if (draft.id) {
        saved = await certificateService.updateCertificateTemplate(draft.id, {
          name,
          fields: draft.fields,
          backgroundImageBase64: draft.pendingImageBase64 ?? undefined,
        });
      } else {
        saved = await certificateService.createCertificateTemplate({
          name,
          mode: "image",
          backgroundImageBase64: draft.pendingImageBase64 ?? undefined,
          fields: draft.fields,
        });
      }
      setDraft((prev) => ({
        ...prev,
        id: saved._id,
        name: saved.name,
        imageSrc: saved.backgroundImageUrl ?? prev.imageSrc,
        imageWidth: saved.imageWidth ?? prev.imageWidth,
        imageHeight: saved.imageHeight ?? prev.imageHeight,
        pendingImageBase64: null,
      }));
      setDirty(false);
      if (!silent) toast.success("Design saved");
      void fetchTemplates();
      return saved._id;
    } catch (error) {
      toast.error(handleApiError(error));
      return null;
    }
  };

  const handleSave = async () => {
    setBusy("save");
    await save();
    setBusy(null);
  };

  const handlePreview = async () => {
    setBusy("preview");
    try {
      // A new design or a replaced background must be uploaded before the server can render it
      const id = !draft.id || draft.pendingImageBase64 ? await save(true) : draft.id;
      if (!id) return;
      setPreviewSrc(await certificateService.previewCertificateTemplate(id, draft.fields));
    } catch (error) {
      toast.error(handleApiError(error));
    } finally {
      setBusy(null);
    }
  };

  const handleActivate = async (id: string | null = draft.id) => {
    setBusy(id ? `activate-${id}` : "activate");
    try {
      let targetId = id;
      if (!targetId || (targetId === draft.id && dirty)) targetId = await save(true);
      if (!targetId) return;
      await certificateService.activateCertificateTemplate(targetId);
      toast.success("New certificates will now use this design");
      await fetchTemplates();
    } catch (error) {
      toast.error(handleApiError(error));
    } finally {
      setBusy(null);
    }
  };

  const handleResetDefault = async () => {
    if (!confirm("Stop using custom designs and go back to the built-in certificate?")) return;
    setBusy("reset");
    try {
      await certificateService.resetDefaultCertificateTemplate();
      toast.success("New certificates will use the built-in design");
      await fetchTemplates();
    } catch (error) {
      toast.error(handleApiError(error));
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (template: CertificateTemplate) => {
    if (!confirm(`Delete "${template.name}"? This cannot be undone.`)) return;
    setBusy(`delete-${template._id}`);
    try {
      await certificateService.deleteCertificateTemplate(template._id);
      toast.success("Design deleted");
      if (draft.id === template._id) {
        setDraft(EMPTY_DRAFT);
        setDirty(false);
        setSelectedKey(null);
      }
      await fetchTemplates();
    } catch (error) {
      toast.error(handleApiError(error));
    } finally {
      setBusy(null);
    }
  };

  const placedKeys = useMemo(() => new Set(draft.fields.map((f) => f.key)), [draft.fields]);

  // ─── UI ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      {/* Top bar */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Certificate Designer</h1>
          <p className="truncate text-sm text-gray-600">
            Upload your design, drag the fields where they belong, preview, then set it live.
          </p>
        </div>
        <Input
          value={draft.name}
          onChange={(e) => updateDraft({ name: e.target.value })}
          placeholder="Design name"
          className="w-48 bg-white"
          disabled={!draft.imageSrc}
          aria-label="Design name"
        />
        <Button variant="outline" onClick={() => void handlePreview()} disabled={!draft.imageSrc || busy !== null}>
          {busy === "preview" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
          Preview
        </Button>
        <Button variant="outline" onClick={() => void handleSave()} disabled={!draft.imageSrc || busy !== null || (!dirty && Boolean(draft.id))}>
          {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {dirty || !draft.id ? "Save" : "Saved"}
        </Button>
        <Button
          onClick={() => void handleActivate()}
          disabled={!draft.imageSrc || busy !== null || (isDraftActive && !dirty)}
        >
          {busy?.startsWith("activate") ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-2 h-4 w-4" />
          )}
          {isDraftActive && !dirty ? "In use" : "Use for new certificates"}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Canvas */}
        <div className="min-w-0">
          <DesignerCanvas
            imageSrc={draft.imageSrc}
            imageWidth={draft.imageWidth}
            imageHeight={draft.imageHeight}
            fields={draft.fields}
            selectedKey={selectedKey}
            onSelect={setSelectedKey}
            onMove={(key, x, y) => updateField(key, { x, y })}
            onFile={(file) => void handleFile(file)}
          />
          {draft.imageSrc ? (
            <p className="mt-2 text-xs text-gray-500">
              Drag to move. Arrow keys nudge (Shift for bigger steps), Delete removes the selected field.
              Sample text is shown – each learner&apos;s details replace it. {draft.imageWidth}×{draft.imageHeight}px.
            </p>
          ) : null}
        </div>

        {/* Tools */}
        <aside className="space-y-4">
          <Panel title="Fields">
            <div className="space-y-1">
              {FIELD_ORDER.map((key) => {
                const placed = placedKeys.has(key);
                const selected = selectedKey === key;
                return (
                  <div
                    key={key}
                    className={`flex items-center justify-between rounded-md px-2 py-1.5 text-sm ${
                      selected ? "bg-blue-50 text-blue-900" : placed ? "text-gray-900" : "text-gray-500"
                    }`}
                  >
                    <button
                      type="button"
                      className="flex-1 text-left disabled:cursor-not-allowed"
                      disabled={!draft.imageSrc}
                      onClick={() => (placed ? setSelectedKey(key) : addField(key))}
                    >
                      {FIELD_META[key].label}
                    </button>
                    {placed ? (
                      <button
                        type="button"
                        aria-label={`Remove ${FIELD_META[key].label}`}
                        className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                        onClick={() => removeField(key)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Add ${FIELD_META[key].label}`}
                        className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
                        disabled={!draft.imageSrc}
                        onClick={() => addField(key)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>

          {selectedField ? (
            <Panel title={FIELD_META[selectedField.key].label}>
              {selectedField.key === "qr" ? (
                <SliderRow
                  label="Size"
                  value={selectedField.size ?? 0.1}
                  min={0.04}
                  max={0.3}
                  step={0.005}
                  format={(v) => `${Math.round(v * draft.imageWidth)}px`}
                  onChange={(size) => updateField(selectedField.key, { size })}
                />
              ) : (
                <div className="space-y-4">
                  <div>
                    <Label className="mb-1.5 block text-xs text-gray-600">Font</Label>
                    <Segmented<TemplateFontFamily>
                      value={selectedField.fontFamily ?? "serif"}
                      options={[
                        { value: "serif", label: "Serif" },
                        { value: "sans", label: "Sans" },
                        { value: "mono", label: "Mono" },
                      ]}
                      onChange={(fontFamily) => updateField(selectedField.key, { fontFamily })}
                    />
                  </div>

                  <SliderRow
                    label="Size"
                    value={selectedField.fontSize ?? 0.03}
                    min={0.006}
                    max={0.12}
                    step={0.001}
                    format={(v) => `${Math.round(v * draft.imageWidth)}px`}
                    onChange={(fontSize) => updateField(selectedField.key, { fontSize })}
                  />

                  <div className="flex items-center gap-2">
                    <div className="flex gap-1">
                      <IconToggle
                        label="Bold"
                        active={Boolean(selectedField.bold)}
                        onClick={() => updateField(selectedField.key, { bold: !selectedField.bold })}
                      >
                        <Bold className="h-4 w-4" />
                      </IconToggle>
                      <IconToggle
                        label="Italic"
                        active={Boolean(selectedField.italic)}
                        onClick={() => updateField(selectedField.key, { italic: !selectedField.italic })}
                      >
                        <Italic className="h-4 w-4" />
                      </IconToggle>
                    </div>
                    <div className="ml-auto flex gap-1">
                      {(
                        [
                          ["left", AlignLeft],
                          ["center", AlignCenter],
                          ["right", AlignRight],
                        ] as [TemplateTextAlign, typeof AlignLeft][]
                      ).map(([align, Icon]) => (
                        <IconToggle
                          key={align}
                          label={`Align ${align}`}
                          active={(selectedField.align ?? "center") === align}
                          onClick={() => updateField(selectedField.key, { align })}
                        >
                          <Icon className="h-4 w-4" />
                        </IconToggle>
                      ))}
                    </div>
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs text-gray-600">Colour</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={selectedField.color ?? "#1a1a2e"}
                        onChange={(e) => updateField(selectedField.key, { color: e.target.value })}
                        className="h-9 w-12 cursor-pointer rounded border border-gray-200 bg-white p-0.5"
                        aria-label="Text colour"
                      />
                      <Input
                        value={selectedField.color ?? "#1a1a2e"}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          if (/^#[0-9a-fA-F]{6}$/.test(v)) updateField(selectedField.key, { color: v });
                        }}
                        className="h-9 font-mono text-sm"
                        maxLength={7}
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="field-prefix" className="mb-1.5 block text-xs text-gray-600">
                      Text before value
                    </Label>
                    <Input
                      id="field-prefix"
                      value={selectedField.prefix ?? ""}
                      onChange={(e) =>
                        updateField(selectedField.key, { prefix: e.target.value.slice(0, 40) || undefined })
                      }
                      placeholder='e.g. "Certificate No: "'
                      className="h-9 text-sm"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs text-gray-600">Lines</Label>
                    <Segmented<"1" | "2" | "3">
                      value={String(selectedField.maxLines ?? 1) as "1" | "2" | "3"}
                      options={[
                        { value: "1", label: "1 line" },
                        { value: "2", label: "2 lines" },
                        { value: "3", label: "3 lines" },
                      ]}
                      onChange={(v) => updateField(selectedField.key, { maxLines: Number(v) })}
                    />
                  </div>

                  <SliderRow
                    label="Max width"
                    hint="Text wraps onto the allowed lines, then shrinks to fit"
                    value={selectedField.maxWidth ?? 0.8}
                    min={0.1}
                    max={1}
                    step={0.01}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(maxWidth) => updateField(selectedField.key, { maxWidth })}
                  />
                </div>
              )}

              <div className="mt-4 flex gap-2 border-t border-gray-100 pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => updateField(selectedField.key, { x: 0.5 })}
                >
                  Centre horizontally
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => removeField(selectedField.key)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Panel>
          ) : null}

          {draft.imageSrc ? (
            <Panel title="Background">
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                <ImageUp className="h-4 w-4" />
                Replace image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                    e.target.value = "";
                  }}
                />
              </label>
              <p className="mt-2 text-xs text-gray-500">
                Field positions are kept. Use an image with the same proportions.
              </p>
            </Panel>
          ) : null}

          <Panel
            title="Saved designs"
            action={
              <button
                type="button"
                onClick={newDesign}
                className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
              >
                <Plus className="h-3.5 w-3.5" /> New
              </button>
            }
          >
            {loadingList ? (
              <div className="flex justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
              </div>
            ) : (
              <div className="space-y-1">
                {templates.length === 0 ? (
                  <p className="text-sm text-gray-500">No designs yet.</p>
                ) : null}
                {templates.map((template) => (
                  <div
                    key={template._id}
                    className={`group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                      draft.id === template._id ? "bg-gray-100" : "hover:bg-gray-50"
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => openTemplate(template)}
                    >
                      <span className="block truncate text-gray-900">{template.name}</span>
                      <span className="block text-xs text-gray-500">
                        {template.isActive ? "Used for new certificates" : template.mode === "image" ? "Image design" : `${template.mode} template`}
                      </span>
                    </button>
                    {!template.isActive ? (
                      <button
                        type="button"
                        className="rounded p-1 text-gray-400 hover:bg-white hover:text-gray-800"
                        aria-label={`Use ${template.name}`}
                        title="Use for new certificates"
                        disabled={busy !== null}
                        onClick={() => void handleActivate(template._id)}
                      >
                        {busy === `activate-${template._id}` ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                      </button>
                    ) : null}
                    {!template.isActive ? (
                      <button
                        type="button"
                        className="rounded p-1 text-gray-400 hover:bg-white hover:text-red-600"
                        aria-label={`Delete ${template.name}`}
                        title="Delete"
                        disabled={busy !== null}
                        onClick={() => void handleDelete(template)}
                      >
                        {busy === `delete-${template._id}` ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            {activeTemplate ? (
              <button
                type="button"
                onClick={() => void handleResetDefault()}
                disabled={busy !== null}
                className="mt-3 flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Go back to the built-in design
              </button>
            ) : (
              <p className="mt-3 text-xs text-gray-500">New certificates currently use the built-in design.</p>
            )}
          </Panel>
        </aside>
      </div>

      <Dialog open={Boolean(previewSrc)} onOpenChange={(open) => !open && setPreviewSrc(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Preview</DialogTitle>
            <DialogDescription>
              Rendered by the server exactly as learners will receive it, using sample details.
            </DialogDescription>
          </DialogHeader>
          {previewSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewSrc} alt="Certificate preview" className="w-full rounded-md ring-1 ring-gray-200" />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Small sidebar building blocks ──────────────────────────────────────────

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SliderRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <Label className="text-xs text-gray-600">{label}</Label>
        <span className="font-mono text-xs text-gray-500">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-600"
        aria-label={label}
      />
      {hint ? <p className="mt-1 text-xs text-gray-400">{hint}</p> : null}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-md bg-gray-100 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`rounded px-2 py-1 text-sm ${
            value === option.value ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function IconToggle({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={`rounded-md border p-1.5 ${
        active ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-600 hover:bg-gray-50"
      }`}
    >
      {children}
    </button>
  );
}
