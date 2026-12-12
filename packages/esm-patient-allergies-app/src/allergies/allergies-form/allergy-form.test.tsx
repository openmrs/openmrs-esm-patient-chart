import { type PatientBannerGroupProps } from '@openmrs/esm-patient-common-lib';
import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, render } from '@testing-library/react';
import {
  ExtensionSlot,
  getDefaultsFromConfigSchema,
  showSnackbar,
  useConfig,
  useLayoutType,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import { mockAllergens, mockAllergicReactions, mockAllergy } from '__mocks__';
import { mockPatient } from 'tools';
import {
  type NewAllergy,
  saveAllergy,
  useAllergens,
  useAllergicReactions,
  updatePatientAllergy,
} from './allergy-form.resource';
import { type AllergiesConfigObject, configSchema } from '../../config-schema';
import AllergyFormWorkspace, {
  type AllergyFormWindowProps,
  type AllergyFormWorkspaceProps,
} from './allergy-form.workspace';

const mockSaveAllergy = vi.mocked(saveAllergy);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockUpdatePatientAllergy = vi.mocked(updatePatientAllergy);
const mockUseAllergens = vi.mocked(useAllergens);
const mockUseAllergicReactions = vi.mocked(useAllergicReactions);
const mockUseConfig = vi.mocked(useConfig<AllergiesConfigObject>);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockExtensionSlot = vi.mocked(ExtensionSlot);

vi.mock('./allergy-form.resource', async () => ({
  ...((await vi.importActual('./allergy-form.resource')) as object),
  saveAllergy: vi.fn().mockResolvedValue({ data: {}, status: 201, statusText: 'Created' }),
  updatePatientAllergy: vi.fn().mockResolvedValue({ data: {}, status: 200, statusText: 'Updated' }),
  useAllergens: vi.fn(),
  useAllergicReactions: vi.fn(),
}));

const mockConcepts = {
  allergyReactionUuid: '162555AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  drugAllergenUuid: '162552AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  environmentalAllergenUuid: '162554AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  foodAllergenUuid: '162553AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  mildReactionUuid: '1498AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  moderateReactionUuid: '1499AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  otherConceptUuid: '5622AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  severeReactionUuid: '1500AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
};

describe('AllergyForm', () => {
  beforeEach(() => {
    mockUseLayoutType.mockReturnValue('large-desktop');
    mockUseAllergens.mockReturnValue({
      isLoading: false,
      allergens: mockAllergens,
    });
    mockUseAllergicReactions.mockReturnValue({
      isLoading: false,
      allergicReactions: mockAllergicReactions,
    });
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      concepts: mockConcepts,
    });
  });

  describe('Creating a new allergy', () => {
    const user = userEvent.setup();

    const aceInhibitorsAllergen = mockAllergens.find((allergen) => allergen.display === 'ACE inhibitors');
    const reactionToAceInhibitors = mockAllergicReactions.find((reaction) => reaction.display === 'Cough')?.display;

    it('creates a new allergy when the user selects an allergen and reaction', async () => {
      renderAllergyForm();

      await user.click(screen.getByRole('combobox', { name: /allergen/i }));
      await user.click(screen.getByText(aceInhibitorsAllergen.display));
      await user.click(screen.getByRole('checkbox', { name: reactionToAceInhibitors }));
      await user.click(screen.getByRole('radio', { name: /moderate/i }));
      await user.type(
        screen.getByLabelText(/comments/i),
        'Patient experienced a persistent dry cough while taking ACE inhibitors, which resolved upon discontinuation and recurred upon rechallenge',
      );
      await user.click(screen.getByRole('button', { name: /save and close/i }));

      expect(mockSaveAllergy).toHaveBeenCalledTimes(1);
      expect(mockShowSnackbar).toHaveBeenCalledTimes(1);
      expect(mockShowSnackbar).toHaveBeenCalledWith({
        isLowContrast: true,
        kind: 'success',
        title: 'Allergy saved',
        subtitle: 'It is now visible on the Allergies page',
      });
    });

    it('validates required fields before saving', async () => {
      renderAllergyForm();

      // Test initial validation
      await user.click(screen.getByRole('button', { name: /save and close/i }));

      // Test all required field validations
      expect(mockSaveAllergy).not.toHaveBeenCalled();
      expect(screen.getByText(/allergen is required/i)).toBeInTheDocument();
      expect(screen.getByText(/at least one reaction is required/i)).toBeInTheDocument();
      expect(screen.getByText(/severity is required/i)).toBeInTheDocument();

      // Test allergen validation
      await user.click(screen.getByRole('combobox', { name: /allergen/i }));
      await user.click(screen.getByText(aceInhibitorsAllergen.display));
      expect(screen.queryByText(/allergen is required/i)).not.toBeInTheDocument();

      // Test "other" allergen validation
      await user.click(screen.getByRole('combobox', { name: /allergen/i }));
      await user.click(screen.getAllByText('Other')[0]);

      const warningMessage = screen.queryByText(
        "Adding a custom allergen may impact system-wide allergy notifications. It's recommended to choose from the provided list for accurate alerts. Custom entries may not trigger notifications in all relevant contexts.",
      );
      expect(warningMessage).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /save and close/i }));
      expect(screen.getByText(/please specify the non-coded allergen/i)).toBeInTheDocument();

      // Test reaction validation
      await user.click(screen.getByRole('checkbox', { name: reactionToAceInhibitors }));
      expect(screen.queryByText(/at least one reaction is required/i)).not.toBeInTheDocument();

      // Test "other" reaction validation
      await user.click(screen.getByRole('checkbox', { name: /other/i }));
      await user.click(screen.getByRole('button', { name: /save and close/i }));
      expect(screen.getByText(/please specify the non-coded allergic reaction/i)).toBeInTheDocument();

      // Test severity validation
      await user.click(screen.getByRole('radio', { name: /moderate/i }));
      expect(screen.queryByText(/severity is required/i)).not.toBeInTheDocument();
    });

    it('handles submission errors gracefully', async () => {
      mockSaveAllergy.mockRejectedValue({
        message: 'Internal Server Error',
        response: {
          status: 500,
          statusText: 'Internal Server Error',
        },
      });

      renderAllergyForm();

      await user.click(screen.getByRole('combobox', { name: /allergen/i }));
      await user.click(screen.getByText(aceInhibitorsAllergen.display));
      await user.click(screen.getByRole('checkbox', { name: reactionToAceInhibitors }));
      await user.click(screen.getByRole('radio', { name: /moderate/i }));
      await user.type(screen.getByLabelText(/comments/i), 'Test comment');

      await user.click(screen.getByRole('button', { name: /save and close/i }));

      expect(mockSaveAllergy).toHaveBeenCalledTimes(1);
      expect(mockShowSnackbar).toHaveBeenCalledTimes(1);
      expect(mockShowSnackbar).toHaveBeenCalledWith({
        isLowContrast: false,
        title: 'Error saving allergy',
        subtitle: 'Internal Server Error',
        kind: 'error',
      });
    });
  });

  describe('Editing an existing allergy', () => {
    const user = userEvent.setup();

    it('should call the saveAllergy function with updated payload', async () => {
      renderAllergyForm({ allergy: mockAllergy, formContext: 'editing' });

      const aceInhibitorsAllergen = mockAllergens.find((allergen) => allergen.display === 'ACE inhibitors');
      const rashReaction = mockAllergicReactions.find((reaction) => reaction.display === 'Rash');

      // Clear existing reactions first
      const existingReactions = screen.getAllByRole('checkbox', { checked: true });
      for (const reaction of existingReactions) {
        await user.click(reaction);
      }

      await user.click(screen.getByRole('checkbox', { name: rashReaction.display }));
      await user.click(screen.getByRole('radio', { name: /moderate/i }));
      await user.clear(screen.getByLabelText(/comments/i));
      await user.type(
        screen.getByLabelText(/comments/i),
        'Patient developed a rash after taking aspirin. The rash resolved after discontinuing the medication.',
      );
      await user.click(screen.getByRole('button', { name: /save and close/i }));

      expect(mockUpdatePatientAllergy).toHaveBeenCalledTimes(1);

      const expectedPayload: NewAllergy = buildExpectedPayload(
        aceInhibitorsAllergen,
        rashReaction,
        mockConcepts.moderateReactionUuid,
        'Patient developed a rash after taking aspirin. The rash resolved after discontinuing the medication.',
      );

      expect(mockUpdatePatientAllergy.mock.calls[0][0]).toEqual(expectedPayload);
      expect(mockAllergy).not.toEqual(expectedPayload);
    });

    it('keeps a coded allergen coded when the allergen lists load after the reactions', async () => {
      const aceInhibitorsAllergen = mockAllergens.find((allergen) => allergen.display === 'ACE inhibitors');
      mockUseAllergens.mockReturnValue({ isLoading: true, allergens: [] });

      const { rerenderForm } = renderAllergyForm({ allergy: mockAllergy, formContext: 'editing' });

      expect(screen.getByRole('button', { name: /save and close/i })).toBeDisabled();

      mockUseAllergens.mockReturnValue({ isLoading: false, allergens: mockAllergens });
      rerenderForm();

      expect(screen.queryByText(/warning: custom allergen entry/i)).not.toBeInTheDocument();

      await user.click(screen.getByRole('radio', { name: /moderate/i }));
      await user.clear(screen.getByLabelText(/comments/i));
      await user.type(screen.getByLabelText(/comments/i), 'Reviewed today');
      await user.click(screen.getByRole('button', { name: /save and close/i }));

      expect(mockUpdatePatientAllergy).toHaveBeenCalledTimes(1);
      expect(mockUpdatePatientAllergy.mock.calls[0][0].allergen).toEqual({
        allergenType: aceInhibitorsAllergen.type,
        codedAllergen: { uuid: aceInhibitorsAllergen.uuid },
      });
    });
  });

  it('acts on the group props patient when launched without window props', () => {
    render(
      <AllergyFormWorkspace
        closeWorkspace={vi.fn()}
        launchChildWorkspace={vi.fn()}
        workspaceProps={{ allergy: null, formContext: 'creating' }}
        windowProps={null}
        groupProps={{ patient: mockPatient, patientUuid: mockPatient.id, showPatientBanner: 'tabletOnly' }}
        workspaceName=""
        windowName=""
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    expect(screen.getByRole('button', { name: /save and close/i })).toBeInTheDocument();
  });

  describe('Patient header banner', () => {
    // Outside the chart (e.g. the ward order basket), the patient identifier appears at every width,
    // not just on tablet.
    it('displays the patient header at every width outside the chart', () => {
      mockUseLayoutType.mockReturnValue('large-desktop');
      renderAllergyForm({}, {}, {});

      expect(
        mockExtensionSlot.mock.calls.some(
          ([props]) => props.name === 'patient-header-slot' && props.state.patientUuid === mockPatient.id,
        ),
      ).toBe(true);
    });

    // Inside the chart the workspace banner must stay tablet-only: on desktop the chart's own
    // patient banner is already on screen, so rendering this one would duplicate it.
    it('only displays the in-chart patient header on tablet', () => {
      mockUseLayoutType.mockReturnValue('large-desktop');
      renderAllergyForm();
      expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(false);

      mockUseLayoutType.mockReturnValue('tablet');
      renderAllergyForm();
      expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(true);
    });
  });
});

