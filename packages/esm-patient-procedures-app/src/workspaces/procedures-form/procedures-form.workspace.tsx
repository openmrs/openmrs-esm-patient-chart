import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm, FormProvider } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExtensionSlot, Workspace2 } from '@openmrs/esm-framework';
import { type PatientWorkspace2DefinitionProps, useShowPatientBanner } from '@openmrs/esm-patient-common-lib';
import ProceduresForm from './procedures.form.component';
import type { Procedure } from '../../types';

export type ProceduresFormProps = {
  procedure?: Procedure;
  formContext: 'creating' | 'editing';
};

const getEstimatedStart = (estimatedStartDate: string, procedure?: Procedure) => {
  // While the estimate is unchanged, use the start date that the backend calculated from it in its own time zone.
  // Otherwise, a valid end date could be rejected when the browser is in another time zone.
  if (procedure?.startDateTime && estimatedStartDate === procedure.estimatedStartDate) {
    return new Date(procedure.startDateTime);
  }
  const [year, month] = estimatedStartDate.split('-').map(Number);
  return new Date(year, Number.isFinite(month) ? month - 1 : 0, 1);
};

const createSchema = (t: (key: string, fallback: string) => string, procedure?: Procedure) =>
  z
    .object({
      procedureCoded: z.string().min(1, t('procedureRequired', 'A procedure is required')),
      procedureType: z.string().min(1, t('procedureTypeRequired', 'Procedure type is required')),
      bodySite: z.string().min(1, t('bodySiteRequired', 'Body site is required')),
      startDateTime: z.date().optional().nullable(),
      endDateTime: z.date().optional().nullable(),
      status: z.string().min(1, t('statusRequired', 'Status is required')),
      notes: z.string().optional(),
      estimatedStartDate: z.string().optional(),
      duration: z
        .number()
        .int()
        .positive(t('durationPositive', 'Duration must be a positive number'))
        .nullable()
        .optional(),
      durationUnit: z.string().optional().nullable(),
    })
    .refine((data) => Boolean(data.startDateTime) || Boolean(data.estimatedStartDate), {
      message: t('startDateRequired', 'Start date is required'),
      path: ['startDateTime'],
    })
    .refine(
      (data) => {
        if (!data.endDateTime) return true;
        if (data.startDateTime) {
          return data.endDateTime >= data.startDateTime;
        }
        if (data.estimatedStartDate) {
          return data.endDateTime >= getEstimatedStart(data.estimatedStartDate, procedure);
        }
        return true;
      },
      { message: t('endDateAfterStart', 'End date must be on or after start date'), path: ['endDateTime'] },
    )
    .refine(
      (data) => {
        const hasDuration = data.duration != null;
        return !hasDuration || Boolean(data.durationUnit);
      },
      {
        message: t('durationUnitRequired', 'Duration unit is required when a duration is provided'),
        path: ['durationUnit'],
      },
    );

export type ProceduresFormSchema = z.infer<ReturnType<typeof createSchema>>;

const ProceduresFormWorkspace: React.FC<PatientWorkspace2DefinitionProps<ProceduresFormProps, object>> = ({
  closeWorkspace,
  groupProps,
  workspaceProps: { procedure, formContext },
}) => {
  const { patient, patientUuid } = groupProps;
  const { t } = useTranslation();
  const shouldShowPatientBanner = useShowPatientBanner(groupProps);
  const schema = useMemo(() => createSchema(t, procedure), [t, procedure]);

  const methods = useForm<ProceduresFormSchema>({
    mode: 'all',
    resolver: zodResolver(schema),
    defaultValues: {
      procedureCoded: procedure?.procedureCoded?.uuid ?? '',
      procedureType: procedure?.procedureType?.uuid ?? '',
      bodySite: procedure?.bodySite?.uuid ?? '',
      // The backend also returns a startDateTime for an estimated date, calculated from the estimate. Ignore it, so
      // that validation and saving use the estimate that the form shows.
      startDateTime:
        procedure?.startDateTime && !procedure.estimatedStartDate ? new Date(procedure.startDateTime) : null,
      endDateTime: procedure?.endDateTime ? new Date(procedure.endDateTime) : null,
      status: procedure?.status?.uuid ?? '',
      notes: procedure?.notes ?? '',
      estimatedStartDate: procedure?.estimatedStartDate ?? '',
      duration: typeof procedure?.duration === 'number' ? procedure.duration : null,
      durationUnit: procedure?.durationUnit?.uuid ?? '',
    },
  });

  const closeWorkspaceHandler = useCallback(() => {
    closeWorkspace({ discardUnsavedChanges: true });
  }, [closeWorkspace]);

  return (
    <Workspace2
      title={
        formContext === 'editing' ? t('editProcedure', 'Edit procedure') : t('recordProcedure', 'Record procedure')
      }
      hasUnsavedChanges={methods.formState.isDirty}
    >
      {shouldShowPatientBanner && patient && patientUuid && (
        <ExtensionSlot name="patient-header-slot" state={{ patient, patientUuid, hideActionsOverflow: true }} />
      )}
      <FormProvider {...methods}>
        <ProceduresForm closeWorkspace={closeWorkspaceHandler} patientUuid={patientUuid} procedure={procedure} />
      </FormProvider>
    </Workspace2>
  );
};

export default ProceduresFormWorkspace;
