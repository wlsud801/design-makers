import { makeDoc, makeId, PAPER_BLOCK_LIMIT, PAPER_TEXT_LIMIT } from './patterns.ts';
import type { PaperBlock, PaperDoc, TextBlock } from './types.ts';

export interface PaperTranslator {
  sourceLanguage: string;
  targetLanguage: string;
  translate(input: string, options?: { signal?: AbortSignal }): Promise<string>;
}
export interface PaperTranslation { title: string; blocks: Record<string, string> }

export const PAPER_LANGUAGES: Record<string, string> = {
  ko: '한국어',
  en: '영어',
  ja: '일본어',
  zh: '중국어 간체',
  'zh-Hant': '중국어 번체',
  fr: '프랑스어',
  de: '독일어',
  es: '스페인어',
};

export const paperTextBlocks = (doc: PaperDoc) => doc.blocks
  .flatMap((block, index) => block.type === 'text' && block.text.trim() ? [{ block, number: index + 1 }] : []);

const ENGLISH_STITCHES: Record<string, string> = {
  겉뜨기: 'knit', 안뜨기: 'purl', 바늘비우기: 'yarn over',
  '오른코 모아뜨기': 'k2tog', '왼코 모아뜨기': 'ssk',
  '안뜨기로 2코 모아뜨기': 'p2tog', '왼코 안뜨기 모아뜨기(SSP)': 'ssp',
  '2코 교차뜨기': '2-stitch cable', '4코 교차뜨기': '4-stitch cable',
  '교차뜨기(기법 확인)': 'cable (check technique)',
  사슬뜨기: 'chain', 빼뜨기: 'slip stitch', 짧은뜨기: 'single crochet',
  긴뜨기: 'half double crochet', 한길긴뜨기: 'double crochet', 두길긴뜨기: 'treble crochet',
  늘림: 'increase', 줄임: 'decrease', 미지정: 'unassigned', '코 없음': 'no stitch',
};
const KOREAN_COUNTS = ['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

function englishStitchLine(line: string) {
  const trimmed = line.trim();
  const label = trimmed.match(/^(?:(평면|원형)\s+)?(\d+)단(?:\s*\((겉면|안면)\))?(?:\s*\((계속)\))?\s*:\s*/u);
  const body = trimmed.slice(label?.[0].length ?? 0);
  const steps: string[] = [];
  for (const step of body.split(/\s*[,·]\s*/u)) {
    const match = step.match(/^(.+?)\s+(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(코|회|칸)(?:\s*(?:를\s*)?뜨세요)?[.!]?$/u);
    if (!match || !Object.hasOwn(ENGLISH_STITCHES, match[1])) return null;
    const [, stitch, amount, unit] = match;
    const count = /^\d+$/u.test(amount) ? Number(amount) : KOREAN_COUNTS.indexOf(amount) + 1;
    const name = ENGLISH_STITCHES[stitch];
    if (unit === '회') steps.push(name + ' ' + count + (count === 1 ? ' time' : ' times'));
    else if (unit === '칸') steps.push(name + ' ' + count + (count === 1 ? ' cell' : ' cells'));
    else steps.push(name + ' ' + count + (count === 1 ? ' stitch' : ' stitches'));
  }
  const prefix = label ? (label[1] === '원형' ? 'Round ' : 'Row ') + label[2]
    + (label[3] ? (label[3] === '겉면' ? ' (RS)' : ' (WS)') : '') + (label[4] ? ' (continued)' : '') + ': ' : '';
  const translated = steps.join(', ');
  const indentation = line.slice(0, line.length - line.trimStart().length);
  const trailing = line.slice(line.trimEnd().length);
  const end = /[.!]$/u.test(trimmed) ? trimmed.at(-1) : '';
  return indentation + prefix + (label ? translated : translated[0].toUpperCase() + translated.slice(1)) + end + trailing;
}

function splitText(text: string, limit: number) {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > limit) {
    let end = limit;
    const boundary = remaining.slice(0, end).search(/\s\S*$/u);
    if (boundary > end / 2) end = boundary + 1;
    if (/[\uD800-\uDBFF]/.test(remaining[end - 1])) end--;
    chunks.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }
  chunks.push(remaining);
  return chunks;
}

async function translateChunk(translator: PaperTranslator, input: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const body = input.trim();
  if (!/\p{L}/u.test(body)) return input;
  try {
    const translated = await translator.translate(body, { signal });
    if (!translated.trim()) throw new Error('Empty translation');
    return input.slice(0, input.length - input.trimStart().length) + translated.trim() + input.slice(input.trimEnd().length);
  } catch (error) {
    if ((error as Error).name !== 'QuotaExceededError' || input.length <= 2) throw error;
    let result = '';
    for (const part of splitText(input, Math.max(2, Math.ceil(input.length / 2)))) {
      result += await translateChunk(translator, part, signal);
    }
    return result;
  }
}

async function translateText(translator: PaperTranslator, text: string, signal: AbortSignal) {
  // Translate each line independently so row labels and paragraph breaks stay in order.
  let result = '';
  for (const line of text.split(/(\r\n|\n|\r)/)) {
    signal.throwIfAborted();
    if (translator.sourceLanguage === 'ko' && translator.targetLanguage === 'en') {
      const stitchLine = englishStitchLine(line);
      if (stitchLine) { result += stitchLine; continue; }
    }
    for (const chunk of splitText(line, 2000)) {
      result += await translateChunk(translator, chunk, signal);
    }
  }
  return result;
}

export async function translatePaper(translator: PaperTranslator, doc: PaperDoc, signal: AbortSignal, onProgress: (done: number, total: number) => void): Promise<PaperTranslation> {
  const textBlocks = paperTextBlocks(doc);
  const total = textBlocks.length + Number(Boolean(doc.title.trim()));
  let done = 0;
  onProgress(done, total);
  const title = doc.title.trim() ? await translateText(translator, doc.title, signal) : '';
  if (doc.title.trim()) onProgress(++done, total);
  const blocks: Record<string, string> = {};
  for (const { block } of textBlocks) {
    blocks[block.id] = await translateText(translator, block.text, signal);
    onProgress(++done, total);
  }
  return { title, blocks };
}

export function createTranslatedPaper(source: PaperDoc, result: PaperTranslation, language: string): { error: string; paper?: undefined } | { paper: PaperDoc; error?: undefined } {
  if (!Object.hasOwn(PAPER_LANGUAGES, language)) return { error: '번역 언어를 선택하세요.' };
  const title = result.title.trim();
  if (title.length > 100) return { error: '번역 제목은 100자 이하로 줄여 주세요.' };
  const blocks = source.blocks.flatMap((block): (PaperBlock | Omit<TextBlock, 'id'>)[] => {
    if (block.type !== 'text' || !Object.hasOwn(result.blocks, block.id)) return [structuredClone(block)];
    return splitText(result.blocks[block.id], PAPER_TEXT_LIMIT).map(text => ({ type: 'text', text }));
  });
  if (blocks.length > PAPER_BLOCK_LIMIT) return {
    error: '번역문이 페이퍼 한 개의 ' + PAPER_BLOCK_LIMIT + '개 블록 한도를 넘습니다. 번역문을 줄인 뒤 다시 저장하세요.',
  };
  const paper = makeDoc('paper', title || '제목 없음');
  paper.language = language;
  paper.blocks = blocks.map(block => ({ ...block, id: makeId() }));
  return { paper };
}
