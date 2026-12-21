import React, { type ChangeEvent, type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import classNames from 'classnames';
import {
  Button,
  ButtonSet,
  Checkbox,
  Column,
  ComboBox,
  Form,
  FormGroup,
  FormLabel,
  Grid,
  IconButton,
  InlineNotification,
  Layer,
  NumberInput,
  TextArea,
  TextInput,
  Toggle,
} from '@carbon/react';
import { Subtract } from '@carbon/react/icons';
import { capitalize } from 'lodash-es';
import { type Control, Controller, type FieldErrors, type SetValueConfig, useController } from 'react-hook-form';
import type {
  CommonMedicationValueCoded,
  DosingUnit,
  Drug,
  DrugOrderBasketItem,
  DurationUnit,
  MedicationFrequency,
  MedicationRoute,
  QuantityUnit,
} from '@openmrs/esm-patient-common-lib';
import {
  AddIcon,
  age,
  ExtensionSlot,
  formatPartialDate,
  getPatientName,
  OpenmrsDatePicker,
  useConfig,
  useLayoutType,
  Workspace2,
  type Visit,
} from '@openmrs/esm-framework';
import { usePatientIdentifier } from '@openmrs/esm-patient-common-lib';
import { useMedicationOrders, useRequireOutpatientQuantity } from '../api';
import { useOrderConfig } from '../api/order-config';
import { type ConfigObject } from '../config-schema';
import {
  durationToDays,
  getStartDateMinimum,
  type MedicationOrderFormData,
  useDrugOrderForm,
} from './drug-order-form.resource';
import styles from './drug-order-form.scss';

export interface DrugOrderFormProps {
  /**
   * This is either an order pending in the order basket, or an existing order saved to the backend for editing.
   */
  initialOrderBasketItem: DrugOrderBasketItem | null;
  patient: fhir.Patient;
  patientUuid?: string;
  visitContext: Visit;
  onSave: (finalizedOrder: DrugOrderBasketItem) => Promise<void>;
  saveButtonText: string;
  onCancel: () => void;
  workspaceTitle: string;
  showPatientBanner?: boolean;
  launchAllergyForm?: () => void;
}

/**
 * Resolves the start date to persist on the basket item. Returns `undefined` for a same-day
 * selection so the posting layer can supply the datetime (server-stamped, or the retrospective
 * encounter's datetime). An explicit future/past day is preserved, raised to `startDateMin` when
 * it falls below the earliest allowed start.
 */
export function getOrderStartDateForSubmission(selectedDate: Date, startDateMin?: Date): Date | undefined {
  const now = new Date();
  const isToday =
    selectedDate.getFullYear() === now.getFullYear() &&
    selectedDate.getMonth() === now.getMonth() &&
    selectedDate.getDate() === now.getDate();
  if (isToday) {
    return undefined;
  }
  return startDateMin && selectedDate < startDateMin ? startDateMin : selectedDate;
}

function isFutureRevisionOfActiveMedication(
  action: DrugOrderBasketItem['action'] | undefined,
  selectedStartDate: Date | undefined,
  initialScheduledDate?: Date,
  now = new Date(),
) {
  if (action !== 'REVISE' || !selectedStartDate || selectedStartDate <= now) {
    return false;
  }

  return !(initialScheduledDate && initialScheduledDate > now);
}

function MedicationInfoHeader({
  drug,
  routeValue,
  unitValue,
  dosage,
}: {
  drug: Drug;
  routeValue: string;
  unitValue: string;
  dosage: number | null;
}) {
  const { t } = useTranslation();

  return (
    <div className={styles.medicationInfo} id="medicationInfo">
      <div className={styles.medicationInfoText}>
        <strong className={styles.productiveHeading02}>
          {drug?.display} {drug?.strength && `(${drug?.strength})`}
        </strong>{' '}
        <span className={styles.bodyLong01}>
          {routeValue && <>&mdash; {routeValue}</>}{' '}
          {drug?.dosageForm?.display && <>&mdash; {drug?.dosageForm?.display}</>}{' '}
        </span>
        {dosage && unitValue ? (
          <>
            &mdash; <span className={styles.caption01}>{t('dose', 'Dose').toUpperCase()}</span>{' '}
            <strong>
              <span className={styles.productiveHeading02}>
                {dosage} {unitValue.toLowerCase()}
              </span>
            </strong>
          </>
        ) : null}
      </div>
      <ExtensionSlot
        name="medication-info-slot"
        state={{
          drug,
          orderItem: { dosage, unit: { value: unitValue }, route: { value: routeValue } },
        }}
      />
    </div>
  );
}

function InputWrapper({ children }) {
  const isTablet = useLayoutType() === 'tablet';
  return (
    <Layer level={isTablet ? 1 : 0}>
      <div className={styles.field}>{children}</div>
    </Layer>
  );
}

export function DrugOrderForm({
  initialOrderBasketItem,
  patient,
  patientUuid,
  onSave,
  saveButtonText,
  onCancel,
  visitContext,
  workspaceTitle,
  showPatientBanner: showPatientBannerProp,
  launchAllergyForm,
}: DrugOrderFormProps) {
  const { t } = useTranslation();
  const { daysDurationUnit, durationUnitsDaysMap } = useConfig<ConfigObject>();
  const isTablet = useLayoutType() === 'tablet';
  const showPatientBanner = showPatientBannerProp ?? isTablet;
  const bannerPatientUuid = patientUuid ?? patient?.id;
  const { orderConfigObject, error: errorFetchingOrderConfig } = useOrderConfig();
  const { requireOutpatientQuantity } = useRequireOutpatientQuantity();

  const drugOrderForm = useDrugOrderForm(initialOrderBasketItem);

  const startDateMin = useMemo(
    () =>
      getStartDateMinimum(
        initialOrderBasketItem?.action,
        initialOrderBasketItem?.previousOrderDateActivated,
        visitContext?.startDatetime,
      ),
    [initialOrderBasketItem?.action, initialOrderBasketItem?.previousOrderDateActivated, visitContext?.startDatetime],
  );

  const {
    control,
    formState: { isDirty, isSubmitting },
    getValues,
    handleSubmit,
    setError,
    setValue,
    trigger,
    watch,
  } = drugOrderForm;

  const handleUnitAfterChange = useCallback(
    (newValue: MedicationOrderFormData['unit'], prevValue: MedicationOrderFormData['unit']) => {
      if (prevValue?.valueCoded === getValues('quantityUnits')?.valueCoded) {
        setValue('quantityUnits', newValue, { shouldValidate: true });
      }
    },
    [setValue, getValues],
  );

  const drug = watch('drug') as Drug;
  const routeValue = watch('route')?.value;
  const watchedUnit = watch('unit');
  const watchedUnitValue = watchedUnit?.value;
  const watchedDosage = watch('dosage');
  const watchedFrequency = watch('frequency');
  const watchedDuration = watch('duration');
  const watchedDurationUnit = watch('durationUnit');
  const watchedIsFreeText = watch('isFreeTextDosage');
  const watchedAsNeeded = watch('asNeeded');
  const watchedQuantityUnits = watch('quantityUnits');
  const watchedPillsDispensed = watch('pillsDispensed');

  const isExistingOrder = initialOrderBasketItem?.action === 'REVISE' || initialOrderBasketItem?.action === 'RENEW';
  const [isManualOverride, setIsManualOverride] = useState(
    initialOrderBasketItem?.isQuantityManual ?? (isExistingOrder && initialOrderBasketItem?.pillsDispensed != null),
  );

  const watchedFrequencyPerDay = useMemo(() => {
    if (watchedFrequency?.frequencyPerDay != null) {
      return watchedFrequency.frequencyPerDay;
    }

    return (
      orderConfigObject?.orderFrequencies?.find(({ valueCoded }) => valueCoded === watchedFrequency?.valueCoded)
        ?.frequencyPerDay ?? null
    );
  }, [orderConfigObject?.orderFrequencies, watchedFrequency?.frequencyPerDay, watchedFrequency?.valueCoded]);

  const calculatedQuantity = useMemo(() => {
    if (watchedIsFreeText || watchedAsNeeded) {
      return null;
    }
    if (
      watchedDosage == null ||
      watchedDosage <= 0 ||
      watchedFrequencyPerDay == null ||
      watchedFrequencyPerDay <= 0 ||
      watchedDuration == null ||
      watchedDuration <= 0
    ) {
      return null;
    }
    if (watchedQuantityUnits && watchedQuantityUnits.valueCoded !== watchedUnit?.valueCoded) {
      return null;
    }
    const durationDays = durationToDays(watchedDuration, watchedDurationUnit?.valueCoded, durationUnitsDaysMap);
    if (durationDays == null) {
      return null;
    }
    const result = Math.ceil(watchedDosage * watchedFrequencyPerDay * durationDays);
    return result > 0 && isFinite(result) ? result : null;
  }, [
    watchedIsFreeText,
    watchedAsNeeded,
    watchedDosage,
    watchedFrequencyPerDay,
    watchedDuration,
    watchedDurationUnit?.valueCoded,
    watchedUnit?.valueCoded,
    watchedQuantityUnits,
    durationUnitsDaysMap,
  ]);

  useEffect(() => {
    if (!requireOutpatientQuantity || isManualOverride) {
      return;
    }

    if (calculatedQuantity != null) {
      setValue('pillsDispensed', calculatedQuantity, { shouldValidate: true });
      if (!watchedQuantityUnits && watchedUnit) {
        setValue('quantityUnits', watchedUnit, { shouldValidate: true });
      }
    } else if (getValues('pillsDispensed') != null) {
      setValue('pillsDispensed', null);
    }
  }, [
    requireOutpatientQuantity,
    isManualOverride,
    calculatedQuantity,
    watchedFrequencyPerDay,
    watchedUnit,
    watchedQuantityUnits,
    getValues,
    setValue,
  ]);

  const handleQuantityAfterChange = useCallback(() => {
    setIsManualOverride(true);
  }, []);

  const handleRecalculate = useCallback(() => {
    setValue('pillsDispensed', calculatedQuantity, { shouldValidate: true });
    if (!watchedQuantityUnits && watchedUnit) {
      setValue('quantityUnits', watchedUnit, { shouldValidate: true });
    }
    setIsManualOverride(false);
  }, [calculatedQuantity, setValue, watchedQuantityUnits, watchedUnit]);

  // The unit fields are only required once their number is filled in, so re-validate them when it changes.
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void trigger(['durationUnit', 'quantityUnits']);
  }, [trigger, watchedDuration, watchedPillsDispensed]);

  const handleFormSubmission = async (data: MedicationOrderFormData) => {
    // A same-day selection resolves to no scheduledDate (the posting layer supplies the datetime);
    // an explicit future/past day is kept.
    const now = new Date();
    const scheduledDate = getOrderStartDateForSubmission(data.scheduledDate, startDateMin);

    if (
      isFutureRevisionOfActiveMedication(
        initialOrderBasketItem?.action,
        scheduledDate,
        initialOrderBasketItem?.scheduledDate,
        now,
      )
    ) {
      setError('scheduledDate', {
        type: 'manual',
        message: t(
          'activeMedicationRevisionCannotStartInFuture',
          'Revisions to an active medication must start today or earlier.',
        ),
      });
      return;
    }

    const newBasketItem = {
      ...initialOrderBasketItem,
      drug: data.drug,
      isFreeTextDosage: data.isFreeTextDosage,
      freeTextDosage: data.isFreeTextDosage ? data.freeTextDosage : null,
      dosage: data.isFreeTextDosage ? null : data.dosage,
      unit: data.isFreeTextDosage ? null : data.unit,
      route: data.isFreeTextDosage ? null : data.route,
      patientInstructions: data.isFreeTextDosage ? null : data.patientInstructions,
      asNeeded: data.asNeeded,
      asNeededCondition: data.asNeededCondition,
      duration: data.duration,
      durationUnit: data.durationUnit,
      pillsDispensed: data.pillsDispensed,
      isQuantityManual: isManualOverride,
      quantityUnits: data.quantityUnits,
      numRefills: data.numRefills,
      indication: data.indication,
      frequency: data.isFreeTextDosage ? null : data.frequency,
      scheduledDate,
      action: initialOrderBasketItem?.action ?? 'NEW',
      commonMedicationName: data.drug.display,
      display: data.drug.display,
      visit: initialOrderBasketItem?.visit ?? visitContext, // TODO: they really should be the same
    } as DrugOrderBasketItem;

    try {
      await onSave(newBasketItem);
    } catch (error) {
      console.error('Error saving drug order', error);
    }
  };

  const handleFormSubmissionError = (errors: FieldErrors<MedicationOrderFormData>) => {
    if (errors) {
      console.error('Error in drug order form', errors);
    }
  };

  const drugDosingUnits: Array<DosingUnit> = useMemo(
    () =>
      orderConfigObject?.drugDosingUnits ?? [
        {
          valueCoded: initialOrderBasketItem?.drug?.dosageForm?.uuid,
          value: initialOrderBasketItem?.drug?.dosageForm?.display,
        },
      ],
    [orderConfigObject, initialOrderBasketItem?.drug?.dosageForm],
  );

  const drugRoutes: Array<MedicationRoute> = useMemo(() => orderConfigObject?.drugRoutes ?? [], [orderConfigObject]);

  const drugDispensingUnits: Array<QuantityUnit> = useMemo(
    () =>
      orderConfigObject?.drugDispensingUnits ?? [
        {
          valueCoded: initialOrderBasketItem?.drug?.dosageForm?.uuid,
          value: initialOrderBasketItem?.drug?.dosageForm?.display,
        },
      ],
    [orderConfigObject, initialOrderBasketItem?.drug?.dosageForm],
  );

  const durationUnits: Array<DurationUnit> = useMemo(
    () =>
      orderConfigObject?.durationUnits ?? [
        {
          valueCoded: daysDurationUnit?.uuid,
          value: daysDurationUnit?.display,
        },
      ],
    [orderConfigObject, daysDurationUnit],
  );

  const orderFrequencies: Array<MedicationFrequency> = useMemo(() => {
    return orderConfigObject?.orderFrequencies ?? [];
  }, [orderConfigObject]);

  const filterItemsByName = useCallback((menu) => {
    return menu?.item?.value?.toLowerCase().includes(menu?.inputValue?.toLowerCase());
  }, []);

  const filterItemsBySynonymNames = useCallback((menu) => {
    if (menu?.inputValue?.length) {
      return menu.item?.names?.some((abbr: string) => abbr.toLowerCase().includes(menu.inputValue.toLowerCase()));
    }
    return menu?.item?.names ?? [];
  }, []);

  const [showStickyMedicationHeader, setShowMedicationHeader] = useState(false);
  const patientName = patient ? getPatientName(patient) : '';
  const patientIdentifier = usePatientIdentifier(patient);

  const observer = useRef(null);
  const medicationInfoHeaderRef = useCallback(
    (node: HTMLElement) => {
      if (observer.current) {
        observer.current.disconnect();
      }

      observer.current = new IntersectionObserver(
        ([e]) => {
          setShowMedicationHeader(e.intersectionRatio < 1);
        },
        {
          threshold: 1,
        },
      );

      if (node) {
        observer.current.observe(node);
      }
    },
    [setShowMedicationHeader],
  );
  const {
    fieldState: { error: drugFieldError },
  } = useController<MedicationOrderFormData>({ name: 'drug', control });

  // TODO: use the backend to determine whether the drug formulation can be ordered
  // See: https://openmrs.atlassian.net/browse/RESTWS-1003
  const { activeOrders, futureOrders } = useMedicationOrders(patient?.id ?? '');
  const drugAlreadyPrescribedForNewOrder = useMemo(
    () =>
      (initialOrderBasketItem == null || initialOrderBasketItem?.action === 'NEW') &&
      [...activeOrders, ...futureOrders].some((order) => order?.drug?.uuid === drug?.uuid),
    [activeOrders, futureOrders, drug?.uuid, initialOrderBasketItem],
  );

  return (
    <Workspace2 title={workspaceTitle} hasUnsavedChanges={isDirty}>
      <div className={styles.container}>
        {showStickyMedicationHeader && (
          <div className={styles.stickyMedicationInfo}>
            <MedicationInfoHeader
              dosage={watchedIsFreeText ? null : watchedDosage}
              drug={drug}
              routeValue={watchedIsFreeText ? '' : routeValue}
              unitValue={watchedIsFreeText ? '' : watchedUnitValue}
            />
          </div>
        )}
        {showPatientBanner && patient && bannerPatientUuid ? (
          <ExtensionSlot
            name="patient-header-slot"
            state={{ patient, patientUuid: bannerPatientUuid, hideActionsOverflow: true }}
          />
        ) : (
          <div className={styles.patientHeader}>
            <span className={styles.bodyShort02}>{patientName}</span>
            <span className={classNames(styles.text02, styles.bodyShort01)}>
              {patientIdentifier && <>{patientIdentifier} &middot; </>}
              {capitalize(patient?.gender)} &middot; {age(patient?.birthDate)} &middot;{' '}
              <span>{formatPartialDate(patient?.birthDate, { mode: 'wide', time: false, noToday: true })}</span>
            </span>
          </div>
        )}
        <ExtensionSlot name="allergy-list-pills-slot" state={{ patientUuid: patient?.id, launchAllergyForm }} />
        <Form
          className={styles.orderForm}
          aria-label={workspaceTitle}
          onSubmit={handleSubmit(handleFormSubmission, handleFormSubmissionError)}
          id="drugOrderForm"
        >
          <div>
            {errorFetchingOrderConfig && (
              <InlineNotification
                kind="error"
                lowContrast
                className={styles.inlineNotification}
                title={t('errorFetchingOrderConfig', 'Error occurred when fetching Order config')}
                subtitle={t('tryReopeningTheForm', 'Please try launching the form again')}
              />
            )}
            <h1 className={styles.orderFormHeading}>{t('orderForm', 'Order Form')}</h1>
            <div ref={medicationInfoHeaderRef}>
              <MedicationInfoHeader
                dosage={watchedIsFreeText ? null : watchedDosage}
                drug={drug}
                routeValue={watchedIsFreeText ? '' : routeValue}
                unitValue={watchedIsFreeText ? '' : watchedUnitValue}
              />
            </div>
            <section className={styles.formSection}>
              <Grid className={styles.gridRow}>
                <Column lg={12} md={6} sm={4}>
                  <h3 className={styles.sectionHeader}>{t('dosageInstructions', 'Dosage instructions')}</h3>
                </Column>
                <Column className={styles.freeTextDosageToggle} lg={4} md={2} sm={4}>
                  <ControlledFieldInput
                    name="isFreeTextDosage"
                    type="toggle"
                    control={control}
                    size="sm"
                    id="freeTextDosageToggle"
                    aria-label={t('freeTextDosage', 'Free text dosage')}
                    labelText={t('freeTextDosage', 'Free text dosage')}
                  />
                </Column>
              </Grid>
              {watch('isFreeTextDosage') ? (
                <Grid className={styles.gridRow}>
                  <Column md={8}>
                    <ControlledFieldInput
                      control={control}
                      name="freeTextDosage"
                      type="textArea"
                      labelText={t('freeTextDosage', 'Free text dosage')}
                      placeholder={t('freeTextDosage', 'Free text dosage')}
                      maxLength={65535}
                    />
                  </Column>
                </Grid>
              ) : (
                <>
                  <Grid className={styles.gridRow}>
                    <Column lg={8} md={4} sm={4} className={styles.linkedInput}>
                      <InputWrapper>
                        <div className={styles.numberInput}>
                          <ControlledFieldInput
                            control={control}
                            type="number"
                            name="dosage"
                            id="doseSelection"
                            placeholder={t('editDoseComboBoxPlaceholder', 'Dose')}
                            label={t('editDoseComboBoxTitle', 'Dose')}
                            min={0.01}
                            hideSteppers={true}
                            step={0.01}
                          />
                        </div>
                      </InputWrapper>
                    </Column>
                    <Column lg={8} md={4} sm={4}>
                      <InputWrapper>
                        <ControlledFieldInput
                          control={control}
                          name="unit"
                          type="comboBox"
                          getValues={getValues}
                          id="dosingUnits"
                          shouldFilterItem={filterItemsByName}
                          placeholder={t('editDosageUnitsPlaceholder', 'Unit')}
                          titleText={t('editDosageUnitsTitle', 'Dose unit')}
                          items={drugDosingUnits}
                          itemToString={(item: CommonMedicationValueCoded) => item?.value}
                          handleAfterChange={handleUnitAfterChange}
                        />
                      </InputWrapper>
                    </Column>
                  </Grid>
                  <Grid className={styles.gridRow}>
                    <Column lg={16} md={4} sm={4}>
                      <InputWrapper>
                        <ControlledFieldInput
                          control={control}
                          id="editRoute"
                          items={drugRoutes}
                          itemToString={(item: CommonMedicationValueCoded) => item?.value}
                          name="route"
                          placeholder={t('editRouteComboBoxTitle', 'Route')}
                          shouldFilterItem={filterItemsByName}
                          titleText={t('editRouteComboBoxTitle', 'Route')}
                          type="comboBox"
                        />
                      </InputWrapper>
                    </Column>
                    <Column lg={16} md={4} sm={4}>
                      <InputWrapper>
                        <ControlledFieldInput
                          control={control}
                          name="frequency"
                          type="comboBox"
                          id="editFrequency"
                          items={orderFrequencies}
                          shouldFilterItem={filterItemsBySynonymNames}
                          placeholder={t('editFrequencyComboBoxTitle', 'Frequency')}
                          titleText={t('editFrequencyComboBoxTitle', 'Frequency')}
                          itemToString={(item: CommonMedicationValueCoded) => item?.value}
                        />
                      </InputWrapper>
                    </Column>
                  </Grid>

                  <Grid className={styles.gridRow}>
                    <Column lg={16} md={4} sm={4}>
                      <InputWrapper>
                        <ControlledFieldInput
                          control={control}
                          name="patientInstructions"
                          type="textArea"
                          labelText={t('patientInstructions', 'Patient instructions')}
                          placeholder={t(
                            'patientInstructionsPlaceholder',
                            'Additional dosing instructions (e.g. "Take after eating")',
                          )}
                          maxLength={65535}
                          rows={isTablet ? 6 : 4}
                        />
                      </InputWrapper>
                    </Column>
                    <Column className={styles.prn} lg={16} md={4} sm={4}>
                      <Grid className={styles.gridRow}>
                        <Column lg={6} md={8} sm={4}>
                          <InputWrapper>
                            <FormGroup legendText={t('prn', 'P.R.N.')}>
                              <ControlledFieldInput
                                control={control}
                                name="asNeeded"
                                type="checkbox"
                                id="prn"
                                labelText={t('takeAsNeeded', 'Take as needed')}
                              />
                            </FormGroup>
                          </InputWrapper>
                        </Column>

                        <Column lg={10} md={8} sm={4}>
                          <InputWrapper>
                            <ControlledFieldInput
                              control={control}
                              name="asNeededCondition"
                              type="textArea"
                              labelText={t('prnReason', 'P.R.N. reason')}
                              placeholder={t('prnReasonPlaceholder', 'Reason to take medicine')}
                              rows={3}
                              maxLength={255}
                              disabled={!watch('asNeeded')}
                            />
                          </InputWrapper>
                        </Column>
                      </Grid>
                    </Column>
                  </Grid>
                </>
              )}
            </section>
            <section className={styles.formSection}>
              <h3 className={styles.sectionHeader}>{t('prescriptionDuration', 'Prescription duration')}</h3>
              <Grid className={classNames(styles.gridRow, styles.topAlignedGridRow)}>
                <Column lg={16} md={4} sm={4}>
                  <InputWrapper>
                    <Controller
                      name="scheduledDate"
                      control={control}
                      render={({ field, fieldState }) => (
                        <OpenmrsDatePicker
                          {...field}
                          minDate={startDateMin}
                          id="scheduledDatePicker"
                          labelText={t('startDate', 'Start date')}
                          size={isTablet ? 'md' : 'sm'}
                          invalid={Boolean(fieldState?.error?.message)}
                          invalidText={fieldState?.error?.message}
                        />
                      )}
                    />
                  </InputWrapper>
                </Column>
                <Column lg={8} md={2} sm={4} className={styles.linkedInput}>
                  <InputWrapper>
                    {!isTablet ? (
                      <div className={styles.numberInput}>
                        <ControlledFieldInput
                          control={control}
                          name="duration"
                          type="number"
                          id="durationInput"
                          label={t('duration', 'Duration')}
                          min={0}
                          step={1}
                          allowEmpty
                        />
                      </div>
                    ) : (
                      <CustomNumberInput
                        control={control}
                        isTablet={isTablet}
                        setValue={setValue}
                        name="duration"
                        labelText={t('duration', 'Duration')}
                      />
                    )}
                  </InputWrapper>
                </Column>
                <Column className={styles.durationUnit} lg={8} md={2} sm={4}>
                  <InputWrapper>
                    <ControlledFieldInput
                      control={control}
                      name="durationUnit"
                      type="comboBox"
                      id="durationUnitPlaceholder"
                      titleText={t('durationUnit', 'Duration unit')}
                      items={durationUnits}
                      itemToString={(item: CommonMedicationValueCoded) => item?.value}
                      placeholder={t('durationUnitPlaceholder', 'Duration Unit')}
                      shouldFilterItem={filterItemsByName}
                    />
                  </InputWrapper>
                </Column>
              </Grid>
            </section>
            <section className={styles.formSection}>
              <h3 className={styles.sectionHeader}>{t('dispensingInformation', 'Dispensing instructions')}</h3>
              <Grid className={classNames(styles.gridRow, styles.topAlignedGridRow)}>
                <Column lg={8} md={3} sm={4}>
                  <InputWrapper>
                    <div className={styles.numberInput}>
                      <ControlledFieldInput
                        control={control}
                        name="pillsDispensed"
                        type="number"
                        id="quantityDispensed"
                        label={t('quantityToDispense', 'Quantity to dispense')}
                        min={0}
                        hideSteppers
                        allowEmpty
                        getValues={getValues}
                        handleAfterChange={handleQuantityAfterChange}
                      />
                    </div>
                    {requireOutpatientQuantity &&
                      (isManualOverride
                        ? calculatedQuantity != null &&
                          calculatedQuantity !== watchedPillsDispensed && (
                            <button type="button" className={styles.recalculateLink} onClick={handleRecalculate}>
                              {t('applyCalculatedQuantity', 'Apply calculated quantity ({{quantity}})', {
                                quantity: calculatedQuantity,
                              })}
                            </button>
                          )
                        : watchedPillsDispensed != null && (
                            <span className={styles.autoCalcHelper}>
                              {t('quantityAutoCalculated', 'Auto-calculated')}
                            </span>
                          ))}
                  </InputWrapper>
                </Column>
                <Column lg={8} md={3} sm={4}>
                  <InputWrapper>
                    <ControlledFieldInput
                      control={control}
                      id="dispensingUnits"
                      items={drugDispensingUnits}
                      itemToString={(item: CommonMedicationValueCoded) => item?.value}
                      name="quantityUnits"
                      placeholder={t('editDispensingUnit', 'Quantity unit')}
                      shouldFilterItem={filterItemsByName}
                      titleText={t('editDispensingUnit', 'Quantity unit')}
                      type="comboBox"
                    />
                  </InputWrapper>
                </Column>
                <Column lg={8} md={3} sm={4}>
                  <InputWrapper>
                    {!isTablet ? (
                      <div className={styles.numberInput}>
                        <ControlledFieldInput
                          control={control}
                          name="numRefills"
                          type="number"
                          id="prescriptionRefills"
                          min={0}
                          label={t('prescriptionRefills', 'Prescription refills')}
                          max={99}
                          allowEmpty
                        />
                      </div>
                    ) : (
                      <CustomNumberInput
                        control={control}
                        isTablet={isTablet}
                        setValue={setValue}
                        name="numRefills"
                        labelText={t('prescriptionRefills', 'Prescription refills')}
                      />
                    )}
                  </InputWrapper>
                </Column>
              </Grid>
              <Grid className={styles.gridRow}>
                <Column lg={16} md={6} sm={4}>
                  <InputWrapper>
                    <ControlledFieldInput
                      control={control}
                      name="indication"
                      type="textInput"
                      id="indication"
                      labelText={t('indication', 'Indication')}
                      placeholder={t('indicationPlaceholder', 'e.g. "Hypertension"')}
                      maxLength={150}
                    />
                  </InputWrapper>
                </Column>
              </Grid>
            </section>
          </div>

          <ExtensionSlot
            name="drug-order-form-actions-slot"
            state={{
              drug,
              orderItem: {
                dosage: watchedDosage,
                unit: watchedUnit,
                route: watch('route'),
                frequency: watchedFrequency,
              },
            }}
          />
          {drugAlreadyPrescribedForNewOrder && (
            <InlineNotification
              kind="warning"
              lowContrast
              className={styles.inlineNotification}
              title={t('drugAlreadyPrescribed', 'Already prescribed')}
              subtitle={t(
                'drugAlreadyPrescribedNotificationBody',
                'An active or scheduled order already exists for this drug',
              )}
              hideCloseButton
            />
          )}
          <ButtonSet className={styles.buttonSet}>
            <Button kind="secondary" onClick={onCancel} size="xl">
              {t('discard', 'Discard')}
            </Button>
            <Button
              kind="primary"
              type="submit"
              size="xl"
              disabled={!!errorFetchingOrderConfig || isSubmitting || drugAlreadyPrescribedForNewOrder}
            >
              {saveButtonText}
            </Button>
          </ButtonSet>
        </Form>
      </div>
    </Workspace2>
  );
}

