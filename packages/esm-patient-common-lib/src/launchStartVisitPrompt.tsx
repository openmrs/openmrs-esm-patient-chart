import { showModal, type Visit } from '@openmrs/esm-framework';

export async function launchStartVisitPrompt(onVisitStarted?: (visit: Visit) => void) {
  const dispose = showModal('start-visit-dialog', {
    closeModal: () => dispose(),
    onVisitStarted,
  });
}
