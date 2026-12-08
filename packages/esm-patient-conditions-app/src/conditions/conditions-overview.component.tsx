import React from 'react';
import { useTranslation } from 'react-i18next';
import { useConfig } from '@openmrs/esm-framework';
import { type ConfigObject } from '../config-schema';
import { useConditions } from './conditions.resource';
import ConditionsTable from './conditions-table.component';

interface ConditionsOverviewProps {
  patientUuid: string;
}

const ConditionsOverview: React.FC<ConditionsOverviewProps> = ({ patientUuid }) => {
  const { conditionPageSize } = useConfig<ConfigObject>();
  const { t } = useTranslation();
  const urlLabel = t('seeAll', 'See all');
  const pageUrl = `\${openmrsSpaBase}/patient/${patientUuid}/chart/conditions`;
  const { conditions, error, isLoading, isValidating } = useConditions(patientUuid);

  return (
    <ConditionsTable
      conditions={conditions}
      error={error}
      isLoading={isLoading}
      isValidating={isValidating}
      pageSize={conditionPageSize}
      pageUrl={pageUrl}
      patientUuid={patientUuid}
      tableAriaLabel="conditions overview"
      urlLabel={urlLabel}
    />
  );
};

export default ConditionsOverview;