interface CustomNumberInputProps {
  setValue: (name: keyof MedicationOrderFormData, value: number, options?: SetValueConfig) => void;
  control: Control<MedicationOrderFormData>;
  name: keyof MedicationOrderFormData;
  labelText: string;
  isTablet: boolean;
  inputProps?: Partial<ComponentProps<typeof TextInput>>;
}

const CustomNumberInput = ({ setValue, control, name, labelText, isTablet, ...inputProps }: CustomNumberInputProps) => {
  const { t } = useTranslation();
  const responsiveSize = isTablet ? 'md' : 'sm';

  const {
    field: { onBlur, onChange, value, ref },
    fieldState: { error },
  } = useController<MedicationOrderFormData>({ name, control });

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const number = parseFloat(String(e.target.value));
      onChange(isNaN(number) ? null : number);
    },
    [onChange],
  );

  const increment = () => {
    setValue(name, Number(value) + 1, { shouldValidate: true, shouldDirty: true });
  };

  const decrement = () => {
    setValue(name, Math.max(Number(value) - 1, 0), { shouldValidate: true, shouldDirty: true });
  };

  return (
    <div>
      <span className="cds--label" id={`${name}-label`}>
        {labelText}
      </span>
      <div className={styles.customNumberInput}>
        <IconButton onClick={decrement} label={t('decrement', 'Decrement')} size={responsiveSize}>
          <Subtract size={16} />
        </IconButton>
        <TextInput
          onChange={handleChange}
          className={styles.customInput}
          onBlur={onBlur}
          ref={ref}
          value={typeof value === 'string' || typeof value === 'number' ? value : '--'}
          size={responsiveSize}
          id={name}
          labelText=""
          aria-labelledby={`${name}-label`}
          invalid={Boolean(error?.message)}
          invalidText={error?.message}
          {...inputProps}
        />
        <IconButton onClick={increment} label={t('increment', 'Increment')} size={responsiveSize}>
          <AddIcon size={16} />
        </IconButton>
      </div>
    </div>
  );
};

