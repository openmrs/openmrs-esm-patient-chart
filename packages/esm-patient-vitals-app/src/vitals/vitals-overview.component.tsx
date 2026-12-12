import React, { type ChangeEvent, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReactToPrint } from 'react-to-print';
import {
  Button,
  ContentSwitcher,
  DataTableSkeleton,
  IconSwitch,
  InlineLoading,
  SkeletonPlaceholder,
} from '@carbon/react';
import { Analytics, Table } from '@carbon/react/icons';
import { CardHeader, EmptyState, ErrorState } from '@openmrs/esm-patient-common-lib';
import {
  AddIcon,
  PrinterIcon,
  age,
  getPatientName,
  formatDate,
  parseDate,
  useConfig,
  useLayoutType,
  useSession,
  userHasAccess,
} from '@openmrs/esm-framework';
import type { ConfigObject } from '../config-schema';
import type { VitalsTableHeader, VitalsTableRow } from './types';
import { useLaunchVitalsAndBiometricsForm } from '../utils';
import { useVitalsAndBiometrics, useConceptUnits, withUnit } from '../common';
import PaginatedVitals from './paginated-vitals.component';
import PrintComponent from './print/print.component';
import styles from './vitals-overview.scss';

const loadVitalsChart = () => import('./vitals-chart.component');
const VitalsChart = lazy(loadVitalsChart);

// A failed prefetch is ignored. Opening the chart view retries the import through React.lazy.
const prefetchVitalsChart = () => {
  loadVitalsChart().catch(() => { });
};

interface VitalsOverviewProps {
  patientUuid: string;
  patient: fhir.Patient;
  pageSize: number;
  urlLabel: string;
  pageUrl: string;
}

