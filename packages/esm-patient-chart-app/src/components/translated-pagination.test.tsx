import { describe, expect, it } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import TranslatedPagination from './translated-pagination.component';

describe('TranslatedPagination', () => {
  it('renders the pagination texts through the translation function', () => {
    render(<TranslatedPagination page={1} pageSize={10} pageSizes={[10, 20]} totalItems={25} />);

    expect(screen.getByText('Items per page:')).toBeInTheDocument();
    expect(screen.getByText('1–10 of 25 items')).toBeInTheDocument();
    expect(screen.getByText('of 3 pages')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument();
  });

  it('lets a caller override a text', () => {
    render(
      <TranslatedPagination
        itemsPerPageText="Rows per page:"
        page={1}
        pageSize={10}
        pageSizes={[10, 20]}
        totalItems={25}
      />,
    );

    expect(screen.getByText('Rows per page:')).toBeInTheDocument();
  });
});
