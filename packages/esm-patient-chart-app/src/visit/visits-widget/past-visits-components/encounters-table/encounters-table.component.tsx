import React, { type ComponentProps, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import {
  Button,
  ComboBox,
  DataTable,
  DataTableSkeleton,
  Layer,
  OverflowMenu,
  OverflowMenuItem,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableExpandHeader,
  TableExpandRow,
  TableExpandedRow,
  TableHead,
  TableHeader,
  TableRow,
  TableSelectAll,
  TableSelectRow,
  TableToolbar,
  TableToolbarContent,
  Tile,
} from '@carbon/react';
import {
  EditIcon,
  isDesktop,
  TrashCanIcon,
  useConfig,
  useLayoutType,
  useSession,
  type EncounterType,
  ExtensionSlot,
  useFeatureFlag,
  PrinterIcon,
} from '@openmrs/esm-framework';
import { type ChartConfig } from '../../../../config-schema';
import { jsonSchemaResourceName } from '../../../../constants';
import { canModifyEncounter, confirmAndDeleteEncounter, editEncounter } from './encounter-actions';
import {
  downloadPdf,
  mapEncounter,
  useEncounterTypes,
  type EncountersTableProps,
  type MappedEncounter,
} from './encounters-table.resource';
import EncounterObservations from '../../encounter-observations';
import styles from './encounters-table.scss';

/**
 * This component is used by the AllEncountersTable and the completed forms tables to display
 * a table of encounters, with the actual data, pagination and filtering logic passed in
 * as props.
 */
const EncountersTable: React.FC<EncountersTableProps> = ({
  currentPage,
  encounterTypeToFilter,
  goTo,
  isLoading,
  pageSize,
  paginatedEncounters,
  patientUuid,
  setEncounterTypeToFilter,
  setPageSize,
  showEncounterTypeFilter,
  showVisitType,
  totalCount,
  isSelectable,
  canPrintEncounters,
  onEncounterSaved,
  encounterWorkspaceName,
  patient,
}) => {
  const { t } = useTranslation();
  const pageSizes = [10, 20, 30, 40, 50];
  const desktopLayout = isDesktop(useLayoutType());
  const session = useSession();
  const { mutate } = useSWRConfig();
  const responsiveSize = desktopLayout ? 'sm' : 'lg';
  const { data: encounterTypes, isLoading: isLoadingEncounterTypes } = useEncounterTypes();
  const enableEmbeddedFormView = useFeatureFlag('enable-embedded-form-view');
  const config = useConfig<ChartConfig>();
  const [isPrinting, setIsPrinting] = useState(false);

  const paginatedMappedEncounters = useMemo(
    () => (paginatedEncounters ?? []).map(mapEncounter).filter(Boolean),
    [paginatedEncounters],
  );

  const encountersByUuid = useMemo(
    () => new Map(paginatedMappedEncounters?.map((encounter) => [encounter.id, encounter]) ?? []),
    [paginatedMappedEncounters],
  );

  const tableHeaders = [
    {
      header: t('dateAndTime', 'Date & time'),
      key: 'datetime',
    },
    ...(showVisitType
      ? [
          {
            header: t('visitType', 'Visit type'),
            key: 'visitType',
          },
        ]
      : []),
    {
      header: t('encounterType', 'Encounter type'),
      key: 'encounterType',
    },
    {
      header: t('form', 'Form name'),
      key: 'formName',
    },
    {
      header: t('provider', 'Provider'),
      key: 'provider',
    },
  ];

  const handleDeleteEncounter = useCallback(
    (encounterUuid: string, encounterTypeName?: string) => {
      confirmAndDeleteEncounter({
        encounterUuid,
        encounterTypeName,
        patientUuid,
        t,
        mutate,
        onEncounterDeleted: onEncounterSaved,
      });
    },
    [mutate, onEncounterSaved, patientUuid, t],
  );

  const handlePrintSelected = (selectedRows: Array<any>) => {
    const selectedEncounterUuids = selectedRows.map((row) => row.id);
    setIsPrinting(true);
    downloadPdf(selectedEncounterUuids, t).finally(() => setIsPrinting(false));
  };

  if (isLoadingEncounterTypes || isLoading) {
    return <DataTableSkeleton role="progressbar" zebra />;
  }

  return (
    <div className={styles.container}>
      <DataTable
        headers={tableHeaders}
        overflowMenuOnHover={desktopLayout}
        rows={paginatedMappedEncounters ?? []}
        size={responsiveSize}
        useZebraStyles={totalCount > 1}
      >
        {({
          rows,
          headers,
          getHeaderProps,
          getRowProps,
          getExpandHeaderProps,
          getToolbarProps,
          getTableProps,
          getSelectionProps,
          selectedRows,
        }: {
          headers: Array<{ header: React.ReactNode; key: string }>;
          rows: Array<{ id: string; isExpanded: boolean; cells: Array<{ id: string; value: React.ReactNode }> }>;
          [key: string]: any;
        }) => {
          const selectedRowsCount = selectedRows.length;
          return (
            <TableContainer className={styles.tableContainer}>
              {showEncounterTypeFilter && (
                <TableToolbar {...getToolbarProps()}>
                  <TableToolbarContent>
                    <div className={styles.filterContainer}>
                      <ComboBox
                        aria-label={t('filterByEncounterType', 'Filter by encounter type')}
                        className={styles.substitutionType}
                        id="encounterTypeFilter"
                        items={encounterTypes}
                        itemToString={(item: EncounterType) => item?.display}
                        onChange={({ selectedItem }) => setEncounterTypeToFilter(selectedItem)}
                        placeholder={t('filterByEncounterType', 'Filter by encounter type')}
                        selectedItem={encounterTypeToFilter}
                        size={responsiveSize}
                      />
                    </div>
                    {isSelectable && canPrintEncounters && (
                      <Button
                        kind="ghost"
                        size={responsiveSize}
                        renderIcon={PrinterIcon}
                        disabled={selectedRowsCount === 0 || isPrinting}
                        onClick={() => handlePrintSelected(selectedRows)}
                      >
                        {isPrinting ? t('generating', 'Generating...') : t('printSelected', 'Print selected')}
                      </Button>
                    )}
                  </TableToolbarContent>
                </TableToolbar>
              )}
              <Table {...getTableProps()}>
                <TableHead>
                  <TableRow>
                    <TableExpandHeader enableToggle {...getExpandHeaderProps()} />
                    {isSelectable && canPrintEncounters && <TableSelectAll {...getSelectionProps()} />}
                    {headers.map((header, i) => (
                      <TableHeader className={styles.tableHeader} key={i} {...getHeaderProps({ header })}>
                        {header.header}
                      </TableHeader>
                    ))}
                    <TableHeader aria-label={t('actions', 'Actions')} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows?.map((row) => {
                    const encounter = encountersByUuid.get(row.id);

                    if (!encounter) return null;

                    const supportsEmbeddedFormView = (encounter: MappedEncounter) =>
                      encounter.form?.uuid &&
                      encounter.form.resources?.some((resource) => resource.name === jsonSchemaResourceName);

                    const canEditOrDeleteEncounter = canModifyEncounter(encounter, session?.user, config);

                    const canPrintEncounter = canPrintEncounters && supportsEmbeddedFormView(encounter);

                    return (
                      <React.Fragment key={encounter.id}>
                        <TableExpandRow {...getRowProps({ row })}>
                          {isSelectable && canPrintEncounters && <TableSelectRow {...getSelectionProps({ row })} />}
                          {row.cells.map((cell) => (
                            <TableCell key={cell.id}>{cell.value}</TableCell>
                          ))}
                          <TableCell className="cds--table-column-menu">
                            <Layer className={styles.layer}>
                              {(canEditOrDeleteEncounter || canPrintEncounter) && (
                                <OverflowMenu
                                  aria-label={t('encounterTableActionsMenu', 'Encounter table actions menu')}
                                  iconDescription={t('encounterTableActionsMenu', 'Encounter table actions menu')}
                                  flipped
                                  size={responsiveSize}
                                  align="left"
                                >
                                  {canEditOrDeleteEncounter && (
                                    <OverflowMenuItem
                                      className={styles.menuItem}
                                      itemText={t('editThisEncounter', 'Edit this encounter')}
                                      onClick={() =>
                                        editEncounter({
                                          patient,
                                          encounter: encounter.encounter,
                                          visitContext: encounter.encounter.visit,
                                          onEncounterSaved,
                                          workspaceName: encounterWorkspaceName,
                                        })
                                      }
                                    />
                                  )}
                                  {canPrintEncounter && (
                                    <OverflowMenuItem
                                      className={styles.menuItem}
                                      itemText={t('printEncounter', 'Print this encounter')}
                                      disabled={isPrinting}
                                      onClick={() => {
                                        setIsPrinting(true);
                                        downloadPdf([encounter.id], t).finally(() => setIsPrinting(false));
                                      }}
                                    />
                                  )}
                                  {canEditOrDeleteEncounter && (
                                    <OverflowMenuItem
                                      className={styles.menuItem}
                                      hasDivider
                                      isDelete
                                      itemText={t('deleteThisEncounter', 'Delete this encounter')}
                                      onClick={() => handleDeleteEncounter(encounter.id, encounter.form?.display)}
                                    />
                                  )}
                                </OverflowMenu>
                              )}
                            </Layer>
                          </TableCell>
                        </TableExpandRow>
                        {row.isExpanded ? (
                          <TableExpandedRow
                            className={styles.expandedRow}
                            colSpan={headers.length + (isSelectable ? 3 : 2)}
                          >
                            <>
                              {enableEmbeddedFormView && supportsEmbeddedFormView(encounter) ? (
                                <ExtensionSlot
                                  name="form-widget-slot"
                                  state={{
                                    additionalProps: { mode: 'embedded-view' },
                                    visitUuid: encounter.visitUuid ?? null,
                                    visitTypeUuid: encounter.visitTypeUuid ?? null,
                                    visitStartDatetime: encounter.visitStartDatetime ?? null,
                                    visitStopDatetime: encounter.visitStopDatetime ?? null,
                                    patientUuid: patientUuid,
                                    patient,
                                    formUuid: encounter.form.uuid,
                                    encounterUuid: encounter.id,
                                    promptBeforeClosing: () => {},
                                  }}
                                />
                              ) : (
                                <EncounterObservations observations={encounter.obs} />
                              )}
                              <>
                                {canEditOrDeleteEncounter && (
                                  <Button
                                    kind="ghost"
                                    onClick={() =>
                                      editEncounter({
                                        patient,
                                        encounter: encounter.encounter,
                                        visitContext: encounter.encounter.visit,
                                        onEncounterSaved,
                                        workspaceName: encounterWorkspaceName,
                                      })
                                    }
                                    renderIcon={(props: ComponentProps<typeof EditIcon>) => (
                                      <EditIcon size={16} {...props} />
                                    )}
                                  >
                                    {t('editThisEncounter', 'Edit this encounter')}
                                  </Button>
                                )}
                                {canEditOrDeleteEncounter && (
                                  <Button
                                    kind="danger--ghost"
                                    onClick={() => handleDeleteEncounter(encounter.id, encounter.form?.display)}
                                    renderIcon={(props: ComponentProps<typeof TrashCanIcon>) => (
                                      <TrashCanIcon size={16} {...props} />
                                    )}
                                  >
                                    {t('deleteThisEncounter', 'Delete this encounter')}
                                  </Button>
                                )}
                              </>
                            </>
                          </TableExpandedRow>
                        ) : (
                          <TableExpandedRow
                            className={styles.hiddenRow}
                            colSpan={headers.length + (isSelectable ? 3 : 2)}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
              {rows?.length === 0 && (
                <div className={styles.tileContainer}>
                  <Tile className={styles.tile}>
                    <div className={styles.tileContent}>
                      <p className={styles.content}>{t('noEncountersToDisplay', 'No encounters to display')}</p>
                      {showEncounterTypeFilter && encounterTypeToFilter && (
                        <p className={styles.helper}>{t('checkFilters', 'Check the filters above')}</p>
                      )}
                    </div>
                  </Tile>
                </div>
              )}
            </TableContainer>
          );
        }}
      </DataTable>
      {
        <Pagination
          forwardText={t('nextPage', 'Next page')}
          backwardText={t('previousPage', 'Previous page')}
          page={currentPage}
          pageSize={pageSize}
          pageSizes={pageSizes}
          totalItems={totalCount}
          onChange={({ pageSize: newPageSize, page }) => {
            if (newPageSize !== pageSize) {
              setPageSize(newPageSize);
            }
            if (page !== currentPage) {
              goTo(page);
            }
          }}
        />
      }
    </div>
  );
};

export default EncountersTable;
