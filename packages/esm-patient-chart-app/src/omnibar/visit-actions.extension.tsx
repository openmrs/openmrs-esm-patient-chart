import { type FC, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatDatetime,
  parseDate,
  usePatient,
  useSession,
  userHasAccess,
  useVisit,
  type Visit,
} from '@openmrs/esm-framework';
import { isServerUnreachable, type OmnibarProviderProps, type OmnibarResult } from '../omnibar-contract';

/* The omnibar reads the /visit command's texts from this module's translations:
 * t('omnibarCommand.visit.label', 'Visit')
 * t('omnibarCommand.visit.description', 'Start or end a visit for this patient')
 * t('omnibarCommand.visit.aliases', 'visit')
 * t('omnibarCommand.visit.examples', 'start, end')
 */

const startWords = ['start', 'new', 'begin', 'add', 'open'];
const endWords = ['end', 'stop', 'close', 'finish'];
const fillerWords = new Set(['a', 'an', 'the', 'for', 'of', 'this', 'that', 'to', 'my', 'and']);

export type VisitIntent = 'start' | 'end' | 'either';

/**
 * What a query asks of the visit. Under `/visit` an empty query asks for either; as plain text the
 * query must name a visit ("visit" alone asks for either), so "start" or "end" alone stays with
 * other providers.
 */
export function readVisitIntent(query: string, underVisitCommand: boolean): VisitIntent | null {
  const rawWords = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!underVisitCommand) {
    const namesVisit = rawWords.some((word) => word.length >= 3 && 'visit'.startsWith(word));
    if (!namesVisit) {
      return null;
    }
  }
  const words = rawWords.filter((word) => !fillerWords.has(word));
  if (underVisitCommand ? words.length === 0 : words.length === 1) {
    return 'either';
  }
  const matches = (list: Array<string>) => words.some((word) => list.some((listWord) => listWord.startsWith(word)));
  const start = matches(startWords);
  const end = matches(endWords);
  return start && end ? 'either' : start ? 'start' : end ? 'end' : null;
}

/** A visit's start date, or null when missing or unreadable so a malformed record never breaks the bar. */
function startOf(visit: Visit): Date | null {
  const start = visit.startDatetime ? parseDate(visit.startDatetime) : null;
  return start && !Number.isNaN(start.getTime()) ? start : null;
}

/**
 * Omnibar provider (see `omnibar-contract`) that offers to start a visit for the chart's patient, or to
 * end the active one. Starting opens the same visit form, with the same props, as the patient banner's
 * "Add visit" (`launchStartVisitWorkspace`); ending opens the banner's own "End active visit" dialog.
 */
const VisitActionsOmnibarProvider: FC<OmnibarProviderProps> = ({ query, context, report }) => {
  const { t } = useTranslation();
  const { user } = useSession();
  // Framework extension `privileges` arrays require ALL listed privileges, so start ("Add Visits")
  // and end ("Edit Visits") privileges are checked here instead of gating out edit-only users.
  const canStartVisit = Boolean(user && userHasAccess('Add Visits', user));
  const canEndVisit = Boolean(user && userHasAccess('Edit Visits', user));
  const { patientUuid } = context;
  const inChart = context.scope === 'patient' && Boolean(patientUuid);
  const canAccess = canStartVisit || canEndVisit;
  const intent = inChart && canAccess ? readVisitIntent(query, context.command?.id === 'visit') : null;
  const {
    patient,
    isLoading: isLoadingPatient,
    error: patientError,
  } = usePatient(inChart && canAccess ? patientUuid : '');
  const {
    activeVisit,
    isLoading: isLoadingVisit,
    error: visitError,
  } = useVisit(inChart && canAccess ? patientUuid : '');
  const title = t('omnibarVisitGroup', 'Visit');

  useEffect(() => {
    if (!intent) {
      report({ query, title, status: 'idle' });
      return;
    }
    const error = patientError ?? visitError;
    if (error) {
      report({
        query,
        title,
        status: 'error',
        ...(isServerUnreachable(error) && { detail: { state: 'unavailable' as const } }),
      });
      return;
    }
    if (isLoadingPatient || isLoadingVisit) {
      report({ query, title, status: 'loading' });
      return;
    }

    const results: Array<OmnibarResult> = [];
    const visitsPage = { type: 'navigate' as const, to: `\${openmrsSpaBase}/patient/${patientUuid}/chart/visits` };
    const activeVisitStart = activeVisit ? startOf(activeVisit) : null;
    const activeVisitType = activeVisit?.visitType?.display?.trim();
    const activeVisitSubtitle = activeVisit
      ? activeVisitStart
        ? t('omnibarActiveVisitSubtitle', '{{visitType}} · started {{startDate}}', {
            visitType: activeVisitType || t('omnibarVisitGroup', 'Visit'),
            startDate: formatDatetime(activeVisitStart),
            // The omnibar draws row text as plain text, so HTML-escaping would show "&#x2F;" for a "/"
            interpolation: { escapeValue: false },
          })
        : activeVisitType || undefined
      : undefined;
    // Same rules as the banner's "Add visit": not for a deceased patient, and the visit form refuses a
    // second active visit anyway.
    if (canStartVisit && intent !== 'end' && !activeVisit && !patient?.deceasedDateTime) {
      const windowProps = { patient, patientUuid, visitContext: null };
      results.push({
        id: 'start-visit',
        title: t('startVisit', 'Start visit'),
        subtitle: t('omnibarStartVisitSubtitle', 'Open the visit form'),
        target: {
          type: 'workspace',
          workspaceName: 'start-visit-workspace-form',
          workspaceProps: { openedFrom: 'patient-chart-start-visit' },
          windowProps,
          // A visit-less group, as launchStartVisitWorkspace launches, so the chart's group relaunches
          groupProps: { patient, patientUuid, activeVisit: null, showPatientBanner: 'tabletOnly' },
          requiresOpenGroup: { workspaceName: 'start-visit-workspace-form', patientUuid },
        },
      });
    }
    if (canEndVisit && intent !== 'start' && activeVisit) {
      results.push({
        id: 'end-visit',
        title: t('endActiveVisit', 'End active visit'),
        subtitle: activeVisitSubtitle,
        // The banner's own "End active visit" confirmation, opened as the banner opens it
        target: { type: 'modal', modalName: 'end-visit-dialog', modalProps: { patientUuid } },
      });
    }
    // Asked for what the visit can't do just now: say so, as /pending does when nothing is pending, rather
    // than leave the bar's "Nothing matches". Starting never offers to end the visit that is in the way.
    if (canEndVisit && intent === 'end' && !activeVisit) {
      results.push({
        id: 'no-active-visit',
        title: t('omnibarNoActiveVisit', 'No active visit to end'),
        subtitle: t('omnibarOpenVisitsPage', 'Open the Visits page'),
        target: visitsPage,
      });
    }
    if (canStartVisit && intent === 'start' && activeVisit) {
      results.push({
        id: 'visit-already-active',
        title: t('omnibarVisitAlreadyActive', 'A visit is already active'),
        subtitle: activeVisitSubtitle,
        target: visitsPage,
      });
    }
    report({ query, title, status: 'ready', results });
  }, [
    canEndVisit,
    canStartVisit,
    intent,
    query,
    title,
    report,
    t,
    patient,
    patientUuid,
    activeVisit,
    isLoadingPatient,
    isLoadingVisit,
    patientError,
    visitError,
  ]);

  return null;
};

export default VisitActionsOmnibarProvider;
