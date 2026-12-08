import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { fhirBaseUrl, openmrsFetch, type FetchResponse } from '@openmrs/esm-framework';
import { mockFhirConditionsResponse } from '__mocks__';
import { mockPatient, renderWithSwr } from 'tools';
import { createCondition, updateCondition, useConditions, type FormFields } from './conditions.resource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);

const baseFormFields: FormFields = {
  clinicalStatus: 'active',
  conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  display: 'Hypertension',
  abatementDateTime: null,
  onsetDateTime: '2024-01-15T00:00:00+00:00',
  patientId: mockPatient.id,
  userId: 'user-uuid-1',
};

describe('conditions.resource', () => {
  it('sends FHIR note annotation array when creating a condition with a note', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ status: 201 } as FetchResponse);

    await createCondition({
      ...baseFormFields,
      note: '  Monitor blood pressure weekly  ',
    });

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${fhirBaseUrl}/Condition`,
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          resourceType: 'Condition',
          note: [{ text: 'Monitor blood pressure weekly' }],
        }),
      }),
    );
  });

  it('omits note property when creating a condition without a note or with whitespace only', async () => {
    mockOpenmrsFetch.mockResolvedValue({ status: 201 } as FetchResponse);

    await createCondition({ ...baseFormFields, note: '' });
    await createCondition({ ...baseFormFields, note: '   ' });
    await createCondition(baseFormFields);

    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(3);
    for (const [, options] of mockOpenmrsFetch.mock.calls) {
      expect(options.body).not.toHaveProperty('note');
    }
  });

  it('sends FHIR note annotation array when updating a condition and sends a clearing annotation when emptied', async () => {
    mockOpenmrsFetch.mockResolvedValue({ status: 200 } as FetchResponse);

    await updateCondition('condition-1', {
      ...baseFormFields,
      note: 'Updated clinical note',
    });

    expect(mockOpenmrsFetch).toHaveBeenNthCalledWith(
      1,
      `${fhirBaseUrl}/Condition/condition-1`,
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          id: 'condition-1',
          note: [{ text: 'Updated clinical note' }],
        }),
      }),
    );

    await updateCondition('condition-1', {
      ...baseFormFields,
      note: '',
    });

    const secondCallBody = mockOpenmrsFetch.mock.calls[1][1].body as { note?: Array<{ text?: string; time?: string }> };
    expect(secondCallBody.note).toEqual([{ time: expect.any(String) }]);
    expect(secondCallBody.note[0]).not.toHaveProperty('text');

    await updateCondition('condition-1', {
      ...baseFormFields,
      note: '   ',
    });

    const thirdCallBody = mockOpenmrsFetch.mock.calls[2][1].body as { note?: Array<{ text?: string; time?: string }> };
    expect(thirdCallBody.note).toEqual([{ time: expect.any(String) }]);
    expect(thirdCallBody.note[0]).not.toHaveProperty('text');
  });

  it('persists cleared note as undefined when reloading conditions after an update', async () => {
    let storedCondition: (typeof mockFhirConditionsResponse.entry)[number]['resource'] & {
      note?: Array<{ text?: string; time?: string }>;
    } = {
      ...mockFhirConditionsResponse.entry[0].resource,
      note: [{ text: 'Note to be cleared' }],
    };

    mockOpenmrsFetch.mockImplementation((_url, options) => {
      if (options?.method === 'PUT') {
        const body = options.body as { note?: Array<{ text?: string; time?: string }> };
        const hasClearingNote = body.note?.length && !body.note[0]?.text;
        storedCondition = {
          ...storedCondition,
          ...(hasClearingNote ? { note: undefined } : { note: body.note }),
        };
        return Promise.resolve({ status: 200, data: storedCondition } as FetchResponse);
      }

      return Promise.resolve({
        data: {
          ...mockFhirConditionsResponse,
          total: 1,
          entry: [{ resource: storedCondition }],
        },
      } as FetchResponse);
    });

    await updateCondition(storedCondition.id, {
      ...baseFormFields,
      note: '',
    });

    let hookResult: ReturnType<typeof useConditions>;
    renderWithSwr(
      (() => {
        const TestComponent = () => {
          hookResult = useConditions(mockPatient.id);
          return null;
        };
        return <TestComponent />;
      })(),
    );

    await waitFor(() => {
      expect(hookResult.conditions).toHaveLength(1);
    });

    expect(hookResult.conditions[0].note).toBeUndefined();
  });

  it('maps FHIR Condition.note annotations onto formatted Condition objects', async () => {
    const responseWithNotes = {
      ...mockFhirConditionsResponse,
      entry: [
        {
          ...mockFhirConditionsResponse.entry[0],
          resource: {
            ...mockFhirConditionsResponse.entry[0].resource,
            note: [{ text: 'Patient reports headaches in the morning' }],
          },
        },
        {
          ...mockFhirConditionsResponse.entry[1],
          resource: {
            ...mockFhirConditionsResponse.entry[1].resource,
            note: [{ text: '   ' }],
          },
        },
      ],
    };

    mockOpenmrsFetch.mockImplementation((url) => {
      if (String(url).includes('/Condition')) {
        return Promise.resolve({ data: responseWithNotes } as FetchResponse);
      }
      return Promise.resolve({ data: {} } as FetchResponse);
    });

    let hookResult: ReturnType<typeof useConditions>;
    renderWithSwr(
      (() => {
        const TestComponent = () => {
          hookResult = useConditions(mockPatient.id);
          return null;
        };
        return <TestComponent />;
      })(),
    );

    await waitFor(() => {
      expect(hookResult.conditions).toHaveLength(2);
    });

    expect(hookResult.conditions[0].note).toBe('Patient reports headaches in the morning');
    expect(hookResult.conditions[1].note).toBeUndefined();
  });

  it('maps multiple FHIR annotations joined by newlines via renderHook', async () => {
    const responseWithMultipleNotes = {
      ...mockFhirConditionsResponse,
      total: 1,
      entry: [
        {
          ...mockFhirConditionsResponse.entry[0],
          resource: {
            ...mockFhirConditionsResponse.entry[0].resource,
            note: [{ text: 'First line' }, { text: 'Second line' }],
          },
        },
      ],
    };

    mockOpenmrsFetch.mockResolvedValueOnce({ data: responseWithMultipleNotes } as FetchResponse);

    const { result } = renderHook(() => useConditions(mockPatient.id));

    await waitFor(() => {
      expect(result.current.conditions).toHaveLength(1);
    });

    expect(result.current.conditions[0].note).toBe('First line\nSecond line');
  });
});
