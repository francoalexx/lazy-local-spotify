import { describe, expect, test } from 'vitest';
import {
  CreateLinkRequestSchema,
  CreateLinkResponseSchema,
  ErrorResponseSchema,
  GetSavedResponseSchema,
  LinksFileSchema,
  ListLinksResponseSchema,
  ManifestSchema,
  PostSavedRequestSchema,
  SavedLedgerSchema,
} from '../src/index.ts';

// A fixture is named <kind>.valid[-<case>].json or <kind>.invalid-<case>.json.
const schemas = {
  manifest: ManifestSchema,
  links: LinksFileSchema,
  'saved-ledger': SavedLedgerSchema,
  'get-saved-response': GetSavedResponseSchema,
  'post-saved-request': PostSavedRequestSchema,
  'list-links-response': ListLinksResponseSchema,
  'create-link-request': CreateLinkRequestSchema,
  'create-link-response': CreateLinkResponseSchema,
  error: ErrorResponseSchema,
};

const sha = '28ff7bda35b27c05a41862de81ac980e527549917fc9b9de51c5c66a61890bd6';

// Where each invalid fixture must fail. Without this, a typo elsewhere in the file would also count as a pass.
const failsAt: Record<string, string> = {
  'manifest.invalid-schema-version': 'schemaVersion',
  'manifest.invalid-pack-id': 'packId',
  'manifest.invalid-revision-zero': 'revision',
  'manifest.invalid-generated-at-offset': 'generatedAt',
  'manifest.invalid-codec': 'pipeline.codec',
  'manifest.invalid-id3': 'pipeline.id3',
  'manifest.invalid-missing-title': 'title',
  'manifest.invalid-unknown-field': '',
  'manifest.invalid-track-sha256-uppercase': 'tracks.0.sha256',
  'manifest.invalid-track-source-sha256-short': 'tracks.0.sourceSha256',
  'manifest.invalid-track-missing-album': 'tracks.0.album',
  'manifest.invalid-track-number-zero': 'tracks.0.trackNumber',
  'manifest.invalid-track-duration-fraction': 'tracks.0.durationMs',
  'manifest.invalid-track-size-zero': 'tracks.0.sizeBytes',
  'manifest.invalid-track-filename-path': 'tracks.0.filename',
  'manifest.invalid-track-filename-control': 'tracks.0.filename',
  'manifest.invalid-track-filename-extension': 'tracks.0.filename',
  'manifest.invalid-track-filename-trailing-dot': 'tracks.0.filename',
  'manifest.invalid-track-filename-trailing-space': 'tracks.0.filename',
  'manifest.invalid-track-filename-not-nfc': 'tracks.0.filename',
  'manifest.invalid-track-filename-too-long': 'tracks.0.filename',
  'manifest.invalid-duplicate-sha256': 'tracks',
  'manifest.invalid-duplicate-filename-case': 'tracks',
  'manifest.invalid-duplicate-filename-greek': 'tracks',
  'manifest.invalid-duplicate-filename-sharp-s': 'tracks',
  'links.invalid-schema-version': 'schemaVersion',
  'links.invalid-id': 'links.0.id',
  'links.invalid-duplicate-id': 'links',
  'links.invalid-duplicate-token': 'links',
  'links.invalid-raw-token': 'links.0',
  'links.invalid-token-hash': 'links.0.tokenSha256',
  'links.invalid-label-empty': 'links.0.label',
  'links.invalid-missing-revoked-at': 'links.0.revokedAt',
  'links.invalid-expires-at-date-only': 'links.1.expiresAt',
  'saved-ledger.invalid-schema-version': 'schemaVersion',
  'saved-ledger.invalid-key': 'saved.Artist - Title.mp3',
  'saved-ledger.invalid-time': `saved.${sha}`,
  'get-saved-response.invalid-stored-file': '',
  'post-saved-request.invalid-empty': 'sha256',
  'post-saved-request.invalid-not-a-list': 'sha256',
  'post-saved-request.invalid-hash': 'sha256.1',
  'list-links-response.invalid-token-hash': 'links.0',
  'create-link-request.invalid-label-empty': 'label',
  'create-link-request.invalid-missing-expires-at': 'expiresAt',
  'create-link-response.invalid-id': 'id',
  'create-link-response.invalid-url': 'url',
  'error.invalid-code': 'error.code',
  'error.invalid-missing-message': 'error.message',
  'error.invalid-flat': 'error',
};

const files = import.meta.glob('../fixtures/*.json', { eager: true, import: 'default' });
const fixtures = Object.entries(files).map(([path, data]) => {
  const name = path.replace('../fixtures/', '').replace('.json', '');
  const [kind = '', variant = ''] = name.split('.');
  return { name, kind, variant, data };
});

const schemaFor = (kind: string) => {
  const schema = Object.entries(schemas).find(([name]) => name === kind)?.[1];
  if (!schema) throw new Error(`No schema for fixture kind "${kind}"`);
  return schema;
};

describe('valid fixtures parse and come back unchanged', () => {
  test.each(fixtures.filter((f) => f.variant.startsWith('valid')))('$name', ({ kind, data }) => {
    expect(schemaFor(kind).parse(data)).toEqual(data);
  });
});

describe('invalid fixtures fail at the field they are about, and only there', () => {
  test.each(fixtures.filter((f) => !f.variant.startsWith('valid')))(
    '$name',
    ({ name, kind, data }) => {
      const result = schemaFor(kind).safeParse(data);
      const paths = result.error?.issues.map((issue) => issue.path.join('.')) ?? [];
      expect(paths).toContain(failsAt[name]);
      // An error body with everything at the wrong level is wrong in two places by nature.
      if (name !== 'error.invalid-flat') expect(paths).toHaveLength(1);
    },
  );
});

test('every kind has a valid and an invalid fixture, and every invalid one is listed', () => {
  for (const kind of Object.keys(schemas)) {
    const variants = fixtures.filter((f) => f.kind === kind).map((f) => f.variant);
    expect(
      variants.some((v) => v.startsWith('valid')),
      kind,
    ).toBe(true);
    expect(
      variants.some((v) => v.startsWith('invalid-')),
      kind,
    ).toBe(true);
  }
  const invalid = fixtures.filter((f) => !f.variant.startsWith('valid')).map((f) => f.name);
  expect(invalid.sort()).toEqual(Object.keys(failsAt).sort());
});
