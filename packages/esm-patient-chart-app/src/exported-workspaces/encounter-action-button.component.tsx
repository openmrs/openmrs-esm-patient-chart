import React, { type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionMenuButton2, EditIcon } from '@openmrs/esm-framework';

const encounterWindowName = 'encounter-window';

const isEncounterWindowClosed = (openedWindows: Array<{ windowName: string }>) =>
  !openedWindows.some((window) => window.windowName === encounterWindowName);

/**
 * Action menu button for the encounter window, which toggles the window between hidden and restored.
 * It only appears while the encounter window is opened.
 *
 * This button uses the patient chart store and MUST only be used
 * within the patient chart
 */
const EncounterActionButton: React.FC = () => {
  const { t } = useTranslation();

  return (
    <ActionMenuButton2
      icon={(props: ComponentProps<typeof EditIcon>) => <EditIcon {...props} />}
      label={t('encounter', 'Encounter')}
      hidden={isEncounterWindowClosed}
      workspaceToLaunch={{
        workspaceName: 'encounter-workspace',
      }}
    />
  );
};

export default EncounterActionButton;
