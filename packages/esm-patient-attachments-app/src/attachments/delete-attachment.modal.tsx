import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ModalHeader, ModalBody, ModalFooter } from '@carbon/react';
import { getCoreTranslation, type Attachment } from '@openmrs/esm-framework';
import styles from './delete-attachment.scss';

interface DeleteAttachmentConfirmationProps {
  attachment?: Attachment;
  attachments?: Array<Attachment>;
  close: () => void;
  onConfirmation: (attachment?: Attachment) => void;
}

const DeleteAttachmentConfirmation: React.FC<DeleteAttachmentConfirmationProps> = ({
  close,
  attachment,
  attachments,
  onConfirmation,
}) => {
  const { t } = useTranslation();
  const isBulkDelete = Array.isArray(attachments) && attachments.length > 0;
  const count = isBulkDelete ? attachments.length : 1;

  return (
    <>
      <ModalHeader closeModal={close} className={styles.modalHeader}>
        {isBulkDelete
          ? t('deleteSelectedAttachments', 'Delete attachments')
          : t('deleteAttachment', 'Delete attachment')}
      </ModalHeader>
      <ModalBody>
        <p className={styles.bodyText}>
          {isBulkDelete
            ? t(
                'deleteSelectedAttachmentsConfirmationText',
                "Are you sure you want to delete {{count}} selected attachments? This action can't be undone.",
                { count },
              )
            : t(
                'deleteAttachmentConfirmationText',
                'Are you sure you want to delete the attachment "{{fileName}}"? This action can\'t be undone.',
                {
                  fileName: attachment?.filename,
                },
              )}
        </p>
      </ModalBody>
      <ModalFooter>
        <Button size="lg" kind="secondary" onClick={() => close()}>
          {getCoreTranslation('cancel')}
        </Button>
        <Button autoFocus kind="danger" onClick={() => onConfirmation?.(attachment)} size="lg">
          {getCoreTranslation('delete')}
        </Button>
      </ModalFooter>
    </>
  );
};

export default DeleteAttachmentConfirmation;
