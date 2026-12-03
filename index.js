import Schema from '@deepseek-ai/schemastery';
export { apply } from './core.js';

export const name = 'ragflow-agentic';
export const inject = ['tools'];

// Volatile fields are served by DSH's ConfigForms, with API key redaction.
export const Config = Schema.object({
  baseUrl: Schema.string().default('').description('RAGFlow server root URL, including any reverse-proxy prefix').volatile(),
  apiKey: Schema.string().role('secret').description('RAGFlow API Key').volatile(),
  timeoutSeconds: Schema.number().step(1).min(1).max(1800).default(300).volatile(),
  knowledgeBases: Schema.array(Schema.object({
    alias: Schema.string().required(),
    description: Schema.string().default(''),
    chatId: Schema.string().required(),
    datasetIds: Schema.array(Schema.string().required()).default([]),
  })).default([]).volatile(),
});
