import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';
import { formatDate, useSession, userHasAccess } from '@openmrs/esm-framework';
import { type DrugOrderBasketItem, type Order, useOrderBasket } from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockPatientDrugOrdersApiData } from '__mocks__';
import { mockPatient } from 'tools';
import routes from '../routes.json';
import enTranslations from '../../translations/en.json';
import {
  looksLikeIdentifier,
  type OmnibarContext,
  type OmnibarReport,
  withProviderBoundary,
} from '../omnibar-contract';
import { buildMedicationOrder, prepMedicationOrderPostData, useMedicationOrders } from '../api';
import RenewOrderOmnibarProvider, { readRenewTerm } from './renew-order.extension';

const mockUseMedicationOrders = vi.mocked(useMedicationOrders);
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  useMedicationOrders: vi.fn(),
}));

// A real i18next, which HTML-escapes interpolated values by default as the app's does; the shared
// react-i18next mock only substitutes them.
vi.mock('react-i18next', async () => {
  const { default: i18next } = await import('i18next');
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: {} });
  const t = i18n.t.bind(i18n);
  return { useTranslation: () => ({ t, i18n }) };
});

// The real formatDate, unless a test stands in for a locale that writes dates with a "/"
const dates = vi.hoisted(() => ({ writtenAs: null as string | null }));
vi.mock('@openmrs/esm-framework', async (importOriginal) => {
  const framework = await importOriginal<Record<string, unknown> & { formatDate: (date: Date) => string }>();
  return { ...framework, formatDate: (date: Date) => dates.writtenAs ?? framework.formatDate(date) };
});

type SessionUser = NonNullable<ReturnType<typeof useSession>['user']>;

function sessionWith(privileges: Array<string>, roles: Array<string> = []) {
  const user: SessionUser = {
    uuid: 'user-1',
    display: 'Test User',
    username: 'test',
    systemId: 'test',
    userProperties: {},
    person: { uuid: 'person-1', display: 'Test User' },
    privileges: privileges.map((display) => ({ uuid: display, name: display, display })),
    roles: roles.map((display) => ({ uuid: display, name: display, display })),
    retired: false,
    locale: 'en',
    allowedLocales: ['en'],
  };
  return {
    authenticated: true,
    sessionId: 'session-1',
    user,
  } as ReturnType<typeof useSession>;
}

const patientUuid = mockPatient.id;
const chartContext: OmnibarContext = { scope: 'patient', patientUuid, locale: 'en' };
const underRenew: OmnibarContext = { ...chartContext, command: { id: 'renew' } };
const medicationsPage = { type: 'navigate', to: `\${openmrsSpaBase}/patient/${patientUuid}/chart/medications` };

const [firstOrder, sulfacetamide, acetaminophen] = mockPatientDrugOrdersApiData as unknown as Array<Order>;
// Written in an earlier visit, as an order to renew usually was
const aspirin = {
  ...firstOrder,
  encounter: { ...firstOrder.encounter, visit: { uuid: 'earlier-visit-uuid' } },
} as Order;
const started = (order: Order) => formatDate(new Date(order.scheduledDate || order.dateActivated));
const named = (display: string, uuid: string) => ({ ...aspirin, uuid, drug: { ...aspirin.drug, display } }) as Order;

function inBasket(...items: Array<DrugOrderBasketItem>) {
  const { result } = renderHook(() =>
    useOrderBasket<DrugOrderBasketItem>(mockPatient, 'medications', prepMedicationOrderPostData),
  );
  act(() => result.current.setOrders(items));
}

function ordersAre(state: Partial<ReturnType<typeof useMedicationOrders>>) {
  mockUseMedicationOrders.mockReturnValue({
    activeOrders: [],
    pastOrders: [],
    futureOrders: [],
    error: null,
    isLoading: false,
    isValidating: false,
    ...state,
  } as ReturnType<typeof useMedicationOrders>);
}

