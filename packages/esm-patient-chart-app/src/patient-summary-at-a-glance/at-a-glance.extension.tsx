import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { SkeletonText, Tag } from '@carbon/react';
import { formatDate, parseDate, useConfig } from '@openmrs/esm-framework';
import { CardHeader } from '@openmrs/esm-patient-common-lib';
import { type ChartConfig } from '../config-schema';
import {
  type SummaryItem,
  useActiveConditions,
  useAllergyList,
  useLastVisit,
  useNextAppointment,
  useOutstandingLabOrders,
  useRecentAdmissions,
} from './at-a-glance.resource';
import styles from './at-a-glance.scss';

/** How many names a list shows before "+N more". */
const MAX_LISTED = 3;

interface AtAGlanceProps {
  patientUuid: string;
}

/**
 * Appointments come as epoch milliseconds, everything else as OpenMRS timestamps such as
 * "2026-12-21T10:00:00.000+0000". Some browsers (Safari) can't read the offset without its colon,
 * so it is added before parsing. A missing or unreadable date gives null, so one bad record
 * shows as an unknown date in its own row instead of breaking the whole card.
 */
function formatDay(date: string | number | null | undefined): string | null {
  if (date === null || date === undefined || date === '') {
    return null;
  }
  const parsed = typeof date === 'number' ? new Date(date) : parseDate(date.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  if (!parsed || isNaN(parsed.getTime())) {
    return null;
  }
  return formatDate(parsed, { mode: 'standard', time: false, noToday: true });
}

/** A date that never breaks across lines at its hyphens. */
function Day({ date }: { date: string | number | null | undefined }) {
  const { t } = useTranslation();
  return <span className={styles.date}>{formatDay(date) ?? t('unknownDate', 'Unknown date')}</span>;
}

interface SummaryRowProps {
  label: string;
  isLoading: boolean;
  error?: Error;
  children: React.ReactNode;
}

function SummaryRow({ label, isLoading, error, children }: SummaryRowProps) {
  const { t } = useTranslation();
  const labelId = useId();

  let value: React.ReactNode = children;
  if (isLoading) {
    value = <SkeletonText className={styles.skeleton} />;
  } else if (error) {
    value = <span className={styles.muted}>{t('notAvailable', 'Not available')}</span>;
  }

  return (
    <div className={styles.row}>
      <dt id={labelId} className={styles.label}>
        {label}
      </dt>
      <dd aria-labelledby={labelId} aria-busy={isLoading} className={styles.value}>
        {value}
      </dd>
    </div>
  );
}

interface NameListProps<T extends SummaryItem> {
  items: Array<T> | null;
  emptyText: string;
  /** Items that are always named, however many there are; the limit applies to the rest. */
  alwaysShow?: (item: T) => boolean;
}

function NameList<T extends SummaryItem>({ items, emptyText, alwaysShow = () => false }: NameListProps<T>) {
  const { t } = useTranslation();
  if (!items?.length) {
    return <span className={styles.muted}>{emptyText}</span>;
  }
  const pinned = items.filter(alwaysShow);
  const others = items.filter((item) => !alwaysShow(item));
  const shown = [...pinned, ...others.slice(0, Math.max(0, MAX_LISTED - pinned.length))].map((item) => item.display);
  const hidden = items.length - shown.length;
  return (
    <>
      {shown.join(', ')}
      {hidden > 0 && <span className={styles.muted}> {t('plusMore', '+{{count}} more', { count: hidden })}</span>}
    </>
  );
}

/**
 * A short summary at the top of the patient summary, so a clinician can see
 * the patient's current state without opening each section of the chart.
 */
const AtAGlance: React.FC<AtAGlanceProps> = ({ patientUuid }) => {
  const { t } = useTranslation();
  const { patientSummaryAtAGlance } = useConfig<ChartConfig>();

  const lastVisit = useLastVisit(patientUuid);
  const appointment = useNextAppointment(patientUuid);
  const conditions = useActiveConditions(patientUuid);
  const allergies = useAllergyList(patientUuid);
  const labOrders = useOutstandingLabOrders(patientUuid);
  const admissions = useRecentAdmissions(patientUuid);

  const visit = lastVisit.lastVisit;
  const nextAppointment = appointment.nextAppointment;
  const recentPeriod = t('lastMonths', 'the last {{count}} months', {
    count: patientSummaryAtAGlance.recentAdmissionsMonths,
  });
  const severeAllergies = allergies.allergies?.filter((allergy) => allergy.severe) ?? [];

  return (
    <div className={styles.card}>
      <CardHeader title={t('atAGlance', 'At a glance')}>{null}</CardHeader>
      <dl className={styles.grid}>
        <SummaryRow label={t('lastVisit', 'Last visit')} isLoading={lastVisit.isLoading} error={lastVisit.error}>
          {visit ? (
            <>
              <Day date={visit.startDatetime} />
              {visit.visitType?.display && <span className={styles.muted}> · {visit.visitType.display}</span>}
              {!visit.stopDatetime && (
                <Tag type="green" size="sm" className={styles.tag}>
                  {t('ongoing', 'Ongoing')}
                </Tag>
              )}
            </>
          ) : (
            <span className={styles.muted}>{t('noVisitsRecorded', 'No visits recorded')}</span>
          )}
        </SummaryRow>

        <SummaryRow
          label={t('nextAppointment', 'Next appointment')}
          isLoading={appointment.isLoading}
          error={appointment.error}
        >
          {nextAppointment ? (
            <>
              <Day date={nextAppointment.startDateTime} />
              {nextAppointment.service?.name && <span className={styles.muted}> · {nextAppointment.service.name}</span>}
            </>
          ) : (
            <span className={styles.muted}>{t('noneScheduled', 'None scheduled')}</span>
          )}
        </SummaryRow>

        <SummaryRow
          label={t('activeConditions', 'Active conditions')}
          isLoading={conditions.isLoading}
          error={conditions.error}
        >
          <NameList items={conditions.conditions} emptyText={t('noneRecorded', 'None recorded')} />
        </SummaryRow>

        <SummaryRow label={t('allergies', 'Allergies')} isLoading={allergies.isLoading} error={allergies.error}>
          <NameList
            items={allergies.allergies}
            emptyText={t('noneRecorded', 'None recorded')}
            alwaysShow={(allergy) => allergy.severe}
          />
          {severeAllergies.length > 0 && (
            <Tag type="red" size="sm" className={styles.tag}>
              {t('severeAllergyCount', '{{count}} severe', { count: severeAllergies.length })}
            </Tag>
          )}
        </SummaryRow>

        <SummaryRow
          label={t('outstandingLabOrders', 'Outstanding lab orders')}
          isLoading={labOrders.isLoading}
          error={labOrders.error}
        >
          <NameList items={labOrders.labOrders} emptyText={t('none', 'None')} />
        </SummaryRow>

        <SummaryRow
          label={t('recentAdmissions', 'Recent admissions')}
          isLoading={admissions.isLoading}
          error={admissions.error}
        >
          {admissions.admissions?.count ? (
            formatDay(admissions.admissions.latest) ? (
              t('admissionsInPeriod', '{{count}} in {{period}}, most recently {{date}}', {
                count: admissions.admissions.count,
                period: recentPeriod,
                date: formatDay(admissions.admissions.latest),
              })
            ) : (
              t('admissionsInPeriodNoDate', '{{count}} in {{period}}', {
                count: admissions.admissions.count,
                period: recentPeriod,
              })
            )
          ) : (
            <span className={styles.muted}>
              {t('noAdmissionsInPeriod', 'None in {{period}}', { period: recentPeriod })}
            </span>
          )}
        </SummaryRow>
      </dl>
    </div>
  );
};

export default AtAGlance;
