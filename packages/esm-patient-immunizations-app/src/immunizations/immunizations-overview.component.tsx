import React, { useMemo, type ComponentProps } from 'react';
import classNames from 'classnames';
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
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { AddIcon, formatDate, launchWorkspace2, parseDate, usePagination } from '@openmrs/esm-framework';
import {
  CardHeader,
  EmptyState,
  ErrorState,
  getDateSortValue,
  noopSortRow,
  PatientChartPagination,
  type SortableTableHeader,
  useTableSorting,
} from '@openmrs/esm-patient-common-lib';
import { type ImmunizationGrouped } from '../types';
import { useImmunizations } from '../hooks/useImmunizations';
import styles from './immunizations-overview.scss';

export interface ImmunizationsOverviewProps {
  basePath: string;
  patient: fhir.Patient;
  patientUuid: string;
}

const ImmunizationsOverview: React.FC<ImmunizationsOverviewProps> = ({ patient, patientUuid, basePath }) => {
  const { t } = useTranslation();
  const immunizationsCount = 5;
  const displayText = t('immunizations__lower', 'immunizations');
  const headerTitle = t('immunizations', 'Immunizations');
  const urlLabel = t('seeAll', 'See all');
  const pageUrl = window.spaBase + basePath + '/immunizations';

  const { data: immunizations, error, isLoading, isValidating } = useImmunizations(patientUuid);

  const tableHeaders: Array<SortableTableHeader<ImmunizationGrouped>> = useMemo(
    () => [
      {
        key: 'vaccineName',
        header: t('recentVaccination', 'Recent vaccination'),
        sortValues: (immunization) => [immunization.vaccineName],
      },
      {
        key: 'vaccinationDate',
        header: t('vaccinationDate', 'Vaccination date'),
        sortValues: (immunization) => [getDateSortValue(immunization.existingDoses[0].occurrenceDateTime)],
      },
    ],
    [t],
  );

  const { handleSortHeaderClick, sortedRows: sortedImmunizations } = useTableSorting({
    rows: immunizations,
    headers: tableHeaders,
    isTableShown: !isLoading && !error && immunizations?.length > 0,
  });

  const {
    results: paginatedImmunizations,
    goTo,
    currentPage,
  } = usePagination(sortedImmunizations ?? [], immunizationsCount);

  const launchImmunizationsForm = React.useCallback(() => launchWorkspace2('immunization-form-workspace'), []);

  const tableRows = useMemo(() => {
    return paginatedImmunizations?.map((immunization, index) => ({
      ...immunization,
      id: `${index}`,
      vaccineName: immunization.vaccineName,
      vaccinationDate: `${formatDate(parseDate(immunization.existingDoses[0].occurrenceDateTime), {
        day: false,
        time: false,
      })}`,
    }));
  }, [paginatedImmunizations]);

  if (isLoading) {
    return <DataTableSkeleton role="progressbar" />;
  }

  if (error) {
    return <ErrorState error={error} headerTitle={headerTitle} />;
  }

  if (immunizations?.length) {
    return (
      <div className={styles.widgetCard}>
        <CardHeader title={headerTitle}>
          <span>{isValidating ? <InlineLoading /> : null}</span>
          <Button
            kind="ghost"
            renderIcon={(props: ComponentProps<typeof AddIcon>) => <AddIcon size={16} {...props} />}
            iconDescription={t('addImmunizations', 'Add immunizations')}
            onClick={launchImmunizationsForm}
          >
            {t('add', 'Add')}
          </Button>
        </CardHeader>
        <DataTable headers={tableHeaders} rows={tableRows} isSortable size="sm" sortRow={noopSortRow} useZebraStyles>
          {({ rows, headers, getHeaderProps, getTableProps }) => (
            <TableContainer>
              <Table {...getTableProps()}>
                <TableHead>
                  <TableRow>
                    {headers.map((header) => (
                      <TableHeader
                        className={classNames(styles.productiveHeading01, styles.text02)}
                        {...getHeaderProps({
                          header,
                          onClick: handleSortHeaderClick,
                        })}
                      >
                        {header.header}
                      </TableHeader>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.cells.map((cell) => (
                        <TableCell key={cell.id}>{cell.value?.content ?? cell.value}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DataTable>
        <div className={styles.paginationContainer}>
          <PatientChartPagination
            currentItems={paginatedImmunizations.length}
            onPageNumberChange={({ page }) => goTo(page)}
            pageNumber={currentPage}
            pageSize={immunizationsCount}
            totalItems={immunizations.length}
            dashboardLinkUrl={pageUrl}
            dashboardLinkLabel={urlLabel}
          />
        </div>
      </div>
    );
  }
  return <EmptyState displayText={displayText} headerTitle={headerTitle} launchForm={launchImmunizationsForm} />;
};

export default ImmunizationsOverview;
