#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG_FILE } from './config.ts';
import { messageOf } from './files.ts';
import { send } from './send.ts';

const HELP = `Usage: lazylocal send <folder> [--config <file>]

Turns the audio files in <folder> (.mp3, .m4a, .wav, .flac, .mp4) into tagged MP3s and a manifest in a local
folder store. Your files are only read, never changed. Run it again after adding or removing files.
Names that start with a dot and symbolic links are skipped.

Options:
  --config <file>  the config file (default: ${DEFAULT_CONFIG_FILE})
  -h, --help       show this text

The first send creates the config file. All of its settings are optional:
  store            the folder store; a relative path starts at the config file (default: "store")
  ffmpeg, ffprobe  a program on PATH, or its absolute path
  packs            one { id, title, folder } per folder you have sent; edit a title here

Exit codes: 0 done, 1 failed, 2 wrong usage.
`;

function readArguments() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        config: { type: 'string', default: DEFAULT_CONFIG_FILE },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    const [command, folder, ...rest] = positionals;
    if (values.help) return { help: true as const };
    if (command !== 'send') {
      throw new Error(command ? `Unknown command: ${command}` : 'No command given');
    }
    if (!folder || rest.length > 0) throw new Error('send takes one folder');
    return { help: false as const, folder, config: values.config };
  } catch (error) {
    console.error(`${messageOf(error)}\n\n${HELP}`);
    return undefined;
  }
}

const args = readArguments();
if (!args) process.exitCode = 2;
else if (args.help) console.log(HELP);
else {
  try {
    const { manifest, manifestFile, converted, changed } = await send(
      args.folder,
      args.config,
      console.log,
    );
    console.log(
      `${manifest.title} (${manifest.packId}), tracks: ${manifest.tracks.length}, converted: ${converted}`,
    );
    console.log(
      `${changed ? 'Wrote' : 'No change to'} ${manifestFile}, revision ${manifest.revision}`,
    );
  } catch (error) {
    console.error(messageOf(error));
    process.exitCode = 1;
  }
}
