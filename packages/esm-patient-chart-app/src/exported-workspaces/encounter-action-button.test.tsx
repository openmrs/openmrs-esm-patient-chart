import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActionMenuButton2 } from '@openmrs/esm-framework';
import EncounterActionButton from './encounter-action-button.component';

const mockActionMenuButton2 = vi.mocked(ActionMenuButton2);

function getHidden() {
  render(<EncounterActionButton />);
  return mockActionMenuButton2.mock.lastCall[0].hidden;
}

describe('EncounterActionButton', () => {
  it('is hidden while the encounter window is not opened', () => {
    const hidden = getHidden();

    expect(hidden([])).toBe(true);
    expect(hidden([{ windowName: 'visit-form-window' }] as Parameters<typeof hidden>[0])).toBe(true);
  });

  it('is shown while the encounter window is opened', () => {
    const hidden = getHidden();

    expect(
      hidden([{ windowName: 'visit-form-window' }, { windowName: 'encounter-window' }] as Parameters<typeof hidden>[0]),
    ).toBe(false);
  });
});