function reportFor(query: string, context: OmnibarContext = underRenew) {
  const report = vi.fn<(report: OmnibarReport) => void>();
  render(<RenewOrderOmnibarProvider query={query} context={context} report={report} />);
  return report.mock.calls.at(-1)[0];
}

const idsFor = (query: string) => reportFor(query).results.map(({ id }) => id);

describe('readRenewTerm', () => {
  it.each([
    ['', true, ''],
    ['   ', true, ''],
    ['-', true, ''],
    ['renew  - ', false, ''],
    ['Aspirin', true, 'Aspirin'],
    ['  aspirin   162 ', true, 'aspirin 162'],
    ['a', true, 'a'],
    ['the', true, 'the'],
    ['vitamin a', true, 'vitamin a'],
    ['renew', false, ''],
    ['Renew', false, ''],
    ['Renew Aspirin', false, 'Aspirin'],
    ['renew amlodipine', false, 'amlodipine'],
    ['renew a', false, 'a'],
    ['aspirin', false, null],
    ['renewal', false, null],
    ['renewing aspirin', false, null],
    ['re', false, null],
    ['a', false, null],
    ['the', false, null],
    ['', false, null],
  ])('reads %j (under /renew: %s) as %j', (query, underRenewCommand, expected) => {
    expect(readRenewTerm(query, underRenewCommand)).toBe(expected);
  });
});

describe('renew omnibar registration and translations', () => {
  it('registers the /renew provider only for patient chart scope without skipIdentifierQueries or over-restrictive privileges', () => {
    const extension = routes.extensions.find((ext) => ext.name === 'renew-order-omnibar-provider');

    expect(extension).toEqual({
      name: 'renew-order-omnibar-provider',
      slot: 'omnibar-providers-slot',
      component: 'renewOrderOmnibarProvider',
      meta: {
        lane: 'navigate',
        scopes: ['patient'],
        order: 9,
        contract: 1,
        defaultInChart: true,
        command: { id: 'renew', aliases: ['renew'] },
      },
    });
    expect(extension?.meta).not.toHaveProperty('skipIdentifierQueries');
  });

  it('defines command label, description, aliases, ? examples, and all row strings in en.json', () => {
    expect(enTranslations.omnibarCommand?.renew).toEqual({
      aliases: 'renew',
      description: "Renew one of this patient's medications",
      examples: 'metformin',
      label: 'Renew',
    });
    expect(enTranslations.omnibarOpenMedicationsPage).toBe('Open the Medications page');
    expect(enTranslations.omnibarRenewActive).toBe('Active, started {{date}}');
    expect(enTranslations.omnibarRenewActiveUndated).toBe('Active');
    expect(enTranslations.omnibarRenewAllInBasket).toBe('Every medication is already in the order basket');
    expect(enTranslations.omnibarRenewDosing).toBe('{{dose}}, {{frequency}}');
    expect(enTranslations.omnibarRenewGroup).toBe('Renew a medication');
    expect(enTranslations.omnibarRenewMatchesInBasket).toBe(
      'Every match for "{{term}}" is already in the order basket',
    );
    expect(enTranslations.omnibarRenewMore_one).toBe('{{count}} more on the Medications page');
    expect(enTranslations.omnibarRenewMore_other).toBe('{{count}} more on the Medications page');
    expect(enTranslations.omnibarRenewMoreHint).toBe(
      'Type part of a drug name to narrow, or open the Medications page',
    );
    expect(enTranslations.omnibarRenewNoMatch).toBe('No medication to renew matches "{{term}}"');
    expect(enTranslations.omnibarRenewNone).toBe('No medications to renew');
    expect(enTranslations.omnibarRenewPast).toBe('Past, started {{date}}');
    expect(enTranslations.omnibarRenewPastUndated).toBe('Past');
    expect(enTranslations.omnibarRenewSubtitle).toBe('Open the drug order form to renew');
  });
});

