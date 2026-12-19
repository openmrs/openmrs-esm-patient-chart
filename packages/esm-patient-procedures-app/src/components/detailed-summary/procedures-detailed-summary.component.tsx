import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  DataTable,
  DataTableSkeleton,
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
} from '@carbon/react';
import { Add } from '@carbon/react/icons';
import {
  formatDate,
  isDesktop as isDesktopLayout,
  launchWorkspace2,
  parseDate,
  useConfig,
  useLayoutType,
  CardHeader,
  EmptyCard,
  ErrorState,
  formatPartialDate,
} from '@openmrs/esm-framework';
import {
  getDateSortValue,
  noopSortRow,
  PatientChartPagination,
  type SortableTableHeader,
  useTableSorting,
} from '@openmrs/esm-patient-common-lib';
import type { ConfigObject } from '../../config-schema';
import { useProcedures } from '../../procedures.resource';
import type { Procedure } from '../../types';
import { ProceduresActionMenu } from '../action-menu/procedures-action-menu.component';
import styles from './procedures-detailed-summary.scss';

type ProceduresDetailedSummaryProps = {
  patient: fhir.Patient;
};

type ProcedureTableRow = {
  id: string;
  display: string;
  procedureType: string;
  bodySite: string;
  startDateTimeRender: string;
  estimatedStartDate?: string;
  endDateTimeRender: string;
  status: string;
  notes?: string;
};