interface BaseControlledFieldInputProps {
  control: Control<MedicationOrderFormData>;
  name: keyof MedicationOrderFormData;
  type: 'number' | 'toggle' | 'checkbox' | 'textArea' | 'textInput' | 'comboBox';
  getValues?: (name: keyof MedicationOrderFormData) => any;
  handleAfterChange?: (newValue: any, prevValue: any) => void;
}

type ControlledFieldInputProps = BaseControlledFieldInputProps &
  (
    | ({ type: 'number' } & Omit<ComponentProps<typeof NumberInput>, 'onChange' | 'onBlur' | 'value' | 'ref'>)
    | ({ type: 'toggle' } & Omit<ComponentProps<typeof Toggle>, 'onChange' | 'onBlur' | 'toggled' | 'ref'>)
    | ({ type: 'checkbox' } & Omit<ComponentProps<typeof Checkbox>, 'onChange' | 'onBlur' | 'checked' | 'ref'> & {
          labelText: string;
        })
    | ({ type: 'textArea' } & Omit<ComponentProps<typeof TextArea>, 'onChange' | 'onBlur' | 'value' | 'ref'>)
    | ({ type: 'textInput' } & Omit<ComponentProps<typeof TextInput>, 'onChange' | 'onBlur' | 'value' | 'ref'>)
    | ({ type: 'comboBox' } & Omit<ComponentProps<typeof ComboBox>, 'onChange' | 'onBlur' | 'selectedItem' | 'ref'>)
  );