describe('RenewOrderOmnibarProvider', () => {
  beforeEach(() => {
    dates.writtenAs = null;
    _resetOrderBasketStore();
    mockUseSession.mockReturnValue(sessionWith(['Add Orders']));
    mockUserHasAccess.mockImplementation((required, user) => {
      if (!user) {
        return !required;
      }
      if (user.roles?.some((role) => role.display === 'System Developer')) {
        return true;
      }
      const requiredList = Array.isArray(required) ? required : [required];
      return requiredList.every((priv) => user.privileges?.some((p) => p.display === priv));
    });
    ordersAre({ activeOrders: [aspirin], pastOrders: [sulfacetamide, acetaminophen] });
  });

  it('lists active medications first, then past ones, each most recent first', () => {
    const report = reportFor('');

    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(patientUuid);
    expect(report).toMatchObject({ query: '', title: 'Renew a medication', status: 'ready' });
    // acetaminophen (18:23:06) is newer than sulfacetamide (18:23:05)
    expect(report.results.map(({ id, title, subtitle }) => ({ id, title, subtitle }))).toEqual([
      {
        id: aspirin.uuid,
        title: 'Aspirin 162.5mg',
        subtitle: `Active, started ${started(aspirin)} · 1 tablet, Once daily · Open the drug order form to renew`,
      },
      {
        id: acetaminophen.uuid,
        title: 'Acetaminophen 325 mg',
        subtitle: expect.stringMatching(new RegExp(`^Past, started ${started(acetaminophen)} · .+ · Open the drug`)),
      },
      {
        id: sulfacetamide.uuid,
        title: 'Sulfacetamide 0.1',
        subtitle: expect.stringMatching(new RegExp(`^Past, started ${started(sulfacetamide)} · .+ · Open the drug`)),
      },
    ]);
  });

  it('sorts active before past and most recent first even when orders arrive unsorted', () => {
    const olderActive = {
      ...aspirin,
      uuid: 'older-active',
      dateActivated: '2023-01-10T08:00:00.000+0000',
    } as Order;
    const newerActive = {
      ...aspirin,
      uuid: 'newer-active',
      dateActivated: '2024-05-10T08:00:00.000+0000',
    } as Order;
    const olderPast = {
      ...acetaminophen,
      uuid: 'older-past',
      dateActivated: '2023-02-10T08:00:00.000+0000',
    } as Order;
    const newerPast = {
      ...sulfacetamide,
      uuid: 'newer-past',
      dateActivated: '2025-01-10T08:00:00.000+0000',
    } as Order;
    ordersAre({ activeOrders: [olderActive, newerActive], pastOrders: [olderPast, newerPast] });

    expect(idsFor('')).toEqual(['newer-active', 'older-active', 'newer-past', 'older-past']);
  });

  it('opens the drug order form filled from the order as a renewal, with no visit and no start yet', () => {
    const { target } = reportFor('aspirin').results[0];

    expect(target).toEqual({
      type: 'workspace',
      workspaceName: 'add-drug-order',
      workspaceProps: { order: { ...buildMedicationOrder(aspirin, 'RENEW'), scheduledDate: undefined, visit: null } },
      requiresOpenGroup: { workspaceName: 'add-drug-order', patientUuid },
    });
    expect(target).toMatchObject({ workspaceProps: { order: { action: 'RENEW', previousOrder: aspirin.uuid } } });
    // The Renew button's item keeps the earlier visit; here the form takes the chart's current one
    expect(buildMedicationOrder(aspirin, 'RENEW').visit).toEqual({ uuid: 'earlier-visit-uuid' });
    expect(target).not.toHaveProperty('windowProps');
  });

  it('keeps the start of an order that starts in the future', () => {
    // An order scheduled for next week and stopped before it started is the past order that does
    const later = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    ordersAre({
      pastOrders: [
        {
          ...aspirin,
          urgency: 'ON_SCHEDULED_DATE',
          scheduledDate: later.toISOString(),
          dateStopped: new Date(Date.now() - 60 * 1000).toISOString(),
        } as Order,
      ],
    });

    const { target } = reportFor('aspirin').results[0];

    expect(target).toMatchObject({ workspaceProps: { order: { scheduledDate: later } } });
  });

  it("shows a scheduled order's start as its scheduled date, as the medication lists do", () => {
    ordersAre({
      pastOrders: [
        {
          ...aspirin,
          scheduledDate: '2023-09-01T08:00:00.000+0000',
          dateStopped: '2023-09-30T08:00:00.000+0000',
        } as Order,
      ],
    });

    expect(reportFor('').results[0].subtitle).toMatch(
      new RegExp(`^Past, started ${formatDate(new Date('2023-09-01T08:00:00.000+0000'))} · `),
    );
  });

  it('shows an order without a readable start as active or past, not a broken date, and still lists the rest', () => {
    ordersAre({
      activeOrders: [{ ...aspirin, dateActivated: undefined, scheduledDate: undefined } as Order],
      pastOrders: [{ ...sulfacetamide, dateActivated: 'not a date' } as Order, acetaminophen],
    });

    const subtitles = reportFor('').results.map(({ subtitle }) => subtitle);

    expect(subtitles).toEqual([
      'Active · 1 tablet, Once daily · Open the drug order form to renew',
      expect.stringMatching(new RegExp(`^Past, started ${started(acetaminophen)} · `)),
      expect.stringMatching(/^Past · .+ · Open the drug/),
    ]);
  });

  it('shows dates and what was typed as written, without HTML-escaping them', () => {
    dates.writtenAs = '09/11/2026';

    expect(reportFor('').results[0].subtitle).toMatch(/^Active, started 09\/11\/2026 · /);
    expect(reportFor('PEP/PrEP').results[0].title).toBe('No medication to renew matches "PEP/PrEP"');
  });

  it('matches each word typed against the start of a word of the drug, in any case', () => {
    expect(idsFor('ACETA')).toEqual([acetaminophen.uuid]);
    expect(idsFor('aspirin 162')).toEqual([aspirin.uuid]);
    expect(idsFor('aspirin 325')).toEqual(['no-medications-to-renew']);
  });

  it('matches drug strength queries like "metformin 500mg" even though 500mg looks identifier-shaped', () => {
    ordersAre({
      activeOrders: [named('Metformin 500mg', 'met-500'), named('Metformin 850mg', 'met-850')],
    });

    expect(looksLikeIdentifier('metformin 500mg')).toBe(true);
    expect(idsFor('metformin 500mg')).toEqual(['met-500']);
    expect(reportFor('renew metformin 500mg', chartContext).results.map(({ id }) => id)).toEqual(['met-500']);
  });

  it('matches words inside punctuation and without accents/diacritics', () => {
    ordersAre({
      pastOrders: [named('Amoxicillin/Clavulanate (625mg)', 'combined'), named('Éthambutol 400mg', 'accented')],
    });

    expect(idsFor('clav 625')).toEqual(['combined']);
    expect(idsFor('ethambutol')).toEqual(['accented']);
    expect(idsFor('ÉTHAM')).toEqual(['accented']);
  });

  it('does not strip single-letter drug prefixes like "a" as filler words', () => {
    ordersAre({
      activeOrders: [named('Amlodipine 5mg', 'amlo'), named('Metformin 500mg', 'met')],
    });

    expect(idsFor('a')).toEqual(['amlo']);
    expect(reportFor('renew a', chartContext).results.map(({ id }) => id)).toEqual(['amlo']);
  });

  it('matches anywhere in a name written without spaces, as in Chinese, but only at word starts otherwise', () => {
    ordersAre({ pastOrders: [named('阿莫西林胶囊 500mg', 'chinese'), named('Sulfacetamide 0.1', 'latin')] });

    expect(idsFor('西林')).toEqual(['chinese']);
    expect(idsFor('阿莫')).toEqual(['chinese']);
    expect(idsFor('cetamide')).toEqual(['no-medications-to-renew']);
  });

  it('leaves out an order without a coded drug, which Renew can’t renew, and still lists the rest', () => {
    ordersAre({ activeOrders: [{ ...aspirin, uuid: 'non-coded', drug: null } as unknown as Order, acetaminophen] });

    expect(idsFor('')).toEqual([acetaminophen.uuid]);
  });

  it.each([
    ['a dose and how often, as the medication lists write them', {}, '1 tablet, Once daily'],
    ['how often, with no dose', { dose: null }, 'Once daily'],
    ['a dose, with no frequency', { frequency: null }, '1 tablet'],
    ['a dose with no unit', { doseUnits: null }, '1, Once daily'],
    ['a dose of zero', { dose: 0 }, '0 tablet, Once daily'],
    ['a unit written with a "/", as written', { doseUnits: { display: 'mg/kg' } }, '1 mg/kg, Once daily'],
    [
      'free-text instructions',
      {
        dosingType: 'org.openmrs.FreeTextDosingInstructions',
        dose: null,
        frequency: null,
        dosingInstructions: '  Two puffs  ',
      },
      'Two puffs',
    ],
    [
      'free-text instructions of exactly 60 characters, uncut',
      {
        dosingType: 'org.openmrs.FreeTextDosingInstructions',
        dose: null,
        frequency: null,
        dosingInstructions: 'x'.repeat(60),
      },
      'x'.repeat(60),
    ],
    [
      'free-text instructions, cut to 60 characters',
      {
        dosingType: 'org.openmrs.FreeTextDosingInstructions',
        dose: null,
        frequency: null,
        dosingInstructions: 'x'.repeat(70),
      },
      `${'x'.repeat(59)}…`,
    ],
    [
      'free-text instructions, cut between characters as drawn',
      {
        dosingType: 'org.openmrs.FreeTextDosingInstructions',
        dose: null,
        frequency: null,
        dosingInstructions: '👨‍👩‍👧'.repeat(61),
      },
      `${'👨‍👩‍👧'.repeat(59)}…`,
    ],
    [
      'instructions fallback when dose and frequency are absent, cut to 60 characters',
      {
        dosingType: 'org.openmrs.SimpleDosingInstructions',
        dose: null,
        frequency: null,
        dosingInstructions: 'Take one tablet every morning after breakfast with plenty of water',
      },
      'Take one tablet every morning after breakfast with plenty o…',
    ],
  ])('tells orders apart by %s', (_, change, dosing) => {
    ordersAre({ activeOrders: [{ ...aspirin, ...change } as Order] });

    expect(reportFor('').results[0].subtitle).toBe(
      `Active, started ${started(aspirin)} · ${dosing} · Open the drug order form to renew`,
    );
  });

  it('leaves out an order already in the basket, as the medication lists grey its Renew out', () => {
    inBasket(buildMedicationOrder(aspirin, 'DISCONTINUE'));

    expect(idsFor('')).toEqual([acetaminophen.uuid, sulfacetamide.uuid]);
  });

  it('leaves out another order of a drug whose renewal is in the basket, which the form would save over', () => {
    const earlierAspirin = { ...aspirin, uuid: 'earlier-aspirin' } as Order;
    ordersAre({ activeOrders: [aspirin], pastOrders: [earlierAspirin, acetaminophen] });
    inBasket(buildMedicationOrder(aspirin, 'RENEW'));

    expect(idsFor('')).toEqual([acetaminophen.uuid]);
  });

  it('still lists another order of a drug the basket holds for some other action', () => {
    const earlierAspirin = { ...aspirin, uuid: 'earlier-aspirin' } as Order;
    ordersAre({ activeOrders: [aspirin], pastOrders: [earlierAspirin] });
    inBasket(buildMedicationOrder(aspirin, 'DISCONTINUE'));

    expect(idsFor('')).toEqual(['earlier-aspirin']);
  });

  it('doesn’t list upcoming medications, which the medication lists don’t offer Renew on', () => {
    ordersAre({ futureOrders: [aspirin] });

    expect(idsFor('')).toEqual(['no-medications-to-renew']);
  });

  it.each([
    ['the patient has no medications', () => ordersAre({}), '', 'No medications to renew'],
    [
      'every medication is in the basket',
      () => inBasket(...[aspirin, sulfacetamide, acetaminophen].map((order) => buildMedicationOrder(order, 'RENEW'))),
      '',
      'Every medication is already in the order basket',
    ],
    [
      'every match for what was typed is in the basket, as typed',
      () => inBasket(buildMedicationOrder(aspirin, 'RENEW')),
      'aspirin 162/5',
      'Every match for "aspirin 162/5" is already in the order basket',
    ],
    ['nothing matches what was typed', () => undefined, 'ibuprofen', 'No medication to renew matches "ibuprofen"'],
    [
      'the only medications have no coded drug, which Renew can’t renew',
      () => ordersAre({ activeOrders: [{ ...aspirin, drug: null, drugNonCoded: 'Herbal tea' } as unknown as Order] }),
      '',
      'No medications to renew',
    ],
  ])('says so, opening the Medications page, when %s', (_, arrange, query, title) => {
    arrange();

    expect(reportFor(query).results).toEqual([
      {
        id: 'no-medications-to-renew',
        title,
        subtitle: 'Open the Medications page',
        target: medicationsPage,
      },
    ]);
  });

  it('lists five medications and says how many more there are, opening the Medications page', () => {
    ordersAre({ pastOrders: Array.from({ length: 8 }, (_, i) => ({ ...aspirin, uuid: `order-${i}` })) });

    const { results } = reportFor('');

    expect(results.map(({ id }) => id)).toEqual([
      'order-0',
      'order-1',
      'order-2',
      'order-3',
      'order-4',
      'more-medications-to-renew',
    ]);
    expect(results[5]).toEqual({
      id: 'more-medications-to-renew',
      title: '3 more on the Medications page',
      subtitle: 'Type part of a drug name to narrow, or open the Medications page',
      target: medicationsPage,
    });
  });

  it('doesn’t ask to type a name to narrow once one is typed, and counts one more as one', () => {
    ordersAre({ pastOrders: Array.from({ length: 6 }, (_, i) => ({ ...aspirin, uuid: `order-${i}` })) });

    expect(reportFor('aspirin').results[5]).toMatchObject({
      title: '1 more on the Medications page',
      subtitle: 'Open the Medications page',
    });
  });

  it('counts only the matches not in the basket among the ones left out', () => {
    const orders = Array.from({ length: 7 }, (_, i) => ({ ...aspirin, uuid: `order-${i}` }));
    ordersAre({ pastOrders: orders });
    inBasket(buildMedicationOrder(orders[6], 'DISCONTINUE'));

    expect(reportFor('aspirin').results[5].title).toBe('1 more on the Medications page');
  });

  it('says nothing more when exactly five medications are listed', () => {
    ordersAre({ pastOrders: Array.from({ length: 5 }, (_, i) => ({ ...aspirin, uuid: `order-${i}` })) });

    expect(idsFor('')).toHaveLength(5);
  });

  it('stays idle, without fetching orders, for a plain drug name or non-renew prefix', () => {
    expect(reportFor('aspirin', chartContext)).toEqual({
      query: 'aspirin',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(reportFor('renewal', chartContext)).toEqual({
      query: 'renewal',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(null);
  });

  it('answers "renew" and "renew …" as plain text even when the /renew command is disabled in config', () => {
    expect(reportFor('renew', chartContext).results.map(({ id }) => id)).toEqual([
      aspirin.uuid,
      acetaminophen.uuid,
      sulfacetamide.uuid,
    ]);

    const report = reportFor('renew aspirin', chartContext);
    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(patientUuid);
    expect(report.results.map(({ id }) => id)).toEqual([aspirin.uuid]);
  });

  it('stays idle outside a chart without falling back to the URL', () => {
    const globalContext: OmnibarContext = { scope: 'global', locale: 'en' };
    expect(reportFor('renew aspirin', globalContext)).toEqual({
      query: 'renew aspirin',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(reportFor('', { ...globalContext, patientUuid, command: { id: 'renew' } })).toEqual({
      query: '',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(null);
  });

  it('allows users with Add Orders, Edit Orders, or System Developer role to renew medications', () => {
    mockUseSession.mockReturnValue(sessionWith(['Add Orders']));
    expect(reportFor('aspirin').results.map(({ id }) => id)).toEqual([aspirin.uuid]);

    mockUseSession.mockReturnValue(sessionWith(['Edit Orders']));
    expect(reportFor('aspirin').results.map(({ id }) => id)).toEqual([aspirin.uuid]);

    mockUseSession.mockReturnValue(sessionWith([], ['System Developer']));
    expect(reportFor('aspirin').results.map(({ id }) => id)).toEqual([aspirin.uuid]);
  });

  it('stays idle without fetching orders when the user lacks Add Orders and Edit Orders', () => {
    mockUseSession.mockReturnValue(sessionWith(['Get Orders']));
    expect(reportFor('renew aspirin', chartContext)).toEqual({
      query: 'renew aspirin',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(null);

    mockUseSession.mockReturnValue({ authenticated: false, sessionId: '' } as ReturnType<typeof useSession>);
    expect(reportFor('', underRenew)).toEqual({
      query: '',
      title: 'Renew a medication',
      status: 'idle',
    });
    expect(mockUseMedicationOrders).toHaveBeenLastCalledWith(null);
  });

  it('reports loading while the orders load', () => {
    ordersAre({ isLoading: true, isValidating: true });

    expect(reportFor('')).toEqual({ query: '', title: 'Renew a medication', status: 'loading' });
  });

  it('reports an error even while the orders are still loading, without leaking error messages', () => {
    ordersAre({
      isLoading: true,
      error: Object.assign(new Error('sensitive order detail'), { response: { status: 500 } }),
    });

    expect(reportFor('')).toEqual({ query: '', title: 'Renew a medication', status: 'error' });
  });

  it('reports an unreachable server as unavailable, never with its message', () => {
    ordersAre({ error: Object.assign(new Error('upstream detail'), { response: { status: 503 } }) });

    expect(reportFor('')).toEqual({
      query: '',
      title: 'Renew a medication',
      status: 'error',
      detail: { state: 'unavailable' },
    });

    ordersAre({ error: new TypeError('Failed to fetch') });

    expect(reportFor('')).toEqual({
      query: '',
      title: 'Renew a medication',
      status: 'error',
      detail: { state: 'unavailable' },
    });
  });

  it('isolates unexpected throws inside withProviderBoundary and ignores non-omnibar mounts', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Bounded = withProviderBoundary(RenewOrderOmnibarProvider, 'renew-order-omnibar-provider');

    try {
      const { container } = render(<Bounded />);
      expect(container).toBeEmptyDOMElement();

      mockUseMedicationOrders.mockImplementation(() => {
        throw new Error('sensitive crash detail');
      });
      const report = vi.fn<(report: OmnibarReport) => void>();
      render(<Bounded query="aspirin" context={underRenew} report={report} />);

      expect(report).toHaveBeenCalledWith({
        query: 'aspirin',
        status: 'error',
        title: 'Results',
      });
      expect(consoleError).toHaveBeenCalledWith('Omnibar provider renew-order-omnibar-provider failed with Error');
    } finally {
      mockUseMedicationOrders.mockReset();
      consoleError.mockRestore();
    }
  });
});
