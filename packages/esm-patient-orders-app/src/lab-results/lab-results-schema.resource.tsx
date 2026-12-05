import { z } from 'zod';
import dayjs from 'dayjs';
import { type LabOrderConcept } from './lab-results.resource';

type SchemaRecord = Record<string, z.ZodType>;

function createSchemaForConcept(labOrderConcept: LabOrderConcept): SchemaRecord {
  const schema = {};
  const conceptSchema = createSchema(labOrderConcept);
  if (conceptSchema) {
    schema[labOrderConcept.uuid] = conceptSchema;
  }

  const setMembersSchema = labOrderConcept?.setMembers
    ? labOrderConcept.setMembers.reduce((acc, member) => {
        return {
          ...acc,
          ...createSchemaForConcept(member),
        };
      }, {})
    : {};

  return {
    ...schema,
    ...setMembersSchema,
  };
}

function createSchemaForConceptArray(labOrderConcepts: Array<LabOrderConcept>): SchemaRecord {
  return labOrderConcepts.reduce((acc, concept) => {
    return {
      ...acc,
      ...createSchemaForConcept(concept), // reuses recursive logic
    };
  }, {});
}

/**
 * Custom hook to generate a Zod schema for lab results form based on multiple lab order concepts.
 * This function is used to generate the schema for the lab results form.
 * @param {Array<string>} labOrderConceptUuid - The List of UUID of the lab order concepts.
 * @returns A Zod schema object for the lab results form.
 */
export type RetrospectiveTimeFormat = 'AM' | 'PM';

export type LabResultsFormSchemaOptions = {
  rdeEnabled?: boolean;
  dateActivated?: string;
  validationMessages: RetrospectiveValidationMessages;
};

export type RetrospectiveValidationMessages = {
  invalidDate: string;
  dateRequired: string;
  timeRequired: string;
  invalidTime: string;
  timeFormatRequired: string;
  nonexistentLocalTime: string;
  futureDateTime: string;
  beforeOrderActivation: string;
};

const createRetrospectiveDateTimeSchema = (messages: RetrospectiveValidationMessages) =>
  z.object({
    retrospectiveDate: z.date({ invalid_type_error: messages.invalidDate }).nullable().optional(),
    retrospectiveTime: z.string(),
    retrospectiveTimeFormat: z.string(),
  });

export function combineRetrospectiveDateTime(
  date: Date | null | undefined,
  time: string | undefined,
  timeFormat: string | undefined,
): Date | null {
  if (!date || Number.isNaN(date.getTime()) || !time || !timeFormat) {
    return null;
  }

  const match = /^(0[1-9]|1[0-2]):([0-5][0-9])$/.exec(time);
  if (!match || (timeFormat !== 'AM' && timeFormat !== 'PM')) {
    return null;
  }

  const hours12 = Number(match[1]);
  const hours = timeFormat === 'AM' ? hours12 % 12 : (hours12 % 12) + 12;
  const minutes = Number(match[2]);
  const dateTime = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0);

  // Reject local times that JavaScript normalizes across a daylight-saving transition.
  if (dateTime.getHours() !== hours || dateTime.getMinutes() !== minutes) {
    return null;
  }

  return dateTime;
}

export function serializeRetrospectiveDateTime(dateTime: Date): string {
  return dayjs(dateTime).format();
}