function renderAllergyForm(
  workspaceProps: Partial<AllergyFormWorkspaceProps> = {},
  windowProps: Partial<AllergyFormWindowProps> = {},
  groupProps: PatientBannerGroupProps = { showPatientBanner: 'tabletOnly' },
) {
  const defaultProps: Workspace2DefinitionProps<AllergyFormWorkspaceProps, AllergyFormWindowProps> = {
    workspaceProps: {
      allergy: null,
      formContext: 'creating' as 'creating' | 'editing',
    },
    windowProps: {
      patient: mockPatient,
      patientUuid: mockPatient.id,
      ...windowProps,
    },
    groupProps,
    closeWorkspace: vi.fn(),
    launchChildWorkspace: vi.fn(),
    workspaceName: '',
    windowName: '',
    isRootWorkspace: false,
    showActionMenu: true,
  };

  const props = {
    ...defaultProps,
    workspaceProps: {
      ...defaultProps.workspaceProps,
      ...workspaceProps,
    },
  };

  const view = render(<AllergyFormWorkspace {...props} />);
  return { ...view, rerenderForm: () => view.rerender(<AllergyFormWorkspace {...props} />) };
}

function buildExpectedPayload(allergen, reaction, severity, comment) {
  return {
    allergen: {
      allergenType: allergen.type,
      codedAllergen: { uuid: allergen.uuid },
    },
    comment,
    reactions: [{ reaction: { uuid: reaction.uuid } }],
    severity: { uuid: severity },
  };
}
