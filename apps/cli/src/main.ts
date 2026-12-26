#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { DEFAULT_CONFIG_FILE } from './config.ts';
import { messageOf } from './files.ts';
import { createLink, describeLink, listLinks, revokeLink } from './links.ts';
import { send } from './send.ts';
import { serve } from './serve.ts';
import { setup } from './setup.ts';
import { LOGIN } from './wrangler.ts';

const DEFAULT_PORT = 8787;

const HELP = `Usage:
  lazylocal setup                         put the server on your own Cloudflare account, or update it
  lazylocal send <folder>                 convert the folder's audio files and share what is new
  lazylocal link <folder> [--label <name>] [--days <n>]
                                          make another share link, for another person or phone
  lazylocal links <folder>                list the pack's links
  lazylocal revoke <folder> <link id>     stop a link from working
  lazylocal serve [--port <n>]            run the server on this computer, to try things out

setup needs a login first: ${LOGIN}
It creates a Worker called lazylocal and an R2 bucket called lazylocal-bucket, and saves the server's address and an
admin key in the config file. Run it again to update: it keeps the key, the songs and the links.

send turns the audio files in <folder> (.mp3, .m4a, .wav, .flac, .mp4) into tagged MP3s. Your files are only read,
never changed. Names that start with a dot and symbolic links are skipped. Run it again after adding or removing
files. With a server in the config file, it uploads what the server does not have yet, and the first send prints the
pack's share link. Without one, the pack goes into a local folder store.

A share link is shown once, when it is made: the server keeps no copy. The link commands also take the pack's id
(pk_…) in place of <folder>.

serve answers on this computer only, at http://127.0.0.1:${DEFAULT_PORT} unless --port says otherwise. It serves the
local folder store and makes an admin key if the config file has none. To send to it, set "server" to its address.

Options:
  --config <file>  the config file (default: ${DEFAULT_CONFIG_FILE})
  --label <name>   link: a name for the link, for your own list (default: the date)
  --days <n>       link: the link stops working after this many days (default: never)
  --port <n>       serve: the port to listen on (default: ${DEFAULT_PORT}); 0 picks a free one
  -h, --help       show this text

The first setup or send creates the config file. All of its settings are optional:
  server           where packs are uploaded: https://<your host>, or the address serve prints
  adminKey         your secret for that server. Keep it to yourself
  store            the local folder store; a relative path starts at the config file (default: "store")
  ffmpeg, ffprobe  a program on PATH, or its absolute path
  packs            one { id, title, folder } per folder you have sent; edit a title here

Exit codes: 0 done, 1 failed, 2 wrong usage.
`;

class UsageError extends Error {}

/** A share link, alone or inside other text: `<server>/p/<pack id>#t=<token>`. */
const SHARE_LINK = /\/p\/[^/#\s]+#t=/;

function wholeNumber(
  text: string | undefined,
  name: string,
  least: number,
  most: number,
): number | undefined {
  if (text === undefined) return undefined;
  const number = Number(text);
  if (!/^\d+$/.test(text) || number < least || number > most) {
    throw new UsageError(`--${name} takes a whole number from ${least} to ${most}`);
  }
  return number;
}

async function run(): Promise<void> {
  // Before anything reads the arguments: the part after # is the recipient's secret. It is not repeated in a message,
  // sent anywhere or kept in a label.
  if (process.argv.slice(2).some((argument) => SHARE_LINK.test(argument))) {
    throw new UsageError(
      'That is a share link. Give the folder you sent or the pack id (pk_…), and keep the link out of a label',
    );
  }
  let parsed: ReturnType<typeof readArguments>;
  try {
    parsed = readArguments();
  } catch (error) {
    throw new UsageError(messageOf(error));
  }
  const { values, positionals } = parsed;
  if (values.help) {
    console.log(HELP);
    return;
  }
  const [command, ...rest] = positionals;
  const take = (count: number, usage: string): string[] => {
    if (rest.length !== count) throw new UsageError(`Usage: lazylocal ${usage}`);
    return rest;
  };
  const allow = (...names: string[]): void => {
    for (const name of ['label', 'days', 'port']) {
      const isGiven = values[name as 'label'] !== undefined;
      if (isGiven && !names.includes(name)) throw new UsageError(`${command} has no --${name}`);
    }
  };
  const { config } = values;

  if (command === 'setup') {
    allow();
    take(0, 'setup');
    await setup(config, console.log);
  } else if (command === 'send') {
    allow();
    const [folder = ''] = take(1, 'send <folder>');
    const { manifest, place, converted, stored, changed, links } = await send(
      folder,
      config,
      console.log,
    );
    const counts = `tracks: ${manifest.tracks.length}, converted: ${converted}`;
    console.log(`${manifest.title} (${manifest.packId}), ${counts}`);
    if (!links) {
      console.log(`${changed ? 'Wrote' : 'No change to'} ${place}, revision ${manifest.revision}`);
      console.log(`Nothing was uploaded: ${config} names no server.`);
    } else {
      const update = changed ? 'Updated the pack on' : 'No change to the pack on';
      console.log(`${update} ${place}, revision ${manifest.revision}, uploaded: ${stored}`);
      if (links.created) {
        console.log(`\nShare link, shown only this once:\n${links.created}`);
      } else {
        console.log(
          `Links: ${links.count}. \`lazylocal links\` lists them, \`lazylocal link\` makes another.`,
        );
      }
    }
  } else if (command === 'link') {
    allow('label', 'days');
    const [target = ''] = take(1, 'link <folder> [--label <name>] [--days <n>]');
    const label = values.label ?? `Link of ${new Date().toISOString().slice(0, 10)}`;
    if (label === '') throw new UsageError('--label takes a name');
    const { id, url } = await createLink(
      config,
      target,
      label,
      wholeNumber(values.days, 'days', 1, 36500),
    );
    console.log(`${id}, shown only this once:\n${url}`);
  } else if (command === 'links') {
    allow();
    const [target = ''] = take(1, 'links <folder>');
    const links = await listLinks(config, target);
    console.log(
      links.length > 0 ? links.map((link) => describeLink(link)).join('\n') : 'No links.',
    );
  } else if (command === 'revoke') {
    allow();
    const [target = '', linkId = ''] = take(2, 'revoke <folder> <link id>');
    await revokeLink(config, target, linkId);
    console.log(`${linkId} no longer works.`);
  } else if (command === 'serve') {
    allow('port');
    take(0, 'serve [--port <n>]');
    const served = await serve(config, wholeNumber(values.port, 'port', 0, 65535) ?? DEFAULT_PORT);
    console.log(
      `Serving ${served.store} at ${served.url}, on this computer only. Stop with Ctrl+C.`,
    );
    if (served.isNewAdminKey) console.log(`Made an admin key and saved it in ${config}.`);
    console.log(`To send to it, set "server": "${served.url}" in ${config}.`);
  } else {
    throw new UsageError(command ? `Unknown command: ${command}` : 'No command given');
  }
}

function readArguments() {
  return parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', default: DEFAULT_CONFIG_FILE },
      label: { type: 'string' },
      days: { type: 'string' },
      port: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
}

try {
  await run();
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${HELP}`);
    process.exitCode = 2;
  } else {
    console.error(messageOf(error));
    process.exitCode = 1;
  }
}
