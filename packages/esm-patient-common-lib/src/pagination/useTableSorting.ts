import { useCallback, useEffect, useMemo, useState } from 'react';
import { type DataTableSortState } from '@carbon/react';
import { parseDate } from '@openmrs/esm-framework';

export type TableSortValue = string | number | null | undefined;

export interface SortableTableHeader<Row> {
  key: string;
  header: string;
  /** Set this to `false` for a column without `sortValues`, so that its header isn't a sort button. */
  isSortable?: boolean;
  /**
   * The values a row is sorted by, rather than the text its cell shows. They are compared in
   * order, so that later values break ties between earlier ones.
   */
  sortValues?: (row: Row) => Array<TableSortValue>;
}

interface UseTableSortingOptions<Row> {
  /** All of the rows, before they are split into pages. */
  rows: Array<Row>;
  headers: Array<SortableTableHeader<Row>>;
  /** Whether the table is rendered, rather than a loading, empty or error state. */
  isTableShown: boolean;
}

const unsorted: { key: string; sortDirection: DataTableSortState } = { key: '', sortDirection: 'NONE' };

const isMissing = (value: TableSortValue) => value == null || value === '';

/**
 * Compares two rows' sort values in the given direction. A missing value always sorts after a
 * present one, whichever the direction, so that rows without a value stay at the bottom.
 */
function compareSortValues(valuesA: Array<TableSortValue>, valuesB: Array<TableSortValue>, direction: 1 | -1) {
  for (let i = 0; i < Math.max(valuesA.length, valuesB.length); i++) {
    const a = valuesA[i];
    const b = valuesB[i];

    if (isMissing(a) !== isMissing(b)) {
      return isMissing(a) ? 1 : -1;
    }

    if (!isMissing(a)) {
      const result =
        typeof a === 'number' && typeof b === 'number'
          ? a - b
          : String(a).localeCompare(String(b), undefined, { numeric: true });

      if (result !== 0) {
        return result * direction;
      }
    }
  }

  return 0;
}

/** Returns a date as a timestamp to sort by, or `null` when there is no valid date. */
export function getDateSortValue(date: string | null | undefined): number | null {
  // `parseDate` reads a missing date as the current time
  const timestamp = date ? parseDate(date).getTime() : NaN;
  return Number.isNaN(timestamp) ? null : timestamp;
}

/**
 * Keeps Carbon's comparator inert so that `useTableSorting` sorts the rows and Carbon does not
 * sort them again. Pass this as the table's `sortRow`.
 */
export const noopSortRow = () => 0;

/**
 * Sorts all of a table's rows, rather than just the ones on the visible page, in the direction
 * shown by the header's sort arrow. Paginate the returned `sortedRows`, and pass
 * `handleSortHeaderClick` to Carbon's `getHeaderProps` as `onClick`.
 *
 * The sort state is read from the header's click handler, which Carbon calls exactly once per
 * click with the state it is transitioning to. Carbon's `sortRow` is not used for this because it
 * is skipped when a header returns to `NONE`, and never called for a page with a single row.
 */
export function useTableSorting<Row>({ rows, headers, isTableShown }: UseTableSortingOptions<Row>) {
  const [sortParams, setSortParams] = useState(unsorted);

  // Carbon keeps the sort arrow in the table's own state, so it's gone once the table is unmounted
  useEffect(() => {
    if (!isTableShown) {
      setSortParams(unsorted);
    }
  }, [isTableShown]);

  const handleSortHeaderClick = useCallback(
    (
      _event: unknown,
      { sortHeaderKey, sortDirection }: { sortHeaderKey: string; sortDirection: DataTableSortState },
    ) => {
      setSortParams({ key: sortHeaderKey, sortDirection });
    },
    [],
  );

  const sortedRows = useMemo(() => {
    const sortValues = headers.find((header) => header.key === sortParams.key)?.sortValues;

    if (!sortValues || sortParams.sortDirection === 'NONE') {
      return rows;
    }

    const direction = sortParams.sortDirection === 'DESC' ? -1 : 1;
    return rows?.slice().sort((a, b) => compareSortValues(sortValues(a), sortValues(b), direction));
  }, [headers, rows, sortParams]);

  return { handleSortHeaderClick, sortedRows };
}
