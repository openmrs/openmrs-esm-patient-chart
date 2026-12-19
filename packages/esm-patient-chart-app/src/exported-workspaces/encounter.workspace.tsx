import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineNotification } from '@carbon/react';
import {
  type Encounter,
  ExtensionSlot,
  type ExportedWorkspaceWindowInfo,
  useWorkspace2Context,
  Workspace2,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import {
  encounterWorkspaceSlotName,
  type EncounterWorkspaceSlotState,
  type PatientBannerGroupProps,
  type PatientWorkspaceWindowProps,
} from '@openmrs/esm-patient-common-lib';
import VisitContextHeader from '../visit/visits-widget/visit-context/visit-context-header.extension';
import styles from './encounter.workspace.scss';

interface WindowProps extends PatientWorkspaceWindowProps {
  encounter?: Encounter;
  /** The type of the encounter to create. Ignored when editing, since the encounter carries its own type */
  encounterType?: EncounterWorkspaceSlotState['encounterType'];
  /**
   * Explicitly selects the kind of encounter workspace to show, such as `vitals` or `visit-note`. Lets an app
   * launch a kind without knowing the encounter type of another app. Overridden by the workspace's `meta.type`.
   */
  workspaceType?: string;
  onEncounterSaved?: (encounter?: Encounter) => void;
  additionalProps?: Record<string, unknown>;
}

/**
 * Workspace to create or edit an encounter. The actual content is contributed by the apps that own
 * each kind of encounter, through extensions in the encounter workspace slot.
 */
const EncounterWorkspace: React.FC<Workspace2DefinitionProps<{}, WindowProps, PatientBannerGroupProps>> = ({
  windowProps,
  groupProps,
  closeWorkspace,
}) => {
  const { t } = useTranslation();
  // Launching the workspace without window props, such as from its action button while no encounter is
  // open, leaves them null
  const {
    patient,
    patientUuid,
    visitContext,
    encounter,
    encounterType: windowEncounterType,
    workspaceType: windowWorkspaceType,
    onEncounterSaved,
    additionalProps,
  }: Partial<WindowProps> = windowProps ?? {};
  const { workspaceMeta } = useWorkspace2Context();
  const workspaceType = (workspaceMeta?.type as string | undefined) ?? windowWorkspaceType;

  const [exportedWorkspaceWindowInfo, setExportedWorkspaceWindowInfo] = useState<ExportedWorkspaceWindowInfo>(null);

  useEffect(() => {
    if (exportedWorkspaceWindowInfo && exportedWorkspaceWindowInfo.workspaceName == null) {
      closeWorkspace();
    }
  }, [exportedWorkspaceWindowInfo, closeWorkspace]);

  // Must be referentially stable: ExportedWorkspace re-seeds (resetting its title) whenever windowProps
  // changes shallowly, which fires onWindowChanged and re-renders this component.
  const hostedWindowProps: PatientWorkspaceWindowProps = useMemo(
    () => ({ patient, patientUuid, visitContext }),
    [patient, patientUuid, visitContext],
  );

  // Only the patient banner setting is handed down, since the hosted workspaces take everything else from the window props
  const showPatientBanner = groupProps?.showPatientBanner;
  const hostedGroupProps: PatientBannerGroupProps = useMemo(() => ({ showPatientBanner }), [showPatientBanner]);

  const encounterType = encounter?.encounterType ?? windowEncounterType;

  const slotState: EncounterWorkspaceSlotState = useMemo(
    () => ({
      workspaceType,
      encounter,
      encounterType,
      additionalProps,
      onEncounterSaved,
      windowProps: hostedWindowProps,
      groupProps: hostedGroupProps,
      onWindowChanged: setExportedWorkspaceWindowInfo,
    }),
    [workspaceType, encounter, encounterType, additionalProps, onEncounterSaved, hostedWindowProps, hostedGroupProps],
  );

  if (!patient || !patientUuid) {
    return (
      <Workspace2 title={t('encounter', 'Encounter')}>
        <div className={styles.content}>
          <p>{t('noEncounterOpen', 'No encounter is open')}</p>
        </div>
      </Workspace2>
    );
  }

  const isEditing = !!encounter;

  return (
    <Workspace2
      title={exportedWorkspaceWindowInfo?.title}
      hasUnsavedChanges={exportedWorkspaceWindowInfo?.hasUnsavedChanges}
    >
      <div className={styles.container}>
        <div className={styles.header}>
          <VisitContextHeader visitContext={visitContext} mode={isEditing ? 'edit' : 'create'} />
        </div>
        <div className={styles.content}>
          <ExtensionSlot
            name={encounterWorkspaceSlotName}
            state={slotState}
            fallback={
              <InlineNotification
                className={styles.unsupportedNotification}
                kind="warning"
                lowContrast
                hideCloseButton
                title={t('encounterNotSupported', 'This type of encounter is not supported')}
                subtitle={t(
                  'encounterNotSupportedContactAdmin',
                  'No form is available to display this encounter. Please contact your system administrator.',
                )}
              />
            }
          />
        </div>
      </div>
    </Workspace2>
  );
};

export default EncounterWorkspace;
