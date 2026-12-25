import React from 'react';
import dayjs from 'dayjs';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Tag } from '@carbon/react';
import { formatDate, useConfig, useVisit } from '@openmrs/esm-framework';
import { type ChartConfig } from '../config-schema';
import styles from './visit-attribute-tags.scss';

interface VisitAttributeTagsProps {
  patientUuid: string;
}

const getAttributeValue = (attributeType, value, t: TFunction) => {
  switch (attributeType?.datatypeClassname) {
    case 'org.openmrs.customdatatype.datatype.ConceptDatatype':
      return value?.display;
    case 'org.openmrs.customdatatype.datatype.FloatDatatype':
    case 'org.openmrs.customdatatype.datatype.FreeTextDatatype':
    case 'org.openmrs.customdatatype.datatype.LongFreeTextDatatype':
      return value;
    case 'org.openmrs.customdatatype.datatype.BooleanDatatype':
      // React renders nothing for a boolean, and "Yes" alone doesn't say what it is about
      return value == null ? value : `${attributeType.name}: ${value ? t('yes', 'Yes') : t('no', 'No')}`;
    case 'org.openmrs.customdatatype.datatype.DateDatatype':
      // The saved value is midnight in the server's offset, so read only the date part
      // as local midnight. Otherwise a browser behind the server shows the previous day.
      return formatDate(dayjs(String(value).split('T')[0]).toDate(), {
        mode: 'wide',
        time: false,
      });
    default:
      return value;
  }
};

/**
 * This extension slots to the patient-banner-tags-slot by default.
 */
const VisitAttributeTags: React.FC<VisitAttributeTagsProps> = ({ patientUuid }) => {
  const { t } = useTranslation();
  const { activeVisit } = useVisit(patientUuid);
  const { visitAttributeTypes } = useConfig<ChartConfig>();

  const displayableAttributes = activeVisit?.attributes
    ?.filter(
      (attribute) =>
        visitAttributeTypes?.find(({ uuid }) => attribute?.attributeType?.uuid === uuid)?.displayInThePatientBanner,
    )
    .map((attribute) => ({
      attribute,
      value: getAttributeValue(attribute?.attributeType, attribute?.value, t),
    }))
    .filter(({ value }) => value != null && value !== '');

  if (!displayableAttributes?.length) {
    return null;
  }

  return (
    <div className={styles.tagsContainer}>
      {displayableAttributes.map(({ attribute, value }) => (
        <Tag key={attribute?.attributeType?.uuid} type="gray">
          {value}
        </Tag>
      ))}
    </div>
  );
};

export default VisitAttributeTags;
