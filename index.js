import Schema from '@deepseek-ai/schemastery';
export { apply } from './context.js';
export const name = 'ragflow-agentic';
export const inject = ['tools'];

export const Config = Schema.object({
  baseUrl: Schema.string().default('').description('RAGFlow server root URL').volatile(),
  apiKey: Schema.string().role('secret').description('RAGFlow API Key').volatile(),
  timeoutSeconds: Schema.number().step(1).min(1).max(1800).default(300).volatile(),
  maxRequests: Schema.number().step(1).min(4).max(40).default(20).volatile(),
  maxConcurrent: Schema.number().step(1).min(1).max(4).default(3).volatile(),
  maxResults: Schema.number().step(1).min(1).max(12).default(6).volatile(),
  capabilityTtlSeconds: Schema.number().step(1).min(0).max(3600).default(300).volatile(),
  knowledgeBases: Schema.array(Schema.object({
    alias: Schema.string().required(),
    description: Schema.string().default(''),
    chatId: Schema.string().default(''),
    datasetIds: Schema.array(Schema.string().required()).default([]),
    strategy: Schema.string().default('auto'),
    agenticMode: Schema.string().default('on_demand'),
    agenticModelId: Schema.string().default(''),
    verifySource: Schema.boolean().default(true),
  })).default([]).volatile(),
});
