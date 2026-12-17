import { useCallback, useMemo, useState } from 'react';
import { type DataTableSortState } from '@carbon/react';
import { parseDate } from '@openmrs/esm-framework';
import { type Order } from '@openmrs/esm-patient-common-lib';

/** The value that each sortable column sorts by. The cells hold text formatted for display. */
const sortValues: Record<string, (order: Order) => number | string> = {
  orderNumber: (order) => order.orderNumber ?? '',
  dateOfOrder: (order) => parseDate(order.dateActivated).getTime(),
  orderType: (order) => order.orderType?.display ?? '',
  order: (order) => order.display ?? '',
};

function compareSortValues(a: number | string, b: number | string) {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  // `numeric` puts ORD-999 before ORD-1000
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

/**
 * Keeps Carbon's comparator inert so that `useOrdersSorting` sorts the orders and
 * Carbon does not sort the rows again. Pass this as the table's `sortRow`.
 */
export const noopSortRow = () => 0;

/**
 * Sorts all of the orders, rather than just the ones on the visible page, in the
 * direction shown by the header's sort arrow.
 *
 * The sort state is read from the header's click handler, which Carbon calls exactly
 * once per click with the state it is transitioning to. Carbon's `sortRow` is not used
 * for this because it is skipped when a header returns to `NONE`.
 */
export function useOrdersSorting(orders: Array<Order>) {
  const [sortParams, setSortParams] = useState<{ key: string; sortDirection: DataTableSortState }>({
    key: '',
    sortDirection: 'NONE',
  });

  const handleSortHeaderClick = useCallback(
    (
      _event: unknown,
      { sortHeaderKey, sortDirection }: { sortHeaderKey: string; sortDirection: DataTableSortState },
    ) => {
      setSortParams({ key: sortHeaderKey, sortDirection });
    },
    [],
  );

  const sortedOrders = useMemo(() => {
    const sortValue = sortValues[sortParams.key];

    if (!sortValue || sortParams.sortDirection === 'NONE') {
      return orders;
    }

    const direction = sortParams.sortDirection === 'DESC' ? -1 : 1;
    return orders.slice().sort((a, b) => compareSortValues(sortValue(a), sortValue(b)) * direction);
  }, [orders, sortParams]);

  return { handleSortHeaderClick, sortedOrders };
}
