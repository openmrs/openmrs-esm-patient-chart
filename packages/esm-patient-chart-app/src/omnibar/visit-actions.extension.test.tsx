import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { usePatient, useSession, userHasAccess, useVisit, type Visit } from '@openmrs/esm-framework';
import { mockCurrentVisit } from '__mocks__';
import { mockPatient } from 'tools';
import routes from '../routes.json';
import enTranslations from '../../translations/en.json';
import { type OmnibarContext, type OmnibarReport, withProviderBoundary } from '../omnibar-contract';
import VisitActionsOmnibarProvider, { readVisitIntent } from './visit-actions.extension';

// A real i18next, which HTML-escapes interpolated values by default as the app's does; the shared
// react-i18next mock only substitutes them.
vi.mock('react-i18next', async () => {
  const { default: i18next } = await import('i18next');
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: {} });
  const t = i18n.t.bind(i18n);
  return { useTranslation: () => ({ t, i18n }) };
});

const mockUsePatient = vi.mocked(usePatient);
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockUseVisit = vi.mocked(useVisit);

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
const visitCommandContext: OmnibarContext = { ...chartContext, command: { id: 'visit' } };

function reportFor(query: string, context: OmnibarContext = chartContext) {
  const report = vi.fn<(report: OmnibarReport) => void>();
  render(<VisitActionsOmnibarProvider query={query} context={context} report={report} />);
  return report.mock.calls.at(-1)[0];
}

describe('readVisitIntent', () => {
  it.each([
    ['', true, 'either'],
    ['   ', true, 'either'],
    ['start', true, 'start'],
    ['st', true, 'either'],
    ['new', true, 'start'],
    ['begin', true, 'start'],
    ['add', true, 'start'],
    ['open', true, 'start'],
    ['end', true, 'end'],
    ['stop', true, 'end'],
    ['close', true, 'end'],
    ['finish', true, 'end'],
    ['start end', true, 'either'],
    ['s', true, 'either'],
    ['notes', true, null],
    ['visit', false, 'either'],
    ['Visit', false, 'either'],
    ['vis', false, 'either'],
    ['start visit', false, 'start'],
    ['start a visit', false, 'start'],
    ['visit start', false, 'start'],
    ['new visit', false, 'start'],
    ['start a vis', false, 'start'],
    ['end visit', false, 'end'],
    ['end a visit', false, 'end'],
    ['end an active visit', false, 'end'],
    ['visit end', false, 'end'],
    ['stop visit', false, 'end'],
    ['close the visit', false, 'end'],
    ['the visit', false, 'either'],
    ['a visit', false, 'either'],
    ['start and end visit', false, 'either'],
    ['start a visit', true, 'start'],
    ['end a visit', true, 'end'],
    ['end a', true, 'end'],
    ['a', true, 'either'],
    ['ad', true, 'start'],
    ['start', false, null],
    ['end', false, null],
    ['visit notes', false, null],
    ['the visit notes', false, null],
    ['vi', false, null],
    ['', false, null],
  ])('reads %j (under /visit: %s) as %s', (query, underVisitCommand, expected) => {
    expect(readVisitIntent(query, underVisitCommand)).toBe(expected);
  });
});

describe('visit omnibar registration and translations', () => {
  it('registers the /visit provider only for patient chart scope so it greys out outside a chart', () => {
    const extension = routes.extensions.find((ext) => ext.name === 'visit-actions-omnibar-provider');

    expect(extension).toEqual({
      name: 'visit-actions-omnibar-provider',
      slot: 'omnibar-providers-slot',
      component: 'visitActionsOmnibarProvider',
      meta: {
        lane: 'navigate',
        scopes: ['patient'],
        order: 5,
        contract: 1,
        defaultInChart: true,
        skipIdentifierQueries: true,
        command: { id: 'visit', aliases: ['visit'] },
      },
    });
  });

  it('defines command label, description, aliases, and ? examples in en.json', () => {
    expect(enTranslations.omnibarCommand?.visit).toEqual({
      aliases: 'visit',
      description: 'Start or end a visit for this patient',
      examples: 'start, end',
      label: 'Visit',
    });
    expect(enTranslations.omnibarVisitGroup).toBe('Visit');
    expect(enTranslations.omnibarStartVisitSubtitle).toBe('Open the visit form');
    expect(enTranslations.omnibarActiveVisitSubtitle).toBe('{{visitType}} · started {{startDate}}');
    expect(enTranslations.omnibarNoActiveVisit).toBe('No active visit to end');
    expect(enTranslations.omnibarVisitAlreadyActive).toBe('A visit is already active');
    expect(enTranslations.omnibarOpenVisitsPage).toBe('Open the Visits page');
  });
});

