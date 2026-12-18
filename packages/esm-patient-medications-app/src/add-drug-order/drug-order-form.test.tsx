import React from 'react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  getDefaultsFromConfigSchema,
  OpenmrsDatePicker,
  useConfig,
  useLayoutType,
  useSession,
} from '@openmrs/esm-framework';
import { type DrugOrderBasketItem } from '@openmrs/esm-patient-common-lib';
import { mockPatient } from 'tools';
import { mockDrugSearchResultApiData, mockSessionDataResponse } from '__mocks__';
import { configSchema, type ConfigObject } from '../config-schema';
import { getTemplateOrderBasketItem } from './drug-search/drug-search.resource';
import DrugOrderForm, { getOrderStartDateForSubmission } from './drug-order-form.component';

const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockUseSession = vi.mocked(useSession);
const mockOpenmrsDatePicker = vi.mocked(OpenmrsDatePicker);
const mockUseMedicationOrders = vi.fn().mockReturnValue({
  futureOrders: [],
  activeOrders: [],
  pastOrders: [],
  error: null,
  isLoading: false,
  isValidating: false,
});
const mockUseRequireOutpatientQuantity = vi.fn().mockReturnValue({
  requireOutpatientQuantity: true,
  error: null,
  isLoading: false,
});

mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(configSchema) as ConfigObject);
mockUseSession.mockReturnValue(mockSessionDataResponse.data);

