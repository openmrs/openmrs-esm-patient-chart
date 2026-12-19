import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Layer, OverflowMenu, OverflowMenuItem } from '@carbon/react';
import { launchWorkspace2, showModal, useLayoutType, userHasAccess, useSession } from '@openmrs/esm-framework';
import { getPatientChartWindowProps } from '@openmrs/esm-patient-common-lib';
import { type Allergy } from '../types';
import { patientAllergiesFormWorkspace } from '../constants';
import styles from './allergies-action-menu.scss';

interface allergiesActionMenuProps {
  allergy: Allergy;
  patientUuid?: string;
}

export const AllergiesActionMenu = ({ allergy, patientUuid }: allergiesActionMenuProps) => {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const session = useSession();
  const canEditAllergies = !!session?.user && userHasAccess('Edit Allergies', session.user);

  const launchEditAllergiesForm = useCallback(() => {
    launchWorkspace2(
      patientAllergiesFormWorkspace,
      {
        allergy,
        formContext: 'editing',
      },
      getPatientChartWindowProps(patientUuid),
    );
  }, [allergy, patientUuid]);

  const launchDeleteAllergyDialog = (allergyId: string) => {
    const dispose = showModal('delete-allergy-modal', {
      closeDeleteModal: () => dispose(),
      allergyId,
      patientUuid,
    });
  };

  if (!canEditAllergies) {
    return null;
  }

  return (
    <Layer className={styles.layer}>
      <OverflowMenu
        aria-label={t('editOrDeleteAllergy', 'Edit or delete allergy')}
        iconDescription={t('editOrDeleteAllergy', 'Edit or delete allergy')}
        align="left"
        size={isTablet ? 'lg' : 'sm'}
        flipped
      >
        <OverflowMenuItem
          className={styles.menuItem}
          id="editAllergy"
          onClick={launchEditAllergiesForm}
          itemText={t('edit', 'Edit')}
        />
        <OverflowMenuItem
          className={styles.menuItem}
          id="deleteAllergy"
          itemText={t('delete', 'Delete')}
          onClick={() => launchDeleteAllergyDialog(allergy.id)}
          isDelete
          hasDivider
        />
      </OverflowMenu>
    </Layer>
  );
};
