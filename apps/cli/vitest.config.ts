import { defineConfig } from 'vitest/config';

// Each test file runs ffmpeg, so only a few run at once.
export default defineConfig({ test: { maxWorkers: 3 } });
