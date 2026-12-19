import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BehaviorSubject } from 'rxjs';
import { ExtensionSlot, openmrsFetch, usePatient, Workspace2 } from '@openmrs/esm-framework';
import { mockPatient } from 'tools';
import FormEntry, { type FormEntryProps } from './form-entry.component';
import FormEntryWorkspace from './form-entry.workspace';

vi.mock('../htmlformentry/html-form-entry-wrapper.component', () => ({
  default: ({ closeWorkspaceWithSavedChanges }: { closeWorkspaceWithSavedChanges: () => void }) => (
    <>
      <iframe title="Legacy HTML form" />
      <button onClick={closeWorkspaceWithSavedChanges}>Simulate HTML form saved</button>
    </>
  ),
}));

const htmlFormResources = [
  {
    uuid: 'html-form-engine-resource',
    name: 'formEngine',
    dataType: 'java.lang.String',
    valueReference: 'htmlformentry',
  },
];

const defaultProps: FormEntryProps = {
  form: {
    uuid: 'some-form-uuid',
    name: '',
    version: '',
    published: false,
    retired: false,
    resources: [],
  },
  patientUuid: mockPatient.id,
  patient: mockPatient,
  visitContext: null,
  closeWorkspace: vi.fn(),
};

const mockFormEntrySub = vi.fn();
const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUsePatient = vi.mocked(usePatient);

const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockWorkspace2 = vi.mocked(Workspace2);

describe('FormEntry', () => {
  beforeEach(() => {
    mockFormEntrySub.mockReturnValue(
      new BehaviorSubject({ encounterUuid: null, formUuid: 'some-form-uuid', patient: mockPatient }),
    );
    mockExtensionSlot.mockImplementation((ext) => ext.name as any);
  });

  it('renders an extension where the form entry widget plugs in', async () => {
    render(<FormEntry {...defaultProps} />);

    await screen.findByText(/form-widget-slot/);
    expect(screen.getByText(/form-widget-slot/)).toBeInTheDocument();
  });

  it('keeps the unsaved-changes prompt when going back from a form with changes', async () => {
    const user = userEvent.setup();
    const closeWorkspace = vi.fn();
    render(<FormEntry {...defaultProps} showBackButton closeWorkspace={closeWorkspace} />);

    const { state } = mockExtensionSlot.mock.calls.find(([props]) => props.name === 'form-widget-slot')[0];
    const setHasUnsavedChanges = state.setHasUnsavedChanges as (hasUnsavedChanges: boolean) => void;
    act(() => setHasUnsavedChanges(true));

    expect(mockWorkspace2.mock.lastCall[0].hasUnsavedChanges).toBe(true);

    await user.click(screen.getByRole('button', { name: /Back to clinical forms/ }));

    expect(closeWorkspace).toHaveBeenCalledExactlyOnceWith();
  });

  it('does not offer Back when opened without a parent', () => {
    render(<FormEntry {...defaultProps} />);

    expect(screen.queryByRole('button', { name: /Back to clinical forms/ })).not.toBeInTheDocument();
  });

  it('does not offer Back for legacy HTML forms without unsaved-change tracking', () => {
    render(
      <FormEntry
        {...defaultProps}
        showBackButton
        form={{
          ...defaultProps.form,
          resources: [
            {
              uuid: 'html-form-engine-resource',
              name: 'formEngine',
              dataType: 'java.lang.String',
              valueReference: 'htmlformentry',
            },
          ],
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: /Back to clinical forms/ })).not.toBeInTheDocument();
    expect(screen.getByTitle('Legacy HTML form')).toBeInTheDocument();
  });

  it('reports a saved legacy HTML form to handlePostResponse once, then closes the workspace', async () => {
    const user = userEvent.setup();
    const handlePostResponse = vi.fn();
    const closeWorkspace = vi.fn();
    render(
      <FormEntry
        {...defaultProps}
        form={{ ...defaultProps.form, resources: htmlFormResources }}
        handlePostResponse={handlePostResponse}
        closeWorkspace={closeWorkspace}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Simulate HTML form saved/ }));

    expect(handlePostResponse).toHaveBeenCalledTimes(1);
    expect(closeWorkspace).toHaveBeenCalledExactlyOnceWith({ discardUnsavedChanges: true });
    expect(handlePostResponse.mock.invocationCallOrder[0]).toBeLessThan(closeWorkspace.mock.invocationCallOrder[0]);
  });

  it('leaves calling handlePostResponse to the form engine for forms it renders itself', () => {
    const handlePostResponse = vi.fn();
    const closeWorkspace = vi.fn();
    render(<FormEntry {...defaultProps} handlePostResponse={handlePostResponse} closeWorkspace={closeWorkspace} />);

    const { state } = mockExtensionSlot.mock.calls.find(([props]) => props.name === 'form-widget-slot')[0];
    act(() => (state.closeWorkspaceWithSavedChanges as () => void)());

    expect(closeWorkspace).toHaveBeenCalledExactlyOnceWith({ discardUnsavedChanges: true });
    expect(handlePostResponse).not.toHaveBeenCalled();
  });

  it('uses the encounter visit when editing an existing encounter', async () => {
    const encounterVisit = {
      uuid: 'encounter-visit-uuid',
      startDatetime: '2026-02-22T09:00:00.000+0000',
      stopDatetime: '2026-02-22T18:00:00.000+0000',
      visitType: { uuid: 'visit-type-uuid', name: 'Facility Visit' },
    };

    mockOpenmrsFetch.mockResolvedValueOnce({
      data: { visit: encounterVisit },
    } as any);

    const activeVisitContext = {
      uuid: 'active-visit-uuid',
      startDatetime: '2026-02-24T08:00:00.000+0000',
      stopDatetime: null,
      visitType: { uuid: 'visit-type-uuid', name: 'Facility Visit' },
    };

    render(<FormEntry {...defaultProps} encounterUuid="some-encounter-uuid" visitContext={activeVisitContext} />);

    await screen.findByText(/form-widget-slot/);

    const state = mockExtensionSlot.mock.calls.find((call) => call[0].name === 'form-widget-slot')?.[0].state;
    expect(state.visitUuid).toBe('encounter-visit-uuid');
    expect(state.visit).toEqual(encounterVisit);
  });

  it('does not inject the active visit for a visitless encounter edit', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({
      data: { visit: null },
    } as any);

    const activeVisitContext = {
      uuid: 'active-visit-uuid',
      startDatetime: '2026-02-24T08:00:00.000+0000',
      stopDatetime: null,
      visitType: { uuid: 'visit-type-uuid', name: 'Facility Visit' },
    };

    render(<FormEntry {...defaultProps} encounterUuid="visitless-encounter-uuid" visitContext={activeVisitContext} />);

    await screen.findByText(/form-widget-slot/);

    const state = mockExtensionSlot.mock.calls.find((call) => call[0].name === 'form-widget-slot')?.[0].state;
    expect(state.visitUuid).toBeNull();
    expect(state.visit).toBeNull();
  });
});

