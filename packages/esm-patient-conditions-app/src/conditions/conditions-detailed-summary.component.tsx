import React from 'react';
import { useConditions } from './conditions.resource';
import ConditionsTable from './conditions-table.component';

function ConditionsDetailedSummary({ patient }) {
  const { conditions, error, isLoading, isValidating } = useConditions(patient.id);

  return (
    <ConditionsTable
      conditions={conditions}
      error={error}
      isLoading={isLoading}
      isValidating={isValidating}
      patientUuid={patient.id}
      tableAriaLabel="conditions summary"
    />
  );
}

export default ConditionsDetailedSummary;
