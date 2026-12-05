import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import {
  Button,
  ButtonSet,
  Form,
  Layer,
  InlineLoading,
  InlineNotification,
  SelectItem,
  Stack,
  TimePicker,
  TimePickerSelect,
} from '@carbon/react';
import { Controller, type Control, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { zodResolver } from '@hookform/resolvers/zod';
import dayjs from 'dayjs';
import {
  ExtensionSlot,
  OpenmrsDatePicker,
  ResponsiveWrapper,
  restBaseUrl,
  showSnackbar,
  useAbortController,
  useConfig,
  useFeatureFlag,
  useLayoutType,
  Workspace2,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import {
  extractErrorMessage,
  type DeprecatedPatientWorkspaceProps,
  getPatientAndVisitProps,
  hasPatientBannerData,
  type Order,
  type OrderBasketItem,
  type PatientWorkspaceWindowProps,
  type SharedWorkspaceGroupProps,
  useOrderBasket,
  usePatientForBanner,
  useShowPatientBanner,
} from '@openmrs/esm-patient-common-lib';
import { type ConfigObject } from '../config-schema';
import { type Observation, type ObservationValue } from '../types/encounter';
import {
  completeOrderWithSavedResults,
  createCompositeObservationPayload,
  fetchSavedLabResults,
  isCoded,
  isNumeric,
  isPanel,
  isText,
  type LabOrderConcept,
  updateObservation,
  updateOrderResult,
  useCompletedLabResultsArray,
  useOrderConceptsByUuids,
} from './lab-results.resource';
import {
  combineRetrospectiveDateTime,
  createLabResultsFormCompositeSchema,
  serializeRetrospectiveDateTime,
  type RetrospectiveTimeFormat,
} from './lab-results-schema.resource';
import ResultFormField from './lab-results-form-field.component';
import styles from './lab-results-form.scss';
import orderStyles from '../order-basket/order-basket.scss';

type LabResultsFormValues = Record<string, unknown> & {
  retrospectiveDate?: Date | null;
  retrospectiveTime?: string;
  retrospectiveTimeFormat?: RetrospectiveTimeFormat | '';
};

function formatRetrospectiveTime(dateTime: Date) {
  return {
    time: dayjs(dateTime).format('hh:mm'),
    timeFormat: dayjs(dateTime).format('A') as RetrospectiveTimeFormat,
  };
}

function getSavedObservationDateTime(observations: Observation[], preferredConceptUuid: string): string | undefined {
  const preferredObservation = observations.find((observation) => observation.concept.uuid === preferredConceptUuid);
  if (preferredObservation?.obsDatetime) {
    return preferredObservation.obsDatetime;
  }

  const observationWithDate = observations.find((observation) => observation.obsDatetime);
  if (observationWithDate?.obsDatetime) {
    return observationWithDate.obsDatetime;
  }

  return observations.flatMap((observation) => observation.groupMembers ?? []).find((member) => member.obsDatetime)
    ?.obsDatetime;
}

export type LabResultsFormProps = {
  order: Order;
  launchLabOrderForm?: (orderTypeUuid: string, order?: OrderBasketItem) => void;
  /**
   * Name of a workspace, registered by the host into this window, that renders the lab order form.
   * Enables adding tests to the order while entering results. The patient chart passes `add-lab-order`.
   */
  labOrderWorkspaceName?: string;
  /** Callback to refresh lab orders in the Laboratory app after results are saved.
   * This ensures the orders list stays in sync across the different tabs in the Laboratory app.
   * @see https://github.com/openmrs/openmrs-esm-laboratory-app/pull/117 */
  invalidateLabOrders?: () => void;
} & Pick<DeprecatedPatientWorkspaceProps, 'patient' | 'patientUuid'>;

function findConceptName(concepts: Array<LabOrderConcept>, conceptUuid: string): string | undefined {
  for (const concept of concepts) {
    if (concept.uuid === conceptUuid) {
      return concept.display;
    }
    const memberName = concept.setMembers && findConceptName(concept.setMembers, conceptUuid);
    if (memberName) {
      return memberName;
    }
  }
}

/**
 * This workspace displays the form to input lab results for orders.
 *
 * It takes the patient from its window props, so it can be used both inside and outside the patient
 * chart. Callers that have not migrated yet may still pass `patient` as a (deprecated) workspace prop,
 * or launch without window props, in which case the group props are used; window props win.
 */
const LabResultsForm: React.FC<
  Workspace2DefinitionProps<LabResultsFormProps, Partial<PatientWorkspaceWindowProps>, SharedWorkspaceGroupProps>
> = ({ workspaceProps, windowProps, groupProps, launchChildWorkspace, closeWorkspace }) => {
  const { order, invalidateLabOrders, launchLabOrderForm, labOrderWorkspaceName } = workspaceProps;
  const { patient: patientProp, patientUuid: propPatientUuid } = getPatientAndVisitProps(
    windowProps,
    workspaceProps,
    groupProps,
  );
  const patientUuid =
    propPatientUuid ?? (patientProp as { uuid?: string })?.uuid ?? patientProp?.id ?? order?.patient?.uuid;
  const patient = usePatientForBanner(patientProp, patientUuid);
  const shouldShowPatientBanner = useShowPatientBanner(groupProps);
  const { t } = useTranslation();
  const isRdeEnabled = useFeatureFlag('rde');
  const [initialDateTime] = useState(() => new Date());
  const { enableAddTestsDuringResultEntry } = useConfig<ConfigObject>();
  const abortController = useAbortController();
  const isTablet = useLayoutType() === 'tablet';
  const isEditMode = order.fulfillerStatus === 'COMPLETED';
  const [orderConceptUuids, setOrderConceptUuids] = useState([order.concept.uuid]);
  const { isLoading: isLoadingResultConcepts, concepts: conceptArray } = useOrderConceptsByUuids(orderConceptUuids);
  const [showEmptyFormErrorNotification, setShowEmptyFormErrorNotification] = useState(false);
  const compositeSchema = useMemo(
    () =>
      createLabResultsFormCompositeSchema(conceptArray, {
        rdeEnabled: isRdeEnabled,
        dateActivated: order.dateActivated,
        validationMessages: {
          invalidDate: t('retrospectiveDateInvalid', 'Enter a valid date'),
          dateRequired: t('retrospectiveDateRequired', 'Date is required'),
          timeRequired: t('retrospectiveTimeRequired', 'Time is required'),
          invalidTime: t('retrospectiveTimeInvalid', 'Enter a valid time in 12-hour format (HH:MM)'),
          timeFormatRequired: t('retrospectiveTimeFormatRequired', 'Select AM or PM'),
          nonexistentLocalTime: t(
            'retrospectiveTimeDoesNotExist',
            'This local time does not exist because of a daylight-saving time change',
          ),
          futureDateTime: t('retrospectiveTimeFuture', 'Result date and time cannot be in the future'),
          beforeOrderActivation: t(
            'retrospectiveTimeBeforeOrder',
            'Result date and time cannot be before the order activation time',
          ),
        },
      }),
    [conceptArray, isRdeEnabled, order.dateActivated, t],
  );
  const { mutate } = useSWRConfig();
  const { orders, clearOrders } = useOrderBasket(patient);
  const [isSavingOrders, setIsSavingOrders] = useState(false);
  const { isLoading, completeLabResults, mutate: mutateResults } = useCompletedLabResultsArray(order);
  const [savedDateTimeSelection, setSavedDateTimeSelection] = useState<number | null | undefined>(undefined);
  const [hasInitializedSavedDateTime, setHasInitializedSavedDateTime] = useState(false);
  // Results saved by an earlier attempt that failed before the order was marked as fulfilled
  const hasSavedResults = !isEditMode && completeLabResults.length > 0;

  const mutateOrderData = useCallback(() => {
    mutate(
      (key) => typeof key === 'string' && key.startsWith(`${restBaseUrl}/order?patient=${order.patient.uuid}`),
      undefined,
      { revalidate: true },
    );
  }, [mutate, order.patient.uuid]);

  const mutateObstreeData = useCallback(() => {
    mutate(
      (key) => {
        if (typeof key === 'string') {
          // Match both regular SWR keys and useSWRInfinite ('$inf$' is an internal SWR namespace prefix)
          const obstreePattern = `${restBaseUrl}/obstree?patient=${order.patient.uuid}`;
          return key.startsWith(obstreePattern) || key.startsWith(`$inf$${obstreePattern}`);
        }
        return false;
      },
      undefined,
      {
        revalidate: true,
      },
    );
  }, [mutate, order.patient.uuid]);

  const handleCancel = useCallback(() => {
    clearOrders();
  }, [clearOrders]);

  const handleSave = useCallback(() => {
    const newConceptUuids = orders.map((order) => order['testType']['conceptUuid']);
    setOrderConceptUuids([order.concept.uuid, ...newConceptUuids]);
    clearOrders();
  }, [clearOrders, orders, order.concept.uuid]);

  const {
    control,
    formState: { errors, isDirty, isSubmitting },
    getFieldState,
    setValue,
    trigger,
    handleSubmit,
  } = useForm<LabResultsFormValues>({
    defaultValues: {
      ...(isRdeEnabled && {
        retrospectiveDate: initialDateTime,
        retrospectiveTime: formatRetrospectiveTime(initialDateTime).time,
        retrospectiveTimeFormat: formatRetrospectiveTime(initialDateTime).timeFormat,
      }),
    },
    resolver: zodResolver(compositeSchema),
    mode: 'all',
  });

  useEffect(() => {
    if (Array.isArray(completeLabResults) && completeLabResults.length > 1) {
      const conceptUuids = completeLabResults.map((r) => r.concept.uuid);
      setOrderConceptUuids(conceptUuids);
    }
  }, [completeLabResults]);

  const resolvedLaunchLabOrderForm = useMemo(() => {
    if (launchLabOrderForm) {
      return launchLabOrderForm;
    }

    if (labOrderWorkspaceName) {
      return (orderTypeUuid: string, basketOrder?: OrderBasketItem) => {
        launchChildWorkspace(labOrderWorkspaceName, { orderTypeUuid, order: basketOrder });
      };
    }
  }, [labOrderWorkspaceName, launchChildWorkspace, launchLabOrderForm]);

  const extensionProps = useMemo(
    () => ({
      patient,
      launchLabOrderForm: resolvedLaunchLabOrderForm,
    }),
    [patient, resolvedLaunchLabOrderForm],
  );
  const canUseResultEntryAddTests =
    enableAddTestsDuringResultEntry && !isEditMode && !hasSavedResults && !!resolvedLaunchLabOrderForm;

  useEffect(() => {
    // Leave fields the user has changed alone, so saved results that load later don't overwrite their edits
    const fillSavedValue = (fieldName: string, value: ObservationValue) => {
      if (!getFieldState(fieldName).isDirty) {
        setValue(fieldName, value);
      }
    };

    conceptArray.forEach((concept, index) => {
      const completeLabResult = completeLabResults.find((r) => r.concept.uuid === concept.uuid);
      if (concept && completeLabResult && (isEditMode || hasSavedResults)) {
        if (isCoded(concept) && typeof completeLabResult?.value === 'object' && completeLabResult?.value?.uuid) {
          fillSavedValue(concept.uuid, completeLabResult.value.uuid);
        } else if (isNumeric(concept) && completeLabResult?.value) {
          fillSavedValue(concept.uuid, parseFloat(completeLabResult.value as string));
        } else if (isText(concept) && completeLabResult?.value) {
          fillSavedValue(concept.uuid, completeLabResult?.value);
        } else if (isPanel(concept)) {
          concept.setMembers.forEach((member) => {
            const obs = completeLabResult.groupMembers.find((v) => v.concept.uuid === member.uuid);
            let value: ObservationValue;
            if (isCoded(member)) {
              value = typeof obs?.value === 'object' ? obs.value.uuid : obs?.value;
            } else if (isNumeric(member)) {
              value = obs?.value ? parseFloat(obs.value as string) : undefined;
            } else if (isText(member)) {
              value = obs?.value;
            }
            if (value) fillSavedValue(member.uuid, value);
          });
        }
      }
    });
  }, [conceptArray, completeLabResults, getFieldState, hasSavedResults, isEditMode, setValue]);

  useEffect(() => {
    if (
      !isRdeEnabled ||
      hasInitializedSavedDateTime ||
      (!isEditMode && !hasSavedResults) ||
      completeLabResults.length === 0
    ) {
      return;
    }

    setHasInitializedSavedDateTime(true);
    const savedDateTime = getSavedObservationDateTime(completeLabResults, order.concept.uuid);
    if (!savedDateTime) {
      setSavedDateTimeSelection(null);
      return;
    }

    const savedDate = new Date(savedDateTime);
    const { time, timeFormat } = formatRetrospectiveTime(savedDate);
    const displayedDateTime = combineRetrospectiveDateTime(savedDate, time, timeFormat);
    setSavedDateTimeSelection(displayedDateTime?.getTime() ?? null);

    if (!getFieldState('retrospectiveDate').isDirty) {
      setValue('retrospectiveDate', savedDate, { shouldDirty: false });
    }
    if (!getFieldState('retrospectiveTime').isDirty) {
      setValue('retrospectiveTime', time, { shouldDirty: false });
    }
    if (!getFieldState('retrospectiveTimeFormat').isDirty) {
      setValue('retrospectiveTimeFormat', timeFormat, { shouldDirty: false });
    }
  }, [
    completeLabResults,
    getFieldState,
    hasInitializedSavedDateTime,
    hasSavedResults,
    isEditMode,
    isRdeEnabled,
    order.concept.uuid,
    setValue,
  ]);

  if (isLoadingResultConcepts) {
    return (
      <Workspace2
        title={isEditMode ? t('editTestResults', 'Edit test results') : t('enterTestResults', 'Enter test results')}
      >
        <div className={styles.loaderContainer}>
          <InlineLoading
            className={styles.loader}
            description={t('loadingTestDetails', 'Loading test details') + '...'}
            iconDescription={t('loading', 'Loading')}
            status="active"
          />
        </div>
      </Workspace2>
    );
  }

  const saveLabResults = async (formValues: LabResultsFormValues) => {
    const { retrospectiveDate, retrospectiveTime, retrospectiveTimeFormat, ...resultValues } = formValues;
    const isEmptyForm = Object.values(resultValues).every(
      (value) => value === '' || value === null || value === undefined,
    );
    if (isEmptyForm) {
      setShowEmptyFormErrorNotification(true);
      return;
    }

    const showNotification = (kind: 'error' | 'success', message: string) => {
      showSnackbar({
        title:
          kind === 'success'
            ? t('saveLabResults', 'Save lab results')
            : t('errorSavingLabResults', 'Error saving lab results'),
        kind: kind,
        subtitle: message,
      });
    };

    const orderDiscontinuationPayload = {
      previousOrder: order.uuid,
      type: 'testorder',
      action: 'DISCONTINUE',
      careSetting: order.careSetting.uuid,
      encounter: order.encounter.uuid,
      patient: order.patient.uuid,
      concept: order.concept.uuid,
      orderer: order.orderer,
    };
    const resultsStatusPayload = {
      fulfillerStatus: 'COMPLETED',
      fulfillerComment: 'Test Results Entered',
    };
    const selectedDateTime = isRdeEnabled
      ? combineRetrospectiveDateTime(retrospectiveDate, retrospectiveTime, retrospectiveTimeFormat)
      : null;

    // Check the backend rather than the loaded results, which may not have refreshed since a failed attempt
    let savedResults = completeLabResults;
    if (!isEditMode) {
      try {
        savedResults = await fetchSavedLabResults(order, abortController);
      } catch (err) {
        showNotification('error', extractErrorMessage(err));
        return setShowEmptyFormErrorNotification(false);
      }
    }
    const completesEarlierAttempt = !isEditMode && savedResults.length > 0;
    const resultDateTimeChanged = selectedDateTime
      ? savedDateTimeSelection === null ||
        (savedDateTimeSelection === undefined
          ? getFieldState('retrospectiveDate').isDirty ||
            getFieldState('retrospectiveTime').isDirty ||
            getFieldState('retrospectiveTimeFormat').isDirty
          : selectedDateTime.getTime() !== savedDateTimeSelection)
      : false;
    const updateDateTime =
      isRdeEnabled && selectedDateTime && (isEditMode || completesEarlierAttempt)
        ? resultDateTimeChanged
          ? serializeRetrospectiveDateTime(selectedDateTime)
          : undefined
        : undefined;

    // Update the saved results, then finish completing the order if an earlier attempt did not
    if (isEditMode || completesEarlierAttempt) {
      const valuesToUpdate = Object.entries(resultValues).filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      );
      const updatedPanelUuids = new Set<string>();
      const updateTasks = valuesToUpdate.map(([conceptUuid, value]) => {
        let obs = savedResults.find((r) => r.concept.uuid === conceptUuid);
        let parentObservation: Observation | undefined;
        if (!obs) {
          for (const result of savedResults) {
            obs = result.groupMembers?.find((m) => m.concept.uuid === conceptUuid);
            if (obs) {
              parentObservation = result;
              break;
            }
          }
        }
        if (!obs) {
          return Promise.reject(new Error(`Could not find saved observation for concept ${conceptUuid}`));
        }

        const updatePromise = updateObservation(obs.uuid, {
          value,
          ...(updateDateTime && { obsDatetime: updateDateTime }),
        });
        if (updateDateTime && parentObservation && !updatedPanelUuids.has(parentObservation.uuid)) {
          updatedPanelUuids.add(parentObservation.uuid);
          return Promise.all([
            updatePromise,
            updateObservation(parentObservation.uuid, { obsDatetime: updateDateTime }),
          ]);
        }
        return updatePromise;
      });
      const updateResults = await Promise.allSettled(updateTasks);
      const failedConceptUuids = valuesToUpdate
        .filter((_, index) => updateResults[index].status === 'rejected')
        .map(([conceptUuid]) => conceptUuid);

      // Invalidate caches before closing workspace
      mutateResults();
      mutateObstreeData();

      if (failedConceptUuids.length) {
        showNotification(
          'error',
          t('couldNotSaveResultsFor', 'Could not save results for {{tests}}', {
            tests: failedConceptUuids
              .map((conceptUuid) => findConceptName(conceptArray, conceptUuid) ?? conceptUuid)
              .join(', '),
          }),
        );
        return setShowEmptyFormErrorNotification(false);
      }

      if (completesEarlierAttempt) {
        try {
          await completeOrderWithSavedResults(
            order.uuid,
            resultsStatusPayload,
            orderDiscontinuationPayload,
            abortController,
          );
        } catch (err) {
          showNotification('error', extractErrorMessage(err));
          return setShowEmptyFormErrorNotification(false);
        }

        mutateOrderData();
        invalidateLabOrders?.();
      }

      closeWorkspace({ discardUnsavedChanges: true });
      showNotification(
        'success',
        t('successfullySavedLabResults', 'Lab results for {{orderNumber}} have been successfully updated', {
          orderNumber: order?.orderNumber,
        }),
      );

      return setShowEmptyFormErrorNotification(false);
    }

    // Handle Creation logic

    // Set the observation status to 'FINAL' as we're not capturing it in the form
    const obsDatetime = isRdeEnabled && selectedDateTime ? serializeRetrospectiveDateTime(selectedDateTime) : undefined;
    const obsPayload = createCompositeObservationPayload(conceptArray, order, resultValues, 'FINAL', obsDatetime);

    try {
      await updateOrderResult(
        order.uuid,
        order.encounter.uuid,
        obsPayload,
        resultsStatusPayload,
        orderDiscontinuationPayload,
        abortController,
      );

      // Invalidate all caches before closing workspace
      mutateOrderData();
      mutateResults();
      invalidateLabOrders?.();
      mutateObstreeData();

      closeWorkspace({ discardUnsavedChanges: true });
      showNotification(
        'success',
        t('successfullySavedLabResults', 'Lab results for {{orderNumber}} have been successfully updated', {
          orderNumber: order?.orderNumber,
        }),
      );
    } catch (err) {
      // Refetch the saved results so the form fills in anything the failed attempt saved
      mutateResults();
      showNotification('error', extractErrorMessage(err));
    } finally {
      setShowEmptyFormErrorNotification(false);
    }
  };

  return (
    <Workspace2
      title={isEditMode ? t('editTestResults', 'Edit test results') : t('enterTestResults', 'Enter test results')}
      hasUnsavedChanges={isDirty}
    >
      {shouldShowPatientBanner && hasPatientBannerData(patient) && patientUuid && (
        <ExtensionSlot name="patient-header-slot" state={{ patient, patientUuid, hideActionsOverflow: true }} />
      )}
      <Form className={styles.form} onSubmit={handleSubmit(saveLabResults)}>
        <Layer level={isTablet ? 1 : 0}>
          <div className={styles.grid}>
            {conceptArray?.length > 0 && (
              <Stack gap={5}>
                {!isLoading ? (
                  conceptArray.map((c) => (
                    <ResultFormField
                      key={c.uuid}
                      defaultValue={completeLabResults.find((r) => r.concept.uuid === c.uuid)}
                      concept={c}
                      control={control as unknown as Control<Record<string, unknown>>}
                    />
                  ))
                ) : (
                  <InlineLoading description={t('loadingInitialValues', 'Loading initial values') + '...'} />
                )}
                {isRdeEnabled && (
                  <div className={styles.retrospectiveFields}>
                    <h4 className={styles.heading}>{t('resultDateAndTime', 'Result date and time')}</h4>
                    <Controller
                      name="retrospectiveDate"
                      control={control}
                      render={({ field, fieldState }) => (
                        <ResponsiveWrapper>
                          <OpenmrsDatePicker
                            value={field.value ?? null}
                            onChange={(value) => {
                              field.onChange(value ?? null);
                              void trigger('retrospectiveTime');
                            }}
                            onBlur={field.onBlur}
                            id="lab-result-date"
                            labelText={t('date', 'Date')}
                            invalid={Boolean(fieldState.error?.message)}
                            invalidText={fieldState.error?.message}
                            minDate={
                              order.dateActivated ? dayjs(order.dateActivated).startOf('day').toDate() : undefined
                            }
                            maxDate={new Date()}
                          />
                        </ResponsiveWrapper>
                      )}
                    />
                    <ResponsiveWrapper>
                      <Controller
                        name="retrospectiveTime"
                        control={control}
                        render={({ field, fieldState }) => (
                          <TimePicker
                            id="lab-result-time"
                            labelText={t('time', 'Time')}
                            pattern="^(0[1-9]|1[0-2]):([0-5][0-9])$"
                            value={field.value ?? ''}
                            onBlur={field.onBlur}
                            onChange={(event) => field.onChange(event.target.value)}
                            invalid={Boolean(fieldState.error?.message || errors.retrospectiveTimeFormat?.message)}
                            invalidText={fieldState.error?.message ?? errors.retrospectiveTimeFormat?.message}
                          >
                            <Controller
                              name="retrospectiveTimeFormat"
                              control={control}
                              render={({ field: formatField }) => (
                                <TimePickerSelect
                                  id="lab-result-time-format"
                                  aria-label={t('timeFormat', 'Time format')}
                                  value={formatField.value ?? ''}
                                  onChange={(event) => {
                                    formatField.onChange(event.target.value);
                                    void trigger('retrospectiveTime');
                                  }}
                                >
                                  <SelectItem value="" text="" />
                                  <SelectItem value="AM" text={t('AM', 'AM')} />
                                  <SelectItem value="PM" text={t('PM', 'PM')} />
                                </TimePickerSelect>
                              )}
                            />
                          </TimePicker>
                        )}
                      />
                    </ResponsiveWrapper>
                  </div>
                )}
                {canUseResultEntryAddTests && (
                  <div className={orderStyles.orderBasketContainer}>
                    <div className={styles.heading}>
                      <span>{t('addOrderTests', 'Add Tests to this order')}</span>
                    </div>
                    <ExtensionSlot
                      className={classNames(orderStyles.orderBasketSlot, {
                        [orderStyles.orderBasketSlotTablet]: isTablet,
                      })}
                      name="result-order-basket-slot"
                      state={extensionProps}
                    />
                  </div>
                )}

                {canUseResultEntryAddTests && orders?.length > 0 && (
                  <div className={orderStyles.orderBasketContainer}>
                    <ButtonSet className={styles.buttonSet}>
                      <Button size="sm" className={styles.actionButton} kind="secondary" onClick={handleCancel}>
                        {t('cancelOrder', 'Cancel order')}
                      </Button>
                      <Button
                        className={styles.actionButton}
                        kind="primary"
                        onClick={handleSave}
                        size="sm"
                        disabled={
                          isSavingOrders ||
                          !orders?.length ||
                          orders?.some(({ isOrderIncomplete }) => isOrderIncomplete)
                        }
                      >
                        {isSavingOrders ? (
                          <InlineLoading description={t('saving', 'Saving') + '...'} />
                        ) : (
                          <span>{t('saveTests', 'Save Tests')}</span>
                        )}
                      </Button>
                    </ButtonSet>
                  </div>
                )}
              </Stack>
            )}
            {showEmptyFormErrorNotification && (
              <InlineNotification
                className={styles.emptyFormError}
                lowContrast
                title={t('error', 'Error')}
                subtitle={t('pleaseFillField', 'Please fill at least one field') + '.'}
              />
            )}
          </div>
        </Layer>

        <ButtonSet
          className={classNames({
            [styles.tablet]: isTablet,
            [styles.desktop]: !isTablet,
          })}
        >
          <Button className={styles.button} kind="secondary" disabled={isSubmitting} onClick={() => closeWorkspace()}>
            {t('discard', 'Discard')}
          </Button>
          <Button
            className={styles.button}
            kind="primary"
            disabled={isSubmitting || Object.keys(errors).length > 0}
            type="submit"
          >
            {isSubmitting ? (
              <InlineLoading description={t('saving', 'Saving') + '...'} />
            ) : (
              t('saveAndClose', 'Save and close')
            )}
          </Button>
        </ButtonSet>
      </Form>
    </Workspace2>
  );
};

export default LabResultsForm;
