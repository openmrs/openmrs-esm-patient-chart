import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@carbon/react';
import { showSnackbar } from '@openmrs/esm-framework';
import { isPatientDeceased } from '../utils';
import { launchStartVisitWorkspace } from './visit-form/launch-start-visit-workspace';

interface StartVisitButtonProps {
  patient: fhir.Patient;
  patientUuid: string;
  handleReturnToSearchList?: () => void;
  hidePatientSearch?: () => void;
}

/**
 * This button shows up in search results patient cards for patients with no active visit
 */
const StartVisitButton = ({
  patient,
  patientUuid,
  handleReturnToSearchList,
  hidePatientSearch,
}: StartVisitButtonProps) => {
  const { t } = useTranslation();
  const isDeceased = isPatientDeceased(patient);

  const handleStartVisit = useCallback(() => {
    hidePatientSearch?.();

    try {
      launchStartVisitWorkspace(
        {
          openedFrom: 'patient-chart-start-visit',
          handleReturnToSearchList,
        },
        patientUuid,
        patient,
      );
    } catch (error) {
      console.error('Error launching visit form workspace:', error);

      showSnackbar({
        isLowContrast: false,
        kind: 'error',
        title: t('errorStartingVisit', 'Error starting visit'),
        subtitle: error.message ?? t('errorStartingVisitDescription', 'An error occurred while starting the visit'),
      });
    }
  }, [patient, patientUuid, t, handleReturnToSearchList, hidePatientSearch]);

  const buttonText = isDeceased ? t('addPastVisit', 'Add past visit') : t('startVisit', 'Start visit');

  return (
    <Button aria-label={buttonText} kind="primary" onClick={handleStartVisit}>
      {buttonText}
    </Button>
  );
};

export default StartVisitButton;
