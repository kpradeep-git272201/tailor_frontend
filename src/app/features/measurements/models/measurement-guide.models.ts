/**
 * measurements/measurement-guides.json — the visual measurement guide: body figures
 * (SVG paths) and, per template field id, where it is measured. Adding an article needs
 * only data: its fields reuse the marks by id, `articles` overrides a field for one article.
 * The how-to text is the template field's `hint` (one source, no duplication).
 */
export type GuideView = 'front' | 'back';

export interface GuideFigureView {
  /** Body silhouette (SVG path in the figure's viewBox). */
  outline: string;
  head: { cx: number; cy: number; r: number } | null;
  /** Seams / centre lines (SVG paths). */
  details: string[];
}

export interface GuideFigure {
  label: string;
  viewBox: string;
  views: Partial<Record<GuideView, GuideFigureView>>;
}

/** A circumference (`loop`, an ellipse) or a length (`line`). */
export type GuideMark =
  | { figure: string; view: GuideView; shape: 'loop'; cx: number; cy: number; rx: number; ry: number }
  | { figure: string; view: GuideView; shape: 'line'; x1: number; y1: number; x2: number; y2: number };

export interface MeasurementGuideConfig {
  version: number;
  figures: Record<string, GuideFigure>;
  /** Field id → mark. */
  marks: Record<string, GuideMark>;
  /** articleId → field id → mark (overrides `marks`). */
  articles: Record<string, Record<string, GuideMark>>;
}

/** The mark of a field for an article, or null when the field has no illustration (e.g. fit). */
export function guideMark(config: MeasurementGuideConfig | null, articleId: string, fieldId: string): GuideMark | null {
  if (!config) return null;
  return config.articles[articleId]?.[fieldId] ?? config.marks[fieldId] ?? null;
}
