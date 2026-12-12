import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { getDefaultsFromConfigSchema, useConfig } from '@openmrs/esm-framework';
import {
  type DrugOrderBasketItem,
  looksLikeIdentifier,
  type OmnibarContext,
  type OmnibarReport,
  withProviderBoundary,
} from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore, orderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockDrugSearchResultApiData } from '__mocks__';
import { mockPatient } from 'tools';
import routes from '../routes.json';
import enTranslations from '../../translations/en.json';
import { configSchema, type ConfigObject } from '../config-schema';
import { getTemplateOrderBasketItem, useDrugSearch } from '../add-drug-order/drug-search/drug-search.resource';
import DrugOrderOmnibarProvider, { readDrugTerm } from './drug-order.extension';

const mockUseDrugSearch = vi.mocked(useDrugSearch);
const config = getDefaultsFromConfigSchema(configSchema) as ConfigObject;
vi.mocked(useConfig<ConfigObject>).mockReturnValue(config);

vi.mock('../add-drug-order/drug-search/drug-search.resource', async (importOriginal) => ({
  ...(await importOriginal()),
  useDrugSearch: vi.fn(),
}));

const patientUuid = mockPatient.id;
const chartContext: OmnibarContext = { scope: 'patient', patientUuid, locale: 'en' };
const underOrder: OmnibarContext = { ...chartContext, command: { id: 'order' } };

function reportFor(query: string, context: OmnibarContext = underOrder) {
  const report = vi.fn<(report: OmnibarReport) => void>();
  render(<DrugOrderOmnibarProvider query={query} context={context} report={report} />);
  return report.mock.calls.at(-1)[0];
}

describe('readDrugTerm', () => {
  it.each([
    ['amox', true, 'amox'],
    ['amoxicillin 500', true, 'amoxicillin 500'],
    ['amoxicillin 500mg', true, 'amoxicillin 500mg'],
    ['  amox  ', true, 'amox'],
    ['a', true, null],
    ['', true, null],
    ['order amoxicillin', false, 'amoxicillin'],
    ['Order  aspirin 81mg', false, 'aspirin 81mg'],
    ['Prescribe paracetamol', false, 'paracetamol'],
    ['rx amox', false, 'amox'],
    ['RX ibuprofen', false, 'ibuprofen'],
    ['amoxicillin', false, null],
    ['amox', false, null],
    ['order', false, null],
    ['rx', false, null],
    ['prescribe', false, null],
    ['order a', false, null],
    ['orders today', false, null],
    ['prescribed yesterday', false, null],
  ])('reads %j (under /order: %s) as %s', (query, underOrderCommand, expected) => {
    expect(readDrugTerm(query, underOrderCommand)).toBe(expected);
  });
});

describe('drug order omnibar registration and translations', () => {
  it('registers under /order in patient scope only without skipIdentifierQueries', () => {
    const extension = routes.extensions.find((ext) => ext.name === 'drug-order-omnibar-provider');

    expect(extension).toEqual({
      name: 'drug-order-omnibar-provider',
      slot: 'omnibar-providers-slot',
      component: 'drugOrderOmnibarProvider',
      privileges: ['Add Orders'],
      meta: {
        lane: 'navigate',
        scopes: ['patient'],
        order: 6,
        contract: 1,
        defaultInChart: true,
        command: { id: 'order', aliases: ['order', 'rx', 'prescribe'] },
      },
    });
    expect(extension?.meta).not.toHaveProperty('skipIdentifierQueries');
  });

  it('defines command label, description, aliases, ? example, and row strings in en.json', () => {
    expect(enTranslations.omnibarCommand?.order).toEqual({
      aliases: 'order, rx, prescribe',
      description: 'Order a drug or lab test for this patient',
      examples: 'amox',
      label: 'Order',
    });
    expect(enTranslations.omnibarDrugOrderGroup).toBe('Order a drug');
    expect(enTranslations.omnibarDrugOrderSubtitle).toBe('Open the drug order form');
  });
});

