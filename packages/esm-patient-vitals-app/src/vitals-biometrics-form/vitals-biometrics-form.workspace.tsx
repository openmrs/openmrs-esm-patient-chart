import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  ButtonSkeleton,
  ButtonSet,
  Column,
  Form,
  InlineNotification,
  NumberInputSkeleton,
  Row,
  Stack,
} from '@carbon/react';
import {
  age,
  ExtensionSlot,
  type OpenmrsResource,
  showSnackbar,
  useAbortController,
  useConfig,
  useLayoutType,
  useSession,
  Workspace2,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import {
  type DeprecatedPatientWorkspaceProps,
  getPatientAndVisitProps,
  hasPatientBannerData,
  invalidateVisitAndEncounterData,
  type SharedWorkspaceGroupProps,
  type PatientWorkspaceWindowProps,
  usePatientForBanner,
  useShowPatientBanner,
} from '@openmrs/esm-patient-common-lib';
import { type ConfigObject } from '../config-schema';
import {
  calculateBodyMassIndex,
  extractNumbers,
  getMuacColorCode,
  isDecimalNotAllowed,
  isValueWithinReferenceRange,
} from './vitals-biometrics-form.utils';
import {
  assessValue,
  createOrUpdateVitalsAndBiometrics,
  getReferenceRangesForConcept,
  interpretBloodPressure,
  invalidateCachedVitalsAndBiometrics,
  useConceptUnits,
  useEncounterVitalsAndBiometrics,
} from '../common';
import { prepareObsForSubmission, shouldShowBmi } from '../common/helpers';
import { useVitalsConceptMetadata } from '../common/data.resource';
import { VitalsAndBiometricsFormSchema, type VitalsBiometricsFormData } from './schema';
import VitalsAndBiometricsInput from './vitals-biometrics-input.component';
import styles from './vitals-biometrics-form.scss';

export type VitalsAndBiometricsFormProps = {
  formContext: 'creating' | 'editing';
  editEncounterUuid?: string;
} & DeprecatedPatientWorkspaceProps;

/**
 * This workspace displays the form to input patient vitals and biometrics.
 *
 * It takes the patient and visit from its window props, not from group props, so it can be used
 * both inside and outside the patient chart. Callers that have not migrated yet may still pass
 * `patient`, `patientUuid` and `visitContext` as (deprecated) workspace props; window props win.
 */
const VitalsAndBiometricsForm: React.FC<
  Workspace2DefinitionProps<VitalsAndBiometricsFormProps, PatientWorkspaceWindowProps, SharedWorkspaceGroupProps>
> = ({ closeWorkspace, workspaceProps, windowProps, groupProps }) => {
  const { editEncounterUuid, formContext = 'creating' } = workspaceProps;
  const {
    patient: patientProp,
    patientUuid,
    visitContext,
  } = getPatientAndVisitProps(windowProps, workspaceProps, groupProps);
  const patient = usePatientForBanner(patientProp, patientUuid);
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const shouldShowPatientBanner = useShowPatientBanner(groupProps);
  const showWorkspacePatientBanner = Boolean(shouldShowPatientBanner && hasPatientBannerData(patient) && patientUuid);
  const config = useConfig<ConfigObject>();
  const biometricsUnitsSymbols = config.biometrics;
  const useMuacColorStatus = config.vitals.useMuacColors;

  const session = useSession();
  const { conceptAllowDecimal, conceptUnits, isLoading: isLoadingConceptUnits } = useConceptUnits();
  const { conceptRanges, conceptRangeMap } = useVitalsConceptMetadata(patientUuid);
  const {
    getRefinedInitialValues,
    isLoading: isLoadingEncounter,
    mutate: mutateEncounter,
    vitalsAndBiometrics: initialFieldValuesMap,
  } = useEncounterVitalsAndBiometrics(formContext === 'editing' ? editEncounterUuid : null);
  const [hasInvalidVitals, setHasInvalidVitals] = useState(false);
  const [fieldsWithDisallowedDecimals, setFieldsWithDisallowedDecimals] = useState<Array<string>>([]);
  const [muacColorCode, setMuacColorCode] = useState('');
  const [showErrorNotification, setShowErrorNotification] = useState(false);
  const [showErrorMessage, setShowErrorMessage] = useState(false);
  const abortController = useAbortController();
  const { mutate: globalMutate } = useSWRConfig();
  const showBmi = useMemo(() => shouldShowBmi(patient, config.biometrics), [patient, config.biometrics]);

  const isLoadingInitialValues = useMemo(
    () => (formContext === 'creating' ? false : isLoadingEncounter),
    [formContext, isLoadingEncounter],
  );

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { dirtyFields, isSubmitting },
    reset,
  } = useForm<VitalsBiometricsFormData>({
    mode: 'all',
    resolver: zodResolver(VitalsAndBiometricsFormSchema),
  });

  const hasUserUnsavedChanges = Object.keys(dirtyFields).length > 0;

  useEffect(() => {
    if (formContext === 'editing' && !isLoadingInitialValues && initialFieldValuesMap) {
      reset(getRefinedInitialValues());
    }
  }, [formContext, isLoadingInitialValues, initialFieldValuesMap, getRefinedInitialValues, reset]);

  const encounterUuid = visitContext?.encounters?.find(
    (encounter) => encounter?.form?.uuid === config.vitals.formUuid,
  )?.uuid;

  const midUpperArmCircumference = watch('midUpperArmCircumference');
  const systolicBloodPressure = watch('systolicBloodPressure');
  const diastolicBloodPressure = watch('diastolicBloodPressure');
  const respiratoryRate = watch('respiratoryRate');
  const oxygenSaturation = watch('oxygenSaturation');
  const temperature = watch('temperature');
  const pulse = watch('pulse');
  const weight = watch('weight');
  const height = watch('height');

  useEffect(() => {
    const patientBirthDate = patient?.birthDate;
    if (patientBirthDate && midUpperArmCircumference) {
      const patientAge = extractNumbers(age(patientBirthDate));
      getMuacColorCode(patientAge, midUpperArmCircumference, setMuacColorCode);
    }
  }, [watch, patient?.birthDate, midUpperArmCircumference]);

  useEffect(() => {
    if (!showBmi) {
      setValue('computedBodyMassIndex', undefined);
      return;
    }

    if (height && weight) {
      const computedBodyMassIndex = calculateBodyMassIndex(
        weight,
        height,
        conceptUnits.get(config.concepts.weightUuid) as 'lb' | 'lbs' | 'g',
        conceptUnits.get(config.concepts.heightUuid) as 'm' | 'cm' | 'in',
      );
      setValue('computedBodyMassIndex', computedBodyMassIndex);
    } else {
      // Clear the BMI field when either input is missing so a stale value
      // doesn't leak into the UI or get persisted as an obs on save.
      setValue('computedBodyMassIndex', undefined);
    }
  }, [weight, height, setValue, conceptUnits, config.concepts.weightUuid, config.concepts.heightUuid, showBmi]);

  function onError(err) {
    if (err?.oneFieldRequired) {
      setShowErrorNotification(true);
    }
  }

  // The server rejects the whole encounter when a concept that only takes whole numbers gets a decimal,
  // so catch it here, where the field can be named.
  const decimalNotAllowed = useCallback(
    (key: string, value: unknown) => isDecimalNotAllowed(conceptAllowDecimal, config.concepts[`${key}Uuid`], value),
    [conceptAllowDecimal, config.concepts],
  );

  const fieldLabels: Record<string, string> = useMemo(
    () => ({
      temperature: t('temperature', 'Temperature'),
      systolicBloodPressure: t('bloodPressure', 'Blood pressure'),
      diastolicBloodPressure: t('bloodPressure', 'Blood pressure'),
      pulse: t('heartRate', 'Heart rate'),
      respiratoryRate: t('respirationRate', 'Respiration rate'),
      oxygenSaturation: t('spo2', 'SpO2'),
      weight: t('weight', 'Weight'),
      height: t('height', 'Height'),
      midUpperArmCircumference: t('muac', 'MUAC'),
    }),
    [t],
  );

  const concepts = useMemo(
    () => ({
      midUpperArmCircumferenceRange: conceptRangeMap.get(config.concepts.midUpperArmCircumferenceUuid),
      diastolicBloodPressureRange: conceptRangeMap.get(config.concepts.diastolicBloodPressureUuid),
      systolicBloodPressureRange: conceptRangeMap.get(config.concepts.systolicBloodPressureUuid),
      oxygenSaturationRange: conceptRangeMap.get(config.concepts.oxygenSaturationUuid),
      respiratoryRateRange: conceptRangeMap.get(config.concepts.respiratoryRateUuid),
      temperatureRange: conceptRangeMap.get(config.concepts.temperatureUuid),
      weightRange: conceptRangeMap.get(config.concepts.weightUuid),
      heightRange: conceptRangeMap.get(config.concepts.heightUuid),
      pulseRange: conceptRangeMap.get(config.concepts.pulseUuid),
    }),
    [conceptRangeMap, config.concepts],
  );

  const savePatientVitalsAndBiometrics = useCallback(
    (data: VitalsBiometricsFormData) => {
      const formData = data;
      setShowErrorMessage(true);
      setShowErrorNotification(false);

      const fieldsWithDecimals = Object.entries(formData)
        .filter(([key, value]) => decimalNotAllowed(key, value))
        .map(([key]) => key);
      setFieldsWithDisallowedDecimals(fieldsWithDecimals);
      if (fieldsWithDecimals.length > 0) {
        return;
      }

      const computedBodyMassIndex = data?.computedBodyMassIndex;
      if (data?.computedBodyMassIndex) {
        delete data.computedBodyMassIndex;
      }

      const allFieldsAreValid = Object.entries(formData)
        .filter(([, value]) => value != null && value !== '')
        .every(([key, value]) => isValueWithinReferenceRange(conceptRanges, config.concepts[`${key}Uuid`], value));

      if (allFieldsAreValid) {
        setShowErrorMessage(false);
        const { newObs, toBeVoided } = prepareObsForSubmission(
          formData,
          dirtyFields,
          formContext,
          initialFieldValuesMap,
          config.concepts,
        );

        // BMI is derived from weight and height, so it doesn't go through
        // prepareObsForSubmission (which keys off dirtyFields for user-entered values).
        // Persist a fresh BMI obs whenever weight or height was touched, voiding any prior one.
        const weightOrHeightChanged = Boolean(dirtyFields.weight || dirtyFields.height);
        const existingBmiObs = initialFieldValuesMap?.get('bodyMassIndex')?.obs;
        const newBmiObs = {
          concept: config.concepts.bodyMassIndexUuid,
          value: computedBodyMassIndex,
        } as unknown as OpenmrsResource;
        if (formContext === 'creating' && computedBodyMassIndex != null) {
          newObs.push(newBmiObs);
        } else if (formContext === 'editing' && weightOrHeightChanged) {
          if (existingBmiObs) {
            toBeVoided.push({ uuid: existingBmiObs.uuid, voided: true } as unknown as OpenmrsResource);
          }
          if (computedBodyMassIndex != null) {
            newObs.push(newBmiObs);
          }
        }

        return createOrUpdateVitalsAndBiometrics(
          patientUuid,
          config.vitals.encounterTypeUuid,
          editEncounterUuid,
          session?.sessionLocation?.uuid,
          [...newObs, ...toBeVoided],
          abortController,
        )
          .then(() => {
            if (mutateEncounter) {
              mutateEncounter();
            }
            invalidateVisitAndEncounterData(globalMutate, patientUuid);
            invalidateCachedVitalsAndBiometrics();
            closeWorkspace({ discardUnsavedChanges: true });
            showSnackbar({
              isLowContrast: true,
              kind: 'success',
              title:
                formContext === 'creating'
                  ? t('vitalsAndBiometricsSaved', 'Vitals and Biometrics saved')
                  : t('vitalsAndBiometricsUpdated', 'Vitals and Biometrics updated'),
              subtitle: t('vitalsAndBiometricsNowAvailable', 'They are now visible on the Vitals and Biometrics page'),
            });
          })
          .catch(() => {
            showSnackbar({
              title:
                formContext === 'creating'
                  ? t('vitalsAndBiometricsSaveError', 'Error saving Vitals and Biometrics')
                  : t('vitalsAndBiometricsUpdateError', 'Error updating Vitals and Biometrics'),
              kind: 'error',
              isLowContrast: false,
              subtitle: t('checkForValidity', 'Some of the values entered are invalid'),
            });
          });
      } else {
        setHasInvalidVitals(true);
      }
    },
    [
      abortController,
      closeWorkspace,
      config.concepts,
      config.vitals.encounterTypeUuid,
      decimalNotAllowed,
      dirtyFields,
      editEncounterUuid,
      conceptRanges,
      formContext,
      initialFieldValuesMap,
      mutateEncounter,
      globalMutate,
      patientUuid,
      session?.sessionLocation?.uuid,
      t,
    ],
  );

  let formElement: JSX.Element = null;
  if (config.vitals.useFormEngine) {
    formElement = (
      <ExtensionSlot
        name="form-widget-slot"
        state={{
          view: 'form',
          formUuid: config.vitals.formUuid,
          visitUuid: visitContext?.uuid,
          visitTypeUuid: visitContext?.visitType?.uuid,
          patientUuid: patientUuid ?? null,
          patient,
          encounterUuid,
          // When this workspace renders the patient banner itself, suppress the form engine's own
          // banner (which only shows when the panel is ultra-wide) to avoid duplicates.
          hidePatientBanner: showWorkspacePatientBanner,
          closeWorkspaceWithSavedChanges: () => {
            closeWorkspace({ discardUnsavedChanges: true });
          },
        }}
      />
    );
  } else if (isLoadingConceptUnits || isLoadingInitialValues) {
    formElement = (
      <Form className={styles.form}>
        <ExtensionSlot name="visit-context-header-slot" state={{ patientUuid }} />
        <div className={styles.grid}>
          <Stack>
            <Column>
              <p className={styles.title}>{t('recordVitals', 'Record vitals')}</p>
            </Column>
            <Row className={styles.row}>
              <Column>
                <NumberInputSkeleton />
              </Column>
              <Column>
                <NumberInputSkeleton />
              </Column>
              <Column>
                <NumberInputSkeleton />
              </Column>
              <Column>
                <NumberInputSkeleton />
              </Column>
            </Row>
          </Stack>
        </div>
        <ButtonSet className={isTablet ? styles.tablet : styles.desktop}>
          <ButtonSkeleton className={styles.button} />
          <ButtonSkeleton className={styles.button} />
        </ButtonSet>
      </Form>
    );
  } else {
    formElement = (
      <Form className={styles.form} data-openmrs-role="Vitals and Biometrics Form">
        <ExtensionSlot name="visit-context-header-slot" state={{ patientUuid }} />
        <div className={styles.grid}>
          <Stack>
            <Column>
              <p className={styles.title}>{t('recordVitals', 'Record vitals')}</p>
            </Column>
            <Row className={styles.row}>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('temperature', temperature)}
                  fieldProperties={[
                    {
                      id: 'temperature',
                      max: concepts.temperatureRange?.hiAbsolute,
                      min: concepts.temperatureRange?.lowAbsolute,
                      name: t('temperature', 'Temperature'),
                      type: 'number',
                    },
                  ]}
                  interpretation={
                    temperature != null
                      ? assessValue(
                          temperature,
                          getReferenceRangesForConcept(config.concepts.temperatureUuid, conceptRanges),
                        )
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    temperature != null
                      ? isValueWithinReferenceRange(conceptRanges, config.concepts['temperatureUuid'], temperature)
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('temperature', 'Temperature')}
                  unitSymbol={conceptUnits.get(config.concepts.temperatureUuid) ?? ''}
                />
              </Column>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={
                    decimalNotAllowed('systolicBloodPressure', systolicBloodPressure) ||
                    decimalNotAllowed('diastolicBloodPressure', diastolicBloodPressure)
                  }
                  fieldProperties={[
                    {
                      name: t('systolic', 'systolic'),
                      separator: '/',
                      type: 'number',
                      min: concepts.systolicBloodPressureRange?.lowAbsolute,
                      max: concepts.systolicBloodPressureRange?.hiAbsolute,
                      id: 'systolicBloodPressure',
                    },
                    {
                      name: t('diastolic', 'diastolic'),
                      type: 'number',
                      min: concepts.diastolicBloodPressureRange?.lowAbsolute,
                      max: concepts.diastolicBloodPressureRange?.hiAbsolute,
                      id: 'diastolicBloodPressure',
                    },
                  ]}
                  interpretation={
                    systolicBloodPressure != null && diastolicBloodPressure != null
                      ? interpretBloodPressure(
                          systolicBloodPressure,
                          diastolicBloodPressure,
                          config.concepts,
                          conceptRanges,
                        )
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    systolicBloodPressure != null && diastolicBloodPressure != null
                      ? isValueWithinReferenceRange(
                          conceptRanges,
                          config.concepts.systolicBloodPressureUuid,
                          systolicBloodPressure,
                        ) &&
                        isValueWithinReferenceRange(
                          conceptRanges,
                          config.concepts.diastolicBloodPressureUuid,
                          diastolicBloodPressure,
                        )
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('bloodPressure', 'Blood pressure')}
                  unitSymbol={conceptUnits.get(config.concepts.systolicBloodPressureUuid) ?? ''}
                />
              </Column>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('pulse', pulse)}
                  fieldProperties={[
                    {
                      name: t('pulse', 'Pulse'),
                      type: 'number',
                      min: concepts.pulseRange?.lowAbsolute,
                      max: concepts.pulseRange?.hiAbsolute,
                      id: 'pulse',
                    },
                  ]}
                  interpretation={
                    pulse != null
                      ? assessValue(pulse, getReferenceRangesForConcept(config.concepts.pulseUuid, conceptRanges))
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    pulse != null
                      ? isValueWithinReferenceRange(conceptRanges, config.concepts['pulseUuid'], pulse)
                      : true
                  }
                  label={t('heartRate', 'Heart rate')}
                  showErrorMessage={showErrorMessage}
                  unitSymbol={conceptUnits.get(config.concepts.pulseUuid) ?? ''}
                />
              </Column>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('respiratoryRate', respiratoryRate)}
                  fieldProperties={[
                    {
                      name: t('respirationRate', 'Respiration rate'),
                      type: 'number',
                      min: concepts.respiratoryRateRange?.lowAbsolute,
                      max: concepts.respiratoryRateRange?.hiAbsolute,
                      id: 'respiratoryRate',
                    },
                  ]}
                  interpretation={
                    respiratoryRate != null
                      ? assessValue(
                          respiratoryRate,
                          getReferenceRangesForConcept(config.concepts.respiratoryRateUuid, conceptRanges),
                        )
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    respiratoryRate != null
                      ? isValueWithinReferenceRange(
                          conceptRanges,
                          config.concepts['respiratoryRateUuid'],
                          respiratoryRate,
                        )
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('respirationRate', 'Respiration rate')}
                  unitSymbol={conceptUnits.get(config.concepts.respiratoryRateUuid) ?? ''}
                />
              </Column>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('oxygenSaturation', oxygenSaturation)}
                  fieldProperties={[
                    {
                      name: t('oxygenSaturation', 'Oxygen saturation'),
                      type: 'number',
                      min: concepts.oxygenSaturationRange?.lowAbsolute,
                      max: concepts.oxygenSaturationRange?.hiAbsolute,
                      id: 'oxygenSaturation',
                    },
                  ]}
                  interpretation={
                    oxygenSaturation != null
                      ? assessValue(
                          oxygenSaturation,
                          getReferenceRangesForConcept(config.concepts.oxygenSaturationUuid, conceptRanges),
                        )
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    oxygenSaturation != null
                      ? isValueWithinReferenceRange(
                          conceptRanges,
                          config.concepts['oxygenSaturationUuid'],
                          oxygenSaturation,
                        )
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('spo2', 'SpO2')}
                  unitSymbol={conceptUnits.get(config.concepts.oxygenSaturationUuid) ?? ''}
                />
              </Column>
            </Row>

            <Row className={styles.row}>
              <Column className={styles.noteInput}>
                <VitalsAndBiometricsInput
                  control={control}
                  fieldWidth={isTablet ? '70%' : '100%'}
                  fieldProperties={[
                    {
                      name: t('notes', 'Notes'),
                      type: 'textarea',
                      id: 'generalPatientNote',
                    },
                  ]}
                  placeholder={t('additionalNoteText', 'Type any additional notes here')}
                  label={t('notes', 'Notes')}
                />
              </Column>
            </Row>
          </Stack>
          <Stack className={styles.spacer}>
            <Column>
              <p className={styles.title}>{t('recordBiometrics', 'Record biometrics')}</p>
            </Column>
            <Row className={styles.row}>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('weight', weight)}
                  fieldProperties={[
                    {
                      name: t('weight', 'Weight'),
                      type: 'number',
                      min: concepts.weightRange?.lowAbsolute,
                      max: concepts.weightRange?.hiAbsolute,
                      id: 'weight',
                    },
                  ]}
                  interpretation={
                    weight != null
                      ? assessValue(weight, getReferenceRangesForConcept(config.concepts.weightUuid, conceptRanges))
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    weight != null
                      ? isValueWithinReferenceRange(conceptRanges, config.concepts['weightUuid'], weight)
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('weight', 'Weight')}
                  unitSymbol={conceptUnits.get(config.concepts.weightUuid) ?? ''}
                />
              </Column>
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('height', height)}
                  fieldProperties={[
                    {
                      name: t('height', 'Height'),
                      type: 'number',
                      min: concepts.heightRange?.lowAbsolute,
                      max: concepts.heightRange?.hiAbsolute,
                      id: 'height',
                    },
                  ]}
                  interpretation={
                    height != null
                      ? assessValue(height, getReferenceRangesForConcept(config.concepts.heightUuid, conceptRanges))
                      : undefined
                  }
                  isValueWithinReferenceRange={
                    height != null
                      ? isValueWithinReferenceRange(conceptRanges, config.concepts['heightUuid'], height)
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('height', 'Height')}
                  unitSymbol={conceptUnits.get(config.concepts.heightUuid) ?? ''}
                />
              </Column>
              {showBmi && (
                <Column>
                  <VitalsAndBiometricsInput
                    control={control}
                    fieldProperties={[
                      {
                        name: t('bmi', 'BMI'),
                        type: 'number',
                        id: 'computedBodyMassIndex',
                      },
                    ]}
                    readOnly
                    label={t('calculatedBmi', 'BMI (calc.)')}
                    unitSymbol={biometricsUnitsSymbols['bmiUnit']}
                  />
                </Column>
              )}
              <Column>
                <VitalsAndBiometricsInput
                  control={control}
                  decimalNotAllowed={decimalNotAllowed('midUpperArmCircumference', midUpperArmCircumference)}
                  fieldProperties={[
                    {
                      name: t('muac', 'MUAC'),
                      type: 'number',
                      min: concepts.midUpperArmCircumferenceRange?.lowAbsolute,
                      max: concepts.midUpperArmCircumferenceRange?.hiAbsolute,
                      id: 'midUpperArmCircumference',
                    },
                  ]}
                  muacColorCode={muacColorCode}
                  isValueWithinReferenceRange={
                    midUpperArmCircumference != null
                      ? isValueWithinReferenceRange(
                          conceptRanges,
                          config.concepts['midUpperArmCircumferenceUuid'],
                          midUpperArmCircumference,
                        )
                      : true
                  }
                  showErrorMessage={showErrorMessage}
                  label={t('muac', 'MUAC')}
                  unitSymbol={conceptUnits.get(config.concepts.midUpperArmCircumferenceUuid) ?? ''}
                  useMuacColors={useMuacColorStatus}
                />
              </Column>
            </Row>
          </Stack>
        </div>

        {showErrorNotification && (
          <Column className={styles.errorContainer}>
            <InlineNotification
              lowContrast
              title={t('error', 'Error')}
              subtitle={t('pleaseFillField', 'Please fill at least one field') + '.'}
              onClose={() => setShowErrorNotification(false)}
            />
          </Column>
        )}

        {fieldsWithDisallowedDecimals.length > 0 && (
          <Column className={styles.errorContainer}>
            <InlineNotification
              className={styles.errorNotification}
              lowContrast={false}
              onClose={() => setFieldsWithDisallowedDecimals([])}
              title={t('vitalsAndBiometricsSaveError', 'Error saving Vitals and Biometrics')}
              subtitle={t('decimalsNotAllowed', 'These fields only take whole numbers: {{fields}}', {
                fields: [...new Set(fieldsWithDisallowedDecimals.map((key) => fieldLabels[key] ?? key))].join(', '),
                interpolation: { escapeValue: false },
              })}
            />
          </Column>
        )}

        {hasInvalidVitals && (
          <Column className={styles.errorContainer}>
            <InlineNotification
              className={styles.errorNotification}
              lowContrast={false}
              onClose={() => setHasInvalidVitals(false)}
              title={t('vitalsAndBiometricsSaveError', 'Error saving Vitals and Biometrics')}
              subtitle={t('checkForValidity', 'Some of the values entered are invalid')}
            />
          </Column>
        )}

        <ButtonSet className={isTablet ? styles.tablet : styles.desktop}>
          <Button className={styles.button} kind="secondary" onClick={() => closeWorkspace()}>
            {t('discard', 'Discard')}
          </Button>
          <Button
            className={styles.button}
            kind="primary"
            onClick={handleSubmit(savePatientVitalsAndBiometrics, onError)}
            disabled={!hasUserUnsavedChanges || isSubmitting}
            type="submit"
          >
            {t('saveAndClose', 'Save and close')}
          </Button>
        </ButtonSet>
      </Form>
    );
  }

  return (
    <Workspace2
      title={
        editEncounterUuid
          ? t('editVitalsAndBiometrics', 'Edit Vitals and Biometrics')
          : t('recordVitalsAndBiometrics', 'Record Vitals and Biometrics')
      }
      hasUnsavedChanges={hasUserUnsavedChanges}
    >
      {showWorkspacePatientBanner && (
        <ExtensionSlot name="patient-header-slot" state={{ patient, patientUuid, hideActionsOverflow: true }} />
      )}
      {formElement}
    </Workspace2>
  );
};

export default VitalsAndBiometricsForm;
