import { describe, expect, it } from 'vitest';
import { type TestOrderBasketItem } from '@openmrs/esm-patient-common-lib';
import { prepTestOrderPostData } from './api';

function labOrder(overrides: Partial<TestOrderBasketItem> = {}): TestOrderBasketItem {
  return {
    action: 'NEW',
    display: 'Histopathology',
    urgency: 'ROUTINE',
    testType: { label: 'Histopathology', conceptUuid: 'histopathology-uuid' },
    visit: null,
    ...overrides,
  };
}

const prep = (order: TestOrderBasketItem) =>
  prepTestOrderPostData(order, 'patient-uuid', 'encounter-uuid', 'orderer-uuid') as Record<string, unknown>;

describe('prepTestOrderPostData', () => {
  it('sends the additional properties contributed by extensions', () => {
    const post = prep(
      labOrder({ additionalProperties: { fixative: 'formalin-uuid', coldIschemicTime: 30, unset: undefined } }),
    );

    expect(post).toEqual(
      expect.objectContaining({ fixative: 'formalin-uuid', coldIschemicTime: 30, concept: 'histopathology-uuid' }),
    );
    expect(post).not.toHaveProperty('unset');
    expect(post).not.toHaveProperty('additionalProperties');
  });

  it('does not let additional properties override the form fields', () => {
    const post = prep(labOrder({ additionalProperties: { concept: 'other-uuid', action: 'DISCONTINUE' } }));

    expect(post).toEqual(expect.objectContaining({ concept: 'histopathology-uuid', action: 'NEW' }));
  });

  it('sends them when revising an order', () => {
    const post = prep(
      labOrder({ action: 'REVISE', previousOrder: 'previous-uuid', additionalProperties: { fixative: 'x' } }),
    );

    expect(post).toEqual(expect.objectContaining({ action: 'REVISE', fixative: 'x' }));
  });

  it('leaves orders without additional properties unchanged', () => {
    const post = prep(labOrder());

    expect(Object.keys(post).sort()).toEqual(
      [
        'accessionNumber',
        'action',
        'careSetting',
        'concept',
        'encounter',
        'instructions',
        'orderReason',
        'orderer',
        'patient',
        'scheduledDate',
        'type',
        'urgency',
      ].sort(),
    );
  });
});
