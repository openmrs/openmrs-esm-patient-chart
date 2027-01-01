import { restBaseUrl, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { useMemo } from 'react';

export const useAreBackendModuleInstalled = (modules: string | string[]) => {
  const { data, isLoading, error } = useOpenmrsFetchAll<{ uuid: string }>(`${restBaseUrl}/module?v=custom:(uuid)`);

  return useMemo(() => {
    const installedModules = data?.map((module) => module.uuid) ?? [];
    const modulesToCheck = Array.isArray(modules) ? modules : [modules];

    const areModulesInstalled = modulesToCheck.every((module) => installedModules.includes(module));

    return {
      areModulesInstalled,
      isCheckingModules: isLoading,
      moduleCheckError: error,
    };
  }, [data, isLoading, error, modules]);
};
