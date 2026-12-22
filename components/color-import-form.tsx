import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { drawChart } from '../lib/chart';
import { COLOR_GRID_MAX, COLOR_GRID_MIN, suggestedImageGrid, imageToColorGrid, textToColorGrid } from '../lib/color-import';
import { COLOR_LIMIT, makeDoc } from '../lib/patterns';
import Icon from './icon';
import type { ColorDoc, ColorGrid } from '../lib/types';

type ImportSource = 'image' | 'text';
type GridSize = { width: number | string; height: number | string };

function GridPreview({ grid }: { grid: ColorGrid }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const context = canvas.current.getContext('2d')!;
    context.clearRect(0, 0, 360, 170);
    drawChart(context, grid, { x: 6, y: 6, width: 348, height: 158 }, { axes: false });
  }, [grid]);
  return (
    <div className="color-import-preview" aria-label="변환 미리보기">
      <canvas ref={canvas} width={360} height={170} role="img" aria-label={grid.width + '코 × ' + grid.height + '단 미리보기'} />
      <div className="color-import-preview-meta">
        <span>{grid.width}코 × {grid.height}단 · {grid.palette.length}색</span>
        <div className="color-import-preview-colors">
          {grid.palette.map(color => <span key={color.id} title={color.hex} style={{ background: color.hex }} />)}
        </div>
      </div>
    </div>
  );
}

export default function ColorImportForm({ onImport, onCancel }: { onImport: (doc: ColorDoc) => void; onCancel: () => void }) {
  const [source, setSource] = useState<ImportSource>('image');
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [fileError, setFileError] = useState('');
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [ink, setInk] = useState('#386858');
  const [maxColors, setMaxColors] = useState(6);
  const [sizes, setSizes] = useState<Record<ImportSource, GridSize>>({ image: { width: 32, height: 32 }, text: { width: 32, height: 24 } });

  useEffect(() => {
    if (!file) return;
    let live = true;
    const url = URL.createObjectURL(file);
    const photo = new Image();
    photo.src = url;
    photo.decode().then(() => {
      if (!live) return;
      setImage(photo);
      setLoading(false);
      setSizes(current => ({ ...current, image: suggestedImageGrid(photo) }));
    }, () => {
      if (!live) return;
      setFileError('이미지를 열 수 없습니다. PNG, JPG 또는 WebP 파일을 선택하세요.');
      setLoading(false);
    });
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file]);

  const { width, height } = sizes[source];
  const w = Number(width);
  const h = Number(height);
  const validSize = [w, h].every(number => Number.isInteger(number) && number >= COLOR_GRID_MIN && number <= COLOR_GRID_MAX);
  const result = useMemo((): { grid?: ColorGrid; error?: string } => {
    if (!validSize || (source === 'image' ? !image : !text.trim())) return {};
    try {
      return { grid: source === 'image' ? imageToColorGrid(image!, w, h, maxColors) : textToColorGrid(text, w, h, ink) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  }, [source, image, text, ink, maxColors, w, h, validSize]);

  const updateSize = (dimension: keyof GridSize, value: string) => setSizes(current => ({
    ...current,
    [source]: { ...current[source], [dimension]: value },
  }));

  function chooseFile(next: File | undefined) {
    setImage(null);
    setFile(null);
    setFileError('');
    setLoading(false);
    if (!next) return;
    if (next.size > 35 * 1024 * 1024) {
      setFileError('35MB 이하의 이미지를 선택하세요.');
    } else if (next.type === 'image/svg+xml' || /\.svgz?$/i.test(next.name)) {
      setFileError('PNG, JPG 또는 WebP 같은 이미지 파일을 선택하세요.');
    } else {
      setFile(next);
      setLoading(true);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result.grid) return;
    const name = source === 'image' ? file!.name.replace(/\.[^.]+$/, '') : text.trim().replace(/\s+/g, ' ');
    const title = [...name].slice(0, 36).join('');
    onImport({ ...makeDoc('color', title ? title + ' · 배색 도안' : '가져온 배색 도안'), ...result.grid });
  }

  const error = (source === 'image' && fileError) || result.error;
  return (
    <form className="color-import-form" onSubmit={submit}>
      <div className="color-import-switch" role="group" aria-label="변환 원본">
        <button type="button" aria-pressed={source === 'image'} onClick={() => setSource('image')}><Icon name="image" size={16} />이미지</button>
        <button type="button" aria-pressed={source === 'text'} onClick={() => setSource('text')}><Icon name="pencil" size={16} />글자</button>
      </div>
      <div hidden={source !== 'image'}>
        <label>이미지 파일
          <input type="file" accept="image/*" onChange={event => chooseFile(event.currentTarget.files![0])} />
        </label>
      </div>
      {source === 'text' && <label>격자로 만들 글자
        <textarea rows={2} value={text} placeholder="꽃, LOVE처럼 격자로 만들 글자" onChange={event => setText(event.target.value)} />
      </label>}
      <div className="color-import-settings">
        <label>코 수
          <input type="number" value={width} min={COLOR_GRID_MIN} max={COLOR_GRID_MAX} required
            disabled={source === 'image' && loading} onChange={event => updateSize('width', event.target.value)} />
        </label>
        <label>단 수
          <input type="number" value={height} min={COLOR_GRID_MIN} max={COLOR_GRID_MAX} required
            disabled={source === 'image' && loading} onChange={event => updateSize('height', event.target.value)} />
        </label>
        {source === 'image' ? <label>최대 색상 수
          <select value={maxColors} onChange={event => setMaxColors(Number(event.target.value))}>
            {Array.from({ length: COLOR_LIMIT }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count}색</option>)}
          </select>
        </label> : <label>글자색
          <input type="color" value={ink} onChange={event => setInk(event.target.value)} />
        </label>}
      </div>
      {!validSize && <p className="color-import-error" role="alert">코 수와 단 수는 2~80 사이로 입력하세요.</p>}
      {error && <p className="color-import-error" role="alert">{error}</p>}
      {source === 'image' && loading && <p className="color-import-status" role="status">이미지를 불러오는 중…</p>}
      {result.grid && <GridPreview grid={result.grid} />}
      <div className="dialog-buttons">
        <button type="button" className="soft-button" onClick={onCancel}>취소</button>
        <button type="submit" className="primary-button" disabled={!result.grid}><Icon name="grid" size={16} />배색 도안 만들기</button>
      </div>
    </form>
  );
}
