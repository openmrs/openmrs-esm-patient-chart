import React, { useCallback, useMemo, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ContentSwitcher, DataTableSkeleton, IconSwitch, Loading } from '@carbon/react';
import { List, Thumbnail_2 } from '@carbon/react/icons';
import {
  AddIcon,
  createAttachment,
  deleteAttachmentPermanently,
  showModal,
  showSnackbar,
  TrashCanIcon,
  type Attachment,
  type UploadedFile,
  useAttachments,
  useLayoutType,
  UserHasAccess,
} from '@openmrs/esm-framework';
import { CardHeader, EmptyState, useAllowedFileExtensions } from '@openmrs/esm-patient-common-lib';
import { createGalleryEntry } from '../utils';
import AttachmentPreview from './attachment-preview.component';
import AttachmentsGridOverview from './attachments-grid-overview.component';
import AttachmentsTableOverview from './attachments-table-overview.component';
import styles from './attachments-overview.scss';

interface AttachmentsOverviewProps {
  patientUuid: string;
}

interface SwitchEventHandlersParams {
  index?: number;
  name?: string | number;
  text?: string;
  key?: string | number;
}

type ViewType = 'grid' | 'table';

const AttachmentsOverview: React.FC<AttachmentsOverviewProps> = ({ patientUuid }) => {
  const isTablet = useLayoutType() === 'tablet';
  const { t } = useTranslation();
  const { data, mutate, isValidating, isLoading } = useAttachments(patientUuid, true);
  const { allowedFileExtensions } = useAllowedFileExtensions();

  const [attachmentToPreview, setAttachmentToPreview] = useState<Attachment | null>(null);
  const [hasUploadError, setHasUploadError] = useState(false);
  const [view, setView] = useState<ViewType>('grid');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const isDeletingRef = useRef(false);

  const attachments = useMemo(() => data.map((item) => createGalleryEntry(item)), [data]);
  const selectedAttachments = useMemo(
    () => attachments.filter((attachment) => selectedIds.has(attachment.id)),
    [attachments, selectedIds],
  );
  const allSelected = attachments.length > 0 && selectedAttachments.length === attachments.length;
  const closeImageOrPdfPreview = useCallback(() => setAttachmentToPreview(null), [setAttachmentToPreview]);

  if (hasUploadError) {
    showSnackbar({
      isLowContrast: true,
      kind: 'error',
      subtitle: t('unsupportedFileType', 'Unsupported file type'),
      title: t('uploadError', 'Error uploading file'),
    });
    setHasUploadError(false);
  }

  const deleteAttachment = useCallback(
    (attachment: Attachment) => {
      deleteAttachmentPermanently(attachment.id, new AbortController())
        .then(() => {
          mutate();
          setAttachmentToPreview(null);

          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(attachment.id);
            return next;
          });

          showSnackbar({
            title: t('fileDeleted', 'File deleted'),
            subtitle: `${attachment.filename} ${t('successfullyDeleted', 'successfully deleted')}`,
            kind: 'success',
            isLowContrast: true,
          });
        })
        .catch(() => {
          showSnackbar({
            title: t('error', 'Error'),
            subtitle: `${attachment.filename} ${t('failedDeleting', "couldn't be deleted")}`,
            kind: 'error',
          });
        });
    },
    [mutate, t, setAttachmentToPreview],
  );
  const deleteSelectedAttachments = useCallback(
    async (attachmentsToDelete: Array<Attachment>) => {
      if (!attachmentsToDelete.length || isDeletingRef.current) {
        return;
      }

      isDeletingRef.current = true;
      setIsDeleting(true);

      try {
        const results = await Promise.allSettled(
          attachmentsToDelete.map((a) => deleteAttachmentPermanently(a.id, new AbortController())),
        );

        const succeededIds = results.flatMap((result, index) =>
          result.status === 'fulfilled' ? [attachmentsToDelete[index].id] : [],
        );

        const failedAttachments = attachmentsToDelete.filter((_, index) => results[index].status === 'rejected');

        // Refresh the attachment list once after all deletion requests finish.
        await mutate();

        // Close preview if the currently previewed attachment was deleted.
        setAttachmentToPreview((current) => (current && succeededIds.includes(current.id) ? null : current));
        // Keep failed attachments selected so the user can retry deletion.
        setSelectedIds((prev) => {
          const next = new Set(prev);

          succeededIds.forEach((id) => next.delete(id));

          return next;
        });

        if (failedAttachments.length === 0) {
          showSnackbar({
            title: t('filesDeleted', 'Files deleted'),
            subtitle: t('successfullyDeletedMultiple', '{{count}} attachments successfully deleted', {
              count: succeededIds.length,
            }),
            kind: 'success',
            isLowContrast: true,
          });
        } else if (succeededIds.length > 0) {
          showSnackbar({
            title: t('error', 'Error'),
            subtitle: t(
              'partialDeleteSummary',
              "{{deletedCount}} deleted, {{failedCount}} couldn't be deleted: {{fileNames}}",
              {
                deletedCount: succeededIds.length,
                failedCount: failedAttachments.length,
                fileNames: failedAttachments.map((attachment) => attachment.filename).join(', '),
                interpolation: { escapeValue: false },
              },
            ),
            kind: 'error',
            isLowContrast: true,
          });
        } else {
          showSnackbar({
            title: t('error', 'Error'),
            subtitle: t('failedDeletingMultiple', "{{failedCount}} couldn't be deleted: {{fileNames}}", {
              failedCount: failedAttachments.length,
              fileNames: failedAttachments.map((attachment) => attachment.filename).join(', '),
              interpolation: { escapeValue: false },
            }),
            kind: 'error',
            isLowContrast: true,
          });
        }
      } finally {
        isDeletingRef.current = false;
        setIsDeleting(false);
      }
    },
    [mutate, t],
  );

  const showBulkDeleteModal = useCallback(() => {
    if (!selectedAttachments.length || isDeletingRef.current) {
      return;
    }

    const attachmentsToDelete = [...selectedAttachments];

    const close = showModal('delete-attachment-modal', {
      attachments: attachmentsToDelete,

      close: () => close(),

      onConfirmation: () => {
        deleteSelectedAttachments(attachmentsToDelete);
        close();
      },
    });
  }, [deleteSelectedAttachments, selectedAttachments]);

  const openAttachment = useCallback(
    (attachment: Attachment) => {
      if (attachment.bytesContentFamily === 'IMAGE' || attachment.bytesContentFamily === 'PDF') {
        setAttachmentToPreview(attachment);
      } else {
        const anchor = document.createElement('a');
        anchor.setAttribute('href', attachment.src);
        anchor.setAttribute('download', attachment.filename);
        anchor.click();
      }
    },
    [setAttachmentToPreview],
  );

  const showAddAttachmentModal = useCallback(() => {
    const close = showModal('capture-photo-modal', {
      saveFile: (file: UploadedFile) => {
        if (file.capturedFromWebcam && !file.fileName.includes('.')) {
          file.fileName = `${file.fileName}.png`;
        }
        return createAttachment(patientUuid, file);
      },
      allowedExtensions: allowedFileExtensions,
      closeModal: () => close(),
      onCompletion: () => mutate(),
      multipleFiles: true,
      collectDescription: true,
    });
  }, [allowedFileExtensions, mutate, patientUuid]);

  const showDeleteAttachmentModal = useCallback(
    (attachment: Attachment) => {
      const close = showModal('delete-attachment-modal', {
        attachment: attachment,
        close: () => close(),
        onConfirmation: (attachment) => {
          deleteAttachment(attachment);
          close();
        },
      });
    },
    [deleteAttachment],
  );
  const toggleSelection = useCallback((attachmentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);

      if (next.has(attachmentId)) {
        next.delete(attachmentId);
      } else {
        next.add(attachmentId);
      }

      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(attachments.map((a) => a.id)));
  }, [attachments]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const toggleSelectAll = useCallback(() => {
    if (allSelected) {
      clearSelection();
    } else {
      selectAll();
    }
  }, [allSelected, clearSelection, selectAll]);

  if (isLoading) {
    return <DataTableSkeleton role="progressbar" />;
  }

  if (!attachments.length) {
    return (
      <EmptyState
        displayText={t('attachmentsInLowerCase', 'attachments')}
        headerTitle={t('attachmentsInProperFormat', 'Attachments')}
        launchForm={showAddAttachmentModal}
      />
    );
  }

  return (
    <UserHasAccess privilege="View Attachments">
      <div onDragOverCapture={showAddAttachmentModal} className={styles.overview}>
        <>
          <CardHeader title={t('attachments', 'Attachments')}>
            <div className={styles.validatingDataIcon}>{isValidating && <Loading withOverlay={false} small />}</div>
            <div className={styles.attachmentHeaderActionItems}>
              <ContentSwitcher
                onChange={(event: SwitchEventHandlersParams) => setView(event.name.toString() as ViewType)}
                selectedIndex={view === 'grid' ? 0 : 1}
                size={isTablet ? 'md' : 'sm'}
              >
                <IconSwitch name="grid" text={t('gridView', 'Grid view')}>
                  <Thumbnail_2 size={16} />
                </IconSwitch>
                <IconSwitch name="tabular" text={t('tableView', 'Table view')}>
                  <List size={16} />
                </IconSwitch>
              </ContentSwitcher>
              <div className={styles.divider} />
              <Button
                kind="ghost"
                renderIcon={AddIcon}
                iconDescription={t('addAttachment', 'Add Attachment')}
                onClick={showAddAttachmentModal}
              >
                {t('add', 'Add')}
              </Button>
            </div>
          </CardHeader>
          {selectedAttachments.length > 0 && (
            <div className={styles.bulkActionBar}>
              <span className={styles.selectedCount}>
                {t('selectedCount', '{{count}} selected', {
                  count: selectedAttachments.length,
                })}
              </span>

              <div className={styles.bulkActionButtons}>
                {!allSelected && (
                  <Button kind="ghost" size="sm" onClick={selectAll}>
                    {t('selectAll', 'Select all')}
                  </Button>
                )}

                <Button kind="ghost" size="sm" onClick={clearSelection}>
                  {t('clearSelection', 'Clear selection')}
                </Button>

                <Button
                  kind="danger"
                  size="sm"
                  renderIcon={TrashCanIcon}
                  disabled={isDeleting}
                  onClick={showBulkDeleteModal}
                >
                  {isDeleting ? t('deleting', 'Deleting...') : t('deleteSelected', 'Delete selected')}
                </Button>
              </div>
            </div>
          )}
          {view === 'grid' ? (
            <AttachmentsGridOverview
              attachments={attachments}
              isLoading={isLoading}
              onOpenAttachment={openAttachment}
              selectedIds={selectedIds}
              onToggleSelection={toggleSelection}
            />
          ) : (
            <AttachmentsTableOverview
              attachments={attachments}
              isLoading={isLoading}
              onDeleteAttachment={showDeleteAttachmentModal}
              onOpenAttachment={openAttachment}
              selectedIds={selectedIds}
              onToggleSelection={toggleSelection}
              onToggleSelectAll={toggleSelectAll}
            />
          )}
        </>
      </div>
      {attachmentToPreview && (
        <AttachmentPreview
          key={attachmentToPreview.id}
          attachmentToPreview={attachmentToPreview}
          onClosePreview={closeImageOrPdfPreview}
          onDeleteAttachment={showDeleteAttachmentModal}
        />
      )}
    </UserHasAccess>
  );
};

export default AttachmentsOverview;
