import React, { type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionMenuButton2, PenIcon, userHasAccess, useSession } from '@openmrs/esm-framework';
import {
  type PatientChartWorkspaceActionButtonProps,
  useActionMenuButtonLaunchProps,
} from '@openmrs/esm-patient-common-lib';

const visitNoteWorkspaceProps = {};

/**
 * This button uses the patient chart store and MUST only be used
 * within the patient chart
 */
const VisitNoteActionButton: React.FC<PatientChartWorkspaceActionButtonProps> = ({ groupProps }) => {
  const { t } = useTranslation();
  const session = useSession();
  const canAddVisitNote = userHasAccess(['Add Encounters', 'Add Observations'], session?.user);
  const launchProps = useActionMenuButtonLaunchProps(groupProps, 'visit-notes-form-workspace', visitNoteWorkspaceProps);

  return (
    <ActionMenuButton2
      icon={(props: ComponentProps<typeof PenIcon>) => <PenIcon {...props} />}
      label={t('visitNote', 'Visit note')}
      // Keep the button while the window is open, so a user editing an existing note can restore it.
      hidden={(openedWindows) =>
        !canAddVisitNote && !openedWindows?.some(({ windowName }) => windowName === 'visit-note')
      }
      {...launchProps}
    />
  );
};

export default VisitNoteActionButton;
