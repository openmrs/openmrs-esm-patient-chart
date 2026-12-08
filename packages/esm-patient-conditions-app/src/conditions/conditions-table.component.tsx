import React, { type ComponentProps, useCallback, useMemo, useState } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import {
  Button,
  DataTable,
  DataTableSkeleton,
  Dropdown,
  InlineLoading,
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
  Tile,
  type DataTableHeader,
} from '@carbon/react';
import {
  AddIcon,
  formatDate,
  isDesktop as isDesktopLayout,
  launchWorkspace2,
  parseDate,
  useLayoutType,
  usePagination,
} from '@openmrs/esm-framework';
import { CardHeader, EmptyState, ErrorState, PatientChartPagination } from '@openmrs/esm-patient-common-lib';
import { ConditionsActionMenu } from './conditions-action-menu.component';
import {
  type Condition,
  type ConditionTableHeader,
  type ConditionTableRow,
  getOnsetSortValue,
  noopSortRow,
  useConditionsSorting,
} from './conditions.resource';
import styles from './conditions-table.scss';

interface ConditionsTableProps {
  conditions: Array<Condition> | null;
  error: Error | null;
  isLoading: boolean;
  isValidating: boolean;
  pageSize?: number;
  pageUrl?: string;
  patientUuid: string;
  tableAriaLabel: string;
  urlLabel?: string;
}

