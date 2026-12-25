// Shared by generate.mjs and verify.mjs. Node built-ins only.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

export const MEDIA_DIR = fileURLToPath(new URL('./public/media/', import.meta.url));

// Half the cores and never more than four, so the machine stays usable.
export const CONCURRENCY = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

/** Runs a program with an argument array (never a shell string) and resolves with its stdout. */
export function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} exited with code ${code}\n${stderr.trim()}`));
    });
  });
}

/** Resolves if the program starts; otherwise throws a message that says what to install. */
export async function requireTool(command) {
  try {
    await run(command, ['-version']);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error(
      `${command} was not found. Install FFmpeg (it includes ffmpeg and ffprobe), then open a new terminal:
  Windows: winget install Gyan.FFmpeg
  macOS:   brew install ffmpeg
  Linux:   use your package manager, for example: sudo apt install ffmpeg`,
    );
  }
}

/** Like Promise.all(items.map(work)), with at most CONCURRENCY items in progress. */
export async function mapLimit(items, work) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

/** Runs a script's main function and prints a failure as a message instead of a stack trace. */
export async function main(work) {
  const started = performance.now();
  try {
    await work();
    console.log(`Done in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
  } catch (error) {
    console.error(`\nFailed: ${error.message}`);
    process.exitCode = 1;
  }
}
