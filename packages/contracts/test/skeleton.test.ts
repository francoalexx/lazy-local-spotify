import { expect, test } from 'vitest';
import { packageName } from '../src/index.ts';

test('the skeleton loads', () => {
  expect(packageName).toBe('@lazylocal/contracts');
});
