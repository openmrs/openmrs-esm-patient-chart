import React from 'react';
import { type Visit } from '@openmrs/esm-framework';
import VisitSummary from './past-visits-components/visit-summary.component';
import { type EncountersTableProps } from './past-visits-components/encounters-table/encounters-table.resource';

interface VisitSummaryExtensionProps {
  visit: Visit;
  patientUuid: string;
  patient: EncountersTableProps['patient'];
  /** Called after an encounter of the visit has been edited or deleted */
  onEncounterSaved?: EncountersTableProps['onEncounterSaved'];
  /** Name of the workspace to open to edit an encounter. Defaults to the chart's `encounter-workspace` */
  encounterWorkspaceName?: EncountersTableProps['encounterWorkspaceName'];
}

/**
 * Renders the visit summary from slot state so apps outside the patient chart (e.g. Service Queues)
 * can attach it to a slot and pass the visit context as state.
 */
const VisitSummaryExtension: React.FC<VisitSummaryExtensionProps> = ({
  visit,
  patientUuid,
  patient,
  onEncounterSaved,
  encounterWorkspaceName,
}) => {
  if (!visit || !patientUuid || !patient) {
    return null;
  }

  return (
    <VisitSummary
      visit={visit}
      patientUuid={patientUuid}
      patient={patient}
      onEncounterSaved={onEncounterSaved}
      encounterWorkspaceName={encounterWorkspaceName}
    />
  );
};

export default VisitSummaryExtension;
