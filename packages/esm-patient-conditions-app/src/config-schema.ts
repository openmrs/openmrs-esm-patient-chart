import { Type } from '@openmrs/esm-framework';

export const configSchema = {
  conditionConceptClassUuid: {
    _type: Type.ConceptUuid,
    _description: 'The concept class UUID for conditions',
    _default: '8d4918b0-c2cc-11de-8d13-0010c6dffd0f',
  },
  conditionConceptSetUuid: {
    _type: Type.ConceptUuid,
    _description:
      'UUID of a concept set whose members are offered in the conditions form instead of concepts of the class conditionConceptClassUuid. Members of nested sets are included, so several sets can be combined by adding them to one parent set. Leave empty to search by concept class.',
    _default: '',
  },
  conditionPageSize: {
    _type: Type.Number,
    _description: 'The default page size for the conditions',
    _default: 5,
  },
};

export interface ConfigObject {
  conditionConceptClassUuid: string;
  conditionConceptSetUuid: string;
  conditionPageSize: number;
}
