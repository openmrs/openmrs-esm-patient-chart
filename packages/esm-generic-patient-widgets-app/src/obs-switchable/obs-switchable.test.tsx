import React from 'react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LineChart } from '@carbon/charts-react';
import { getDefaultsFromConfigSchema, useConfig } from '@openmrs/esm-framework';
import ObsSwitchable from './obs-switchable.component';
import { useObs, type ObsResult } from '../resources/useObs';
import { configSchemaSwitchable } from '../config-schema-obs-switchable';

vi.mock('../resources/useObs', () => ({
  useObs: vi.fn(),
}));

const mockLineChart = vi.mocked(LineChart);

const mockUseConfig = vi.mocked(useConfig);

// Make sure this respects the sort order of useObs
const mockObsData = [
  {
    code: { text: 'Height' },
    conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Numeric',
    effectiveDateTime: '2021-02-01T00:00:00Z',
    valueQuantity: { value: 182 },
    encounter: { reference: 'Encounter/234' },
  },
  {
    code: { text: 'Weight' },
    conceptUuid: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Numeric',
    effectiveDateTime: '2021-02-01T00:00:00Z',
    valueQuantity: { value: 72 },
    encounter: { reference: 'Encounter/234' },
  },
  {
    code: { text: 'Height' },
    conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Numeric',
    effectiveDateTime: '2021-01-01T00:00:00Z',
    valueQuantity: { value: 180 },
    encounter: { reference: 'Encounter/123' },
  },
  {
    code: { text: 'Weight' },
    conceptUuid: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Numeric',
    effectiveDateTime: '2021-01-01T00:00:00Z',
    valueQuantity: { value: 70 },
    encounter: { reference: 'Encounter/123' },
  },
  {
    code: { text: 'Chief Complaint' },
    conceptUuid: '164162AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Text',
    effectiveDateTime: '2021-01-01T00:00:00Z',
    valueString: 'Too strong',
    encounter: { reference: 'Encounter/123' },
  },
  {
    code: { text: 'Power Level' },
    conceptUuid: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    dataType: 'Numeric',
    effectiveDateTime: '2021-01-01T00:00:00Z',
    valueQuantity: { value: 9001 },
    encounter: { reference: 'Encounter/123' },
  },
];

