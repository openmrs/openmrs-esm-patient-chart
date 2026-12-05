import React, { useCallback, useMemo } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '@carbon/react';
import {
  type Diagnosis,
  DiagnosisTags,
  Extension,
  ExtensionSlot,
  useAssignedExtensions,
  useConfig,
  type Visit,
} from '@openmrs/esm-framework';
import type { ChartConfig } from '../../../config-schema';
import { extractVisitMedications, extractVisitNotes } from '../visit.resource';
import { dedupeDiagnoses } from '../../dedupe-diagnoses';
import { encounterHasJsonSchemaForm, type EncountersTableProps } from './encounters-table/encounters-table.resource';
import styles from './visit-summary.scss';

interface VisitSummaryProps {
  visit: Visit;
  patientUuid: string;
  onEditEncounter?: EncountersTableProps['onEditEncounter'];
  patient?: EncountersTableProps['patient'];
}

const visitSummaryPanelSlot = 'visit-summary-panels';

const VisitSummary: React.FC<VisitSummaryProps> = ({ visit, patientUuid, onEditEncounter, patient }) => {
  const config = useConfig<ChartConfig>();
  const { t } = useTranslation();
  const extensions = useAssignedExtensions(visitSummaryPanelSlot);

  const diagnoses: Array<Diagnosis> = useMemo(() => {
    const diagnoses: Array<Diagnosis> = [];

    visit?.encounters?.forEach((enc) => {
      if (enc.diagnoses && enc.diagnoses.length > 0) {
        const validDiagnoses = enc.diagnoses.filter((diagnosis) => !diagnosis.voided);
        diagnoses.push(...validDiagnoses);
      }
    });

    return dedupeDiagnoses(diagnoses);
  }, [visit?.encounters]);

  const notes = useMemo(
    () => (config.disableEmptyTabs ? extractVisitNotes(visit, config.notesConceptUuids) : []),
    [config.disableEmptyTabs, config.notesConceptUuids, visit],
  );

  const medications = useMemo(
    () => (config.disableEmptyTabs ? extractVisitMedications(visit) : []),
    [config.disableEmptyTabs, visit],
  );

  const hasEncounters = (visit?.encounters?.length ?? 0) > 0;

  const hasCompletedForms = useMemo(
    () => (config.disableEmptyTabs ? visit?.encounters?.some(encounterHasJsonSchemaForm) ?? false : true),
    [config.disableEmptyTabs, visit?.encounters],
  );

  const isTabDisabled = useCallback(
    (extensionName: string) => {
      if (!config.disableEmptyTabs) {
        return false;
      }

      switch (extensionName) {
        case 'visit-summary-notes-panel':
          return notes.length === 0;
        case 'visit-summary-tests-panel':
          return !hasEncounters;
        case 'visit-summary-medications-panel':
          return medications.length === 0;
        case 'visit-summary-completed-forms-panel':
          return !hasCompletedForms;
        default:
          return false;
      }
    },
    [config.disableEmptyTabs, hasCompletedForms, hasEncounters, medications.length, notes.length],
  );

  const extensionState = useMemo(
    () => ({ patientUuid, visit, onEditEncounter, patient }),
    [patientUuid, visit, onEditEncounter, patient],
  );

  return (
    <div className={styles.summaryContainer}>
      <p className={styles.diagnosisLabel}>{t('diagnoses', 'Diagnoses')}</p>
      <div className={styles.diagnosesList}>
        {diagnoses.length > 0 ? (
          <DiagnosisTags diagnoses={diagnoses} showCertainty />
        ) : (
          <p className={classNames(styles.bodyLong01, styles.text02)} style={{ marginBottom: '0.5rem' }}>
            {t('noDiagnosesFound', 'No diagnoses found')}
          </p>
        )}
      </div>
      {extensions.length > 0 ? (
        <Tabs>
          <TabList aria-label="Visit summary tabs" className={styles.tablist}>
            {extensions.map((extension, index) => {
              const title = extension.meta?.title ?? extension.name;
              return (
                <Tab
                  key={extension.id}
                  className={styles.tab}
                  disabled={isTabDisabled(extension.name)}
                  id={`${extension.meta?.title || extension.name || index}-tab`}
                >
                  {t(title, title, {
                    ns: extension.moduleName,
                  })}
                </Tab>
              );
            })}
          </TabList>
          <TabPanels>
            {extensions.map((extension) => (
              <TabPanel key={extension.id}>
                <ExtensionSlot
                  name={visitSummaryPanelSlot}
                  select={(assignedExtensions) => assignedExtensions.filter((e) => e.id === extension.id)}
                >
                  <Extension state={extensionState} />
                </ExtensionSlot>
              </TabPanel>
            ))}
          </TabPanels>
        </Tabs>
      ) : (
        <ExtensionSlot name={visitSummaryPanelSlot} select={() => []} />
      )}
    </div>
  );
};

export default VisitSummary;
