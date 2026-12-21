import React from 'react';
import { vi, describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  ExtensionSlot,
  getDefaultsFromConfigSchema,
  useConfig,
  useLayoutType,
  type Visit,
} from '@openmrs/esm-framework';
import { mockPatient } from 'tools';
import { type ConfigObject, configSchema } from '../config-schema';
import VitalsAndBiometricsForm from './vitals-biometrics-form.workspace';

vi.mock('../common', () => ({
  assessValue: vi.fn(),
  createOrUpdateVitalsAndBiometrics: vi.fn(),
  getReferenceRangesForConcept: vi.fn(),
  interpretBloodPressure: vi.fn(),
  invalidateCachedVitalsAndBiometrics: vi.fn(),
  useConceptUnits: vi.fn().mockImplementation(() => ({ conceptUnits: new Map(), error: null, isLoading: false })),
  useEncounterVitalsAndBiometrics: vi.fn().mockImplementation(() => ({
    isLoading: false,
    vitalsAndBiometrics: null,
    mutate: vi.fn(),
    getRefinedInitialValues: () => ({}),
  })),
}));

vi.mock('../common/data.resource', () => ({
  useVitalsConceptMetadata: vi
    .fn()
    .mockImplementation(() => ({ conceptRanges: new Map(), conceptRangeMap: new Map() })),
}));

const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockUseConfig = vi.mocked(useConfig);
const mockUseLayoutType = vi.mocked(useLayoutType);

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  vitals: {
    ...getDefaultsFromConfigSchema(configSchema).vitals,
    useFormEngine: true,
  },
} as ConfigObject);

const defaultProps = {
  closeWorkspace: vi.fn(),
  launchChildWorkspace: vi.fn(),
  workspaceName: 'patient-vitals-biometrics-form-workspace',
  windowName: 'vitals-and-biometrics',
  isRootWorkspace: false,
  showActionMenu: true,
  workspaceProps: {
    formContext: 'creating' as const,
  },
  windowProps: {
    patientUuid: mockPatient.id,
    patient: mockPatient,
    visitContext: null as unknown as Visit,
  },
  groupProps: {},
};

function getExtensionSlotState(name: string) {
  return mockExtensionSlot.mock.calls.find(([props]) => props.name === name)?.[0]?.state;
}

describe('VitalsAndBiometricsForm patient banner', () => {
  it('renders the patient banner when the group asks for it at every width', () => {
    render(<VitalsAndBiometricsForm {...defaultProps} />);

    expect(getExtensionSlotState('patient-header-slot')).toBeDefined();
  });

  it('hides the form engine patient banner when the workspace renders its own', () => {
    render(<VitalsAndBiometricsForm {...defaultProps} />);

    expect(getExtensionSlotState('form-widget-slot').hidePatientBanner).toBe(true);
  });

  it('lets the form engine render its own patient banner when the workspace does not render one', () => {
    mockUseLayoutType.mockReturnValue('large-desktop');
    render(<VitalsAndBiometricsForm {...defaultProps} groupProps={{ showPatientBanner: 'tabletOnly' }} />);

    expect(getExtensionSlotState('patient-header-slot')).toBeUndefined();
    expect(getExtensionSlotState('form-widget-slot').hidePatientBanner).toBe(false);
  });
});

describe('VitalsAndBiometricsForm encounter handed to the form engine', () => {
  const vitalsFormUuid = getDefaultsFromConfigSchema(configSchema).vitals.formUuid;
  const visitWithVitalsEncounters = {
    uuid: 'visit-uuid',
    visitType: { uuid: 'visit-type-uuid' },
    encounters: [
      { uuid: 'first-vitals-encounter', form: { uuid: vitalsFormUuid } },
      { uuid: 'second-vitals-encounter', form: { uuid: vitalsFormUuid } },
    ],
  } as unknown as Visit;
  const props = {
    ...defaultProps,
    windowProps: { ...defaultProps.windowProps, visitContext: visitWithVitalsEncounters },
  };

  it('passes the encounter being edited, not another vitals encounter of the visit', () => {
    render(
      <VitalsAndBiometricsForm
        {...props}
        workspaceProps={{ formContext: 'editing', editEncounterUuid: 'second-vitals-encounter' }}
      />,
    );

    expect(getExtensionSlotState('form-widget-slot').encounterUuid).toBe('second-vitals-encounter');
  });

  it('passes no encounter when creating, even if the visit already has vitals encounters', () => {
    render(<VitalsAndBiometricsForm {...props} workspaceProps={{ formContext: 'creating' }} />);

    expect(getExtensionSlotState('form-widget-slot').encounterUuid).toBeUndefined();
  });
});
