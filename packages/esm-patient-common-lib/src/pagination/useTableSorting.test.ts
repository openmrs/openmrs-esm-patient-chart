import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { type DataTableSortState } from '@carbon/react';
import { getDateSortValue, type SortableTableHeader, useTableSorting } from './useTableSorting';

interface Row {
  id: string;
  name?: string;
  date?: string | null;
  systolic?: number;
  diastolic?: number;
}

const headers: Array<SortableTableHeader<Row>> = [
  { key: 'name', header: 'Name', sortValues: (row) => [row.name] },
  { key: 'date', header: 'Date', sortValues: (row) => [getDateSortValue(row.date)] },
  { key: 'bp', header: 'BP', sortValues: (row) => [row.systolic, row.diastolic] },
  { key: 'actions', header: 'Actions', isSortable: false },
];

function renderTableSorting(rows: Array<Row>) {
  const { result, rerender } = renderHook(({ isTableShown }) => useTableSorting({ rows, headers, isTableShown }), {
    initialProps: { isTableShown: true },
  });

  return {
    rerender,
    sort: (sortHeaderKey: string, sortDirection: DataTableSortState) =>
      act(() => result.current.handleSortHeaderClick(undefined, { sortHeaderKey, sortDirection })),
    getIds: () => result.current.sortedRows.map((row) => row.id),
  };
}

describe('useTableSorting', () => {
  it('sorts in the direction of the sort arrow and restores the original order', () => {
    const { getIds, sort } = renderTableSorting([
      { id: 'sept-2024', date: '2024-09-03T09:00:00.000+0000' },
      { id: 'jun-2021', date: '2021-06-05T09:00:00.000+0000' },
      { id: 'jan-2025', date: '2025-01-11T09:00:00.000+0000' },
    ]);
    expect(getIds()).toEqual(['sept-2024', 'jun-2021', 'jan-2025']);

    sort('date', 'ASC');
    expect(getIds()).toEqual(['jun-2021', 'sept-2024', 'jan-2025']);

    sort('date', 'DESC');
    expect(getIds()).toEqual(['jan-2025', 'sept-2024', 'jun-2021']);

    sort('date', 'NONE');
    expect(getIds()).toEqual(['sept-2024', 'jun-2021', 'jan-2025']);
  });

  it('keeps rows without a value last in both directions', () => {
    const { getIds, sort } = renderTableSorting([
      { id: 'null', date: null },
      { id: '2021', name: 'B', date: '2021-06-05' },
      { id: 'invalid', name: '', date: 'not a date' },
      { id: '2020', name: 'A', date: '2020-06-05' },
    ]);

    sort('date', 'ASC');
    expect(getIds()).toEqual(['2020', '2021', 'null', 'invalid']);

    sort('date', 'DESC');
    expect(getIds()).toEqual(['2021', '2020', 'null', 'invalid']);

    sort('name', 'DESC');
    expect(getIds()).toEqual(['2021', '2020', 'null', 'invalid']);
  });

  it('breaks ties with the later sort values', () => {
    const { getIds, sort } = renderTableSorting([
      { id: '120/80', systolic: 120, diastolic: 80 },
      { id: '120/--', systolic: 120 },
      { id: '120/70', systolic: 120, diastolic: 70 },
      { id: '90/60', systolic: 90, diastolic: 60 },
    ]);

    sort('bp', 'ASC');
    expect(getIds()).toEqual(['90/60', '120/70', '120/80', '120/--']);

    sort('bp', 'DESC');
    expect(getIds()).toEqual(['120/80', '120/70', '120/--', '90/60']);
  });

  it('sorts numbers within text by their value', () => {
    const { getIds, sort } = renderTableSorting([
      { id: '10', name: 'Dose 10' },
      { id: '9', name: 'Dose 9' },
    ]);

    sort('name', 'ASC');
    expect(getIds()).toEqual(['9', '10']);
  });

  it('leaves the rows in their original order for a column without sort values', () => {
    const { getIds, sort } = renderTableSorting([
      { id: '2', name: 'B' },
      { id: '1', name: 'A' },
    ]);

    sort('actions', 'ASC');
    expect(getIds()).toEqual(['2', '1']);
  });

  it('clears the sort when the table is no longer shown', () => {
    const { getIds, rerender, sort } = renderTableSorting([
      { id: '2', name: 'B' },
      { id: '1', name: 'A' },
    ]);

    sort('name', 'ASC');
    expect(getIds()).toEqual(['1', '2']);

    rerender({ isTableShown: false });
    rerender({ isTableShown: true });
    expect(getIds()).toEqual(['2', '1']);
  });
});
