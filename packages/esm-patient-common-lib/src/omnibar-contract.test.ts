import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as contract from './omnibar-contract';

// The folder is a straight copy of src/omnibar-contract/ in openmrs-esm-omnibar-app,
// so it may only import what every O3 app already has. Same checks as the host's conformance test.
const folder = join(dirname(fileURLToPath(import.meta.url)), 'omnibar-contract');
const allowedPackages = ['react', 'react-i18next', '@openmrs/esm-framework'];

const sourceFiles = () =>
  existsSync(folder) ? readdirSync(folder).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file)) : [];

const importsOf = (source: string) =>
  [...source.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map(
    ([, specifier]) => specifier,
  );

describe('the shared omnibar contract', () => {
  it('imports only react, react-i18next, the framework and its own files', () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      for (const specifier of importsOf(readFileSync(join(folder, file), 'utf8'))) {
        const ownFile = specifier.startsWith('./') && !specifier.includes('..');
        expect({ file, specifier, allowed: ownFile || allowedPackages.includes(specifier) }).toEqual({
          file,
          specifier,
          allowed: true,
        });
      }
    }
  });

  it('keeps the README that the host ships with the folder', () => {
    expect(existsSync(join(folder, 'README.md'))).toBe(true);
  });

  it('exports the boundary and the selection event', () => {
    expect(contract.withProviderBoundary).toEqual(expect.any(Function));
    expect(contract.OMNIBAR_SELECTED_EVENT).toBe('openmrs:omnibar-selected');
  });

  it('exports the Query results slot and the view boundary', () => {
    expect(contract.OMNIBAR_QUERY_RESULTS_SLOT).toBe('omnibar-query-results-slot');
    expect(contract.withViewBoundary).toEqual(expect.any(Function));
  });

  it('is contract version 1', () => {
    expect(contract.OMNIBAR_CONTRACT_VERSION).toBe(1);
  });
});
