import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FilterEmptyState from './filter-empty-state.component';

describe('FilterEmptyState', () => {
  it('renders the empty state message and an accessible Clear filters button', () => {
    render(<FilterEmptyState clearFilter={vi.fn()} />);

    expect(screen.getByText(/no results to display/i)).toBeInTheDocument();
    const clearFiltersButton = screen.getByRole('button', { name: /clear filters/i });
    expect(clearFiltersButton).toBeInTheDocument();
    expect(clearFiltersButton.tagName).toBe('BUTTON');
    expect(clearFiltersButton).toHaveAttribute('type', 'button');
  });

  it('invokes clearFilter when Clear filters is clicked with the mouse', async () => {
    const user = userEvent.setup();
    const clearFilter = vi.fn();

    render(<FilterEmptyState clearFilter={clearFilter} />);

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    expect(clearFilter).toHaveBeenCalledTimes(1);
  });

  it('can be focused with Tab and activated with Enter', async () => {
    const user = userEvent.setup();
    const clearFilter = vi.fn();

    render(<FilterEmptyState clearFilter={clearFilter} />);

    const clearFiltersButton = screen.getByRole('button', { name: /clear filters/i });
    await user.tab();
    expect(clearFiltersButton).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(clearFilter).toHaveBeenCalledTimes(1);
  });

  it('can be focused with Tab and activated with Space', async () => {
    const user = userEvent.setup();
    const clearFilter = vi.fn();

    render(<FilterEmptyState clearFilter={clearFilter} />);

    const clearFiltersButton = screen.getByRole('button', { name: /clear filters/i });
    await user.tab();
    expect(clearFiltersButton).toHaveFocus();

    await user.keyboard(' ');
    expect(clearFilter).toHaveBeenCalledTimes(1);
  });
});
