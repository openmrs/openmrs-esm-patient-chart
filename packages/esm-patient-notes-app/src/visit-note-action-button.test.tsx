import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { screen, render } from '@testing-library/react';
import {
  ActionMenuButton2,
  type LayoutType,
  useConfig,
  useLayoutType,
  userHasAccess,
  useSession,
} from '@openmrs/esm-framework';
import { ConfigMock, mockSessionDataResponse } from '__mocks__';
import VisitNoteActionButton from './visit-note-action-button.extension';
import { mockPatient } from 'tools';

const mockUseConfig = vi.mocked(useConfig);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockActionMenuButton = vi.mocked(ActionMenuButton2);

vi.mock('@openmrs/esm-patient-common-lib', async () => {
  const originalModule = (await vi.importActual('@openmrs/esm-patient-common-lib')) as object;

  return {
    ...originalModule,
    useStartVisitIfNeeded: vi.fn(() => () => Promise.resolve(true)),
  };
});

describe('VisitNoteActionButton', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue(ConfigMock);
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as ReturnType<typeof useSession>);
    mockUserHasAccess.mockReturnValue(true);
  });

  it('should display tablet view', async () => {
    mockUseLayoutType.mockReturnValue('tablet');

    render(
      <VisitNoteActionButton
        groupProps={{
          showPatientBanner: 'tabletOnly',
          patientUuid: 'patient-uuid',
          patient: null,
          activeVisit: null,
        }}
      />,
    );
  });

  it('should display desktop view', async () => {
    mockUseLayoutType.mockReturnValue('desktop' as LayoutType);

    render(
      <VisitNoteActionButton
        groupProps={{
          showPatientBanner: 'tabletOnly',
          patientUuid: mockPatient.id,
          patient: mockPatient,
          activeVisit: null,
        }}
      />,
    );

    const visitNoteButton = screen.getByRole('button', { name: /Note/i });
    expect(visitNoteButton).toBeInTheDocument();
  });

  it.each(['Add Encounters', 'Add Observations', 'Edit Diagnoses'])(
    'is hidden without the %s privilege, unless the visit note window is open',
    (privilege) => {
      mockUserHasAccess.mockImplementation((required) => !required.includes(privilege));

      render(
        <VisitNoteActionButton
          groupProps={{
            showPatientBanner: 'tabletOnly',
            patientUuid: mockPatient.id,
            patient: mockPatient,
            activeVisit: null,
          }}
        />,
      );

      const { hidden } = mockActionMenuButton.mock.lastCall[0];
      expect(hidden([])).toBe(true);
      expect(hidden([{ windowName: 'visit-note', openedWorkspaces: [], props: null, maximized: false }])).toBe(false);
    },
  );
});
