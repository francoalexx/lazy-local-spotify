// The frozen contracts (docs/plan.md, Data contracts). A change here is its own task: AGENTS.md, non-negotiable 4.
// This code runs in Node, the Workers runtime and the browser, so it uses the JavaScript language and zod only.
export * from './api.ts';
export * from './constants.ts';
export * from './filename.ts';
export * from './formats.ts';
export * from './keys.ts';
export * from './links.ts';
export * from './manifest.ts';
export * from './saved.ts';
export * from './share-link.ts';

// Still imported by the app skeletons.
export const packageName = '@lazylocal/contracts';
