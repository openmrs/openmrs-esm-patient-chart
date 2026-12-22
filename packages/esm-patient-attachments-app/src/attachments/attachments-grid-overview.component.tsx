import React from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox, SkeletonPlaceholder } from '@carbon/react';
import { type Attachment } from '@openmrs/esm-framework';
import AttachmentThumbnail from './attachment-thumbnail.component';
import styles from './attachments-grid-overview.scss';

interface AttachmentsGridOverviewProps {
  isLoading: boolean;
  attachments: Array<Attachment>;
  onOpenAttachment: (attachment: Attachment) => void;
  selectedIds: ReadonlySet<string>;
  onToggleSelection: (attachmentId: string) => void;
}

const AttachmentsGridOverview: React.FC<AttachmentsGridOverviewProps> = ({
  attachments,
  isLoading,
  onOpenAttachment: openAttachment,
  selectedIds,
  onToggleSelection,
}) => {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <div className={styles.galleryContainer}>
        <SkeletonPlaceholder className={styles.attachmentThumbnailSkeleton} />
        <SkeletonPlaceholder className={styles.attachmentThumbnailSkeleton} />
        <SkeletonPlaceholder className={styles.attachmentThumbnailSkeleton} />
        <SkeletonPlaceholder className={styles.attachmentThumbnailSkeleton} />
      </div>
    );
  }

  return (
    <div className={styles.galleryContainer}>
      {attachments.map((attachment, i) => {
        const imageProps = {
          src: attachment.src,
          title: attachment.filename,
          style: {},
          onClick: () => openAttachment(attachment),
        };
        const isSelected = selectedIds.has(attachment.id);

        const { id, dateTime, bytesMimeType, bytesContentFamily } = attachment;
        const item = { id, dateTime, bytesMimeType, bytesContentFamily };

        return (
          // Change key={i} to key={attachment.id} (better React practice when items can be deleted)
          <div key={attachment.id} className={`${styles.card} ${isSelected ? styles.selectedCard : ''}`}>
            <div className={styles.checkboxWrapper} onClick={(event) => event.stopPropagation()}>
              <Checkbox
                id={`select-grid-attachment-${attachment.id}`}
                labelText={t('selectAttachment', 'Select {{fileName}}', {
                  fileName: attachment.filename,
                })}
                hideLabel
                checked={isSelected}
                onChange={() => onToggleSelection(attachment.id)}
              />
            </div>

            <AttachmentThumbnail imageProps={imageProps} item={item} />
            <p className={styles.title}>{attachment.filename}</p>
            <p className={styles.muted}>{attachment.dateTime}</p>
          </div>
        );
      })}
    </div>
  );
};

export default AttachmentsGridOverview;