describe('Form entry workspaces', () => {
  const workspaceDefinitionProps = {
    closeWorkspace: vi.fn(),
    launchChildWorkspace: vi.fn(),
    workspaceName: 'patient-form-entry-workspace',
    windowName: 'patient-chart-clinical-forms',
    showActionMenu: true,
  };

  it('offers Back in the workspace only when it has a parent', () => {
    const props = {
      ...workspaceDefinitionProps,
      workspaceProps: { form: defaultProps.form },
      windowProps: { patient: mockPatient, patientUuid: mockPatient.id, visitContext: null },
      groupProps: {},
    };
    const { rerender } = render(<FormEntryWorkspace {...props} isRootWorkspace={false} />);

    expect(screen.getByRole('button', { name: /Back to clinical forms/ })).toBeInTheDocument();

    rerender(<FormEntryWorkspace {...props} isRootWorkspace />);

    expect(screen.queryByRole('button', { name: /Back to clinical forms/ })).not.toBeInTheDocument();
  });

  it('shows the patient banner with the full patient when the window supplies a partial patient', () => {
    // E.g. the ward passes a REST patient, and child workspaces inherit the window props of their parent
    const partialPatient = { id: mockPatient.id, birthDate: mockPatient.birthDate } as fhir.Patient;
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid: mockPatient.id,
      isLoading: false,
      error: null,
    });
    mockExtensionSlot.mockImplementation((ext) => ext.name as any);

    render(
      <FormEntryWorkspace
        {...workspaceDefinitionProps}
        workspaceProps={{ form: defaultProps.form }}
        windowProps={{ patient: partialPatient, patientUuid: mockPatient.id, visitContext: null }}
        groupProps={{ showPatientBanner: 'always' }}
        isRootWorkspace
      />,
    );

    expect(mockUsePatient).toHaveBeenCalledWith(mockPatient.id);
    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) =>
          props.name === 'patient-header-slot' &&
          props.state.patientUuid === mockPatient.id &&
          props.state.patient === mockPatient,
      ),
    ).toBe(true);
  });
});
