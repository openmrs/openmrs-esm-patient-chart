import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { getDefaultsFromConfigSchema, openmrsFetch, useConfig, useSession } from '@openmrs/esm-framework';
import { configSchema, type FormEntryConfigSchema } from '../config-schema';
import { useForms } from './use-forms';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseConfig = vi.mocked(useConfig<FormEntryConfigSchema>);
const mockUseSession = vi.mocked(useSession);

const form = (uuid: string, name: string) => ({ uuid, name, display: name, published: true, encounterType: null });

const forms = [form('form-a', 'Admission'), form('form-b', 'Biometrics'), form('form-c', 'Consultation')];

const encounters = [
  { uuid: 'encounter-1', encounterDatetime: '2026-01-30T10:00:00.000Z', form: forms[0] },
  { uuid: 'encounter-2', encounterDatetime: '2026-02-01T10:00:00.000Z', form: forms[2] },
];

const wrapper = ({ children }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>;

describe('useForms', () => {
  it('lists the most recently filled-in forms first, then the forms never filled in', async () => {
    mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(configSchema));
    mockUseSession.mockReturnValue(null);
    mockOpenmrsFetch.mockImplementation((url: string) =>
      Promise.resolve({ data: { results: url.includes('/encounter?') ? encounters : forms } } as any),
    );

    const { result } = renderHook(() => useForms('patient-uuid', undefined, undefined, undefined, 'most-recent'), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current.data?.map((formInfo) => formInfo.form.name)).toEqual([
        'Consultation',
        'Admission',
        'Biometrics',
      ]),
    );
  });
});
