import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { Button } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import {
  AddIcon,
  EditIcon,
  getCoreTranslation,
  showModal,
  toOmrsIsoString,
  TrashCanIcon,
  useLayoutType,
  type UploadedFile,
} from '@openmrs/esm-framework';
import { useAllowedFileExtensions } from '@openmrs/esm-patient-common-lib';
import styles from './capture-photo.scss';

/** Image formats browsers render in an `<img>` element. */
const imageExtensions = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']);
const ACTION_BAR_TRANSITION_MS = 240;

/**
 * Resolves a saved photo URL to a same-origin path so authenticated dev-proxy
 * requests carry the current origin's session cookie (matching `PatientPhoto`).
 */
function resolvePreviewSrc(src: string | null | undefined): string | null {
  if (!src) {
    return null;
  }
  if (src.startsWith('data:') || src.startsWith('blob:')) {
    return src;
  }
  try {
    const url = new URL(src, window.location.origin);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.pathname.startsWith('//')) {
      return null;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

export interface CapturePhotoProps {
  onCapturePhoto(dataUri: string, photoDateTime: string): void;
  onDeletePhoto?(): void;
  initialState?: string;
}

const CapturePhoto: React.FC<CapturePhotoProps> = ({ initialState, onCapturePhoto, onDeletePhoto }) => {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const responsiveSize = isTablet ? 'lg' : 'sm';
  const [dataUri, setDataUri] = useState<string | null>(null);
  const [isInitialStateDeleted, setIsInitialStateDeleted] = useState(false);

  const {
    allowedFileExtensions,
    error: allowedFileExtensionsError,
    isLoading: isLoadingAllowedFileExtensions,
  } = useAllowedFileExtensions();

  const allowedImageExtensions = useMemo(() => {
    const extensions = allowedFileExtensions?.map((extension) => extension.trim().toLowerCase()).filter(Boolean);
    return extensions?.length ? extensions.filter((extension) => imageExtensions.has(extension)) : [...imageExtensions];
  }, [allowedFileExtensions]);

  const isImageCaptureDisabled =
    isLoadingAllowedFileExtensions || Boolean(allowedFileExtensionsError) || allowedImageExtensions.length === 0;

  useEffect(() => {
    setIsInitialStateDeleted(false);
  }, [initialState]);

  const showCam = useCallback(() => {
    if (isImageCaptureDisabled) {
      return;
    }

    const close = showModal('capture-photo-modal', {
      saveFile(file: UploadedFile) {
        return Promise.resolve().then(() => {
          setDataUri(file.base64Content);
          setIsInitialStateDeleted(false);
          onCapturePhoto(file.base64Content, toOmrsIsoString(new Date()));
          close();
        });
      },
      allowedExtensions: allowedImageExtensions,
      cameraOnly: false,
      collectDescription: false,
      closeModal: () => {
        close();
      },
      title: t('addAnImage', 'Add image'),
    });
  }, [allowedImageExtensions, isImageCaptureDisabled, onCapturePhoto, t]);

  const handleDeletePhoto = useCallback(() => {
    setDataUri(null);
    if (onDeletePhoto) {
      setIsInitialStateDeleted(true);
      onDeletePhoto();
    } else {
      onCapturePhoto('', '');
    }
  }, [onCapturePhoto, onDeletePhoto]);

  const confirmDeletePhoto = useCallback(() => {
    const close = showModal('delete-photo-modal', {
      close: () => {
        close();
      },
      onConfirm: () => {
        handleDeletePhoto();
        close();
      },
    });
  }, [handleDeletePhoto]);

  const currentImageSrc = resolvePreviewSrc(dataUri || (isInitialStateDeleted ? null : initialState));
  const showEmptyState = !currentImageSrc;
  const canDeletePhoto = Boolean(dataUri || (currentImageSrc && onDeletePhoto));
  const [shouldRenderActions, setShouldRenderActions] = useState(!showEmptyState);
  const [wasCanDeleteVisible, setWasCanDeleteVisible] = useState(canDeletePhoto);
  const hideActionsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (hideActionsTimeoutRef.current) {
      clearTimeout(hideActionsTimeoutRef.current);
      hideActionsTimeoutRef.current = null;
    }

    if (!showEmptyState) {
      setShouldRenderActions(true);
      setWasCanDeleteVisible(canDeletePhoto);
    } else if (shouldRenderActions) {
      const prefersReducedMotion =
        typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) {
        setShouldRenderActions(false);
      } else {
        hideActionsTimeoutRef.current = setTimeout(() => {
          setShouldRenderActions(false);
          hideActionsTimeoutRef.current = null;
        }, ACTION_BAR_TRANSITION_MS);
      }
    }

    return () => {
      if (hideActionsTimeoutRef.current) {
        clearTimeout(hideActionsTimeoutRef.current);
        hideActionsTimeoutRef.current = null;
      }
    };
  }, [canDeletePhoto, shouldRenderActions, showEmptyState]);

  const showDeleteButton = showEmptyState ? wasCanDeleteVisible : canDeletePhoto;

  return (
    <div className={styles.capturePhotoWrapper}>
      {showEmptyState ? (
        <button
          className={classNames(styles.photoSurface, styles.emptyStateButton)}
          disabled={isImageCaptureDisabled}
          onClick={showCam}
          type="button"
        >
          <AddIcon size={24} />
          <span>{t('addAnImage', 'Add image')}</span>
        </button>
      ) : (
        <div className={classNames(styles.photoSurface, styles.imageContainer)}>
          <img alt={t('imagePreview', 'Image preview')} className={styles.imagePreview} src={currentImageSrc} />
        </div>
      )}
      {shouldRenderActions && (
        <div
          aria-hidden={showEmptyState || undefined}
          className={classNames(styles.editButtonContainer, {
            [styles.splitActionContainer]: showDeleteButton,
            [styles.editButtonContainerClosing]: showEmptyState,
          })}
        >
          <Button
            className={styles.actionButton}
            disabled={isImageCaptureDisabled || showEmptyState}
            kind="secondary"
            onClick={showCam}
            size={responsiveSize}
          >
            <span aria-hidden="true" className={styles.actionIcon}>
              <EditIcon size={16} />
            </span>
            <span>{t('edit', 'Edit')}</span>
          </Button>
          {showDeleteButton && (
            <Button
              className={styles.actionButton}
              disabled={showEmptyState}
              kind="danger"
              onClick={confirmDeletePhoto}
              size={responsiveSize}
            >
              <span aria-hidden="true" className={styles.actionIcon}>
                <TrashCanIcon size={16} />
              </span>
              <span>{getCoreTranslation('delete')}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

export default CapturePhoto;