const ConditionsTable: React.FC<ConditionsTableProps> = ({
  conditions,
  error,
  isLoading,
  isValidating,
  pageSize,
  pageUrl,
  patientUuid,
  tableAriaLabel,
  urlLabel,
}) => {
  const { t } = useTranslation();
  const displayText = t('conditions_lower', 'conditions');
  const headerTitle = t('conditions', 'Conditions');
  const layout = useLayoutType();
  const isDesktop = isDesktopLayout(layout);
  const isTablet = !isDesktop;
  const [filter, setFilter] = useState<'All' | 'Active' | 'Inactive'>('Active');

  const launchConditionsForm = useCallback(
    () =>
      launchWorkspace2('conditions-form-workspace', {
        formContext: 'creating',
      }),
    [],
  );

  const filteredConditions = useMemo(() => {
    if (!filter || filter === 'All') {
      return conditions;
    }

    return conditions?.filter((condition) => condition.clinicalStatus === filter);
  }, [filter, conditions]);

  const headers: Array<ConditionTableHeader<ConditionTableRow>> = useMemo(
    () => [
      {
        key: 'display',
        header: t('condition', 'Condition'),
        isSortable: true,
        sortValue: (row) => row.display,
      },
      {
        key: 'onsetDateTimeRender',
        header: t('dateOfOnset', 'Date of onset'),
        isSortable: true,
        sortValue: (row) => getOnsetSortValue(row.onsetDateTime),
      },
      {
        key: 'status',
        header: t('status', 'Status'),
        isSortable: true,
        sortValue: (row) => row.status,
      },
    ],
    [t],
  );

  const tableRows: Array<ConditionTableRow> = useMemo(() => {
    return (
      filteredConditions?.map((condition) => ({
        ...condition,
        id: condition.id,
        condition: condition.display,
        abatementDateTime: condition.abatementDateTime,
        onsetDateTimeRender: condition.onsetDateTime
          ? formatDate(parseDate(condition.onsetDateTime), { mode: 'wide', time: 'for today' })
          : '--',
        status: condition.clinicalStatus,
      })) ?? []
    );
  }, [filteredConditions]);

  const { sortedRows, handleSortHeaderClick } = useConditionsSorting(headers, tableRows);
  const { results: paginatedConditions, goTo, currentPage } = usePagination(sortedRows, pageSize ?? 1);
  const displayedRows = pageSize != null ? paginatedConditions : sortedRows;
  const hasAnyNotes = displayedRows.some((row) => Boolean(row.note));

  const handleConditionStatusChange = ({ selectedItem }) => setFilter(selectedItem.id);

  if (isLoading) {
    return <DataTableSkeleton role="progressbar" zebra />;
  }

  if (error) {
    return <ErrorState error={error} headerTitle={headerTitle} />;
  }

  if (conditions?.length) {
    return (
      <div className={styles.widgetCard}>
        <CardHeader title={headerTitle}>
          <span>{isValidating ? <InlineLoading /> : null}</span>
          <div className={styles.rightMostFlexContainer}>
            <div className={styles.filterContainer}>
              <Dropdown
                id="conditionStatusFilter"
                initialSelectedItem={{ id: 'Active', label: t('active', 'Active') }}
                label=""
                titleText={t('show', 'Show') + ':'}
                type="inline"
                items={[
                  { id: 'All', label: t('all', 'All') },
                  { id: 'Active', label: t('active', 'Active') },
                  { id: 'Inactive', label: t('inactive', 'Inactive') },
                ]}
                itemToString={(item) => (item ? item.label : '')}
                onChange={handleConditionStatusChange}
                size={isTablet ? 'lg' : 'sm'}
              />
            </div>
            <div className={styles.divider}>|</div>
            <Button
              kind="ghost"
              renderIcon={(props: ComponentProps<typeof AddIcon>) => <AddIcon size={16} {...props} />}
              iconDescription="Add conditions"
              onClick={launchConditionsForm}
            >
              {t('add', 'Add')}
            </Button>
          </div>
        </CardHeader>
        <DataTable
          headers={headers}
          isSortable
          overflowMenuOnHover={isDesktop}
          rows={displayedRows}
          size={isTablet ? 'lg' : 'sm'}
          sortRow={noopSortRow}
          useZebraStyles
        >
          {({ rows, headers, getExpandedRowProps, getHeaderProps, getRowProps, getTableProps }) => (
            <>
              <TableContainer className={styles.tableContainer}>
                <Table {...getTableProps()} aria-label={tableAriaLabel} className={styles.table}>
                  <TableHead>
                    <TableRow>
                      {hasAnyNotes && <TableExpandHeader aria-label={t('expandRow', 'Expand row')} />}
                      {(headers as Array<DataTableHeader & ConditionTableHeader<ConditionTableRow>>).map((header) => (
                        <TableHeader
                          className={classNames(styles.productiveHeading01, styles.text02)}
                          {...getHeaderProps({
                            header,
                            isSortable: header.isSortable,
                            onClick: handleSortHeaderClick,
                          })}
                        >
                          {header.header}
                        </TableHeader>
                      ))}
                      <TableHeader aria-label={t('actions', 'Actions')} />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row) => {
                      const matchingCondition = conditions.find((condition) => condition.id == row.id);
                      const hasNote = Boolean(matchingCondition?.note);

                      const cells = (
                        <>
                          {row.cells.map((cell) => (
                            <TableCell key={cell.id}>
                              {cell.value?.content ?? cell.info.header === 'status'
                                ? t(cell.value.toLowerCase(), cell.value)
                                : cell.value}
                            </TableCell>
                          ))}
                          <TableCell className="cds--table-column-menu">
                            <ConditionsActionMenu condition={matchingCondition} patientUuid={patientUuid} />
                          </TableCell>
                        </>
                      );

                      if (!hasAnyNotes) {
                        return <TableRow key={row.id}>{cells}</TableRow>;
                      }

                      return (
                        <React.Fragment key={row.id}>
                          {hasNote ? (
                            <TableExpandRow {...getRowProps({ row })}>{cells}</TableExpandRow>
                          ) : (
                            <TableRow className="cds--parent-row" data-parent-row="true">
                              <TableCell className="cds--table-expand" />
                              {cells}
                            </TableRow>
                          )}
                          {row.isExpanded && hasNote ? (
                            <TableExpandedRow
                              className={styles.expandedRow}
                              colSpan={headers.length + 2}
                              {...getExpandedRowProps({ row })}
                            >
                              <div className={styles.noteContainer}>
                                <span className={styles.noteLabel}>{t('note', 'Note')}</span>
                                <p className={styles.noteText}>{matchingCondition.note}</p>
                              </div>
                            </TableExpandedRow>
                          ) : (
                            <TableExpandedRow className={styles.hiddenRow} hidden colSpan={headers.length + 2} />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>

              {rows.length === 0 ? (
                <div className={styles.tileContainer}>
                  <Tile className={styles.tile}>
                    <div className={styles.tileContent}>
                      <p className={styles.content}>{t('noConditionsToDisplay', 'No conditions to display')}</p>
                      <p className={styles.helper}>{t('checkFilters', 'Check the filters above')}</p>
                    </div>
                  </Tile>
                </div>
              ) : null}
            </>
          )}
        </DataTable>
        {pageSize != null && (
          <PatientChartPagination
            currentItems={displayedRows.length}
            onPageNumberChange={({ page }) => goTo(page)}
            pageNumber={currentPage}
            pageSize={pageSize}
            totalItems={filteredConditions.length}
            dashboardLinkUrl={pageUrl}
            dashboardLinkLabel={urlLabel}
          />
        )}
      </div>
    );
  }

  return <EmptyState displayText={displayText} headerTitle={headerTitle} launchForm={launchConditionsForm} />;
};

export default ConditionsTable;
