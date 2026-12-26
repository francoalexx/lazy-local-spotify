import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { makeAudio } from './media.ts';
import { at, config, folder, home } from './sandbox.ts';

const pack = { id: 'pk_00000000', title: 'A', folder: 'a' };

describe('the command', () => {
  const main = fileURLToPath(new URL('../src/main.ts', import.meta.url));
  const lazylocal = (...args: string[]) =>
    spawnSync(process.execPath, [main, ...args], { encoding: 'utf8' });

  test('help and wrong usage', () => {
    const help = lazylocal('--help');
    expect(help).toMatchObject({ status: 0, stderr: '' });
    expect(help.stdout).toContain('lazylocal send <folder>');
    expect(help.stdout).toContain('lazylocal setup ');
    const wrongs = [
      ...[
        [],
        ['nope'],
        ['send'],
        ['send', 'a', 'b'],
        ['send', 'a', '--nope'],
        ['send', 'a', '--days', '3'],
      ],
      ...[
        ['link'],
        ['link', 'a', '--days', '0'],
        ['link', 'a', '--days', '1.5'],
        ['link', 'a', '--days', '99999999'],
        ['link', 'a', '--label', ''],
      ],
      ...[
        ['links'],
        ['revoke', 'a'],
        ['serve', 'a'],
        ['serve', '--port', 'x'],
        ['serve', '--port', '70000'],
        ['serve', '--label', 'x'],
      ],
    ];
    for (const wrong of wrongs) {
      expect(lazylocal(...wrong).status, wrong.join(' ')).toBe(2);
    }
  });

  test('wrong usage of setup', () => {
    // It would use the real Wrangler, and whoever is logged in. If this check of its arguments ever breaks, the
    // config file stops it before that.
    mkdirSync(home);
    writeFileSync(config, 'not JSON');
    expect(lazylocal('setup', 'a', '--config', config).status).toBe(2);
    expect(lazylocal('setup', '--port', '80', '--config', config).status).toBe(2);
    expect(lazylocal('setup', '--config', config).status).toBe(1);
  });

  test('sends a folder', () => {
    makeAudio(at('a.wav'));
    const sent = lazylocal('send', folder, '--config', config);
    expect(sent).toMatchObject({ status: 0, stderr: '' });
    expect(sent.stdout).toMatch(
      /tracks: 1, converted: 1\nWrote .*manifest\.json, revision 1\nNothing was uploaded: .* names no server\.\n$/,
    );
  });

  test.each([
    [{ ffmpeg: 'no-such-ffmpeg' }, /"no-such-ffmpeg" was not found\. Install FFmpeg/],
    [{ ffprobe: 'no-such-ffprobe' }, /"no-such-ffprobe" was not found\. Install FFmpeg/],
    [{ fmpeg: 'typo' }, /Cannot use the config file .*unknown setting: fmpeg/],
    [{ packs: [{ id: '../x' }] }, /"packs" must be a list/],
    [{ packs: [pack, { ...pack, folder: 'b' }] }, /two packs have the id pk_00000000/],
    [{ packs: [pack, { ...pack, id: 'pk_00000001', folder: 'a/' }] }, /two packs have the folder/],
  ])('fails with a clear message: %j', (settings, message) => {
    makeAudio(at('a.wav'));
    mkdirSync(home);
    writeFileSync(config, JSON.stringify(settings));
    const failed = lazylocal('send', folder, '--config', config);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toMatch(message);
    expect(readdirSync(home)).toEqual(['config.json']);
  });

  test('a folder that does not exist', () => {
    const failed = lazylocal('send', at('nope'), '--config', config);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toMatch(/^There is no folder/);
  });
});