const mockConceptData = [
  { uuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Height', dataType: 'Numeric' },
  { uuid: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Weight', dataType: 'Numeric' },
  { uuid: '164162AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Chief Complaint', dataType: 'Text' },
  { uuid: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Power Level', dataType: 'Numeric' },
];

const mockEncounters = [
  { reference: 'Encounter/123', display: 'Outpatient Visit', encounterTypeUuid: 'encounter-type-uuid-1' },
  { reference: 'Encounter/234', display: 'Outpatient Visit', encounterTypeUuid: 'encounter-type-uuid-1' },
];

const mockUseObs = vi.mocked(useObs);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(async () => {
  // Flush any pending setTimeout callbacks from handleSorting
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('ObsSwitchable', () => {
  it('should render all obs in table and numeric obs in graph', async () => {
    mockUseObs.mockReturnValue({
      data: { observations: mockObsData as Array<ObsResult>, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [
        {
          concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          label: 'Tallitude',
        },
        {
          concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        },
        { concept: '164162AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
        { concept: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
      ],
    });

    render(<ObsSwitchable patientUuid="123" />);

    // Check table
    expect(screen.getAllByRole('row')).toHaveLength(3);
    const headerRow = screen.getAllByRole('row')[0];
    expect(headerRow).toHaveTextContent('Tallitude');
    expect(headerRow).toHaveTextContent('Weight');
    expect(headerRow).toHaveTextContent('Chief Complaint');
    expect(headerRow).toHaveTextContent('Power Level');
    const firstRow = screen.getAllByRole('row')[1];
    expect(firstRow).toHaveTextContent('Feb');
    expect(firstRow).toHaveTextContent('182');
    expect(firstRow).toHaveTextContent('72');
    expect(firstRow).toHaveTextContent('--');
    expect(firstRow).toHaveTextContent('--');
    const secondRow = screen.getAllByRole('row')[2];
    expect(secondRow).toHaveTextContent('Jan');
    expect(secondRow).toHaveTextContent('180');
    expect(secondRow).toHaveTextContent('70');
    expect(secondRow).toHaveTextContent('Too strong');
    expect(secondRow).toHaveTextContent('9001');

    const user = userEvent.setup();
    const chartViewButton = screen.getByLabelText('Chart view');
    expect(chartViewButton).toBeInTheDocument();
    await user.click(chartViewButton);

    const tabs = screen.getByLabelText('Obs tabs');
    expect(tabs).toHaveTextContent('Tallitude');
    expect(tabs).toHaveTextContent('Weight');
    expect(tabs).not.toHaveTextContent('Chief Complaint');
    expect(tabs).toHaveTextContent('Power Level');
    expect(tabs).not.toHaveTextContent('Mystery Concept');

    expect(mockLineChart).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: [
          { group: 'Tallitude', key: new Date('2021-02-01T00:00:00.000Z'), value: 182 },
          { group: 'Tallitude', key: new Date('2021-01-01T00:00:00.000Z'), value: 180 },
        ],
        options: expect.any(Object),
      }),
      {},
    );

    expect(mockLineChart).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: [
          { group: 'Weight', key: new Date('2021-02-01T00:00:00.000Z'), value: 72 },
          { group: 'Weight', key: new Date('2021-01-01T00:00:00.000Z'), value: 70 },
        ],
        options: expect.any(Object),
      }),
      {},
    );

    expect(mockLineChart).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ group: 'Chief Complaint' })],
        options: expect.any(Object),
      }),
      {},
    );

    expect(mockLineChart).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        data: [{ group: 'Power Level', key: new Date('2021-01-01T00:00:00.000Z'), value: 9001 }],
        options: expect.any(Object),
      }),
      {},
    );
  });

  it('should sort by date and by obs correctly', async () => {
    mockUseObs.mockReturnValue({
      data: { observations: mockObsData as Array<ObsResult>, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [
        {
          concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          label: 'Tallitude',
        },
        {
          concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        },
        { concept: '164162AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
        { concept: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
      ],
    });

    render(<ObsSwitchable patientUuid="123" />);

    const user = userEvent.setup();

    // Initial state: newest first (Feb before Jan)
    const firstRowInitial = screen.getAllByRole('row')[1];
    expect(firstRowInitial).toHaveTextContent('01 — Feb — 2021');
    const secondRowInitial = screen.getAllByRole('row')[2];
    expect(secondRowInitial).toHaveTextContent('01 — Jan — 2021');

    const dateHeader = screen.getByText('Date and time');

    // First click: toggles to ASC (oldest first: Jan before Feb)
    await user.click(dateHeader);
    await waitFor(() => {
      const firstRow = screen.getAllByRole('row')[1];
      expect(firstRow).toHaveTextContent('01 — Jan — 2021');
    });
    const secondRow = screen.getAllByRole('row')[2];
    expect(secondRow).toHaveTextContent('01 — Feb — 2021');

    // Second click: toggles back to DESC (newest first: Feb before Jan)
    await user.click(dateHeader);
    await waitFor(() => {
      const firstRow2 = screen.getAllByRole('row')[1];
      expect(firstRow2).toHaveTextContent('01 — Feb — 2021');
    });
    const secondRow2 = screen.getAllByRole('row')[2];
    expect(secondRow2).toHaveTextContent('01 — Jan — 2021');
  });

  it('supports table sorting oldest to newest', async () => {
    mockUseObs.mockReturnValue({
      data: { observations: mockObsData as Array<ObsResult>, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });

    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, { concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
      tableSortOldestFirst: true,
    });

    render(<ObsSwitchable patientUuid="123" />);

    // Initial state with tableSortOldestFirst: oldest first (Jan before Feb)
    const firstRowInitial = screen.getAllByRole('row')[1];
    expect(firstRowInitial).toHaveTextContent('01 — Jan — 2021');
    const secondRowInitial = screen.getAllByRole('row')[2];
    expect(secondRowInitial).toHaveTextContent('01 — Feb — 2021');
  });

  it('should support showing graph tab by default', async () => {
    mockUseObs.mockReturnValue({
      data: { observations: mockObsData as Array<ObsResult>, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, { concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
      showGraphByDefault: true,
    });

    render(<ObsSwitchable patientUuid="123" />);

    const tabs = screen.getByLabelText('Obs tabs');
    expect(tabs).toHaveTextContent('Height');
    expect(tabs).toHaveTextContent('Weight');

    expect(mockLineChart).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: [
          { group: 'Height', key: new Date('2021-02-01T00:00:00.000Z'), value: 182 },
          { group: 'Height', key: new Date('2021-01-01T00:00:00.000Z'), value: 180 },
        ],
        options: expect.any(Object),
      }),
      {},
    );
  });

  it('should support grouping into multiline graphs', async () => {
    mockUseObs.mockReturnValue({
      data: { observations: mockObsData as Array<ObsResult>, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      showGraphByDefault: true,
      data: [
        { concept: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', graphGroup: 'Power Level' },
        { concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', graphGroup: 'Biometrics' },
        { concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', graphGroup: 'Biometrics' },
      ],
    });

    render(<ObsSwitchable patientUuid="123" />);

    const tabs = screen.getByLabelText('Obs tabs');
    expect(tabs).toHaveTextContent('Power Level');
    expect(tabs).toHaveTextContent('Biometrics');

    expect(mockLineChart).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: [{ group: 'Power Level', key: new Date('2021-01-01T00:00:00.000Z'), value: 9001 }],
        options: expect.any(Object),
      }),
      {},
    );

    expect(mockLineChart).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: [
          { group: 'Height', key: new Date('2021-02-01T00:00:00.000Z'), value: 182 },
          { group: 'Height', key: new Date('2021-01-01T00:00:00.000Z'), value: 180 },
          { group: 'Weight', key: new Date('2021-02-01T00:00:00.000Z'), value: 72 },
          { group: 'Weight', key: new Date('2021-01-01T00:00:00.000Z'), value: 70 },
        ],
        options: expect.any(Object),
      }),
      {},
    );
  });

  it('should hide the graph tab selection if there is only one graph', async () => {
    mockUseObs.mockReturnValue({
      data: {
        observations: mockObsData.filter(
          (o) => o.conceptUuid === '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        ) as Array<ObsResult>,
        concepts: mockConceptData,
        encounters: mockEncounters,
      },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      showGraphByDefault: true,
      data: [{ concept: '164163AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    expect(screen.queryByLabelText('Obs tabs')).not.toBeInTheDocument();

    expect(mockLineChart).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [{ group: 'Power Level', key: new Date('2021-01-01T00:00:00.000Z'), value: 9001 }],
        options: expect.any(Object),
      }),
      {},
    );
  });

  it('renders obs that have no encounter in their own rows', () => {
    const observations = [
      {
        id: 'obs-a',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-02-01T00:00:00Z',
        valueQuantity: { value: 182 },
        encounter: { reference: 'Encounter/234' },
      },
      {
        id: 'obs-b',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-01-01T00:00:00Z',
        valueQuantity: { value: 180 },
      },
    ] as Array<ObsResult>;
    mockUseObs.mockReturnValue({
      data: { observations, concepts: mockConceptData, encounters: [mockEncounters[1]] },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('182');
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('180');
  });

  it('sorts by encounter type without crashing when an obs has no encounter', async () => {
    const observations = [
      {
        id: 'obs-a',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-02-01T00:00:00Z',
        valueQuantity: { value: 182 },
        encounter: { reference: 'Encounter/234', name: 'Outpatient Visit' },
      },
      {
        id: 'obs-b',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-01-01T00:00:00Z',
        valueQuantity: { value: 180 },
      },
    ] as Array<ObsResult>;
    mockUseObs.mockReturnValue({
      data: { observations, concepts: mockConceptData, encounters: [mockEncounters[1]] },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      showEncounterType: true,
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    const user = userEvent.setup();
    const encounterTypeHeader = screen.getByText('Encounter type');

    // First click: ASC. The row without an encounter comes first, as blank cells do in the other columns.
    await user.click(encounterTypeHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('--');
    });
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('Outpatient Visit');

    // Second click: DESC
    await user.click(encounterTypeHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('Outpatient Visit');
    });
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('--');
  });

  it('honors decimalPlaces: 0 for fractional values', () => {
    const observations = [
      {
        id: 'obs-a',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-02-01T00:00:00Z',
        valueQuantity: { value: 9.4 },
        encounter: { reference: 'Encounter/234' },
      },
    ] as Array<ObsResult>;
    mockUseObs.mockReturnValue({
      data: { observations, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', decimalPlaces: 0 }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    expect(screen.getByText('9')).toBeInTheDocument();
  });

  it('sorts numeric columns by value, not display string', async () => {
    const observations = [
      {
        id: 'obs-a',
        code: { text: 'Weight' },
        conceptUuid: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-02-01T00:00:00Z',
        valueQuantity: { value: 9.5 },
        encounter: { reference: 'Encounter/234' },
      },
      {
        id: 'obs-b',
        code: { text: 'Weight' },
        conceptUuid: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-01-01T00:00:00Z',
        valueQuantity: { value: 12.5 },
        encounter: { reference: 'Encounter/123' },
      },
    ] as Array<ObsResult>;
    mockUseObs.mockReturnValue({
      data: { observations, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      data: [{ concept: '2154AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    const user = userEvent.setup();
    const weightHeader = screen.getByText('Weight');

    // First click: ASC, smallest value first
    await user.click(weightHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('9.50');
    });
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('12.50');

    // Second click: DESC, largest value first
    await user.click(weightHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('12.50');
    });
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('9.50');
  });

  it('sorts the encounter type column from A to Z on the first click, like the other columns', async () => {
    const observations = [
      {
        id: 'obs-a',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-02-01T00:00:00Z',
        valueQuantity: { value: 182 },
        encounter: { reference: 'Encounter/234', name: 'Vitals' },
      },
      {
        id: 'obs-b',
        code: { text: 'Height' },
        conceptUuid: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        dataType: 'Numeric',
        effectiveDateTime: '2021-01-01T00:00:00Z',
        valueQuantity: { value: 180 },
        encounter: { reference: 'Encounter/123', name: 'Adult Visit' },
      },
    ] as Array<ObsResult>;
    mockUseObs.mockReturnValue({
      data: { observations, concepts: mockConceptData, encounters: mockEncounters },
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(configSchemaSwitchable) as object),
      title: 'My Stats',
      showEncounterType: true,
      data: [{ concept: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }],
    });

    render(<ObsSwitchable patientUuid="123" />);

    const user = userEvent.setup();
    const encounterTypeHeader = screen.getByText('Encounter type');

    // First click: ASC, A to Z
    await user.click(encounterTypeHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('Adult Visit');
    });
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('Vitals');

    // Second click: DESC, Z to A
    await user.click(encounterTypeHeader);
    await waitFor(() => {
      expect(screen.getAllByRole('row')[1]).toHaveTextContent('Vitals');
    });
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('Adult Visit');
  });
});
