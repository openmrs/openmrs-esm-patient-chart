import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { getDefaultsFromConfigSchema, useConfig } from '@openmrs/esm-framework';
import {
  looksLikeIdentifier,
  type OmnibarContext,
  type OmnibarReport,
  withProviderBoundary,
} from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore, orderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockPatient } from 'tools';
import routes from '../routes.json';
import enTranslations from '../../translations/en.json';
import { configSchema, type ConfigObject } from '../config-schema';
import { createEmptyLabOrder } from '../test-orders/add-test-order/test-order';
import { type TestType, useTestTypes } from '../test-orders/add-test-order/useTestTypes';
import LabOrderOmnibarProvider, { readTestTerm } from './lab-order.extension';

const mockUseTestTypes = vi.mocked(useTestTypes);
const config = getDefaultsFromConfigSchema(configSchema) as ConfigObject;
vi.mocked(useConfig<ConfigObject>).mockReturnValue(config);

vi.mock('../test-orders/add-test-order/useTestTypes', () => ({ useTestTypes: vi.fn() }));

const patientUuid = mockPatient.id;
const chartContext: OmnibarContext = { scope: 'patient', patientUuid, locale: 'en' };
const underOrder: OmnibarContext = { ...chartContext, command: { id: 'order' } };
const cbc: TestType = { label: 'Complete blood count', conceptUuid: 'cbc-concept', synonyms: ['CBC'] };

function reportFor(query: string, context: OmnibarContext = underOrder) {
  const report = vi.fn<(report: OmnibarReport) => void>();
  render(<LabOrderOmnibarProvider query={query} context={context} report={report} />);
  return report.mock.calls.at(-1)[0];
}

describe('readTestTerm', () => {
  it.each([
    ['cbc', true, 'cbc'],
    ['complete blood', true, 'complete blood'],
    ['24h urine', true, '24h urine'],
    ['  cbc  ', true, 'cbc'],
    ['c', true, null],
    ['', true, null],
    ['order cbc', false, 'cbc'],
    ['Order malaria smear', false, 'malaria smear'],
    ['rx cbc', false, 'cbc'],
    ['prescribe hba1c', false, 'hba1c'],
    ['cbc', false, null],
    ['order', false, null],
    ['rx', false, null],
    ['prescribe', false, null],
    ['order c', false, null],
    ['orders today', false, null],
  ])('reads %j (under /order: %s) as %s', (query, underOrderCommand, expected) => {
    expect(readTestTerm(query, underOrderCommand)).toBe(expected);
  });
});

