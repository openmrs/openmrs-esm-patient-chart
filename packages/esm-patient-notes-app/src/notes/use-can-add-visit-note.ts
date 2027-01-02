import { useConfig, userHasAccess, useSession } from '@openmrs/esm-framework';
import { type ConfigObject } from '../config-schema';

/** Saving a new visit note creates an encounter, an obs for the note text and, when required, a diagnosis. */
export function useCanAddVisitNote() {
  const session = useSession();
  const { isPrimaryDiagnosisRequired } = useConfig<ConfigObject>();

  return userHasAccess(
    ['Add Encounters', 'Add Observations', ...(isPrimaryDiagnosisRequired ? ['Edit Diagnoses'] : [])],
    session?.user,
  );
}