vi.mock('../api/order-config', () => ({
  useOrderConfig: vi.fn().mockReturnValue({
    orderConfigObject: {
      drugRoutes: [{ valueCoded: '160240AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Oral' }],
      drugDosingUnits: [{ valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' }],
      drugDispensingUnits: [
        { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
        { valueCoded: '162376AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Application' },
      ],
      durationUnits: [
        { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
        { valueCoded: '1073AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Weeks' },
      ],
      orderFrequencies: [
        { valueCoded: 'once-daily-uuid', value: 'Once daily', frequencyPerDay: 1.0, names: ['OD', 'Once daily'] },
        { valueCoded: 'twice-daily-uuid', value: 'Twice daily', frequencyPerDay: 2.0, names: ['BD', 'Twice daily'] },
      ],
    },
    isLoading: false,
    error: null,
  }),
}));

vi.mock('../api', async () => ({
  ...((await vi.importActual('../api')) as object),
  useMedicationOrders: () => mockUseMedicationOrders(),
  useRequireOutpatientQuantity: () => mockUseRequireOutpatientQuantity(),
}));

function renderDrugOrderForm(initialOrderBasketItem: DrugOrderBasketItem, onSave = vi.fn(), patient = mockPatient) {
  return render(
    <DrugOrderForm
      initialOrderBasketItem={initialOrderBasketItem}
      patient={patient}
      visitContext={null}
      onSave={onSave}
      saveButtonText="Save order"
      onCancel={vi.fn()}
      workspaceTitle="Add drug order"
    />,
  );
}

function createNewOrderBasketItem(overrides?: Partial<DrugOrderBasketItem>): DrugOrderBasketItem {
  const base = getTemplateOrderBasketItem(mockDrugSearchResultApiData[0], null);
  return {
    ...base,
    pillsDispensed: null,
    quantityUnits: null,
    ...overrides,
  } as DrugOrderBasketItem;
}

const completeMedicationOrderFields: Partial<DrugOrderBasketItem> = {
  isFreeTextDosage: false,
  scheduledDate: new Date(),
  dosage: 1,
  unit: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
  route: { valueCoded: '160240AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Oral' },
  frequency: { valueCoded: 'once-daily-uuid', value: 'Once daily', frequencyPerDay: 1 },
  duration: 7,
  durationUnit: { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
  asNeeded: false,
  asNeededCondition: '',
  patientInstructions: '',
  indication: 'Pain',
  pillsDispensed: 7,
  quantityUnits: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
  numRefills: 0,
};

function getDateFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toDatePickerInputValue(value: unknown) {
  if (value instanceof Date) {
    return toDateInputValue(value);
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return toDateInputValue(new Date(value));
  }
  return '';
}

describe('DrugOrderForm - auto-calculation of dispense quantity', () => {
  beforeEach(() => {
    mockOpenmrsDatePicker.mockImplementation(({ id, labelText, value, onChange, invalid, invalidText }) => (
      <>
        <label htmlFor={id}>{labelText}</label>
        <input
          id={id}
          type="text"
          value={toDatePickerInputValue(value)}
          aria-invalid={invalid ? 'true' : undefined}
          onChange={(evt) => onChange?.(new Date(`${evt.target.value}T00:00:00`))}
        />
        {invalid ? <span>{invalidText}</span> : null}
      </>
    ));
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [],
      activeOrders: [],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });
    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: true,
      error: null,
      isLoading: false,
    });
  });

  describe('getOrderStartDateForSubmission', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-21T12:34:56.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('leaves the start date unset for a same-day (today) selection so the posting layer supplies it', () => {
      const selectedDate = new Date('2026-05-21T00:00:00.000Z');

      expect(getOrderStartDateForSubmission(selectedDate, undefined)).toBeUndefined();
    });

    it('preserves an explicitly selected non-today start date', () => {
      const selectedDate = new Date('2026-05-25T00:00:00.000Z');

      expect(getOrderStartDateForSubmission(selectedDate, undefined)).toBe(selectedDate);
    });

    it('raises an explicitly selected start date below the minimum up to the minimum', () => {
      const selectedDate = new Date('2026-05-19T00:00:00.000Z');
      const startDateMin = new Date('2026-05-20T00:00:00.000Z');

      expect(getOrderStartDateForSubmission(selectedDate, startDateMin)).toBe(startDateMin);
    });
  });

  it('auto-calculates quantity when dose, frequency, and duration are filled', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    await waitFor(() => {
      const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
      expect(quantityInput).toHaveValue(14);
    });
    expect(screen.getByText(/auto-calculated/i)).toBeInTheDocument();
  });

  it('auto-calculates with weekly duration units', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '3');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '1');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Weeks'));

    // 3 × 2.0 × 7 = 42
    await waitFor(() => {
      const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
      expect(quantityInput).toHaveValue(42);
    });
  });

  it('clears quantity when a required input is removed', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(14);
    });

    // Clear the duration
    await user.clear(durationInput);

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).not.toHaveValue();
    });
  });

  it('does not auto-calculate when PRN is checked', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(14);
    });

    // Check PRN
    const prnCheckbox = screen.getByRole('checkbox', { name: /take as needed/i });
    await user.click(prnCheckbox);

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).not.toHaveValue();
    });
    expect(screen.queryByText(/auto-calculated/i)).not.toBeInTheDocument();
  });

  it('does not auto-calculate for free-text dosage', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Toggle free-text dosage ON
    const freeTextToggle = screen.getByRole('switch', { name: /free text dosage/i });
    await user.click(freeTextToggle);

    // The quantity input should remain empty
    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    expect(quantityInput).not.toHaveValue();
    expect(screen.queryByText(/auto-calculated/i)).not.toBeInTheDocument();
  });

  it('labels the free-text dosage toggle with its current state', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    const freeTextToggle = screen.getByRole('switch', { name: /free text dosage/i });
    expect(freeTextToggle).not.toBeChecked();
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.queryByText('On')).not.toBeInTheDocument();

    await user.click(freeTextToggle);

    expect(freeTextToggle).toBeChecked();
    expect(screen.getByText('On')).toBeInTheDocument();
    expect(screen.queryByText('Off')).not.toBeInTheDocument();
  });

  it('submits only free-text dosage fields while preserving the structured frequency draft', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderDrugOrderForm(createNewOrderBasketItem({ ...completeMedicationOrderFields, isQuantityManual: true }), onSave);
    await user.click(screen.getByRole('switch', { name: /free text dosage/i }));
    await user.type(screen.getByPlaceholderText(/^free text dosage$/i), 'Take one tablet twice daily');
    fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      isFreeTextDosage: true,
      freeTextDosage: 'Take one tablet twice daily',
      dosage: null,
      unit: null,
      route: null,
      frequency: null,
      patientInstructions: null,
    });
    await user.click(screen.getByRole('switch', { name: /free text dosage/i }));
    expect(screen.getByRole('combobox', { name: /frequency/i })).toHaveValue('Once daily');
  });

  it('preserves both dosage drafts when switching between dosage modes', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const patientInstructions = screen.getByPlaceholderText(/additional dosing instructions/i);
    await user.type(patientInstructions, 'Take after eating');

    const freeTextToggle = screen.getByRole('switch', { name: /free text dosage/i });
    await user.click(freeTextToggle);

    const freeTextDosage = screen.getByPlaceholderText(/^free text dosage$/i);
    await user.type(freeTextDosage, 'Take one tablet when needed');

    await user.click(freeTextToggle);
    expect(screen.getByRole('spinbutton', { name: /dose/i })).toHaveValue(1);
    expect(screen.getByPlaceholderText(/additional dosing instructions/i)).toHaveValue('Take after eating');

    await user.click(freeTextToggle);
    expect(screen.getByPlaceholderText(/^free text dosage$/i)).toHaveValue('Take one tablet when needed');
  });

  it('does not show simple dosage details while entering free-text dosage', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem(completeMedicationOrderFields));

    expect(screen.getAllByText(/1 tablet/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('switch', { name: /free text dosage/i }));

    expect(screen.queryByText(/1 tablet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/oral/i)).not.toBeInTheDocument();
  });

  it('submits dosage, prescription, and dispensing details on save', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderDrugOrderForm(createNewOrderBasketItem(completeMedicationOrderFields), onSave);

    await user.type(screen.getByPlaceholderText(/additional dosing instructions/i), 'Take after eating');
    const indication = screen.getByPlaceholderText(/e\.g\. "Hypertension"/i);
    await user.clear(indication);
    await user.type(indication, 'Pain');

    fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      patientInstructions: 'Take after eating',
      indication: 'Pain',
      pillsDispensed: 7,
      quantityUnits: expect.objectContaining({ value: 'Tablet' }),
      numRefills: 0,
    });
  });

  it('keeps draft values when saving fails so clinicians can retry', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(new Error('Save failed'));
    renderDrugOrderForm(createNewOrderBasketItem(completeMedicationOrderFields), onSave);

    const patientInstructions = screen.getByPlaceholderText(/additional dosing instructions/i);
    await user.clear(patientInstructions);
    await user.type(patientInstructions, 'Take after eating');

    const indication = screen.getByPlaceholderText(/e\.g\. "Hypertension"/i);
    await user.clear(indication);
    await user.type(indication, 'Pain');

    fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(patientInstructions).toHaveValue('Take after eating');
    expect(indication).toHaveValue('Pain');
    expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(7);
    expect(screen.getByRole('combobox', { name: /quantity unit/i })).toHaveValue('Tablet');
    expect(screen.getByRole('spinbutton', { name: /prescription refills/i })).toHaveValue(0);
  });

  it('does not auto-calculate when quantity unit differs from dose unit', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(14);
    });

    // Change quantity unit to something different from dose unit (Tablet)
    const quantityUnitCombobox = screen.getByRole('combobox', { name: /quantity unit/i });
    await user.clear(quantityUnitCombobox);
    await user.type(quantityUnitCombobox, 'Application');
    await user.click(screen.getByText('Application'));

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).not.toHaveValue();
    });
  });

  it('stops auto-calculating after manual edit and shows recalculate link', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs to trigger auto-calc
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    await waitFor(() => {
      expect(quantityInput).toHaveValue(14);
    });

    // Manually edit quantity
    await user.clear(quantityInput);
    await user.type(quantityInput, '20');

    await waitFor(() => {
      expect(quantityInput).toHaveValue(20);
    });
    expect(screen.queryByText(/auto-calculated/i)).not.toBeInTheDocument();
    expect(screen.getByText(/apply calculated quantity \(14\)/i)).toBeInTheDocument();
  });

  it('keeps manual override when upstream inputs change', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    await waitFor(() => {
      expect(quantityInput).toHaveValue(14);
    });

    // Manual edit
    await user.clear(quantityInput);
    await user.type(quantityInput, '20');

    await waitFor(() => {
      expect(quantityInput).toHaveValue(20);
    });

    // Change duration — manual value should be preserved, recalculate link should update
    await user.clear(durationInput);
    await user.type(durationInput, '14');

    // Quantity stays at 20 (manual override is sticky)
    await waitFor(() => {
      expect(quantityInput).toHaveValue(20);
    });
    // Recalculate link shows the would-be value: 1 × 2.0 × 14 = 28
    expect(screen.getByText(/apply calculated quantity \(28\)/i)).toBeInTheDocument();
  });

  it('resumes auto-calculation when recalculate link is clicked', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    await waitFor(() => {
      expect(quantityInput).toHaveValue(14);
    });

    // Manual edit
    await user.clear(quantityInput);
    await user.type(quantityInput, '20');

    await waitFor(() => {
      expect(quantityInput).toHaveValue(20);
    });

    // Click recalculate
    await user.click(screen.getByText(/apply calculated quantity \(14\)/i));

    await waitFor(() => {
      expect(quantityInput).toHaveValue(14);
    });
    expect(screen.getByText(/auto-calculated/i)).toBeInTheDocument();
    expect(screen.queryByText(/apply calculated quantity/i)).not.toBeInTheDocument();
  });

  it('keeps manual override when quantity field is cleared', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    // Fill all inputs
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    await waitFor(() => {
      expect(quantityInput).toHaveValue(14);
    });

    // Manual edit
    await user.clear(quantityInput);
    await user.type(quantityInput, '20');

    await waitFor(() => {
      expect(quantityInput).toHaveValue(20);
    });

    // Clear the quantity field — should stay empty (manual override is sticky)
    await user.clear(quantityInput);

    await waitFor(() => {
      expect(quantityInput).toHaveValue(null);
    });
    expect(screen.getByText(/apply calculated quantity \(14\)/i)).toBeInTheDocument();
  });

  it('stays in auto mode when reopening a NEW basket item with auto-calculated quantity', async () => {
    const user = userEvent.setup();
    // Simulate reopening a saved NEW order that had auto-calculated quantity
    const item = createNewOrderBasketItem({
      pillsDispensed: 14,
      isQuantityManual: false,
      dosage: 1,
      frequency: {
        valueCoded: 'twice-daily-uuid',
        value: 'Twice daily',
        frequencyPerDay: 2.0,
      },
      duration: 7,
      durationUnit: { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
    });
    renderDrugOrderForm(item);

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    expect(quantityInput).toHaveValue(14);
    expect(screen.getByText(/auto-calculated/i)).toBeInTheDocument();

    // Changing duration should auto-update quantity (not show recalculate link)
    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '14');

    // 1 × 2.0 × 14 = 28
    await waitFor(() => {
      expect(quantityInput).toHaveValue(28);
    });
    expect(screen.getByText(/auto-calculated/i)).toBeInTheDocument();
    expect(screen.queryByText(/apply calculated quantity/i)).not.toBeInTheDocument();
  });

  it('preserves quantity for REVISE orders when frequencyPerDay is null', async () => {
    const item = createNewOrderBasketItem({
      action: 'REVISE',
      pillsDispensed: 30,
      frequency: {
        valueCoded: 'some-frequency-uuid',
        value: 'Once daily',
        frequencyPerDay: null,
      },
      dosage: 1,
      unit: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
      duration: 30,
      durationUnit: { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
      quantityUnits: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
    });

    renderDrugOrderForm(item);

    // Quantity is preserved from the existing order until the clinician applies the
    // calculated quantity.
    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(30);
    });
    expect(screen.queryByText(/auto-calculated/i)).not.toBeInTheDocument();
  });

  it.each(['REVISE', 'RENEW'] as const)(
    'uses order config frequencyPerDay to show recalculate link for %s orders',
    async (action) => {
      const user = userEvent.setup();
      const item = createNewOrderBasketItem({
        action,
        pillsDispensed: 5,
        frequency: {
          valueCoded: 'once-daily-uuid',
          value: 'Once daily',
          frequencyPerDay: null,
        },
        dosage: 1,
        unit: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
        duration: 5,
        durationUnit: { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
        quantityUnits: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
      });

      renderDrugOrderForm(item);

      await waitFor(() => {
        expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(5);
      });
      expect(screen.queryByText(/apply calculated quantity/i)).not.toBeInTheDocument();

      const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
      await user.clear(durationInput);
      await user.type(durationInput, '7');

      await waitFor(() => {
        expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(5);
      });
      expect(screen.getByText(/apply calculated quantity \(7\)/i)).toBeInTheDocument();
    },
  );

  it('shows recalculate link for REVISE orders after re-selecting frequency with frequencyPerDay', async () => {
    const user = userEvent.setup();
    const item = createNewOrderBasketItem({
      action: 'REVISE',
      pillsDispensed: 30,
      frequency: {
        valueCoded: 'some-frequency-uuid',
        value: 'Once daily',
        frequencyPerDay: null,
      },
      dosage: 1,
      unit: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
      duration: 7,
      durationUnit: { valueCoded: '1072AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Days' },
      quantityUnits: { valueCoded: '1513AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', value: 'Tablet' },
    });

    renderDrugOrderForm(item);

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(30);
    });

    // Re-select a frequency that has frequencyPerDay — clear first so all options appear
    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.clear(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    // Quantity is preserved — manual override is sticky for REVISE orders.
    // Recalculate link shows the would-be value: 1 × 2.0 × 7 = 14
    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(30);
    });
    expect(screen.getByText(/apply calculated quantity \(14\)/i)).toBeInTheDocument();

    // Clicking recalculate applies the calculated value
    await user.click(screen.getByText(/apply calculated quantity \(14\)/i));

    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: /quantity to dispense/i })).toHaveValue(14);
    });
    expect(screen.getByText(/auto-calculated/i)).toBeInTheDocument();
  });

  it('does not auto-calculate when requireOutpatientQuantity is false', async () => {
    const user = userEvent.setup();
    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: false,
      error: null,
      isLoading: false,
    });
    renderDrugOrderForm(createNewOrderBasketItem());

    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    const quantityInput = screen.getByRole('spinbutton', { name: /quantity to dispense/i });
    // Quantity should remain empty — auto-calc is disabled
    await waitFor(() => {
      expect(quantityInput).not.toHaveValue();
    });
    expect(screen.queryByText(/auto-calculated/i)).not.toBeInTheDocument();

    // Restore default mock
    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: true,
      error: null,
      isLoading: false,
    });
  });

  it('auto-sets quantity unit to match dose unit when quantity unit is empty', async () => {
    const user = userEvent.setup();
    renderDrugOrderForm(createNewOrderBasketItem());

    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '1');

    const frequencyCombobox = screen.getByRole('combobox', { name: /frequency/i });
    await user.click(frequencyCombobox);
    await user.click(screen.getByText('Twice daily'));

    const durationInput = screen.getByRole('spinbutton', { name: /duration/i });
    await user.clear(durationInput);
    await user.type(durationInput, '7');

    const durationUnitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(durationUnitCombobox);
    await user.click(screen.getByText('Days'));

    // The quantity unit should auto-fill to match the dose unit (Tablet)
    await waitFor(() => {
      const quantityUnitCombobox = screen.getByRole('combobox', { name: /quantity unit/i });
      expect(quantityUnitCombobox).toHaveValue('Tablet');
    });
  });

  it('does not save a future start date when revising an active medication', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const futureStartDate = getDateFromToday(2);
    renderDrugOrderForm(
      createNewOrderBasketItem({
        ...completeMedicationOrderFields,
        action: 'REVISE',
        scheduledDate: getDateFromToday(-1),
      }),
      onSave,
    );

    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: toDateInputValue(futureStartDate) } });
    fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

    expect(
      await screen.findByText('Revisions to an active medication must start today or earlier.'),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a future start date when revising an already-upcoming medication', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const upcomingScheduledDate = getDateFromToday(1);
    const futureStartDate = getDateFromToday(2);
    renderDrugOrderForm(
      createNewOrderBasketItem({
        ...completeMedicationOrderFields,
        action: 'REVISE',
        scheduledDate: upcomingScheduledDate,
      }),
      onSave,
    );

    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: toDateInputValue(futureStartDate) } });
    fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const savedOrder = onSave.mock.calls[0][0] as DrugOrderBasketItem;
    expect(savedOrder.action).toBe('REVISE');
    expect(savedOrder.scheduledDate).toBeInstanceOf(Date);
    expect((savedOrder.scheduledDate as Date).getFullYear()).toBe(futureStartDate.getFullYear());
    expect((savedOrder.scheduledDate as Date).getMonth()).toBe(futureStartDate.getMonth());
    expect((savedOrder.scheduledDate as Date).getDate()).toBe(futureStartDate.getDate());
  });
});

