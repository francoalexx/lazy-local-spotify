// Vitest fills this in. Declared here so the package needs no Node, DOM or Vite types.
interface ImportMeta {
  glob(pattern: string, options: { eager: true; import: 'default' }): Record<string, unknown>;
}