const ProceduresDetailedSummary = ({ patient }: ProceduresDetailedSummaryProps) => {
  const { t } = useTranslation();
  const { detailedViewPageSize } = useConfig<ConfigObject>();
  const headerTitle = t('procedures', 'Procedures');
  const displayText = t('procedures_lower', 'procedures');
  const layout = useLayoutType();
  const isDesktop = isDesktopLayout(layout);
  const launchProceduresForm = useCallback(
    () => launchWorkspace2('procedures-form-workspace', { formContext: 'creating' }),
    [],
  );

  const [currentPage, setCurrentPage] = useState(1);
  const startIndex = (currentPage - 1) * detailedViewPageSize;

  const { procedures, totalCount, error, isLoading, isValidating } = useProcedures(
    patient.id,
    startIndex,
    detailedViewPageSize,
  );

  const headers: Array<SortableTableHeader<Procedure>> = useMemo(
    () => [
      { key: 'display', header: t('procedure', 'Procedure'), sortValues: (p) => [p.display] },
      { key: 'procedureType', header: t('procedureType', 'Procedure type'), sortValues: (p) => [p.procedureType.name] },
      { key: 'bodySite', header: t('bodySite', 'Body site'), sortValues: (p) => [p.bodySite.display] },
      {
        key: 'startDateTimeRender',
        header: t('startDate', 'Start date'),
        sortValues: (p) => [getDateSortValue(p.estimatedStartDate ?? p.startDateTime)],
      },
      {
        key: 'endDateTimeRender',
        header: t('endDate', 'End date'),
        sortValues: (p) => [getDateSortValue(p.endDateTime)],
      },
      { key: 'status', header: t('status', 'Status'), sortValues: (p) => [p.status.display] },
    ],
    [t],
  );

  // The server pages the procedures, so this sorts the ones on the current page
  const { handleSortHeaderClick, sortedRows: sortedProcedures } = useTableSorting({
    rows: procedures,
    headers,
    isTableShown: !isLoading && !error && (totalCount > 0 || procedures?.length > 0),
  });

  const tableRows: ProcedureTableRow[] = useMemo(
    () =>
      sortedProcedures?.map((p) => ({
        id: p.uuid,
        display: p.display,
        procedureType: p.procedureType.name,
        bodySite: p.bodySite.display ?? '--',
        startDateTimeRender: p.estimatedStartDate ?? p.startDateTime,
        estimatedStartDate: p.estimatedStartDate,
        endDateTimeRender: p.endDateTime ? formatDate(parseDate(p.endDateTime), { mode: 'wide' }) : '--',
        status: p.status.display,
        notes: p.notes,
      })),
    [sortedProcedures],
  );

  if (isLoading) {
    return <DataTableSkeleton role="progressbar" zebra />;
  }

  if (error) {
    return <ErrorState error={error} headerTitle={headerTitle} />;
  }

  if (totalCount > 0 || procedures?.length) {
    return (
      <div className={styles.widgetCard}>
        <CardHeader title={headerTitle}>
          <span>{isValidating ? <InlineLoading /> : null}</span>
          <Button
            kind="ghost"
            renderIcon={(props) => <Add size={16} {...props} />}
            iconDescription={t('addProcedure', 'Add procedure')}
            onClick={launchProceduresForm}
          >
            {t('add', 'Add')}
          </Button>
        </CardHeader>
        <DataTable
          headers={headers}
          isSortable
          overflowMenuOnHover={isDesktop}
          rows={tableRows ?? []}
          size={isDesktop ? 'sm' : 'lg'}
          sortRow={noopSortRow}
          useZebraStyles
        >
          {({ rows, headers: carbonHeaders, getRowProps, getExpandedRowProps, getHeaderProps, getTableProps }) => (
            <>
              <TableContainer>
                <Table
                  {...getTableProps()}
                  className={styles.table}
                  aria-label={t('proceduresSummary', 'Procedures summary')}
                >
                  <TableHead>
                    <TableRow>
                      <TableExpandHeader aria-label={t('expandRow', 'Expand row')} />
                      {carbonHeaders.map((header) => (
                        <TableHeader {...getHeaderProps({ header, onClick: handleSortHeaderClick })} key={header.key}>
                          {header.header}
                        </TableHeader>
                      ))}
                      <TableHeader />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row) => {
                      const matchingRow = tableRows?.find((r) => r.id === row.id);
                      const matchingProcedure = procedures?.find((p) => p.uuid === row.id);
                      return (
                        <React.Fragment key={row.id}>
                          <TableExpandRow {...getRowProps({ row })}>
                            {row.cells.map((cell) => {
                              if (cell.info.header === 'startDateTimeRender') {
                                const display = matchingRow?.estimatedStartDate
                                  ? `${formatPartialDate(matchingRow.estimatedStartDate, { mode: 'wide' })}`
                                  : formatDate(parseDate(cell.value), { mode: 'wide', time: true });
                                return <TableCell key={cell.id}>{display}</TableCell>;
                              }
                              return <TableCell key={cell.id}>{cell.value}</TableCell>;
                            })}
                            <TableCell className="cds--table-column-menu">
                              <ProceduresActionMenu procedure={matchingProcedure} patientUuid={patient.id} />
                            </TableCell>
                          </TableExpandRow>
                          <TableExpandedRow
                            colSpan={headers.length + 2}
                            className="demo-expanded-td"
                            {...getExpandedRowProps({ row })}
                          >
                            <p>
                              <strong>{t('duration', 'Duration')}: </strong>
                              {matchingProcedure?.duration
                                ? `${matchingProcedure.duration} ${matchingProcedure.durationUnit?.display ?? ''}`
                                : '--'}
                            </p>
                            <p>
                              <strong>{t('notes', 'Notes')}: </strong>
                              {matchingRow?.notes ?? '--'}
                            </p>
                          </TableExpandedRow>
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
                      <p className={styles.content}>{t('noProceduresToDisplay', 'No procedures to display')}</p>
                    </div>
                  </Tile>
                </div>
              ) : null}
              <PatientChartPagination
                currentItems={rows.length}
                totalItems={totalCount}
                pageNumber={currentPage}
                pageSize={detailedViewPageSize}
                onPageNumberChange={({ page }: { page: number }) => setCurrentPage(page)}
              />
            </>
          )}
        </DataTable>
      </div>
    );
  }

  return <EmptyCard displayText={displayText} headerTitle={headerTitle} launchForm={launchProceduresForm} />;
};

export default ProceduresDetailedSummary;
