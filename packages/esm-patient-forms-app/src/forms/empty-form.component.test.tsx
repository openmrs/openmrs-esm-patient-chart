import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { isDesktop, useLayoutType } from '@openmrs/esm-framework';
import EmptyFormView from './empty-form.component';

const mockIsDesktop = vi.mocked(isDesktop);
const mockUseLayoutType = vi.mocked(useLayoutType);

describe('EmptyFormView', () => {
  it.each(['small-desktop', 'large-desktop'] as const)(
    'renders the Forms heading, illustration, and content with desktop styling on %s layout',
    (layout) => {
      mockUseLayoutType.mockReturnValue(layout);

      render(<EmptyFormView content="There are no forms to display." />);

      const heading = screen.getByRole('heading', { level: 4, name: 'Forms' });

      expect(heading).toBeInTheDocument();
      // eslint-disable-next-line testing-library/no-node-access
      expect(heading.parentElement).toHaveClass('desktopHeading');
      // eslint-disable-next-line testing-library/no-node-access
      expect(heading.parentElement).not.toHaveClass('tabletHeading');
      expect(screen.getByTitle('Empty data illustration')).toBeInTheDocument();
      expect(screen.getByText('There are no forms to display.')).toBeInTheDocument();
      expect(mockIsDesktop).toHaveBeenCalledWith(layout);
      expect(mockIsDesktop).toHaveReturnedWith(true);
    },
  );

  it('renders the Forms heading, illustration, and content with tablet styling on tablet layout', () => {
    mockUseLayoutType.mockReturnValue('tablet');

    render(<EmptyFormView content="No clinical forms available for this patient." />);

    const heading = screen.getByRole('heading', { level: 4, name: 'Forms' });

    expect(heading).toBeInTheDocument();
    // eslint-disable-next-line testing-library/no-node-access
    expect(heading.parentElement).toHaveClass('tabletHeading');
    // eslint-disable-next-line testing-library/no-node-access
    expect(heading.parentElement).not.toHaveClass('desktopHeading');
    expect(screen.getByTitle('Empty data illustration')).toBeInTheDocument();
    expect(screen.getByText('No clinical forms available for this patient.')).toBeInTheDocument();
    expect(mockIsDesktop).toHaveBeenCalledWith('tablet');
    expect(mockIsDesktop).toHaveReturnedWith(false);
  });
});
