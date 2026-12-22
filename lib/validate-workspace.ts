import { TYPES } from './patterns.ts';
import type { Workspace } from './types.ts';

type Fields = Record<string, unknown>;

export const validDocId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9_-]{1,96}$/i.test(value);
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const plain = (value: unknown): value is Fields => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const integerIn = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const validImage = (value: unknown) => typeof value === 'string' && value.length <= 3500000
  && /^data:image\/(?:jpeg|png|webp);base64,[\w+/=]+$/u.test(value);
const hex = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function chart(doc: Fields) {
  if (doc.type === 'crochet') return Array.isArray(doc.marks) && doc.marks.length <= 10000
    && doc.marks.every(mark => plain(mark) && [mark.x, mark.y, mark.angle].every(isNumber) && typeof mark.symbol === 'string')
    && [doc.width ?? 18, doc.height ?? 18].every(value => integerIn(value, 2, 240));
  return [doc.width, doc.height].every(value => integerIn(value, 2, 80))
    && plain(doc.cells) && Array.isArray(doc.palette) && doc.palette.length <= 18
    && doc.palette.every(color => plain(color) && typeof color.name === 'string' && validDocId(color.id) && hex(color.hex));
}

function validDocument(doc: unknown) {
  if (!plain(doc) || !validDocId(doc.id) || typeof doc.title !== 'string' || doc.title.length > 100 || !Object.hasOwn(TYPES, doc.type as string)) return false;
  if (doc.type === 'paper') return Array.isArray(doc.blocks) && doc.blocks.length <= 40 && doc.blocks.every(block => {
    if (!plain(block) || !validDocId(block.id)) return false;
    if (block.type === 'text') return typeof block.text === 'string' && block.text.length <= 10000;
    if (block.type === 'image') return validImage(block.src);
    return block.type === 'chart' && validDocId(block.source)
      && plain(block.snapshot) && ['color', 'knit', 'crochet'].includes(block.snapshot.type as string) && chart(block.snapshot);
  });
  if (doc.type === 'apparel') return plain(doc.apparel) && plain(doc.apparel.measurements)
    && Array.isArray(doc.apparel.layers) && doc.apparel.layers.length <= 3;
  return chart(doc);
}

export function validWorkspace(workspace: unknown): workspace is Workspace {
  if (!plain(workspace) || !Array.isArray(workspace.docs) || workspace.docs.length > 500 || !workspace.docs.every(validDocument)) return false;
  const ids = new Set(workspace.docs.map(doc => doc.id));
  return ids.size === workspace.docs.length && (workspace.selected === null || ids.has(workspace.selected));
}
