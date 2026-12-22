import type { ApparelSettings } from './apparel.ts';

export type ChartType = 'color' | 'knit' | 'crochet';
export type DocType = ChartType | 'apparel' | 'paper';
export type ReadingMode = 'flat' | 'round';
export type ColorTechnique = 'knit' | 'tapestry' | 'filet';

export interface Point { x: number; y: number }
export interface Rect { left: number; right: number; top: number; bottom: number }
export interface Box { x: number; y: number; width: number; height: number }

export interface PaletteColor { id: string; name: string; hex: string }
export type Cells = Record<number, string>;
export interface Gauge { stitches: number; rows: number }
export type ColorBorder = Rect;

interface DocBase { id: string; title: string }

export interface ColorGrid {
  type: 'color';
  width: number;
  height: number;
  cells: Cells;
  palette: PaletteColor[];
  mirror?: boolean;
  colorTechnique?: ColorTechnique;
  colorReading?: ReadingMode;
  colorBorder?: ColorBorder;
  gauge?: Gauge | null;
  filetGauge?: Gauge | null;
}
export interface ColorDoc extends DocBase, ColorGrid {}

export interface KnitDoc extends DocBase {
  type: 'knit';
  width: number;
  height: number;
  cells: Cells;
  palette: PaletteColor[];
  mirror?: boolean;
  knitColors?: Cells;
  knitReading?: ReadingMode;
}

export interface SymbolPath { kind: 'pen' | 'line' | 'circle'; points: Point[] }
export interface CustomSymbol { id?: string; name: string; paths: SymbolPath[] }
export type LibrarySymbol = CustomSymbol & { id: string };

export interface CrochetMark {
  x: number;
  y: number;
  angle: number;
  symbol: string;
  round?: number;
  joinId?: string;
  joinType?: string;
  custom?: CustomSymbol;
}
export type MotifMark = Omit<CrochetMark, 'round'>;
export interface CrochetMotif { id: string; name: string; marks: MotifMark[] }
export interface LayerState { hidden?: boolean; locked?: boolean }
export interface CrochetNumbers { visible?: boolean; interval?: number; offset?: number }

export interface CrochetDoc extends DocBase {
  type: 'crochet';
  marks: CrochetMark[];
  rings: number;
  width?: number;
  height?: number;
  roundCenterY?: number;
  flatRowNumbers?: Record<number, number>;
  crochetLayers?: Record<string, LayerState>;
  crochetNumbers?: CrochetNumbers;
}

export interface ApparelVersion { id: string; time: string; settings: ApparelSettings }
export interface ApparelDoc extends DocBase {
  type: 'apparel';
  apparel: ApparelSettings;
  apparelVersions: ApparelVersion[];
}

export interface TextBlock { id: string; type: 'text'; text: string }
export interface ImageBlock { id: string; type: 'image'; src: string }
export interface ChartBlock { id: string; type: 'chart'; source: string; snapshot: ChartDoc }
export type PaperBlock = TextBlock | ImageBlock | ChartBlock;
export interface PaperDoc extends DocBase {
  type: 'paper';
  blocks: PaperBlock[];
  language?: string;
}

export type GridDoc = ColorDoc | KnitDoc;
export type ChartDoc = GridDoc | CrochetDoc;
export type Doc = ChartDoc | ApparelDoc | PaperDoc;
export interface DocByType {
  color: ColorDoc;
  knit: KnitDoc;
  crochet: CrochetDoc;
  apparel: ApparelDoc;
  paper: PaperDoc;
}

export interface CrochetLibrary { symbols?: LibrarySymbol[]; motifs?: CrochetMotif[] }
export interface Workspace {
  docs: Doc[];
  selected: string | null;
  crochetLibrary?: CrochetLibrary;
}

export interface ErrorResult { error: string }
