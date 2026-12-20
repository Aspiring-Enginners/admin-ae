/**
 * Certificate designer layout model.
 * Mirrors the backend (aspiringengineers_backend/src/modules/certificates/utils/template-layout.ts)
 * so what the admin sees on the canvas matches the generated PNG. Keep the two in sync.
 */

export type TemplateFieldKey =
  | "userName"
  | "courseName"
  | "issuedDate"
  | "duration"
  | "startDate"
  | "endDate"
  | "skillsList"
  | "certificateNumber"
  | "certificateId"
  | "institutionName"
  | "qr";

export type TemplateFontFamily = "serif" | "sans" | "mono";
export type TemplateTextAlign = "left" | "center" | "right";

/** Geometry is relative (0–1) to the image; fontSize/maxWidth/size are fractions of image width. */
export interface TemplateField {
  key: TemplateFieldKey;
  x: number;
  y: number;
  fontSize?: number;
  color?: string;
  fontFamily?: TemplateFontFamily;
  bold?: boolean;
  italic?: boolean;
  align?: TemplateTextAlign;
  maxWidth?: number;
  /** wrap onto up to this many lines (1–3) */
  maxLines?: number;
  /** fixed text printed before the value, e.g. "Certificate No: " */
  prefix?: string;
  size?: number;
}

export const FIELD_META: Record<
  TemplateFieldKey,
  { label: string; sample: string; defaults: Omit<TemplateField, "key"> }
> = {
  userName: {
    label: "Learner name",
    sample: "Ayushman Rana",
    defaults: { x: 0.5, y: 0.45, fontSize: 0.045, color: "#1f2937", fontFamily: "serif", bold: true, align: "center", maxWidth: 0.6 },
  },
  courseName: {
    label: "Course",
    sample: "Machine Learning",
    defaults: { x: 0.5, y: 0.56, fontSize: 0.024, color: "#374151", fontFamily: "sans", align: "center", maxWidth: 0.7 },
  },
  duration: {
    label: "Duration",
    sample: "20 December 2026 – 20 January 2027",
    defaults: { x: 0.5, y: 0.62, fontSize: 0.014, color: "#4b5563", fontFamily: "sans", align: "center", maxWidth: 0.7 },
  },
  startDate: {
    label: "Start date",
    sample: "20 December 2026",
    defaults: { x: 0.42, y: 0.62, fontSize: 0.014, color: "#1f2937", fontFamily: "serif", align: "center", maxWidth: 0.22 },
  },
  endDate: {
    label: "End date",
    sample: "20 January 2027",
    defaults: { x: 0.65, y: 0.62, fontSize: 0.014, color: "#1f2937", fontFamily: "serif", align: "center", maxWidth: 0.22 },
  },
  skillsList: {
    label: "Skills",
    sample:
      "Python, NumPy, Pandas, Data Visualization, Machine Learning Algorithms, Deep Learning Basics, Scikit-learn, TensorFlow, and Model Deployment.",
    defaults: { x: 0.5, y: 0.66, fontSize: 0.016, color: "#1f2937", fontFamily: "serif", bold: true, align: "center", maxWidth: 0.85, maxLines: 2 },
  },
  institutionName: {
    label: "Institution",
    sample: "Haldia Institute of Technology",
    defaults: { x: 0.5, y: 0.51, fontSize: 0.018, color: "#374151", fontFamily: "sans", align: "center", maxWidth: 0.7 },
  },
  issuedDate: {
    label: "Issue date",
    sample: "20 December 2026",
    defaults: { x: 0.2, y: 0.85, fontSize: 0.014, color: "#1f2937", fontFamily: "serif", align: "center", maxWidth: 0.3 },
  },
  certificateNumber: {
    label: "Certificate no.",
    sample: "TAE-MLE-2026-000001",
    defaults: { x: 0.5, y: 0.85, fontSize: 0.013, color: "#1f2937", fontFamily: "mono", align: "center", maxWidth: 0.4, prefix: "Certificate No: " },
  },
  certificateId: {
    label: "Verification ID",
    sample: "TAE-ABCDEFGHJKLM",
    defaults: { x: 0.5, y: 0.89, fontSize: 0.011, color: "#4b5563", fontFamily: "mono", align: "center", maxWidth: 0.4 },
  },
  qr: {
    label: "QR code",
    sample: "",
    defaults: { x: 0.87, y: 0.82, size: 0.1 },
  },
};

export const FIELD_ORDER: TemplateFieldKey[] = [
  "userName",
  "courseName",
  "duration",
  "startDate",
  "endDate",
  "skillsList",
  "institutionName",
  "issuedDate",
  "certificateNumber",
  "certificateId",
  "qr",
];

/**
 * Browser font stacks. The backend renders with the Liberation fonts, which are
 * metric-compatible with Times New Roman / Arial / Courier New, so widths match.
 */
export const FONT_STACKS_CSS: Record<TemplateFontFamily, string> = {
  serif: '"Liberation Serif", "Times New Roman", Times, serif',
  sans: '"Liberation Sans", Arial, Helvetica, sans-serif',
  mono: '"Liberation Mono", "Courier New", Courier, monospace',
};

const AVG_CHAR_WIDTH: Record<TemplateFontFamily, number> = { serif: 0.5, sans: 0.55, mono: 0.6 };

/** Same shrink-to-fit rule as the backend: long text shrinks to maxWidth, never below 45%. */
export function fitFontSize(text: string, field: TemplateField, imageWidth: number): number {
  const base = (field.fontSize ?? 0.03) * imageWidth;
  const maxWidth = (field.maxWidth ?? 0.8) * imageWidth;
  const perChar = AVG_CHAR_WIDTH[field.fontFamily ?? "serif"] * (field.bold ? 1.07 : 1);
  const estimated = text.length * base * perChar;
  if (estimated <= maxWidth) return base;
  return Math.max(base * 0.45, maxWidth / (text.length * perChar));
}

export const LINE_HEIGHT = 1.25;

/** Same wrapping rule as the backend's layoutText(). */
export function layoutText(
  text: string,
  field: TemplateField,
  imageWidth: number
): { fontSize: number; lines: string[] } {
  const maxLines = Math.min(Math.max(field.maxLines ?? 1, 1), 3);
  if (maxLines === 1) return { fontSize: fitFontSize(text, field, imageWidth), lines: [text] };

  const base = (field.fontSize ?? 0.03) * imageWidth;
  const maxWidth = (field.maxWidth ?? 0.8) * imageWidth;
  const perChar = AVG_CHAR_WIDTH[field.fontFamily ?? "serif"] * (field.bold ? 1.07 : 1);
  const words = text.split(/\s+/).filter(Boolean);

  const wrap = (fontSize: number) => {
    const limit = maxWidth / (fontSize * perChar);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length <= limit || !current) current = next;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  for (let fontSize = base; fontSize >= base * 0.45; fontSize *= 0.95) {
    const lines = wrap(fontSize);
    if (lines.length <= maxLines) return { fontSize, lines };
  }
  const fontSize = base * 0.45;
  const lines = wrap(fontSize);
  return { fontSize, lines: [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(" ")] };
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