describe('DrugOrderForm - required field validation', () => {
  beforeEach(() => {
    mockOpenmrsDatePicker.mockImplementation(({ id, labelText }) => (
      <>
        <label htmlFor={id}>{labelText}</label>
        <input id={id} type="text" />
      </>
    ));
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [],
      activeOrders: [],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });
    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: true,
      error: null,
      isLoading: false,
    });
  });

  it('shows an error for each required field and does not save when submitting an empty order', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    renderDrugOrderForm(createNewOrderBasketItem(), onSave);

    await user.click(screen.getByRole('button', { name: /save order/i }));

    expect(await screen.findByText('Dosage is required')).toBeInTheDocument();
    expect(screen.getByText('Route is required')).toBeInTheDocument();
    expect(screen.getByText('Frequency is required')).toBeInTheDocument();
    expect(screen.getByText('Indication is required')).toBeInTheDocument();
    expect(screen.getByText('Quantity to dispense is required')).toBeInTheDocument();
    expect(screen.getByText('Number of refills is required')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  describe('with requireDuration configured', () => {
    beforeEach(() => {
      mockUseRequireOutpatientQuantity.mockReturnValue({
        requireOutpatientQuantity: false,
        error: null,
        isLoading: false,
      });
    });

    afterEach(() => {
      mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(configSchema) as ConfigObject);
      vi.mocked(useLayoutType).mockReturnValue('small-desktop');
    });

    it('does not require duration by default', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      renderDrugOrderForm(
        createNewOrderBasketItem({ ...completeMedicationOrderFields, duration: null, durationUnit: null }),
        onSave,
      );

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    });

    it('requires duration and duration unit when requireDuration is true', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      mockUseConfig.mockReturnValue({
        ...(getDefaultsFromConfigSchema(configSchema) as ConfigObject),
        requireDuration: true,
      });
      renderDrugOrderForm(
        createNewOrderBasketItem({ ...completeMedicationOrderFields, duration: null, durationUnit: null }),
        onSave,
      );

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      expect(await screen.findByText('Duration is required')).toBeInTheDocument();
      expect(screen.getByText('Duration unit is required')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('saves when requireDuration is true and a duration is provided', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      mockUseConfig.mockReturnValue({
        ...(getDefaultsFromConfigSchema(configSchema) as ConfigObject),
        requireDuration: true,
      });
      renderDrugOrderForm(createNewOrderBasketItem(completeMedicationOrderFields), onSave);

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    });

    it('clears the duration error on tablet when the value is fixed with the stepper', async () => {
      const user = userEvent.setup();
      vi.mocked(useLayoutType).mockReturnValue('tablet');
      mockUseConfig.mockReturnValue({
        ...(getDefaultsFromConfigSchema(configSchema) as ConfigObject),
        requireDuration: true,
      });
      renderDrugOrderForm(createNewOrderBasketItem({ ...completeMedicationOrderFields, duration: null }));

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));
      expect(await screen.findByText('Duration is required')).toBeInTheDocument();

      const durationInput = screen.getByRole('textbox', { name: 'Duration' });
      // On tablet, Duration and Prescription refills both use steppers; Duration comes first
      const incrementButtons = screen.getAllByRole('button', { name: 'Increment' });
      expect(incrementButtons).toHaveLength(2);
      await user.click(incrementButtons[0]);

      expect(durationInput).toHaveValue('1');
      await waitFor(() => expect(screen.queryByText('Duration is required')).not.toBeInTheDocument());
    });
  });

  describe('units of a duration and of a quantity to dispense', () => {
    beforeEach(() => {
      mockUseRequireOutpatientQuantity.mockReturnValue({
        requireOutpatientQuantity: false,
        error: null,
        isLoading: false,
      });
    });

    it('does not save a duration that has no duration unit', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      renderDrugOrderForm(createNewOrderBasketItem({ ...completeMedicationOrderFields, durationUnit: null }), onSave);

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      expect(await screen.findByText('Duration unit is required')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('does not save a quantity that has no quantity unit, even while other fields are invalid', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      renderDrugOrderForm(
        createNewOrderBasketItem({ ...completeMedicationOrderFields, quantityUnits: null, frequency: null }),
        onSave,
      );

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      expect(await screen.findByText('Quantity unit is required')).toBeInTheDocument();
      expect(screen.getByText('Frequency is required')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('asks for the duration unit as soon as a duration is entered without one', async () => {
      const user = userEvent.setup();
      renderDrugOrderForm(
        createNewOrderBasketItem({ ...completeMedicationOrderFields, duration: null, durationUnit: null }),
      );
      expect(screen.queryByText('Duration unit is required')).not.toBeInTheDocument();

      await user.type(screen.getByLabelText('Duration'), '5');

      expect(await screen.findByText('Duration unit is required')).toBeInTheDocument();

      await user.clear(screen.getByLabelText('Duration'));

      await waitFor(() => expect(screen.queryByText('Duration unit is required')).not.toBeInTheDocument());
    });

    it('saves a free-text dosage that has neither a duration nor a quantity', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      renderDrugOrderForm(
        createNewOrderBasketItem({
          ...completeMedicationOrderFields,
          duration: null,
          durationUnit: null,
          pillsDispensed: null,
          quantityUnits: null,
          isFreeTextDosage: true,
          freeTextDosage: 'Take one tablet twice daily',
        }),
        onSave,
      );

      fireEvent.submit(screen.getByRole('form', { name: /add drug order/i }));

      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    });
  });
});

describe('DrugOrderForm - patient header', () => {
  beforeEach(() => {
    mockOpenmrsDatePicker.mockImplementation(({ id, labelText }) => (
      <>
        <label htmlFor={id}>{labelText}</label>
        <input id={id} type="text" />
      </>
    ));
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [],
      activeOrders: [],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });
    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: true,
      error: null,
      isLoading: false,
    });
  });

  it.each([
    { label: 'an exact birthdate', birthDate: '1993-10-14', expected: '14 — Oct — 1993' },
    { label: 'an estimated birthdate known to the year', birthDate: '1993', expected: '1993' },
    { label: 'an estimated birthdate known to the month', birthDate: '2024-03', expected: 'Mar — 2024' },
  ])('shows $label at its recorded precision', ({ birthDate, expected }) => {
    renderDrugOrderForm(createNewOrderBasketItem(), vi.fn(), { ...mockPatient, birthDate });

    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  describe('with a birthdate in the current year, month or day', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-02T12:00:00Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      { label: 'an estimated birthdate known to the year', birthDate: '2026', expected: '2026' },
      { label: 'an estimated birthdate known to the month', birthDate: '2026-11', expected: 'Nov — 2026' },
      { label: 'an exact birthdate', birthDate: '2026-11-02', expected: '02 — Nov — 2026' },
    ])('shows $label as a date instead of "Today"', ({ birthDate, expected }) => {
      renderDrugOrderForm(createNewOrderBasketItem(), vi.fn(), { ...mockPatient, birthDate });

      expect(screen.getByText(expected)).toBeInTheDocument();
    });
  });
});
