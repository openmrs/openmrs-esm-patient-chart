import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Layer, OverflowMenu, OverflowMenuItem } from '@carbon/react';
import { launchWorkspace2, showModal, useLayoutType } from '@openmrs/esm-framework';
import { useProgramPrivileges } from './programs.resource';
import styles from './programs-action-menu.scss';

interface ProgramActionsProps {
  patientUuid: string;
  programEnrollmentId: string;
}

export const ProgramsActionMenu = ({ patientUuid, programEnrollmentId }: ProgramActionsProps) => {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const { canEditPrograms, canDeletePrograms } = useProgramPrivileges();

  const launchEditProgramsForm = useCallback(
    () =>
      launchWorkspace2('programs-form-workspace', {
        workspaceTitle: t('editProgramEnrollment', 'Edit program enrollment'),
        programEnrollmentId,
      }),
    [programEnrollmentId, t],
  );

  const launchDeleteProgramDialog = useCallback(() => {
    const dispose = showModal('program-delete-confirmation-modal', {
      closeDeleteModal: () => dispose(),
      programEnrollmentId,
      patientUuid,
      size: 'sm',
    });
  }, [programEnrollmentId, patientUuid]);

  if (!canEditPrograms && !canDeletePrograms) {
    return null;
  }

  return (
    <Layer className={styles.layer}>
      <OverflowMenu
        aria-label={t('editOrDeleteProgram', 'Edit or delete program')}
        iconDescription={t('editOrDeleteProgram', 'Edit or delete program')}
        align="left"
        flipped
        size={isTablet ? 'lg' : 'sm'}
      >
        {canEditPrograms && (
          <OverflowMenuItem
            className={styles.menuItem}
            id="editProgram"
            itemText={t('edit', 'Edit')}
            onClick={launchEditProgramsForm}
          />
        )}
        {canDeletePrograms && (
          <OverflowMenuItem
            className={styles.menuItem}
            id="deleteProgam"
            hasDivider={canEditPrograms}
            isDelete
            itemText={t('delete', 'Delete')}
            onClick={launchDeleteProgramDialog}
          />
        )}
      </OverflowMenu>
    </Layer>
  );
};
