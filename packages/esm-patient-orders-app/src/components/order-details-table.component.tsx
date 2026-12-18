import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { capitalize } from 'lodash-es';
import { useTranslation } from 'react-i18next';
import { useReactToPrint } from 'react-to-print';
import {
  Button,
  DataTable,
  DataTableSkeleton,
  Dropdown,
  InlineLoading,
  Layer,
  OverflowMenu,
  OverflowMenuItem,
  Search,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableExpandedRow,
  TableExpandHeader,
  TableExpandRow,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbarContent,
  Tag,
  Tile,
} from '@carbon/react';
import {
  CardHeader,
  EmptyState,
  ErrorState,
  getDrugOrderByUuid,
  getPatientChartWindowProps,
  PatientChartPagination,
  type FulfillerStatus,
  type Order,
  type OrderBasketItem,
  type OrderType,
  type OrderUrgency,
  useLaunchWorkspaceRequiringVisit,
  useOrderBasket,
  useOrderTypes,
  usePatientOrders,
} from '@openmrs/esm-patient-common-lib';
import { prepMedicationOrderPostData } from '@openmrs/esm-patient-medications-app/src/api/api';
import { prepTestOrderPostData } from '@openmrs/esm-patient-tests-app/src/test-orders/api';
import { prepOrderPostData } from '../order-basket/general-order-type/resources';
import {
  AddIcon,
  age,
  ExtensionSlot,
  formatDate,
  getCoreTranslation,
  getPatientName,
  launchWorkspace2,
  OpenmrsDateRangePicker,
  parseDate,
  PrinterIcon,
  useConfig,
  useLayoutType,
  usePagination,
} from '@openmrs/esm-framework';
import { buildGeneralOrder, buildLabOrder, buildMedicationOrder } from '../utils';
import { ORDER_TYPES, getOrderGrouping, isValidOmrsOrderType } from '../constants/order-types';
import GeneralOrderTable from './general-order-table.component';
import MedicationRecord from './medication-record.component';
import PrintComponent from '../print/print.component';
import styles from './order-details-table.scss';

// The OpenMRS REST datetime format, for example 2026-11-18T00:00:00.000+0200
const apiDateTimeFormat = 'YYYY-MM-DDTHH:mm:ss.SSSZZ';

interface OrderDetailsProps {
  patientUuid: string;
  patient: fhir.Patient;
  showAddButton?: boolean;
  showPrintButton?: boolean;
  title?: string;
}

interface OrderBasketItemActionsProps {
  orderItem: Order;
  patient: fhir.Patient;
}

interface OrderHeaderProps {
  key: string;
  header: string;
  isSortable: boolean;
}

function getPriorityTagType(urgency: OrderUrgency) {
  switch (urgency) {
    case 'ROUTINE':
      return 'green';
    case 'STAT':
      return 'red';
    default:
      return 'gray';
  }
}

function getStatusTagType(status: FulfillerStatus) {
  switch (status) {
    case 'RECEIVED':
      return 'blue';
    case 'IN_PROGRESS':
      return 'cyan';
    case 'ON_HOLD':
      return 'teal';
    case 'EXCEPTION':
      return 'magenta';
    case 'COMPLETED':
      return 'green';
    case 'DECLINED':
      return 'red';
    default:
      return 'gray';
  }
}

