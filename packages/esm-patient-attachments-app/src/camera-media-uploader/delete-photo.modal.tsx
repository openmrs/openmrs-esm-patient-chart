import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';
import { getCoreTranslation } from '@openmrs/esm-framework';

interface DeletePhotoModalProps {
  close(): void;
  onConfirm(): void;
}

const DeletePhotoModal: React.FC<DeletePhotoModalProps> = ({ close, onConfirm }) => {
  const { t } = useTranslation();

  return (
    <>
      <ModalHeader
        closeModal={close}
        title={t('deletePhotoConfirmationTitle', 'Are you sure you want to delete this photo?')}
      />
      <ModalBody>
        <p>{t('deletePhotoConfirmationBody', 'This photo will be removed from the patient registration form.')}</p>
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={close}>
          {getCoreTranslation('cancel')}
        </Button>
        <Button autoFocus kind="danger" onClick={onConfirm}>
          {getCoreTranslation('delete')}
        </Button>
      </ModalFooter>
    </>
  );
};

export default DeletePhotoModal;
