import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useReferenceRanges, type Order } from '@openmrs/esm-patient-common-lib';
import { useLabEncounter, useOrderConceptByUuid, type LabOrderConcept } from '../../lab-results.resource';
import { type Encounter } from '../../../types/encounter';
import PrintableReport from './print-preview.component';

vi.mock('../../lab-results.resource', async () => ({
  ...((await vi.importActual('../../lab-results.resource')) as object),
  useLabEncounter: vi.fn(),
  useOrderConceptByUuid: vi.fn(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  useReferenceRanges: vi.fn(),
}));

const mockUseLabEncounter = vi.mocked(useLabEncounter);
const mockUseOrderConceptByUuid = vi.mocked(useOrderConceptByUuid);
const mockUseReferenceRanges = vi.mocked(useReferenceRanges);

const order = {
  uuid: 'order-1',
  orderNumber: 'ORD-1',
  concept: { uuid: 'concept-1', display: 'Serum chloride' },
  encounter: { uuid: 'encounter-1' },
} as unknown as Order;

const concept = { uuid: 'concept-1', display: 'Serum chloride', setMembers: [] } as unknown as LabOrderConcept;
const encounter = { uuid: 'encounter-1', patient: { uuid: 'patient-1' }, obs: [] } as unknown as Encounter;

const encounterResult = { encounter, isLoading: false, error: null, isValidating: false, mutate: vi.fn() };
const conceptResult = { concept, isLoading: false, error: null, isValidating: false, mutate: vi.fn() };

const setupReport = () => {
  const onLoadError = vi.fn();
  render(<PrintableReport order={order} index={0} onLoadError={onLoadError} />);
  return onLoadError;
};

describe('PrintableReport', () => {
  beforeEach(() => {
    mockUseLabEncounter.mockReturnValue(encounterResult);
    mockUseOrderConceptByUuid.mockReturnValue(conceptResult);
    mockUseReferenceRanges.mockReturnValue({ ranges: new Map(), isLoading: false, error: undefined, mutate: vi.fn() });
  });

  it('reports a failed load when the lab encounter request fails', () => {
    mockUseLabEncounter.mockReturnValue({ ...encounterResult, encounter: null, error: new Error('failed') });

    const onLoadError = setupReport();

    expect(screen.getByText('Error loading lab results')).toBeInTheDocument();
    expect(onLoadError).toHaveBeenCalledWith('order-1', true);
  });

  it('reports a failed load when the test concept request fails', () => {
    mockUseOrderConceptByUuid.mockReturnValue({ ...conceptResult, concept: undefined, error: new Error('failed') });

    const onLoadError = setupReport();

    expect(screen.getByText('Error loading lab results')).toBeInTheDocument();
    expect(onLoadError).toHaveBeenCalledWith('order-1', true);
  });

  it('reports the report as loaded when both requests succeed', () => {
    const onLoadError = setupReport();

    expect(screen.getByText(/ORD-1/)).toBeInTheDocument();
    expect(screen.queryByText('Error loading lab results')).not.toBeInTheDocument();
    expect(onLoadError).toHaveBeenCalledWith('order-1', false);
  });
});