describe('lab order omnibar registration and translations', () => {
  it('registers under /order in patient scope only without skipIdentifierQueries', () => {
    const extension = routes.extensions.find((ext) => ext.name === 'lab-order-omnibar-provider');

    expect(extension).toEqual({
      name: 'lab-order-omnibar-provider',
      slot: 'omnibar-providers-slot',
      component: 'labOrderOmnibarProvider',
      privileges: ['Add Orders'],
      meta: {
        lane: 'navigate',
        scopes: ['patient'],
        order: 8,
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
      examples: 'cbc',
      label: 'Order',
    });
    expect(enTranslations.omnibarLabOrderGroup).toBe('Order a lab test');
    expect(enTranslations.omnibarLabOrderSubtitle).toBe('Lab test · Open the lab order form');
  });
});

describe('LabOrderOmnibarProvider', () => {
  beforeEach(() => {
    _resetOrderBasketStore();
    mockUseTestTypes.mockReturnValue({ testTypes: [cbc], isLoading: false, error: null });
  });

  it('opens the lab order form with the test chosen and no visit, for this patient only', () => {
    const report = reportFor('cbc');

    expect(mockUseTestTypes).toHaveBeenLastCalledWith('cbc', config.orders.labOrderableConcepts);
    expect(report).toMatchObject({ query: 'cbc', title: 'Order a lab test', status: 'ready' });
    expect(report.results).toEqual([
      {
        id: 'cbc-concept',
        title: 'Complete blood count',
        subtitle: 'Lab test · Open the lab order form',
        target: {
          type: 'workspace',
          workspaceName: 'add-lab-order',
          workspaceProps: {
            order: createEmptyLabOrder(cbc, undefined, null),
            orderTypeUuid: config.orders.labOrderTypeUuid,
          },
          requiresOpenGroup: { workspaceName: 'add-lab-order', patientUuid },
        },
      },
    ]);
    expect(report.results[0].target).not.toHaveProperty('windowProps');
  });

  it('reuses a pending NEW lab draft already in this patient’s order basket instead of replacing it', () => {
    const savedDraft = {
      ...createEmptyLabOrder(cbc, undefined, null),
      urgency: 'STAT' as const,
      instructions: 'Collect fasting sample',
      accessionNumber: 'LAB-123',
    };
    orderBasketStore.setState({
      items: {
        [patientUuid]: { [config.orders.labOrderTypeUuid]: [savedDraft] },
        'other-patient': { [config.orders.labOrderTypeUuid]: [{ ...savedDraft, instructions: 'Other patient' }] },
      },
    });

    const report = reportFor('cbc');

    expect(report.results[0].target).toMatchObject({
      type: 'workspace',
      workspaceName: 'add-lab-order',
      workspaceProps: {
        order: savedDraft,
        orderTypeUuid: config.orders.labOrderTypeUuid,
      },
    });
  });

  it('ignores non-NEW lab orders in the basket and drafts belonging to other patients', () => {
    const emptyOrder = createEmptyLabOrder(cbc, undefined, null);
    orderBasketStore.setState({
      items: {
        [patientUuid]: {
          [config.orders.labOrderTypeUuid]: [{ ...emptyOrder, action: 'REVISE', instructions: 'Existing order edit' }],
        },
        'other-patient': {
          [config.orders.labOrderTypeUuid]: [{ ...emptyOrder, instructions: 'Other patient draft' }],
        },
      },
    });

    const report = reportFor('cbc');

    expect(report.results[0].target).toMatchObject({
      workspaceProps: {
        order: emptyOrder,
        orderTypeUuid: config.orders.labOrderTypeUuid,
      },
    });
  });

  it('lists at most five tests', () => {
    mockUseTestTypes.mockReturnValue({
      testTypes: Array.from({ length: 8 }, (_, i) => ({ ...cbc, conceptUuid: `test-${i}` })),
      isLoading: false,
      error: null,
    });

    expect(reportFor('blood').results).toHaveLength(5);
  });

  it('returns an empty ready list when no lab tests match', () => {
    mockUseTestTypes.mockReturnValue({ testTypes: [], isLoading: false, error: null });

    expect(reportFor('unknown')).toEqual({ query: 'unknown', title: 'Order a lab test', status: 'ready', results: [] });
  });

  it('stays idle, without fetching the lab sets, for a plain test name or outside patient chart scope', () => {
    expect(reportFor('cbc', chartContext)).toEqual({ query: 'cbc', title: 'Order a lab test', status: 'idle' });
    expect(mockUseTestTypes).toHaveBeenLastCalledWith('', []);

    expect(reportFor('order cbc', { scope: 'global', locale: 'en' })).toEqual({
      query: 'order cbc',
      title: 'Order a lab test',
      status: 'idle',
    });
    expect(mockUseTestTypes).toHaveBeenLastCalledWith('', []);
  });

  it.each([
    ['order cbc', 'cbc'],
    ['rx cbc', 'cbc'],
    ['prescribe cbc', 'cbc'],
  ])('searches for %j as plain text', (query, expectedTerm) => {
    const report = reportFor(query, chartContext);

    expect(mockUseTestTypes).toHaveBeenLastCalledWith(expectedTerm, config.orders.labOrderableConcepts);
    expect(report.status).toBe('ready');
    expect(report.results).toHaveLength(1);
  });

  it('supports test queries containing numbers like "24h urine"', () => {
    expect(looksLikeIdentifier('24h urine')).toBe(true);

    reportFor('24h urine');
    expect(mockUseTestTypes).toHaveBeenLastCalledWith('24h urine', config.orders.labOrderableConcepts);
  });

  it('reports loading while searching', () => {
    mockUseTestTypes.mockReturnValue({ testTypes: [], isLoading: true, error: null });

    expect(reportFor('cbc')).toEqual({ query: 'cbc', title: 'Order a lab test', status: 'loading' });
  });

  it('reports a non-network error without unavailable detail or server message', () => {
    mockUseTestTypes.mockReturnValue({
      testTypes: [],
      isLoading: false,
      error: Object.assign(new Error('internal error'), { response: { status: 500 } }),
    } as unknown as ReturnType<typeof useTestTypes>);

    expect(reportFor('cbc')).toEqual({
      query: 'cbc',
      title: 'Order a lab test',
      status: 'error',
    });
  });

  it('reports an unreachable server as unavailable, never with its message', () => {
    mockUseTestTypes.mockReturnValue({
      testTypes: [],
      isLoading: false,
      error: Object.assign(new Error('upstream detail'), { response: { status: 503 } }),
    } as unknown as ReturnType<typeof useTestTypes>);

    expect(reportFor('cbc')).toEqual({
      query: 'cbc',
      title: 'Order a lab test',
      status: 'error',
      detail: { state: 'unavailable' },
    });
  });

  it('also marks TypeError fetch failures as unavailable', () => {
    mockUseTestTypes.mockReturnValue({
      testTypes: [],
      isLoading: false,
      error: new TypeError('Failed to fetch'),
    } as unknown as ReturnType<typeof useTestTypes>);

    expect(reportFor('cbc')).toEqual({
      query: 'cbc',
      title: 'Order a lab test',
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
    mockUseTestTypes.mockImplementation(() => {
      throw new Error('sensitive server payload');
    });

    try {
      const Bounded = withProviderBoundary(LabOrderOmnibarProvider, 'lab-order-omnibar-provider');
      const report = vi.fn<(report: OmnibarReport) => void>();
      render(<Bounded query="cbc" context={underOrder} report={report} />);

      expect(report).toHaveBeenCalledWith({ query: 'cbc', status: 'error', title: 'Results' });
    } finally {
      window.removeEventListener('error', ignore);
      if (happyDomSettings) {
        happyDomSettings.disableErrorCapturing = true;
      }
      vi.mocked(console.error).mockRestore();
    }
  });
});