describe('VisitActionsOmnibarProvider', () => {
  beforeEach(() => {
    mockUseSession.mockReturnValue(sessionWith(['Add Visits', 'Edit Visits']));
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
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid,
      isLoading: false,
      error: null,
    } as ReturnType<typeof usePatient>);
    mockUseVisit.mockReturnValue({ activeVisit: null, isLoading: false, error: null } as ReturnType<typeof useVisit>);
  });

  it('offers to start a visit, opening the visit form as the banner does, for this patient only', () => {
    const report = reportFor('start visit');

    expect(report).toMatchObject({ query: 'start visit', title: 'Visit', status: 'ready' });
    expect(report.results).toHaveLength(1);
    expect(report.results[0]).toMatchObject({
      id: 'start-visit',
      title: 'Start visit',
      subtitle: 'Open the visit form',
    });
    expect(report.results[0].target).toEqual({
      type: 'workspace',
      workspaceName: 'start-visit-workspace-form',
      workspaceProps: { openedFrom: 'patient-chart-start-visit' },
      windowProps: { patient: mockPatient, patientUuid, visitContext: null },
      groupProps: { patient: mockPatient, patientUuid, activeVisit: null, showPatientBanner: 'tabletOnly' },
      requiresOpenGroup: { workspaceName: 'start-visit-workspace-form', patientUuid },
    });
  });

  it('offers to start a visit for an empty query under /visit', () => {
    const report = reportFor('', visitCommandContext);

    expect(report.results).toHaveLength(1);
    expect(report.results[0]).toMatchObject({ id: 'start-visit', title: 'Start visit' });
  });

  it('still answers plain-text visit queries when the /visit command is disabled in config', () => {
    expect(reportFor('visit', chartContext).results.map((result) => result.id)).toEqual(['start-visit']);
    expect(reportFor('end visit', chartContext).results.map((result) => result.id)).toEqual(['no-active-visit']);
  });

  it('stays idle for a query that is not about starting or ending a visit', () => {
    expect(reportFor('weight')).toEqual({ query: 'weight', title: 'Visit', status: 'idle' });
  });

  it('stays idle outside a patient chart without falling back to the URL', () => {
    const globalContext: OmnibarContext = { scope: 'global', locale: 'en' };
    expect(reportFor('start visit', globalContext)).toEqual({
      query: 'start visit',
      title: 'Visit',
      status: 'idle',
    });
    expect(reportFor('', { ...globalContext, patientUuid, command: { id: 'visit' } })).toEqual({
      query: '',
      title: 'Visit',
      status: 'idle',
    });
    expect(mockUsePatient).toHaveBeenLastCalledWith('');
    expect(mockUseVisit).toHaveBeenLastCalledWith('');
  });

  it('says a visit is already active, rather than offer a start, opening the Visits page', () => {
    mockUseVisit.mockReturnValue({ activeVisit: mockCurrentVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    const report = reportFor('start visit');

    expect(report.status).toBe('ready');
    expect(report.results).toHaveLength(1);
    expect(report.results[0]).toMatchObject({ id: 'visit-already-active', title: 'A visit is already active' });
    expect(report.results[0].subtitle).toMatch(/^Facility Visit · started /);
    expect(report.results[0].target).toEqual({
      type: 'navigate',
      to: `\${openmrsSpaBase}/patient/${patientUuid}/chart/visits`,
    });
  });

  it('offers to end the active visit under /visit, opening the banner’s dialog for this patient only', () => {
    const activeVisitWithSlash: Visit = {
      ...mockCurrentVisit,
      visitType: { ...mockCurrentVisit.visitType, display: 'OPD / Triage' },
    };
    mockUseVisit.mockReturnValue({ activeVisit: activeVisitWithSlash, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    const report = reportFor('', visitCommandContext);

    expect(report.results).toHaveLength(1);
    expect(report.results[0]).toMatchObject({ id: 'end-visit', title: 'End active visit' });
    expect(report.results[0].subtitle).toMatch(/^OPD \/ Triage · started /);
    expect(report.results[0].target).toEqual({
      type: 'modal',
      modalName: 'end-visit-dialog',
      modalProps: { patientUuid },
    });
  });

  it('handles an active visit with missing visit type or unreadable start date without crashing', () => {
    const undatedVisit = { ...mockCurrentVisit, startDatetime: 'not-a-date' } as unknown as Visit;
    mockUseVisit.mockReturnValue({ activeVisit: undatedVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    expect(reportFor('end visit').results[0]).toMatchObject({
      id: 'end-visit',
      title: 'End active visit',
      subtitle: 'Facility Visit',
    });

    const typelessVisit = { ...mockCurrentVisit, visitType: undefined } as unknown as Visit;
    mockUseVisit.mockReturnValue({ activeVisit: typelessVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);
    expect(reportFor('end visit').results[0].subtitle).toMatch(/^Visit · started /);

    const bareVisit = { uuid: 'bare-visit', startDatetime: undefined, visitType: undefined } as unknown as Visit;
    mockUseVisit.mockReturnValue({ activeVisit: bareVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);
    expect(reportFor('end visit').results[0]).toMatchObject({
      id: 'end-visit',
      title: 'End active visit',
      subtitle: undefined,
    });
  });

  it('says there is no visit to end, opening the Visits page', () => {
    expect(reportFor('end visit')).toEqual({
      query: 'end visit',
      title: 'Visit',
      status: 'ready',
      results: [
        {
          id: 'no-active-visit',
          title: 'No active visit to end',
          subtitle: 'Open the Visits page',
          target: { type: 'navigate', to: `\${openmrsSpaBase}/patient/${patientUuid}/chart/visits` },
        },
      ],
    });
  });

  it('treats "end a visit" without an active visit as an end query rather than offering Start visit', () => {
    expect(reportFor('end a visit').results.map((result) => result.id)).toEqual(['no-active-visit']);
    expect(reportFor('start a visit').results.map((result) => result.id)).toEqual(['start-visit']);
  });

  it('allows users with only Edit Visits to end an active visit without offering Start visit', () => {
    mockUseSession.mockReturnValue(sessionWith(['Edit Visits']));

    expect(reportFor('start visit')).toMatchObject({ status: 'ready', results: [] });
    expect(reportFor('visit')).toMatchObject({ status: 'ready', results: [] });
    expect(reportFor('', visitCommandContext)).toMatchObject({ status: 'ready', results: [] });
    expect(reportFor('end visit').results.map((result) => result.id)).toEqual(['no-active-visit']);

    mockUseVisit.mockReturnValue({ activeVisit: mockCurrentVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    expect(reportFor('visit').results.map((result) => result.id)).toEqual(['end-visit']);
    expect(reportFor('', visitCommandContext).results.map((result) => result.id)).toEqual(['end-visit']);
    expect(reportFor('end visit').results.map((result) => result.id)).toEqual(['end-visit']);
    expect(reportFor('start visit')).toMatchObject({ status: 'ready', results: [] });
  });

  it('allows users with only Add Visits to start a visit without offering End active visit', () => {
    mockUseSession.mockReturnValue(sessionWith(['Add Visits']));

    expect(reportFor('start visit').results.map((result) => result.id)).toEqual(['start-visit']);
    expect(reportFor('visit').results.map((result) => result.id)).toEqual(['start-visit']);
    expect(reportFor('', visitCommandContext).results.map((result) => result.id)).toEqual(['start-visit']);
    expect(reportFor('end visit')).toMatchObject({ status: 'ready', results: [] });

    mockUseVisit.mockReturnValue({ activeVisit: mockCurrentVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    expect(reportFor('start visit').results.map((result) => result.id)).toEqual(['visit-already-active']);
    expect(reportFor('visit')).toMatchObject({ status: 'ready', results: [] });
    expect(reportFor('', visitCommandContext)).toMatchObject({ status: 'ready', results: [] });
    expect(reportFor('end visit')).toMatchObject({ status: 'ready', results: [] });
  });

  it('stays idle without fetching when the user has neither Add Visits nor Edit Visits', () => {
    mockUseSession.mockReturnValue(sessionWith(['Get Visits']));
    expect(reportFor('visit')).toEqual({ query: 'visit', title: 'Visit', status: 'idle' });

    mockUseSession.mockReturnValue({ authenticated: false, sessionId: '' } as ReturnType<typeof useSession>);
    expect(reportFor('', visitCommandContext)).toEqual({ query: '', title: 'Visit', status: 'idle' });
    expect(mockUsePatient).toHaveBeenLastCalledWith('');
    expect(mockUseVisit).toHaveBeenLastCalledWith('');
  });

  it('grants both start and end actions to System Developer superusers', () => {
    mockUseSession.mockReturnValue(sessionWith([], ['System Developer']));

    expect(reportFor('start visit').results.map((result) => result.id)).toEqual(['start-visit']);
    mockUseVisit.mockReturnValue({ activeVisit: mockCurrentVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);
    expect(reportFor('end visit').results.map((result) => result.id)).toEqual(['end-visit']);
  });

  it('offers only the start for "visit" with no active visit', () => {
    expect(reportFor('visit').results.map((result) => result.id)).toEqual(['start-visit']);
  });

  it('offers only the end for "visit" with an active visit', () => {
    mockUseVisit.mockReturnValue({ activeVisit: mockCurrentVisit, isLoading: false, error: null } as ReturnType<
      typeof useVisit
    >);

    expect(reportFor('visit').results.map((result) => result.id)).toEqual(['end-visit']);
  });

  it('offers nothing to start for a deceased patient', () => {
    mockUsePatient.mockReturnValue({
      patient: { ...mockPatient, deceasedDateTime: '2024-01-01T00:00:00Z' },
      patientUuid,
      isLoading: false,
      error: null,
    } as ReturnType<typeof usePatient>);

    expect(reportFor('start visit')).toMatchObject({ status: 'ready', results: [] });
  });

  it('reports loading while the visit or patient is loading', () => {
    mockUseVisit.mockReturnValue({ activeVisit: null, isLoading: true, error: null } as ReturnType<typeof useVisit>);
    expect(reportFor('start visit')).toEqual({ query: 'start visit', title: 'Visit', status: 'loading' });

    mockUseVisit.mockReturnValue({ activeVisit: null, isLoading: false, error: null } as ReturnType<typeof useVisit>);
    mockUsePatient.mockReturnValue({
      patient: undefined,
      patientUuid,
      isLoading: true,
      error: null,
    } as ReturnType<typeof usePatient>);
    expect(reportFor('start visit')).toEqual({ query: 'start visit', title: 'Visit', status: 'loading' });
  });

  it('reports a non-network error without detail or leaked error messages', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: null,
      isLoading: false,
      error: { response: { status: 500 }, message: 'secret patient detail' },
    } as unknown as ReturnType<typeof useVisit>);

    expect(reportFor('start visit')).toEqual({
      query: 'start visit',
      title: 'Visit',
      status: 'error',
    });

    mockUseVisit.mockReturnValue({ activeVisit: null, isLoading: false, error: null } as ReturnType<typeof useVisit>);
    mockUsePatient.mockReturnValue({
      patient: undefined,
      patientUuid,
      isLoading: false,
      error: new Error('secret patient error'),
    } as ReturnType<typeof usePatient>);

    expect(reportFor('start visit')).toEqual({
      query: 'start visit',
      title: 'Visit',
      status: 'error',
    });
  });

  it('reports an unreachable server as unavailable, never with its message', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: null,
      isLoading: false,
      error: { response: { status: 503 }, message: 'upstream detail' },
    } as unknown as ReturnType<typeof useVisit>);

    expect(reportFor('start visit')).toEqual({
      query: 'start visit',
      title: 'Visit',
      status: 'error',
      detail: { state: 'unavailable' },
    });

    mockUseVisit.mockReturnValue({ activeVisit: null, isLoading: false, error: null } as ReturnType<typeof useVisit>);
    mockUsePatient.mockReturnValue({
      patient: undefined,
      patientUuid,
      isLoading: false,
      error: new TypeError('Failed to fetch'),
    } as ReturnType<typeof usePatient>);

    expect(reportFor('start visit')).toEqual({
      query: 'start visit',
      title: 'Visit',
      status: 'error',
      detail: { state: 'unavailable' },
    });
  });

  it('isolates unexpected throws inside withProviderBoundary and ignores non-omnibar mounts', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Bounded = withProviderBoundary(VisitActionsOmnibarProvider, 'visit-actions-omnibar-provider');

    try {
      const { container } = render(<Bounded />);
      expect(container).toBeEmptyDOMElement();

      mockUseVisit.mockImplementation(() => {
        throw new Error('sensitive crash detail');
      });
      const report = vi.fn<(report: OmnibarReport) => void>();
      render(<Bounded query="start visit" context={chartContext} report={report} />);

      expect(report).toHaveBeenCalledWith({
        query: 'start visit',
        status: 'error',
        title: 'Results',
      });
      expect(consoleError).toHaveBeenCalledWith('Omnibar provider visit-actions-omnibar-provider failed with Error');
    } finally {
      mockUseVisit.mockReset();
      consoleError.mockRestore();
    }
  });
});
