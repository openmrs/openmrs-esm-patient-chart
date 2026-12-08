import React from 'react';
import { type Encounter, ExtensionSlot, type Visit } from '@openmrs/esm-framework';
import { type ExternalOverviewProps } from '@openmrs/esm-patient-common-lib';

interface TestsSummaryProps {
  patientUuid: string;
  encounters?: Array<Encounter>;
  visit?: Visit;
}

const TestsSummary = ({ patientUuid, encounters, visit }: TestsSummaryProps) => {
  const filter = React.useMemo<ExternalOverviewProps['filter']>(() => {
    const visitEncounters = encounters ?? visit?.encounters ?? [];
    const encounterIds = visitEncounters.map((e) => `Encounter/${e.uuid}`);
    return ([entry]) => {
      return encounterIds.includes(entry.encounter?.reference);
    };
  }, [encounters, visit?.encounters]);

  return <ExtensionSlot name="test-results-filtered-overview-slot" state={{ filter, patientUuid }} />;
};

export default TestsSummary;
