import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { Button, InlineLoading, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';
import { showSnackbar, updateVisit, useVisit } from '@openmrs/esm-framework';
import { invalidateVisits, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import styles from './end-visit-dialog.scss';

interface EndVisitDialogProps {
  patientUuid: string;
  closeModal: () => void;
}

/**
 * This modal shows up when user clicks on the "End visit" button in the action menu within the
 * patient banner. It should only show when the patient has an active visit. See stop-visit.component.tsx
 * for the button.
 *
 * This dialog uses the patient chart store and SHOULD only be mounted within the patient chart
 */
const EndVisitDialog: React.FC<EndVisitDialogProps> = ({ patientUuid, closeModal }) => {
  const { t } = useTranslation();
  const { activeVisit } = useVisit(patientUuid);
  const { mutate: globalMutate } = useSWRConfig();
  const { activeVisit: storeActiveVisit, setActiveVisit } = usePatientChartStore(patientUuid);
  const [isEndingVisit, setIsEndingVisit] = useState(false);

  const handleEndVisit = () => {
    if (activeVisit && !isEndingVisit) {
      setIsEndingVisit(true);
      const endVisitPayload = {
        stopDatetime: new Date(),
      };

      const abortController = new AbortController();

      updateVisit(activeVisit.uuid, endVisitPayload, abortController)
        .then((response) => {
          // Refresh every visit list for the patient, not just the active visit, so the visits table
          // shows the visit's end time straight away
          invalidateVisits(globalMutate, patientUuid);
          window.dispatchEvent(new CustomEvent('queue-entry-updated'));
          closeModal();
          if (storeActiveVisit?.uuid == activeVisit.uuid) {
            setActiveVisit(null);
          }
          showSnackbar({
            isLowContrast: true,
            kind: 'success',
            subtitle: t('visitEndSuccessfully', `${response?.data?.visitType?.display} ended successfully`),
            title: t('visitEnded', 'Visit ended'),
          });
        })
        .catch((error) => {
          setIsEndingVisit(false);
          showSnackbar({
            title: t('errorEndingVisit', 'Error ending visit'),
            kind: 'error',
            isLowContrast: false,
            subtitle: error?.message,
          });
        });
    }
  };

  return (
    <div>
      <ModalHeader
        closeModal={closeModal}
        title={t('endActiveVisitConfirmation', 'Are you sure you want to end this active visit?')}
      />
      <ModalBody>
        <p className={styles.bodyShort02}>
          {t('youCanAddAdditionalEncounters', 'You can add additional encounters to this visit in the visit summary.')}
        </p>
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={closeModal}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button kind="danger" onClick={handleEndVisit} disabled={isEndingVisit}>
          {isEndingVisit ? (
            <InlineLoading description={t('endingVisit', 'Ending visit')} />
          ) : (
            t('endVisit_title', 'End Visit')
          )}
        </Button>
      </ModalFooter>
    </div>
  );
};

export default EndVisitDialog;