const ControlledFieldInput = ({
  control,
  name,
  type,
  getValues,
  handleAfterChange,
  ...restProps
}: ControlledFieldInputProps) => {
  const { t } = useTranslation();
  const {
    field: { onBlur, onChange, value, ref },
    fieldState: { error },
  } = useController<MedicationOrderFormData>({ name, control });
  const isTablet = useLayoutType() === 'tablet';

  const fieldErrorStyles = classNames({
    [styles.fieldError]: error?.message,
  });

  const handleChange = useCallback(
    (newValue: any) => {
      const prevValue = getValues?.(name);
      onChange(newValue);
      handleAfterChange?.(newValue, prevValue);
    },
    [getValues, onChange, handleAfterChange, name],
  );

  const component = useMemo(() => {
    if (type === 'toggle') {
      return (
        <Toggle
          toggled={Boolean(value)}
          onToggle={handleChange}
          ref={ref}
          // @ts-ignore
          size={isTablet ? 'md' : 'sm'}
          labelA={t('off', 'Off')}
          labelB={t('on', 'On')}
          {...restProps}
        />
      );
    }

    if (type === 'checkbox') {
      const checkboxProps = restProps as ComponentProps<typeof Checkbox>;
      return (
        <Checkbox
          checked={Boolean(value)}
          labelText={checkboxProps.labelText}
          onChange={(_, { checked }) => handleChange(checked)}
          ref={ref}
          {...checkboxProps}
        />
      );
    }

    if (type === 'number') {
      const numberInputProps = restProps as ComponentProps<typeof NumberInput>;
      return (
        <NumberInput
          allowEmpty
          className={fieldErrorStyles}
          disableWheel
          onBlur={onBlur}
          onChange={(_, { value }) => {
            const number = parseFloat(String(value));
            handleChange(isNaN(number) ? null : number);
          }}
          ref={ref}
          size={isTablet ? 'md' : 'sm'}
          value={typeof value === 'number' ? value : ''}
          {...numberInputProps}
        />
      );
    }

    if (type === 'textArea') {
      const textAreaProps = restProps as ComponentProps<typeof TextArea>;
      return (
        <TextArea
          className={fieldErrorStyles}
          onBlur={onBlur}
          onChange={(e) => handleChange(e.target.value)}
          ref={ref}
          value={typeof value === 'string' ? value : ''}
          {...textAreaProps}
        />
      );
    }

    if (type === 'textInput') {
      const textInputProps = restProps as ComponentProps<typeof TextInput>;
      return (
        <TextInput
          className={fieldErrorStyles}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={onBlur}
          ref={ref}
          size={isTablet ? 'md' : 'sm'}
          value={typeof value === 'string' ? value : ''}
          {...textInputProps}
        />
      );
    }

    if (type === 'comboBox') {
      const comboBoxProps = restProps as ComponentProps<typeof ComboBox>;
      return (
        <ComboBox
          className={fieldErrorStyles}
          onBlur={onBlur}
          onChange={({ selectedItem }) => handleChange(selectedItem)}
          ref={ref}
          size={isTablet ? 'md' : 'sm'}
          selectedItem={value}
          initialSelectedItem={value}
          {...comboBoxProps}
        />
      );
    }

    return null;
  }, [type, value, restProps, handleChange, fieldErrorStyles, onBlur, ref, isTablet, t]);

  return (
    <>
      {component}
      {error?.message && <FormLabel className={styles.errorLabel}>{error.message}</FormLabel>}
    </>
  );
};

export default DrugOrderForm;
