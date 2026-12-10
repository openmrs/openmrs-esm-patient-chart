import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, InlineLoading, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';
import { type Visit, usePatient } from '@openmrs/esm-framework';
import { getPatientChartWindowProps, launchPatientChartWithWorkspaceOpen } from '@openmrs/esm-patient-common-lib';
import { isPatientDeceased } from '../../utils';
import { launchStartVisitWorkspace } from '../visit-form/launch-start-visit-workspace';
import styles from './start-visit-dialog.scss';

interface StartVisitDialogProps {
  patientUuid: string;
  closeModal: () => void;
  onCancel?: () => void;
  launchPatientChart?: boolean;
  onVisitStarted?: (visit: Visit) => void;
}

const StartVisitDialog: React.FC<StartVisitDialogProps> = ({
  patientUuid,
  closeModal,
  onCancel,
  launchPatientChart,
  onVisitStarted,
}) => {
  const { t } = useTranslation();
  const handleCancel = onCancel ?? closeModal;
  const { patient: chartPatient } = getPatientChartWindowProps(patientUuid);
  const { patient: fetchedPatient, isLoading } = usePatient(chartPatient ? null : patientUuid);
  const patient = chartPatient ?? fetchedPatient;
  const isPatientLoading = !chartPatient && isLoading;
  const isDeceased = isPatientDeceased(patient);

  const handleStartNewVisit = useCallback(() => {
    if (launchPatientChart) {
      launchPatientChartWithWorkspaceOpen({
        patientUuid,
        workspaceName: 'start-visit-workspace-form',
        additionalProps: { openedFrom: 'patient-chart-start-visit' },
        windowProps: {
          patient,
          patientUuid,
          visitContext: null,
        },
      });
    } else {
      launchStartVisitWorkspace({ openedFrom: 'patient-chart-start-visit', onVisitStarted }, patientUuid, patient);
    }

    closeModal();
  }, [closeModal, patientUuid, patient, launchPatientChart, onVisitStarted]);

  const modalHeaderText = t('noActiveVisit', 'No active visit');

  const modalBodyText = isDeceased
    ? t(
        'noActiveVisitDeceasedText',
        'You cannot start a new visit for a deceased patient. Would you like to add a past visit instead?',
      )
    : t(
        'noActiveVisitNoRDEText',
        "You can't add data to the patient chart without an active visit. Would you like to start a new visit?",
      );

  return (
    <div>
      <ModalHeader closeModal={handleCancel}>
        <span className={styles.header}>{modalHeaderText}</span>
      </ModalHeader>
      <ModalBody>
        {isPatientLoading ? (
          <InlineLoading description={`${t('loading', 'Loading')}...`} />
        ) : (
          <p className={styles.body}>{modalBodyText}</p>
        )}
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={handleCancel}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button kind="primary" disabled={isPatientLoading} onClick={handleStartNewVisit}>
          {isPatientLoading
            ? t('loading', 'Loading')
            : isDeceased
              ? t('addPastVisit', 'Add past visit')
              : t('startNewVisit', 'Start new visit')}
        </Button>
      </ModalFooter>
    </div>
  );
};

export default StartVisitDialog;
