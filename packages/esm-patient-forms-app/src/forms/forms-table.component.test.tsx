import React, { type ComponentProps } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { type Form } from '../types';
import FormsTable from './forms-table.component';

const vitalsForm: Form = {
  uuid: 'form-uuid-vitals',
  name: 'Vitals',
  display: 'Vitals',
  encounterType: {
    uuid: 'encounter-type-vitals',
    name: 'Vitals',
    viewPrivilege: null,
    editPrivilege: null,
  },
  version: '1.0.0',
  published: true,
  retired: false,
  resources: [],
};

const labForm: Form = {
  uuid: 'form-uuid-lab',
  name: 'Laboratory Tests',
  display: 'Laboratory Tests',
  encounterType: {
    uuid: 'encounter-type-lab',
    name: 'Consultation',
    viewPrivilege: null,
    editPrivilege: null,
  },
  version: '2.0.0',
  published: true,
  retired: false,
  resources: [],
};

const tableHeaders: ComponentProps<typeof FormsTable>['tableHeaders'] = [
  { header: 'Form name (A-Z)', key: 'formName' },
  { header: 'Last completed', key: 'lastCompleted' },
];

const defaultTableRows: ComponentProps<typeof FormsTable>['tableRows'] = [
  {
    id: vitalsForm.uuid,
    lastCompleted: '18-Aug-2026, 10:30 AM',
    formName: vitalsForm.display,
    formUuid: vitalsForm.uuid,
    encounterUuid: 'encounter-uuid-1',
    form: vitalsForm,
  },
  {
    id: labForm.uuid,
    lastCompleted: undefined,
    formName: labForm.display,
    formUuid: labForm.uuid,
    encounterUuid: undefined,
    form: labForm,
  },
];

function renderFormsTable(props: Partial<ComponentProps<typeof FormsTable>> = {}) {
  const defaultProps: ComponentProps<typeof FormsTable> = {
    tableHeaders,
    tableRows: defaultTableRows,
    isTablet: false,
    handleSearch: vi.fn(),
    handleFormOpen: vi.fn(),
  };

  return render(<FormsTable {...defaultProps} {...props} />);
}

describe('FormsTable', () => {
  it('renders search input, table headers, and rows with lastCompleted or Never fallback', () => {
    renderFormsTable();

    const searchInput = screen.getByRole('searchbox');
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveAttribute('placeholder', 'Search this list');

    const table = screen.getByRole('table', { name: 'Forms' });
    expect(table).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Form name (A-Z)' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Last completed' })).toBeInTheDocument();

    expect(within(table).getByRole('row', { name: /Vitals 18-Aug-2026, 10:30 AM/i })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /Laboratory Tests Never/i })).toBeInTheDocument();
  });

  it('applies Carbon DataTable size sm when isTablet is false and lg when isTablet is true', () => {
    const { rerender } = renderFormsTable({ isTablet: false });

    const compactTable = screen.getByRole('table', { name: 'Forms' });
    expect(compactTable).toHaveClass('cds--data-table--sm');
    expect(compactTable).not.toHaveClass('cds--data-table--lg');

    rerender(
      <FormsTable
        tableHeaders={tableHeaders}
        tableRows={defaultTableRows}
        isTablet
        handleSearch={vi.fn()}
        handleFormOpen={vi.fn()}
      />,
    );

    const largeTable = screen.getByRole('table', { name: 'Forms' });
    expect(largeTable).toHaveClass('cds--data-table--lg');
    expect(largeTable).not.toHaveClass('cds--data-table--sm');
  });

  it('calls handleSearch when typing into and clearing the search input', async () => {
    const user = userEvent.setup();
    const handleSearch = vi.fn();

    renderFormsTable({ handleSearch });

    const searchInput = screen.getByRole('searchbox');
    await user.type(searchInput, 'vitals');

    expect(handleSearch).toHaveBeenLastCalledWith('vitals');

    await user.clear(searchInput);

    expect(handleSearch).toHaveBeenLastCalledWith('');
  });

  it('calls handleFormOpen with the row form and null when clicking a form name link', async () => {
    const user = userEvent.setup();
    const handleFormOpen = vi.fn();

    renderFormsTable({ handleFormOpen });

    await user.click(screen.getByText('Vitals'));
    expect(handleFormOpen).toHaveBeenNthCalledWith(1, vitalsForm, null);

    await user.click(screen.getByText('Laboratory Tests'));
    expect(handleFormOpen).toHaveBeenNthCalledWith(2, labForm, null);
    expect(handleFormOpen).toHaveBeenCalledTimes(2);
  });

  it('renders the search toolbar without rendering a table when tableRows is empty', () => {
    renderFormsTable({ tableRows: [] });

    const searchInput = screen.getByRole('searchbox');
    expect(searchInput).toBeInTheDocument();
    expect(searchInput).toHaveAttribute('placeholder', 'Search this list');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
