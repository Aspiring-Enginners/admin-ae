"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, Upload } from "lucide-react";
import {
  FIELD_META,
  FONT_STACKS_CSS,
  LINE_HEIGHT,
  clamp01,
  layoutText,
  type TemplateField,
  type TemplateFieldKey,
} from "@/lib/certificate-layout";

interface DesignerCanvasProps {
  imageSrc: string | null;
  imageWidth: number;
  imageHeight: number;
  fields: TemplateField[];
  selectedKey: TemplateFieldKey | null;
  onSelect: (key: TemplateFieldKey | null) => void;
  onMove: (key: TemplateFieldKey, x: number, y: number) => void;
  onFile: (file: File) => void;
}

const SNAP = 0.008;

/**
 * The big certificate canvas: shows the uploaded design at its real aspect ratio
 * and lets the admin drag fields into place. Positions are stored relative (0–1).
 */
export function DesignerCanvas({
  imageSrc,
  imageWidth,
  imageHeight,
  fields,
  selectedKey,
  onSelect,
  onMove,
  onFile,
}: DesignerCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [displayWidth, setDisplayWidth] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [guide, setGuide] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const drag = useRef<{
    key: TemplateFieldKey;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  // Track the rendered width so font sizes scale exactly like the final PNG
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setDisplayWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [imageSrc]);

  const handlePointerDown = (event: React.PointerEvent, field: TemplateField) => {
    event.preventDefault();
    event.stopPropagation();
    onSelect(field.key);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = {
      key: field.key,
      startX: event.clientX,
      startY: event.clientY,
      originX: field.x,
      originY: field.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const state = drag.current;
    const rect = frameRef.current?.getBoundingClientRect();
    if (!state || !rect) return;
    let x = clamp01(state.originX + (event.clientX - state.startX) / rect.width);
    let y = clamp01(state.originY + (event.clientY - state.startY) / rect.height);
    // Snap to the horizontal / vertical centre lines
    const snapV = Math.abs(x - 0.5) < SNAP;
    const snapH = Math.abs(y - 0.5) < SNAP;
    if (snapV) x = 0.5;
    if (snapH) y = 0.5;
    setGuide({ v: snapV, h: snapH });
    onMove(state.key, x, y);
  };

  const endDrag = () => {
    drag.current = null;
    setGuide({ v: false, h: false });
  };

  if (!imageSrc) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onFile(file);
        }}
        onClick={() => fileRef.current?.click()}
        className={`flex aspect-[1.414] w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-colors ${
          dragOver ? "border-blue-500 bg-blue-50" : "border-gray-300 bg-white hover:border-gray-400"
        }`}
      >
        <Upload className="mb-4 h-10 w-10 text-gray-400" />
        <p className="text-lg font-medium text-gray-900">Drop your certificate design here</p>
        <p className="mt-1 text-sm text-gray-500">
          or click to browse. PNG, JPG or WebP – export it from Canva, Figma or Photoshop with the
          name and date areas left blank.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = "";
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={frameRef}
      className="relative w-full select-none overflow-hidden rounded-lg shadow-sm ring-1 ring-gray-200"
      style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}
      onPointerDown={() => onSelect(null)}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt="Certificate design"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {guide.v ? <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-pink-500" /> : null}
      {guide.h ? <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-pink-500" /> : null}

      {displayWidth > 0 &&
        fields.map((field) => {
          const selected = field.key === selectedKey;
          const meta = FIELD_META[field.key];
          const left = `${field.x * 100}%`;
          const top = `${field.y * 100}%`;

          if (field.key === "qr") {
            const size = (field.size ?? 0.1) * displayWidth;
            return (
              <div
                key={field.key}
                onPointerDown={(e) => handlePointerDown(e, field)}
                className={`absolute flex cursor-move items-center justify-center bg-white ${
                  selected ? "outline outline-2 outline-blue-600" : "outline outline-1 outline-dashed outline-gray-400"
                }`}
                style={{ left, top, width: size, height: size, transform: "translate(-50%, -50%)" }}
              >
                <QrCode className="h-3/4 w-3/4 text-gray-800" strokeWidth={1.25} />
                {selected ? <FieldTag label={meta.label} /> : null}
              </div>
            );
          }

          const { fontSize, lines } = layoutText(`${field.prefix ?? ""}${meta.sample}`, field, displayWidth);
          const translateX = field.align === "left" ? "0" : field.align === "right" ? "-100%" : "-50%";
          return (
            <div
              key={field.key}
              onPointerDown={(e) => handlePointerDown(e, field)}
              className={`absolute cursor-move whitespace-nowrap px-0.5 ${
                selected
                  ? "outline outline-2 outline-blue-600"
                  : "outline-1 outline-dashed outline-transparent hover:outline-gray-400"
              }`}
              style={{
                left,
                top,
                transform: `translate(${translateX}, -50%)`,
                fontSize,
                lineHeight: lines.length > 1 ? LINE_HEIGHT : 1,
                textAlign: field.align ?? "center",
                fontFamily: FONT_STACKS_CSS[field.fontFamily ?? "serif"],
                fontWeight: field.bold ? 700 : 400,
                fontStyle: field.italic ? "italic" : "normal",
                color: field.color ?? "#1a1a2e",
              }}
            >
              {lines.map((line, i) => (
                <span key={i} className="block">
                  {line}
                </span>
              ))}
              {selected ? <FieldTag label={meta.label} /> : null}
            </div>
          );
        })}
    </div>
  );
}

function FieldTag({ label }: { label: string }) {
  return (
    <span
      className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-medium leading-none text-white"
      style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif", fontStyle: "normal" }}
    >
      {label}
    </span>
  );
}
