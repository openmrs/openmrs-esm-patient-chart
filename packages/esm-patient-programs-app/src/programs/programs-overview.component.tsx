import React, { type ComponentProps, useCallback, useMemo } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import {
  Button,
  DataTable,
  DataTableSkeleton,
  InlineLoading,
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import {
  CardHeader,
  EmptyState,
  ErrorState,
  noopSortRow,
  PatientChartPagination,
  type SortableTableHeader,
  useTableSorting,
} from '@openmrs/esm-patient-common-lib';
import {
  AddIcon,
  type ConfigObject,
  formatDate,
  formatDatetime,
  launchWorkspace2,
  useConfig,
  useLayoutType,
  usePagination,
  isDesktop as desktopLayout,
} from '@openmrs/esm-framework';
import { type ConfigurableProgram, type PatientProgram } from '../types';
import { findLastState, programSortValues, usePrograms } from './programs.resource';
import { ProgramsActionMenu } from './programs-action-menu.component';
import styles from './programs-overview.scss';

interface ProgramsOverviewProps {
  basePath: string;
  patientUuid: string;
}

const ProgramsOverview: React.FC<ProgramsOverviewProps> = ({ basePath, patientUuid }) => {
  const programsCount = 5;
  const { t } = useTranslation();
  const config = useConfig<ConfigObject>();
  const displayText = t('programEnrollmentsLower', 'program enrollments');
  const headerTitle = t('carePrograms', 'Care Programs');
  const urlLabel = t('seeAll', 'See all');
  const pageUrl = `\${openmrsSpaBase}/patient/${patientUuid}/chart/programs`;
  const layout = useLayoutType();
  const isTablet = layout === 'tablet';
  const isDesktop = desktopLayout(layout);

  const { activeEnrollments, availablePrograms, eligiblePrograms, enrollments, error, isLoading, isValidating } =
    usePrograms(patientUuid);

  const tableHeaders: Array<SortableTableHeader<PatientProgram>> = useMemo(
    () => [
      {
        key: 'display',
        header: t('activePrograms', 'Active programs'),
        sortValues: programSortValues.display,
      },
      {
        key: 'location',
        header: t('location', 'Location'),
        sortValues: programSortValues.location,
      },
      {
        key: 'dateEnrolled',
        header: t('dateEnrolled', 'Date enrolled'),
        sortValues: programSortValues.dateEnrolled,
      },
      {
        key: 'status',
        header: t('status', 'Status'),
        sortValues: programSortValues.status,
      },
      {
        key: 'state',
        header: t('state', 'State'),
        sortValues: programSortValues.state,
      },
      {
        key: 'actions',
        header: t('actions', 'Actions'),
        isSortable: false,
      },
    ],
    [t],
  );

  const { handleSortHeaderClick, sortedRows: sortedEnrollments } = useTableSorting({
    rows: enrollments,
    headers: tableHeaders,
    isTableShown: !isLoading && !error && enrollments?.length > 0,
  });

  const { results: paginatedEnrollments, goTo, currentPage } = usePagination(sortedEnrollments ?? [], programsCount);

  const enrollmentsByUuid = useMemo(
    () => new Map(paginatedEnrollments?.map((enrollment) => [enrollment.uuid, enrollment]) ?? []),
    [paginatedEnrollments],
  );

  const launchProgramsForm = useCallback(() => launchWorkspace2('programs-form-workspace'), []);

  const tableRows = useMemo(() => {
    return paginatedEnrollments?.map((enrollment: ConfigurableProgram) => {
      const state = enrollment ? findLastState(enrollment.states) : null;
      return {
        id: enrollment.uuid,
        display: enrollment.display,
        location: enrollment.location?.display ?? '--',
        dateEnrolled: enrollment.dateEnrolled ? formatDatetime(new Date(enrollment.dateEnrolled)) : '--',
        status: enrollment.dateCompleted
          ? `${t('completedOn', 'Completed On')} ${formatDate(new Date(enrollment.dateCompleted))}`
          : t('active', 'Active'),
        state: state ? state.state.concept.display : '--',
      };
    });
  }, [paginatedEnrollments, t]);

  if (isLoading) {
    return <DataTableSkeleton role="progressbar" zebra />;
  }

  if (error) {
    return <ErrorState error={error} headerTitle={headerTitle} />;
  }

  if (enrollments?.length) {
    return (
      <div className={styles.widgetCard}>
        <CardHeader title={headerTitle}>
          <span>{isValidating ? <InlineLoading /> : null}</span>
          {config.hideAddProgramButton ? null : (
            <Button
              kind="ghost"
              renderIcon={(props: ComponentProps<typeof AddIcon>) => <AddIcon size={16} {...props} />}
              iconDescription={t('addPrograms', 'Add programs')}
              onClick={launchProgramsForm}
              disabled={availablePrograms?.length && eligiblePrograms?.length === 0}
            >
              {t('add', 'Add')}
            </Button>
          )}
        </CardHeader>
        {availablePrograms?.length && eligiblePrograms?.length === 0 && (
          <InlineNotification
            style={{ minWidth: '100%', margin: '0', padding: '0' }}
            kind={'info'}
            lowContrast
            subtitle={t('noEligibleEnrollments', 'There are no more programs left to enroll this patient in')}
            title={t('fullyEnrolled', 'Enrolled in all programs')}
          />
        )}
        <DataTable
          rows={tableRows}
          headers={tableHeaders}
          isSortable
          size={isTablet ? 'lg' : 'sm'}
          sortRow={noopSortRow}
          useZebraStyles
        >
          {({ rows, headers, getHeaderProps, getRowProps, getTableProps }) => (
            <TableContainer>
              <Table aria-label={t('programsOverview', 'Programs overview')} {...getTableProps()}>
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
                  {rows.map((row) => {
                    const enrollment = enrollmentsByUuid.get(row.id);

                    return (
                      <TableRow key={row.id} {...getRowProps({ row })}>
                        {row.cells.map((cell) => (
                          <TableCell key={cell.id}>{cell.value?.content ?? cell.value}</TableCell>
                        ))}
                        {enrollment && (
                          <TableCell className="cds--table-column-menu">
                            <ProgramsActionMenu patientUuid={patientUuid} programEnrollmentId={enrollment.uuid} />
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DataTable>
        <PatientChartPagination
          currentItems={paginatedEnrollments.length}
          onPageNumberChange={({ page }) => goTo(page)}
          pageNumber={currentPage}
          pageSize={programsCount}
          totalItems={enrollments?.length}
          dashboardLinkUrl={pageUrl}
          dashboardLinkLabel={urlLabel}
        />
      </div>
    );
  }

  return <EmptyState displayText={displayText} headerTitle={headerTitle} launchForm={launchProgramsForm} />;
};

export default ProgramsOverview;
