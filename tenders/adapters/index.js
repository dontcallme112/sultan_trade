import { createDemoAdapter } from './demo.js';
import { createPortalFileAdapter } from './portalFile.js';
import { createGoszakupApiAdapter, createZakupSkAdapter } from './official.js';

export function createAdapters(opts = {}) {
  const list = [
    createPortalFileAdapter(),
    createGoszakupApiAdapter(opts.env, { now: opts.now, fetchImpl: opts.fetchImpl, sleep: opts.sleep }),
    createZakupSkAdapter(),
    createDemoAdapter(opts),
  ];
  return new Map(list.map(a => [a.id, a]));
}