describe('DrugOrderOmnibarProvider', () => {
  beforeEach(() => {
    _resetOrderBasketStore();
    mockUseDrugSearch.mockReturnValue({
      drugs: mockDrugSearchResultApiData,
      isLoading: false,
      error: null,
    } as ReturnType<typeof useDrugSearch>);
  });

  it('opens the drug order form with the drug chosen and dosage form in subtitle, for this patient only', () => {
    const report = reportFor('aspirin');
    const [drug] = mockDrugSearchResultApiData;

    expect(mockUseDrugSearch).toHaveBeenLastCalledWith('aspirin');
    expect(report).toMatchObject({ query: 'aspirin', title: 'Order a drug', status: 'ready' });
    expect(report.results[0]).toEqual({
      id: drug.uuid,
      title: drug.display,
      subtitle: 'Tablet · Open the drug order form',
      target: {
        type: 'workspace',
        workspaceName: 'add-drug-order',
        workspaceProps: { order: getTemplateOrderBasketItem(drug, null, config.daysDurationUnit) },
        requiresOpenGroup: { workspaceName: 'add-drug-order', patientUuid },
      },
    });
    expect(report.results[0].target).not.toHaveProperty('windowProps');
  });

  it('reuses a pending NEW draft already in this patient’s order basket instead of replacing it', () => {
    const [drug] = mockDrugSearchResultApiData;
    const savedDraft = {
      ...getTemplateOrderBasketItem(drug, null, config.daysDurationUnit),
      dosage: 325,
      patientInstructions: 'Take after meals',
      duration: 7,
    };
    orderBasketStore.setState({
      items: {
        [patientUuid]: { medications: [savedDraft] },
        'other-patient': { medications: [{ ...savedDraft, dosage: 999 }] },
      },
    });

    const report = reportFor('aspirin');

    expect(report.results[0].target).toMatchObject({
      type: 'workspace',
      workspaceName: 'add-drug-order',
      workspaceProps: { order: savedDraft },
    });
  });

  it('ignores non-NEW orders in the basket and drafts belonging to other patients', () => {
    const [drug] = mockDrugSearchResultApiData;
    const templateOrder = getTemplateOrderBasketItem(drug, null, config.daysDurationUnit);
    const revisedDraft: DrugOrderBasketItem = { ...templateOrder, action: 'REVISE', dosage: 500 };
    const otherPatientDraft: DrugOrderBasketItem = { ...templateOrder, dosage: 999 };
    orderBasketStore.setState({
      items: {
        [patientUuid]: { medications: [revisedDraft] },
        'other-patient': { medications: [otherPatientDraft] },
      },
    });

    const report = reportFor('aspirin');

    expect(report.results[0].target).toMatchObject({
      workspaceProps: { order: templateOrder },
    });
  });

  it('omits dosage form cleanly from subtitle when a drug has none', () => {
    const drugWithoutDosageForm = { ...mockDrugSearchResultApiData[0], dosageForm: null };
    mockUseDrugSearch.mockReturnValue({
      drugs: [drugWithoutDosageForm],
      isLoading: false,
      error: null,
    } as ReturnType<typeof useDrugSearch>);

    const report = reportFor('aspirin');

    expect(report.results[0].subtitle).toBe('Open the drug order form');
  });

  it('lists at most five drugs', () => {
    mockUseDrugSearch.mockReturnValue({
      drugs: Array.from({ length: 8 }, (_, i) => ({ ...mockDrugSearchResultApiData[0], uuid: `drug-${i}` })),
      isLoading: false,
      error: null,
    } as ReturnType<typeof useDrugSearch>);

    expect(reportFor('aspirin').results).toHaveLength(5);
  });

  it('returns an empty ready list when no drugs match', () => {
    mockUseDrugSearch.mockReturnValue({
      drugs: [],
      isLoading: false,
      error: null,
    } as ReturnType<typeof useDrugSearch>);

    expect(reportFor('unknown')).toEqual({ query: 'unknown', title: 'Order a drug', status: 'ready', results: [] });
  });

  it('stays idle, without searching, for a plain drug name or outside patient chart scope', () => {
    expect(reportFor('aspirin', chartContext)).toEqual({ query: 'aspirin', title: 'Order a drug', status: 'idle' });
    expect(mockUseDrugSearch).toHaveBeenLastCalledWith(null);

    expect(reportFor('order aspirin', { scope: 'global', locale: 'en' })).toEqual({
      query: 'order aspirin',
      title: 'Order a drug',
      status: 'idle',
    });
    expect(mockUseDrugSearch).toHaveBeenLastCalledWith(null);
  });

  it.each([
    ['order aspirin', 'aspirin'],
    ['rx aspirin', 'aspirin'],
    ['prescribe aspirin', 'aspirin'],
  ])('searches for %j as plain text', (query, expectedTerm) => {
    const report = reportFor(query, chartContext);

    expect(mockUseDrugSearch).toHaveBeenLastCalledWith(expectedTerm);
    expect(report.status).toBe('ready');
    expect(report.results.length).toBeGreaterThan(0);
  });

  it('supports strength queries like "amoxicillin 500mg" even when they look identifier-shaped', () => {
    expect(looksLikeIdentifier('amoxicillin 500mg')).toBe(true);

    const report = reportFor('amoxicillin 500mg');
    expect(mockUseDrugSearch).toHaveBeenLastCalledWith('amoxicillin 500mg');
    expect(report.status).toBe('ready');

    reportFor('order amoxicillin 500mg', chartContext);
    expect(mockUseDrugSearch).toHaveBeenLastCalledWith('amoxicillin 500mg');
  });

  it('reports loading while searching', () => {
    mockUseDrugSearch.mockReturnValue({ drugs: undefined, isLoading: true, error: null } as ReturnType<
      typeof useDrugSearch
    >);

    expect(reportFor('aspirin')).toEqual({ query: 'aspirin', title: 'Order a drug', status: 'loading' });
  });

  it('reports a non-network error without unavailable detail or server message', () => {
    mockUseDrugSearch.mockReturnValue({
      drugs: undefined,
      isLoading: false,
      error: Object.assign(new Error('internal error'), { response: { status: 500 } }),
    } as unknown as ReturnType<typeof useDrugSearch>);

    expect(reportFor('aspirin')).toEqual({
      query: 'aspirin',
      title: 'Order a drug',
      status: 'error',
    });
  });

  it('reports an unreachable server as unavailable, never with its message', () => {
    mockUseDrugSearch.mockReturnValue({
      drugs: undefined,
      isLoading: false,
      error: Object.assign(new Error('upstream detail'), { response: { status: 503 } }),
    } as unknown as ReturnType<typeof useDrugSearch>);

    expect(reportFor('aspirin')).toEqual({
      query: 'aspirin',
      title: 'Order a drug',
      status: 'error',
      detail: { state: 'unavailable' },
    });
  });

  it('also marks TypeError fetch failures as unavailable', () => {
    mockUseDrugSearch.mockReturnValue({
      drugs: undefined,
      isLoading: false,
      error: new TypeError('Failed to fetch'),
    } as unknown as ReturnType<typeof useDrugSearch>);

    expect(reportFor('aspirin')).toEqual({
      query: 'aspirin',
      title: 'Order a drug',
      status: 'error',
      detail: { state: 'unavailable' },
    });
  });

  it('reports a generic error safely when wrapped with withProviderBoundary', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const happyDomSettings = (window as unknown as { happyDOM?: { settings?: { disableErrorCapturing: boolean } } })
      .happyDOM?.settings;
    if (happyDomSettings) {
      happyDomSettings.disableErrorCapturing = false;
    }
    const ignore = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener('error', ignore);
    mockUseDrugSearch.mockImplementation(() => {
      throw new Error('sensitive server payload');
    });

    try {
      const Bounded = withProviderBoundary(DrugOrderOmnibarProvider, 'drug-order-omnibar-provider');
      const report = vi.fn<(report: OmnibarReport) => void>();
      render(<Bounded query="aspirin" context={underOrder} report={report} />);

      expect(report).toHaveBeenCalledWith({ query: 'aspirin', status: 'error', title: 'Results' });
    } finally {
      window.removeEventListener('error', ignore);
      if (happyDomSettings) {
        happyDomSettings.disableErrorCapturing = true;
      }
      vi.mocked(console.error).mockRestore();
    }
  });
});