const VitalsOverview: React.FC<VitalsOverviewProps> = ({ patientUuid, patient, pageSize, urlLabel, pageUrl }) => {
  const { t } = useTranslation();
  const config = useConfig<ConfigObject>();
  const displayText = t('vitalSigns', 'vital signs');
  const headerTitle = t('vitals', 'Vitals');
  const [chartView, setChartView] = useState(false);
  const isTablet = useLayoutType() === 'tablet';
  const [isPrinting, setIsPrinting] = useState(false);
  const contentToPrintRef = useRef(null);
  const launchVitalsBiometricsForm = useLaunchVitalsAndBiometricsForm(patientUuid);

  const { excludePatientIdentifierCodeTypes } = useConfig();
  const { data: vitals, error, isLoading, isValidating } = useVitalsAndBiometrics(patientUuid);
  const { conceptUnits } = useConceptUnits();
  const showPrintButton = config.vitals.showPrintButton && !chartView;
  const session = useSession();
  const canRecordVitals = userHasAccess(['Add Encounters', 'Add Observations'], session?.user);

  const patientDetails = useMemo(() => {
    const getGender = (gender: string): string => {
      switch (gender) {
        case 'male':
          return t('male', 'Male');
        case 'female':
          return t('female', 'Female');
        case 'other':
          return t('other', 'Other');
        case 'unknown':
          return t('unknown', 'Unknown');
        default:
          return gender;
      }
    };

    const identifiers =
      patient?.identifier?.filter(
        (identifier) => !excludePatientIdentifierCodeTypes?.uuids.includes(identifier.type?.coding?.[0]?.code),
      ) ?? [];

    return {
      name: patient ? getPatientName(patient) : '',
      age: age(patient?.birthDate),
      gender: getGender(patient?.gender),
      location: patient?.address?.[0]?.city,
      identifiers: identifiers?.length ? identifiers.map(({ value }) => value) : [],
    };
  }, [patient, t, excludePatientIdentifierCodeTypes?.uuids]);

  const tableHeaders: Array<VitalsTableHeader> = [
    {
      key: 'dateRender',
      header: t('dateAndTime', 'Date and time'),
      isSortable: true,
      sortValues: (row) => [new Date(row.date).getTime()],
    },
    {
      key: 'temperatureRender',
      conceptUuid: config.concepts.temperatureUuid,
      header: withUnit(t('temperatureAbbreviated', 'Temp'), conceptUnits.get(config.concepts.temperatureUuid) ?? ''),
      isSortable: true,
      sortValues: (row) => [row.temperature],
    },
    {
      key: 'bloodPressureRender',
      header: withUnit(
        t('bloodPressureAbbreviated', 'BP'),
        conceptUnits.get(config.concepts.systolicBloodPressureUuid) ?? '',
      ),
      isSortable: true,
      sortValues: (row) => [row.systolic, row.diastolic],
    },
    {
      key: 'pulseRender',
      conceptUuid: config.concepts.pulseUuid,
      header: withUnit(t('pulse', 'Pulse'), conceptUnits.get(config.concepts.pulseUuid) ?? ''),
      isSortable: true,
      sortValues: (row) => [row.pulse],
    },
    {
      key: 'respiratoryRateRender',
      conceptUuid: config.concepts.respiratoryRateUuid,
      header: withUnit(
        t('respiratoryRateAbbreviated', 'R. Rate'),
        conceptUnits.get(config.concepts.respiratoryRateUuid) ?? '',
      ),
      isSortable: true,
      sortValues: (row) => [row.respiratoryRate],
    },
    {
      key: 'spo2Render',
      conceptUuid: config.concepts.oxygenSaturationUuid,
      header: withUnit(t('spo2', 'SpO2'), conceptUnits.get(config.concepts.oxygenSaturationUuid) ?? ''),
      isSortable: true,
      sortValues: (row) => [row.spo2],
    },
  ];

  const tableRows: Array<VitalsTableRow> = useMemo(
    () =>
      vitals?.map((vitalSigns) => {
        return {
          ...vitalSigns,
          dateRender: formatDate(parseDate(vitalSigns.date.toString()), { mode: 'wide', time: true }),
          bloodPressureRender: `${vitalSigns.systolic ?? '--'} / ${vitalSigns.diastolic ?? '--'}`,
          bloodPressureRenderInterpretation: vitalSigns.bloodPressureRenderInterpretation,
          pulseRender: vitalSigns.pulse ?? '--',
          pulseRenderInterpretation: vitalSigns.pulseRenderInterpretation,
          spo2Render: vitalSigns.spo2 ?? '--',
          spo2RenderInterpretation: vitalSigns.spo2RenderInterpretation,
          temperatureRender: vitalSigns.temperature ?? '--',
          temperatureRenderInterpretation: vitalSigns.temperatureRenderInterpretation,
          respiratoryRateRender: vitalSigns.respiratoryRate ?? '--',
          respiratoryRateRenderInterpretation: vitalSigns.respiratoryRateRenderInterpretation,
        };
      }),
    [vitals],
  );

  const onBeforeGetContentResolve = useRef(null);

  useEffect(() => {
    if (isPrinting && onBeforeGetContentResolve.current) {
      onBeforeGetContentResolve.current();
    }
  }, [isPrinting]);

  const handlePrint = useReactToPrint({
    contentRef: contentToPrintRef,
    documentTitle: `OpenMRS - ${patientDetails.name} - ${headerTitle}`,
    onBeforePrint: () =>
      new Promise<void>((resolve) => {
        if (patient && headerTitle) {
          onBeforeGetContentResolve.current = resolve;
          setIsPrinting(true);
        }
      }),
    onAfterPrint: () => {
      onBeforeGetContentResolve.current = null;
      setIsPrinting(false);
    },
  });

  return (
    <>
      {(() => {
        if (isLoading) {
          return <DataTableSkeleton role="progressbar" zebra />;
        }

        if (error) {
          return <ErrorState error={error} headerTitle={headerTitle} />;
        }

        if (vitals?.length) {
          return (
            <div className={styles.widgetCard}>
              <CardHeader title={headerTitle}>
                <div className={styles.backgroundDataFetchingIndicator}>
                  <span>{isValidating ? <InlineLoading /> : null}</span>
                </div>
                <div className={styles.vitalsHeaderActionItems}>
                  <ContentSwitcher
                    onChange={(evt: ChangeEvent<HTMLButtonElement> & { name: string }) =>
                      setChartView(evt.name === 'chartView')
                    }
                    onFocus={prefetchVitalsChart}
                    onMouseEnter={prefetchVitalsChart}
                    size={isTablet ? 'md' : 'sm'}
                    selectedIndex={chartView ? 1 : 0}
                  >
                    <IconSwitch name="tableView" text="Table view">
                      <Table size={16} />
                    </IconSwitch>
                    <IconSwitch name="chartView" text="Chart view">
                      <Analytics size={16} />
                    </IconSwitch>
                  </ContentSwitcher>
                  <>
                    {(showPrintButton || canRecordVitals) && <span className={styles.divider}>|</span>}
                    {showPrintButton && (
                      <Button
                        kind="ghost"
                        renderIcon={PrinterIcon}
                        iconDescription={t('addVitals', 'Add vitals')}
                        className={styles.printButton}
                        disabled={isPrinting}
                        onClick={handlePrint}
                      >
                        {t('print', 'Print')}
                      </Button>
                    )}
                    {canRecordVitals && (
                      <Button
                        kind="ghost"
                        renderIcon={AddIcon}
                        iconDescription={t('addVitals', 'Add vitals')}
                        onClick={launchVitalsBiometricsForm}
                      >
                        {t('add', 'Add')}
                      </Button>
                    )}
                  </>
                </div>
              </CardHeader>
              {chartView ? (
                <Suspense
                  fallback={
                    <SkeletonPlaceholder
                      className={styles.chartSkeleton}
                      role="progressbar"
                      aria-label={t('loading', 'Loading')}
                    />
                  }
                >
                  <VitalsChart patientVitals={vitals} conceptUnits={conceptUnits} config={config} />
                </Suspense>
              ) : (
                <div ref={contentToPrintRef}>
                  <PrintComponent subheader={headerTitle} patientDetails={patientDetails} />
                  <PaginatedVitals
                    isPrinting={isPrinting}
                    pageSize={pageSize}
                    pageUrl={pageUrl}
                    patientUuid={patientUuid}
                    tableHeaders={tableHeaders}
                    tableRows={tableRows}
                    urlLabel={urlLabel}
                    patient={patient}
                  />
                </div>
              )}
            </div>
          );
        }
        return (
          <EmptyState
            displayText={displayText}
            headerTitle={headerTitle}
            launchForm={canRecordVitals ? launchVitalsBiometricsForm : undefined}
          />
        );
      })()}
    </>
  );
};

export default VitalsOverview;
