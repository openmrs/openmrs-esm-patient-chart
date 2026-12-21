import React, { useMemo, useState } from 'react';
import { type Visit } from '@openmrs/esm-framework';
import {
  type EncountersTableProps,
  encounterHasJsonSchemaForm,
  useCanPrintEncounters,
} from './encounters-table.resource';
import EncountersTable from './encounters-table.component';

interface VisitCompletedFormsTableProps {
  patientUuid: string;
  visit: Visit;
  patient: EncountersTableProps['patient'];
  onEncounterSaved?: EncountersTableProps['onEncounterSaved'];
  encounterWorkspaceName?: EncountersTableProps['encounterWorkspaceName'];
}

/**
 * This component shows a table of only completed forms from a single visit of a patient
 */
const VisitCompletedFormsTable: React.FC<VisitCompletedFormsTableProps> = ({
  patientUuid,
  visit,
  patient,
  onEncounterSaved,
  encounterWorkspaceName,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const mappedFilteredEncounters = useMemo(() => {
    if (!visit || !visit.encounters) {
      return [];
    }

    const completedForms = visit.encounters.filter(encounterHasJsonSchemaForm);

    return completedForms.map((encounter) => {
      return { ...encounter, visit };
    });
  }, [visit]);

  const paginatedEncounters = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return mappedFilteredEncounters.slice(startIndex, endIndex);
  }, [mappedFilteredEncounters, currentPage, pageSize]);

  const goTo = (pageNumber: number) => {
    setCurrentPage(pageNumber);
  };

  const canPrintEncounters = useCanPrintEncounters();

  const encountersTableProps: EncountersTableProps = {
    patientUuid,
    totalCount: mappedFilteredEncounters.length,
    currentPage,
    goTo,
    isLoading: false,
    showVisitType: false,
    paginatedEncounters: paginatedEncounters,
    showEncounterTypeFilter: false,
    pageSize,
    setPageSize,
    isSelectable: false,
    canPrintEncounters,
    onEncounterSaved,
    encounterWorkspaceName,
    patient,
  };

  return <EncountersTable {...encountersTableProps} />;
};

export default VisitCompletedFormsTable;