const OrderDetailsTable: React.FC<OrderDetailsProps> = ({
  patientUuid,
  patient,
  showAddButton,
  showPrintButton,
  title,
}) => {
  const { t } = useTranslation();
  const defaultPageSize = 10;
  const headerTitle = t('orders', 'Orders');
  const isTablet = useLayoutType() === 'tablet';
  const responsiveSize = isTablet ? 'lg' : 'md';
  const _launchOrderBasket = useLaunchWorkspaceRequiringVisit(patientUuid, 'order-basket');
  const contentToPrintRef = useRef<HTMLDivElement | null>(null);
  const { excludePatientIdentifierCodeTypes } = useConfig();
  const [isPrinting, setIsPrinting] = useState(false);
  const { data: orderTypes } = useOrderTypes();
  const [selectedOrderTypeUuid, setSelectedOrderTypeUuid] = useState(null);
  // UI-controlled date range
  const [dateRange, setDateRange] = useState<[Date | null, Date | null]>([new Date(), new Date()]);
  // Derived API filter dates (ISO strings)
  const [startDate, endDate] = dateRange;
  // The first and last instants of the chosen local days, with their UTC offset. A date-only string is
  // read as a day of the server's time zone, which can leave out orders placed close to local midnight.
  const selectedFromDate = useMemo(
    () => (startDate ? dayjs(startDate).startOf('day').format(apiDateTimeFormat) : null),
    [startDate],
  );
  const selectedToDate = useMemo(
    () => (endDate ? dayjs(endDate).endOf('day').format(apiDateTimeFormat) : null),
    [endDate],
  );

  const selectedOrderType = orderTypes?.find((x) => x.uuid === selectedOrderTypeUuid);

  const getOrderTypeDisplayText = useCallback(
    (orderType: OrderType | undefined) => {
      if (!orderType) {
        return t('ordersLower', 'orders');
      }

      const label = (orderType.display || orderType.name || '').toLowerCase();
      if (label.includes('test')) {
        return t('testOrders', 'test orders');
      }
      if (label.includes('drug')) {
        return t('drugOrders', 'drug orders');
      }
      return t('ordersLower', 'orders');
    },
    [t],
  );

  const emptyStateDisplayText = useMemo(() => {
    return getOrderTypeDisplayText(selectedOrderType);
  }, [selectedOrderType, getOrderTypeDisplayText]);

  const getOrderTypeLabel = useCallback(
    (orderType: OrderType) => {
      if (!orderType) {
        return '';
      }
      if (!orderType.uuid) {
        return t('allOrders', 'All orders');
      }

      const label = (orderType.display || orderType.name || '').toLowerCase();
      if (label.includes('drug')) {
        const value = t('drugOrders', 'Drug orders');
        return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
      }
      if (label.includes('test')) {
        const value = t('testOrders', 'Test orders');
        return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
      }
      return orderType.display || orderType.name || '';
    },
    [t],
  );

  const {
    data: allOrders,
    error,
    isLoading,
    isValidating,
  } = usePatientOrders(patientUuid, 'ACTIVE', selectedOrderTypeUuid, selectedFromDate, selectedToDate);

  const displayedOrders = useMemo(() => allOrders ?? [], [allOrders]);

  const launchOrderBasketForNewItem = useCallback(
    () => _launchOrderBasket(null, { encounterUuid: '' }),
    [_launchOrderBasket],
  );

  const tableHeaders: Array<OrderHeaderProps> = [
    {
      key: 'orderNumber',
      header: t('orderNumber', 'Order number'),
      isSortable: true,
    },
    {
      key: 'dateOfOrder',
      header: t('dateOfOrder', 'Date of order'),
      isSortable: true,
    },
    {
      key: 'orderType',
      header: t('orderType', 'Order type'),
      isSortable: true,
    },
    {
      key: 'order',
      header: t('order', 'Order'),
      isSortable: true,
    },
    {
      key: 'priority',
      header: t('priority', 'Priority'),
      isSortable: false,
    },
    {
      key: 'orderedBy',
      header: t('orderedBy', 'Ordered by'),
      isSortable: false,
    },
    {
      key: 'status',
      header: t('status', 'Status'),
      isSortable: false,
    },
  ];

  const tableRows = useMemo(
    () =>
      displayedOrders?.map((order) => ({
        id: order.uuid,
        dateActivated: order.dateActivated,
        orderNumber: order.orderNumber,
        dateOfOrder: <div className={styles.singleLineText}>{formatDate(parseDate(order.dateActivated))}</div>,
        orderType: capitalize(order.orderType?.display ?? '-'),
        order: order.display,
        priority: (
          <Tag type={getPriorityTagType(order.urgency)}>
            {
              // t('ON_SCHEDULED_DATE', 'On scheduled date')
              // t('ROUTINE', 'Routine')
              // t('STAT', 'STAT')
            }
            {t(order.urgency, capitalize(order.urgency.replaceAll('_', ' ')))}
          </Tag>
        ),
        orderedBy: order.orderer?.display,
        status: order.fulfillerStatus ? (
          <Tag type={getStatusTagType(order.fulfillerStatus)}>
            {
              // t('COMPLETED', 'Completed')
              // t('DECLINED', 'Declined')
              // t('DISCONTINUED', 'Discontinued')
              // t('EXCEPTION', 'Exception')
              // t('IN_PROGRESS', 'In progress')
              // t('ON_HOLD', 'On hold')
              // t('RECEIVED', 'Received')
            }
            {t(order.fulfillerStatus, capitalize(order.fulfillerStatus.replaceAll('_', ' ')))}
          </Tag>
        ) : (
          '--'
        ),
      })) ?? [],
    [displayedOrders, t],
  );

  const { results: paginatedOrders, goTo, currentPage } = usePagination(tableRows, defaultPageSize);

  // The table gets every row and renders only the displayed ones. Passing it just the displayed rows
  // would print the current page, because Carbon copies new rows into its state in an effect that runs
  // after react-to-print has cloned the content.
  const displayedRows = isPrinting ? tableRows : paginatedOrders;
  const displayedRowIds = useMemo(() => new Set(displayedRows.map((row) => row.id)), [displayedRows]);

  const patientDetails = useMemo(() => {
    const getGender = (gender: string): string => {
      switch (gender) {
        case 'male':
          return getCoreTranslation('male');
        case 'female':
          return getCoreTranslation('female');
        case 'other':
          return getCoreTranslation('other');
        case 'unknown':
          return getCoreTranslation('unknown');
        default:
          return gender;
      }
    };

    const identifiers =
      patient?.identifier?.filter(
        (identifier) => !excludePatientIdentifierCodeTypes?.uuids?.includes(identifier.type?.coding?.[0]?.code),
      ) ?? [];

    return {
      name: patient ? getPatientName(patient) : '',
      age: age(patient?.birthDate),
      gender: getGender(patient?.gender),
      location: patient?.address?.[0]?.city,
      identifiers: identifiers?.length ? identifiers.map(({ value }) => value) : [],
    };
  }, [patient, excludePatientIdentifierCodeTypes?.uuids]);

  const onBeforeGetContentResolve = useRef<null | ((value?: unknown) => void)>(null);

  useEffect(() => {
    if (isPrinting && onBeforeGetContentResolve.current) {
      onBeforeGetContentResolve.current();
    }
  }, [isPrinting]);

  const handlePrint = useReactToPrint({
    contentRef: contentToPrintRef,
    documentTitle: `OpenMRS - ${patientDetails.name} - ${title}`,
    onBeforePrint: () =>
      new Promise<void>((resolve) => {
        if (patient && title) {
          onBeforeGetContentResolve.current = resolve;
          setIsPrinting(true);
        }
      }),
    onAfterPrint: () => {
      onBeforeGetContentResolve.current = null;
      setIsPrinting(false);
    },
    pageStyle: `
      @page {
        /* Remove browser default header (title) and footer (url) */
        margin: 0;
      }
      @media print {
        html,
        body {
          /* Tell browsers to print background colors */
          -webkit-print-color-adjust: exact;
          color-adjust: exact;
          margin: 0 !important;
          width: fit-content;
          padding: 0 !important;
          overflow: hidden;
          page-break-inside: avoid;
        }
      }
    `,
  });

  const orderTypesToDisplay = useMemo(
    () => [
      {
        display: t('allOrders', 'All orders'),
        uuid: null,
      },
      ...(orderTypes?.map((orderType) => ({
        display: orderType.display,
        uuid: orderType.uuid,
      })) ?? []),
    ],
    [orderTypes, t],
  );

  const handleDateFilterChange = useCallback(
    ([startDate, endDate]: [Date | null | undefined, Date | null | undefined]) => {
      setDateRange([startDate ?? null, endDate ?? null]);
    },
    [],
  );

  const isOmrsOrder = useCallback((orderItem: Order) => isValidOmrsOrderType(orderItem.type), []);

  return (
    <>
      <div className={styles.filterContainer}>
        <div className={styles.dropdownContainer}>
          <Dropdown
            id="orderTypeDropdown"
            items={orderTypesToDisplay}
            itemToString={(orderType: OrderType) => getOrderTypeLabel(orderType)}
            label={t('allOrders', 'All orders')}
            onChange={(e: { selectedItem: OrderType }) => {
              const selected = e.selectedItem;
              setSelectedOrderTypeUuid(selected?.uuid ?? null);
            }}
            selectedItem={orderTypesToDisplay.find((x) => x.uuid === selectedOrderTypeUuid)}
            titleText={t('selectOrderType', 'Select order type') + ':'}
            type="inline"
          />
        </div>
        <OpenmrsDateRangePicker
          className={styles.inlineDateRange}
          labelText={t('dateRange', 'Date range') + ':'}
          maxDate={new Date()}
          onChange={handleDateFilterChange}
          value={dateRange}
        />
      </div>

      {isLoading ? (
        <DataTableSkeleton role="progressbar" zebra />
      ) : error ? (
        <ErrorState error={error} headerTitle={title} />
      ) : orderTypes?.length > 0 ? (
        <>
          {!tableRows?.length ? (
            <EmptyState
              headerTitle={headerTitle}
              displayText={emptyStateDisplayText}
              launchForm={() => launchOrderBasketForNewItem()}
            />
          ) : (
            <div className={styles.widgetCard}>
              <CardHeader title={title}>
                {isValidating ? (
                  <span>
                    <InlineLoading />
                  </span>
                ) : null}
                <div className={styles.buttons}>
                  {showPrintButton && (
                    <Button
                      className={styles.printButton}
                      iconDescription={t('printOrder', 'Print order')}
                      kind="ghost"
                      disabled={isPrinting}
                      onClick={handlePrint}
                      renderIcon={PrinterIcon}
                    >
                      {t('print', 'Print')}
                    </Button>
                  )}
                  {showAddButton && (
                    <Button
                      className={styles.addButton}
                      kind="ghost"
                      renderIcon={AddIcon}
                      iconDescription={t('launchOrderBasket', 'Launch order basket')}
                      onClick={() => launchOrderBasketForNewItem()}
                    >
                      {t('add', 'Add')}
                    </Button>
                  )}
                </div>
              </CardHeader>
              <div ref={contentToPrintRef}>
                <PrintComponent subheader={title} patientDetails={patientDetails} />
                <DataTable
                  aria-label={t('orderDetails', 'Order details')}
                  data-floating-menu-container
                  headers={tableHeaders}
                  isSortable
                  overflowMenuOnHover={!isTablet}
                  rows={tableRows}
                  size={responsiveSize}
                  useZebraStyles
                >
                  {({
                    getExpandedRowProps,
                    getExpandHeaderProps,
                    getHeaderProps,
                    getRowProps,
                    getTableContainerProps,
                    getTableProps,
                    headers,
                    onInputChange,
                    rows,
                  }) => (
                    <>
                      <TableContainer {...getTableContainerProps()}>
                        {!isPrinting && (
                          <div className={styles.toolBarContent}>
                            <TableToolbarContent>
                              <Search
                                isExpanded
                                labelText={t('searchTable', 'Search table')}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => onInputChange(e)}
                                placeholder={t('searchTable', 'Search table')}
                              />
                            </TableToolbarContent>
                          </div>
                        )}
                        <Table className={styles.table} {...getTableProps()}>
                          <TableHead>
                            <TableRow>
                              <TableExpandHeader enableToggle {...getExpandHeaderProps()} />
                              {headers.map((header) => (
                                <TableHeader
                                  {...getHeaderProps({ header })}
                                  isSortable={!isPrinting && (header as unknown as OrderHeaderProps).isSortable}
                                >
                                  {header.header}
                                </TableHeader>
                              ))}
                              {!isPrinting && <TableExpandHeader />}
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {rows.map((row) => {
                              if (!displayedRowIds.has(row.id)) {
                                return null;
                              }

                              const matchingOrder = allOrders?.find((order) => order.uuid === row.id);
                              const isExpandable =
                                matchingOrder?.type === ORDER_TYPES.DRUG_ORDER ||
                                matchingOrder?.type === ORDER_TYPES.GENERAL_ORDER;

                              const cells = row.cells.map((cell) => (
                                <TableCell className={styles.tableCell} key={cell.id}>
                                  {cell.value?.['content'] ?? cell.value}
                                </TableCell>
                              ));

                              const actionCell = !isPrinting && (
                                <TableCell className="cds--table-column-menu">
                                  {matchingOrder && isOmrsOrder(matchingOrder) ? (
                                    <OrderBasketItemActions patient={patient} orderItem={matchingOrder} />
                                  ) : (
                                    <ExtensionSlot
                                      name={`${matchingOrder?.type}-action-menu-items-slot`}
                                      state={{
                                        className: styles.menuItem,
                                        orderItem: matchingOrder,
                                        responsiveSize,
                                      }}
                                    />
                                  )}
                                </TableCell>
                              );

                              return (
                                <React.Fragment key={row.id}>
                                  {isExpandable ? (
                                    <TableExpandRow className={styles.row} {...getRowProps({ row })}>
                                      {cells}
                                      {actionCell}
                                    </TableExpandRow>
                                  ) : (
                                    <TableRow className={styles.row} {...getRowProps({ row })}>
                                      <TableCell />
                                      {cells}
                                      {actionCell}
                                    </TableRow>
                                  )}
                                  {isExpandable &&
                                    (row.isExpanded ? (
                                      <TableExpandedRow
                                        colSpan={headers.length + (isPrinting ? 1 : 2)}
                                        {...getExpandedRowProps({
                                          row,
                                        })}
                                      >
                                        {matchingOrder?.type === ORDER_TYPES.DRUG_ORDER ? (
                                          <MedicationRecord medication={matchingOrder} />
                                        ) : (
                                          <GeneralOrderTable order={matchingOrder} />
                                        )}
                                      </TableExpandedRow>
                                    ) : (
                                      <TableExpandedRow
                                        className={styles.hiddenRow}
                                        colSpan={headers.length + (isPrinting ? 1 : 2)}
                                      />
                                    ))}
                                </React.Fragment>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>
                      {rows.every((row) => !displayedRowIds.has(row.id)) ? (
                        <div className={styles.tileContainer}>
                          <Tile className={styles.emptyStateTile}>
                            <div className={styles.tileContent}>
                              <p className={styles.content}>
                                {t('noMatchingOrdersToDisplay', 'No matching orders to display')}
                              </p>
                              <p className={styles.helperText}>{t('checkFilters', 'Check the filters above')}</p>
                            </div>
                          </Tile>
                        </div>
                      ) : null}
                    </>
                  )}
                </DataTable>
                {!isPrinting && (
                  <div className={styles.paginationContainer}>
                    <PatientChartPagination
                      pageNumber={currentPage}
                      totalItems={tableRows.length}
                      currentItems={paginatedOrders.length}
                      pageSize={defaultPageSize}
                      onPageNumberChange={({ page }) => goTo(page)}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </>
  );
};

function OrderBasketItemActions({ orderItem, patient }: OrderBasketItemActionsProps) {
  const { t } = useTranslation();
  const isDeclined = orderItem.fulfillerStatus === 'DECLINED';

  const { grouping, postDataPrepFn } = useMemo(() => {
    if (orderItem.type === ORDER_TYPES.DRUG_ORDER) {
      return {
        grouping: getOrderGrouping(ORDER_TYPES.DRUG_ORDER),
        postDataPrepFn: prepMedicationOrderPostData,
      };
    } else if (orderItem.type === ORDER_TYPES.TEST_ORDER) {
      return {
        grouping: getOrderGrouping(ORDER_TYPES.TEST_ORDER, orderItem.orderType.uuid),
        postDataPrepFn: prepTestOrderPostData,
      };
    } else {
      return {
        grouping: getOrderGrouping(ORDER_TYPES.GENERAL_ORDER, orderItem.orderType.uuid),
        postDataPrepFn: prepOrderPostData,
      };
    }
  }, [orderItem.type, orderItem.orderType.uuid]);
  const { orders, setOrders } = useOrderBasket<OrderBasketItem>(patient, grouping, postDataPrepFn);
  const alreadyInBasket = orders.some((x) => x.uuid === orderItem.uuid);

  // The workspaces read the patient / visit from their window props. No group props are passed: the chart's
  // workspace group only changes when the patient's active visit does, and this order's visit may be a past one.
  const windowProps = useMemo(
    () => ({ patient, patientUuid: patient.id, visitContext: orderItem.encounter.visit }),
    [patient, orderItem.encounter.visit],
  );

  const handleCancelOrder = useCallback(() => {
    if (orderItem.type === ORDER_TYPES.DRUG_ORDER) {
      getDrugOrderByUuid(orderItem.uuid)
        .then((res) => {
          const medicationOrder = res.data;
          const discontinueItem = buildMedicationOrder(medicationOrder, 'DISCONTINUE');
          setOrders([...orders, discontinueItem]);
          launchWorkspace2('order-basket', {}, windowProps);
        })
        .catch((e) => {
          console.error('Error cancelling drug order: ', e);
        });
    } else if (orderItem.type === ORDER_TYPES.TEST_ORDER) {
      const labItem = buildLabOrder(orderItem, 'DISCONTINUE');
      setOrders([...orders, labItem]);
      launchWorkspace2('order-basket', {}, windowProps);
    } else {
      const order = buildGeneralOrder(orderItem, 'DISCONTINUE');
      setOrders([...orders, order]);
      launchWorkspace2('order-basket', {}, windowProps);
    }
  }, [orderItem, setOrders, orders, windowProps]);

  const handleModifyOrder = useCallback(() => {
    if (orderItem.type === ORDER_TYPES.DRUG_ORDER) {
      // make another call to fetch the order,
      // this time with custom rep to include the drug field
      // (when we fetch the array containing orderItem, we fetched for
      // all order types and including the drug field in the custom rep will
      // yield an error)
      getDrugOrderByUuid(orderItem.uuid)
        .then((res) => {
          const medicationOrder = res.data;
          launchWorkspace2(
            'add-drug-order',
            { order: buildMedicationOrder(medicationOrder, 'REVISE'), orderToEditOrdererUuid: orderItem.orderer.uuid },
            windowProps,
          );
        })
        .catch((e) => {
          console.error('Error modifying drug order: ', e);
        });
    } else if (orderItem.type === ORDER_TYPES.TEST_ORDER) {
      const labItem = buildLabOrder(orderItem, 'REVISE');
      launchWorkspace2(
        'add-lab-order',
        { order: labItem, orderTypeUuid: orderItem.orderType.uuid, orderToEditOrdererUuid: orderItem.orderer.uuid },
        windowProps,
      );
    } else if (orderItem.type === ORDER_TYPES.GENERAL_ORDER) {
      const generalItem = buildGeneralOrder(orderItem, 'REVISE');
      launchWorkspace2(
        'orderable-concept-workspace',
        { order: generalItem, orderTypeUuid: orderItem.orderType.uuid, orderToEditOrdererUuid: orderItem.orderer.uuid },
        windowProps,
      );
    }
  }, [orderItem, windowProps]);

  const handleAddOrEditTestResults = useCallback(() => {
    launchWorkspace2(
      'test-results-form-workspace',
      { order: orderItem, labOrderWorkspaceName: 'add-lab-order' },
      getPatientChartWindowProps(patient.id),
    );
  }, [orderItem, patient.id]);

  // No actions available for declined orders
  if (isDeclined) {
    return null;
  }

  return (
    <Layer className={styles.layer}>
      <OverflowMenu
        aria-label={t('actionsMenu', 'Actions menu')}
        iconDescription={t('actionsMenu', 'Actions menu')}
        align="left"
        flipped
        selectorPrimaryFocus="#modify"
      >
        <OverflowMenuItem
          className={styles.menuItem}
          disabled={alreadyInBasket}
          id="modify"
          itemText={t('modifyOrder', 'Modify order')}
          onClick={handleModifyOrder}
        />
        {orderItem?.type === ORDER_TYPES.TEST_ORDER && (
          <OverflowMenuItem
            className={styles.menuItem}
            disabled={alreadyInBasket}
            id="reorder"
            itemText={
              orderItem.fulfillerStatus === 'COMPLETED'
                ? t('editResults', 'Edit results')
                : t('addResults', 'Add results')
            }
            onClick={handleAddOrEditTestResults}
          />
        )}
        <OverflowMenuItem
          className={styles.menuItem}
          disabled={alreadyInBasket || orderItem?.action === 'DISCONTINUE'}
          hasDivider
          id="discontinue"
          isDelete
          itemText={t('cancelOrder', 'Cancel order')}
          onClick={handleCancelOrder}
        />
      </OverflowMenu>
    </Layer>
  );
}

export default OrderDetailsTable;
