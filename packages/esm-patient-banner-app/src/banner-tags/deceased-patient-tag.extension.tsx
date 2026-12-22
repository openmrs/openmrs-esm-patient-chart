import React from 'react';
import { useTranslation } from 'react-i18next';
import { DefinitionTooltip, Tag } from '@carbon/react';
import { formatDatetime, parseDate } from '@openmrs/esm-framework';
import { useCauseOfDeath } from '../hooks/useCauseOfDeath';
import { isPatientDeceased } from '../utils';
import styles from './deceased-patient-tag.scss';

interface DeceasedPatientBannerTagProps {
  patient: fhir.Patient;
}

const DeceasedPatientBannerTag: React.FC<DeceasedPatientBannerTagProps> = ({ patient }) => {
  const { t } = useTranslation();
  const isDeceased = isPatientDeceased(patient);
  const { causeOfDeath, nonCodedCauseOfDeath } = useCauseOfDeath(patient?.id);

  if (!isDeceased) return null;

  // A patient can be marked deceased without a death date. parseDate(undefined) would give the current time.
  const deathDate = patient?.deceasedDateTime ? formatDatetime(parseDate(patient.deceasedDateTime)) : null;
  const cause = nonCodedCauseOfDeath || causeOfDeath;

  return (
    <DefinitionTooltip
      align="bottom-left"
      definition={
        <div role="tooltip" className={styles.tooltipPadding}>
          <h6 style={{ marginBottom: '0.5rem' }}>{t('deceased', 'Deceased')}</h6>
          <span>
            {deathDate}
            {deathDate && cause ? ` ${t('from_lower', 'from')} ` : null}
            {cause}
          </span>
        </div>
      }
    >
      <Tag className={styles.tagOverride}>{t('deceased', 'Deceased')}</Tag>
    </DefinitionTooltip>
  );
};

export { DeceasedPatientBannerTagProps };
export default DeceasedPatientBannerTag;
