import { createInterface } from 'node:readline';
import { chartExchange, chartTypes, importChartText, localInstruction, proposeChartEdit, readChartExchange } from '../lib/pattern-ai.ts';
import { writtenPattern } from '../lib/written-pattern.ts';
import type { PatternChartType } from '../lib/pattern-import.ts';
import type { ReadingMode } from '../lib/types.ts';

interface ToolArgs {
  type?: PatternChartType;
  instructions?: unknown;
  mode?: 'auto' | ReadingMode;
  chart?: unknown;
  row?: number;
  from?: number;
  to?: number;
}

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const type = { type: 'string', enum: chartTypes };
const mode = { type: 'string', enum: ['auto', 'flat', 'round'] };
const exchange = { type: 'object', description: 'Chart JSON from import_pattern, edit_chart, or the workroom export.' };
const schema = (properties: object, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false });
const tools = [{
  name: 'import_pattern', description: 'Turn supported written knitting or crochet instructions into chart JSON.',
  inputSchema: schema({ instructions: { type: 'string', maxLength: 30000 }, type, mode }, ['instructions', 'type']),
  annotations: { readOnlyHint: true },
}, {
  name: 'edit_chart', description: 'Preview a row or stitch-range replacement on chart JSON.',
  inputSchema: schema({
    chart: exchange, instructions: { type: 'string', maxLength: 5000 }, row: { type: 'integer' },
    mode, from: { type: 'integer' }, to: { type: 'integer' },
  }, ['chart', 'instructions', 'row']),
  annotations: { readOnlyHint: true },
}, {
  name: 'read_pattern', description: 'Get ordered written instructions from workroom chart JSON.',
  inputSchema: schema({ chart: exchange }, ['chart']), annotations: { readOnlyHint: true },
}];

function runTool(name: string, args: ToolArgs = {}): { error?: string; chart?: object; pattern?: object | null } {
  if (name === 'import_pattern') {
    if (!chartTypes.includes(args.type as string) || typeof args.instructions !== 'string' || !['auto', 'flat', 'round'].includes(args.mode ?? 'auto')) {
      return { error: 'Check chart type, mode, and instructions.' };
    }
    const result = importChartText(args.instructions, args.type as PatternChartType, args.mode);
    return result.chart ? { chart: chartExchange(result.chart) } : result;
  }
  const result = readChartExchange(args.chart);
  if (!result.chart) return result;
  const { chart } = result;
  if (name === 'read_pattern') return { pattern: writtenPattern(chart) };
  if (typeof args.instructions !== 'string') return { error: 'Provide a stitch sequence.' };
  const instruction = localInstruction(args.instructions, args.row as number);
  if (!instruction) return { error: 'The row number in the instructions does not match the target.' };
  const edited = proposeChartEdit(chart, {
    row: args.row as number,
    mode: args.mode ?? 'flat',
    from: args.from ?? 1,
    to: args.to ?? chart.width,
  }, instruction);
  return edited.chart ? { chart: chartExchange(edited.chart) } : edited;
}

const write = (body: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...body }) + '\n');
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of input) {
  if (!line.trim()) continue;
  let request;
  try { request = JSON.parse(line); }
  catch { write({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    write({ id: request?.id ?? null, error: { code: -32600, message: 'Invalid request' } });
    continue;
  }
  if (!Object.hasOwn(request, 'id')) continue;
  const { id, method, params } = request;
  let result;
  if (method === 'initialize') result = {
    protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
    capabilities: { tools: {} }, serverInfo: { name: 'looproom-patterns', version: '1.0.0' },
  };
  else if (method === 'ping') result = {};
  else if (method === 'tools/list') result = { tools };
  else if (method === 'tools/call' && tools.some(tool => tool.name === params?.name)) {
    try {
      const output = runTool(params.name, params.arguments);
      result = { content: [{ type: 'text', text: JSON.stringify(output) }], isError: Boolean(output.error) };
    } catch { result = { content: [{ type: 'text', text: 'Invalid chart or instructions.' }], isError: true }; }
  } else {
    write({ id, error: { code: method === 'tools/call' ? -32602 : -32601, message: 'Unknown method or tool' } });
    continue;
  }
  write({ id, result });
}
