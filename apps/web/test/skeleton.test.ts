import { packageName as contractsPackageName } from '@lazylocal/contracts';
import { expect, test } from 'vitest';
import { packageName } from '../src/main.ts';

test('the skeleton loads and the workspace link to contracts resolves', () => {
  expect(packageName).toBe('@lazylocal/web');
  expect(contractsPackageName).toBe('@lazylocal/contracts');
});
