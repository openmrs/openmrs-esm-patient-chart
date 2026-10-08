import React, { useEffect, useMemo, useState } from 'react';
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
  type PatientWorkspaceWindowProps,
} from '@openmrs/esm-patient-common-lib';
import VisitContextHeader from '../visit/visits-widget/visit-context/visit-context-header.extension';
import styles from './encounter.workspace.scss';

interface WindowProps extends PatientWorkspaceWindowProps {
  encounter?: Encounter;
  /** The type of the encounter to create. Ignored when editing, since the encounter carries its own type */
  encounterType?: EncounterWorkspaceSlotState['encounterType'];
  onEncounterSaved?: (encounter?: Encounter) => void;
  additionalProps?: Record<string, unknown>;
}

/**
 * Workspace to create or edit an encounter. The actual content is contributed by the apps that own
 * each kind of encounter, through extensions in the encounter workspace slot.
 */
const EncounterWorkspace: React.FC<Workspace2DefinitionProps<{}, WindowProps, {}>> = ({
  windowProps: {
    patient,
    patientUuid,
    visitContext,
    encounter,
    encounterType: windowEncounterType,
    onEncounterSaved,
    additionalProps,
  },
  closeWorkspace,
}) => {
  const { workspaceMeta } = useWorkspace2Context();
  const workspaceType = workspaceMeta?.type as string | undefined;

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

  const encounterType = encounter?.encounterType ?? windowEncounterType;

  const slotState: EncounterWorkspaceSlotState = useMemo(
    () => ({
      workspaceType,
      encounter,
      encounterType,
      additionalProps,
      onEncounterSaved,
      windowProps: hostedWindowProps,
      onWindowChanged: setExportedWorkspaceWindowInfo,
    }),
    [workspaceType, encounter, encounterType, additionalProps, onEncounterSaved, hostedWindowProps],
  );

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
          {/* TODO(O3-6087): show a message when no extension renders content for this encounter. */}
          <ExtensionSlot name={encounterWorkspaceSlotName} state={slotState} />
        </div>
      </div>
    </Workspace2>
  );
};

export default EncounterWorkspace;
