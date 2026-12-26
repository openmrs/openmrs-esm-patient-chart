import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLayoutType } from '@openmrs/esm-framework';
import EmptyFormView from './empty-form.component';

const mockUseLayoutType = vi.mocked(useLayoutType);

describe('EmptyFormView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['small-desktop', 'There are no forms to display.', 'desktopHeading', 'tabletHeading'],
    ['large-desktop', 'There are no forms to display.', 'desktopHeading', 'tabletHeading'],
    ['tablet', 'No clinical forms available for this patient.', 'tabletHeading', 'desktopHeading'],
  ] as const)(
    'renders the Forms heading, illustration, and content with %s styling',
    (layout, content, expectedClass, unexpectedClass) => {
      mockUseLayoutType.mockReturnValue(layout);

      render(<EmptyFormView content={content} />);

      const heading = screen.getByRole('heading', { level: 4, name: 'Forms' });

      expect(heading).toBeInTheDocument();
      // The heading wrapper class is the only observable difference between desktop and tablet layouts.
      // eslint-disable-next-line testing-library/no-node-access
      expect(heading.parentElement).toHaveClass(expectedClass);
      // eslint-disable-next-line testing-library/no-node-access
      expect(heading.parentElement).not.toHaveClass(unexpectedClass);
      expect(screen.getByTitle('Empty data illustration')).toBeInTheDocument();
      expect(screen.getByText(content)).toBeInTheDocument();
    },
  );
});