export const createLabResultsFormCompositeSchema = (
  labOrderConcepts: Array<LabOrderConcept>,
  options: LabResultsFormSchemaOptions,
) => {
  if (!labOrderConcepts) {
    return z.object({});
  }
  const schema = createSchemaForConceptArray(labOrderConcepts);
  const resultSchema = z.object(schema);

  if (!options.rdeEnabled) {
    return resultSchema;
  }

  const retrospectiveDateTimeSchema = createRetrospectiveDateTimeSchema(options.validationMessages);

  return resultSchema.merge(retrospectiveDateTimeSchema).superRefine((values, context) => {
    const retrospectiveValues = values as z.infer<typeof retrospectiveDateTimeSchema>;
    if (!retrospectiveValues.retrospectiveDate || Number.isNaN(retrospectiveValues.retrospectiveDate.getTime())) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveDate'],
        message: options.validationMessages.dateRequired,
      });
    }

    const timePattern = /^(0[1-9]|1[0-2]):([0-5][0-9])$/;
    if (!retrospectiveValues.retrospectiveTime) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveTime'],
        message: options.validationMessages.timeRequired,
      });
    } else if (!timePattern.test(retrospectiveValues.retrospectiveTime)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveTime'],
        message: options.validationMessages.invalidTime,
      });
    }

    if (retrospectiveValues.retrospectiveTimeFormat !== 'AM' && retrospectiveValues.retrospectiveTimeFormat !== 'PM') {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveTimeFormat'],
        message: options.validationMessages.timeFormatRequired,
      });
    }

    if (
      !retrospectiveValues.retrospectiveDate ||
      Number.isNaN(retrospectiveValues.retrospectiveDate.getTime()) ||
      !timePattern.test(retrospectiveValues.retrospectiveTime) ||
      !['AM', 'PM'].includes(retrospectiveValues.retrospectiveTimeFormat)
    ) {
      return;
    }

    const selectedDateTime = combineRetrospectiveDateTime(
      retrospectiveValues.retrospectiveDate,
      retrospectiveValues.retrospectiveTime,
      retrospectiveValues.retrospectiveTimeFormat,
    );

    if (!selectedDateTime) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveTime'],
        message: options.validationMessages.nonexistentLocalTime,
      });
      return;
    }

    if (selectedDateTime.getTime() > Date.now()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['retrospectiveTime'],
        message: options.validationMessages.futureDateTime,
      });
    }

    if (options.dateActivated) {
      const orderActivatedDateTime = new Date(options.dateActivated);
      if (
        !Number.isNaN(orderActivatedDateTime.getTime()) &&
        selectedDateTime.getTime() < orderActivatedDateTime.getTime()
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['retrospectiveTime'],
          message: options.validationMessages.beforeOrderActivation,
        });
      }
    }
  });
};

/**
 * Determines and returns the appropriate Zod schema for a given lab order concept.
 * @param labOrderConcept - The lab order concept to create a schema for.
 * @returns A Zod schema type based on the concept's data type.
 */
const createSchema = (labOrderConcept: LabOrderConcept): z.ZodType => {
  const {
    hiAbsolute: upperLimit,
    lowAbsolute: lowerLimit,
    datatype: { hl7Abbreviation },
  } = labOrderConcept;

  switch (hl7Abbreviation) {
    case 'ST':
      return z.string().optional();
    case 'NM':
      return createNumericSchema(labOrderConcept, upperLimit, lowerLimit);
    case 'CWE': {
      const answers = labOrderConcept.answers?.map((answer) => answer.uuid) ?? [];
      return answers.length > 0 ? z.enum(answers as [string, ...string[]]).optional() : z.string().optional();
    }
    default:
      return null;
  }
};

/**
 * Creates a Zod schema for a numeric lab order concept, including validation for upper and lower limits.
 * @param labOrderConcept - The lab order concept to create a schema for.
 * @param upperLimit - The upper limit for the numeric value.
 * @param lowerLimit - The lower limit for the numeric value.
 * @returns A Zod schema type with appropriate numeric validations.
 */
const createNumericSchema = (
  labOrderConcept: LabOrderConcept,
  upperLimit: number | null | undefined,
  lowerLimit: number | null | undefined,
): z.ZodType => {
  const { allowDecimal, display } = labOrderConcept;
  const processNumber = (val: unknown) => {
    if (val === '' || val === null || val === undefined) return undefined;
    const parsed = Number(val);
    if (isNaN(parsed)) return undefined;
    return parsed;
  };

  let baseSchema = z
    .preprocess(processNumber, z.number().optional())
    .refine((val) => val === undefined || !isNaN(val), {
      message: `${display} must be a valid number`,
    })
    .refine(
      (val) => {
        if (val === undefined) return true;
        if (!allowDecimal) {
          return Number.isInteger(val);
        }
        return true;
      },
      {
        message: !allowDecimal ? `${display} must be a whole number` : `${display} must be a valid number`,
      },
    );

  // Add range validations
  const hasLowerLimit = lowerLimit !== null && lowerLimit !== undefined;
  const hasUpperLimit = upperLimit !== null && upperLimit !== undefined;

  if (!hasLowerLimit && !hasUpperLimit) {
    return baseSchema;
  }

  if (hasLowerLimit && hasUpperLimit) {
    return baseSchema.refine((val) => val === undefined || (val >= lowerLimit && val <= upperLimit), {
      message: `${display} must be between ${lowerLimit} and ${upperLimit}`,
    });
  }

  if (hasLowerLimit) {
    return baseSchema.refine((val) => val === undefined || val >= lowerLimit, {
      message: `${display} must be greater than or equal to ${lowerLimit}`,
    });
  }

  if (hasUpperLimit) {
    return baseSchema.refine((val) => val === undefined || val <= upperLimit, {
      message: `${display} must be less than or equal to ${upperLimit}`,
    });
  }

  return baseSchema;
};
