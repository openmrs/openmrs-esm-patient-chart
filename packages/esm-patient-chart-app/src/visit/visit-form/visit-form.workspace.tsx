import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import {
  Button,
  ButtonSet,
  ContentSwitcher,
  Form,
  FormGroup,
  InlineLoading,
  InlineNotification,
  RadioButton,
  RadioButtonGroup,
  Row,
  Stack,
  Switch,
} from '@carbon/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Extension,
  ExtensionSlot,
  saveVisit,
  showSnackbar,
  updateVisit,
  useConfig,
  useEmrConfiguration,
  useLayoutType,
  useVisit,
  useVisitTypes,
  Workspace2,
  type AssignedExtension,
  type NewVisitPayload,
  type Visit,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import {
  type DeprecatedPatientWorkspaceProps,
  extractErrorMessage,
  getPatientAndVisitProps,
  hasPatientBannerData,
  invalidateVisitAndEncounterData,
  type PatientBannerGroupProps,
  type PatientWorkspaceWindowProps,
  useActivePatientEnrollment,
  usePatientChartStore,
  usePatientForBanner,
  useShowPatientBanner,
} from '@openmrs/esm-patient-common-lib';
import { MemoizedRecommendedVisitType } from './recommended-visit-type.component';
import {
  convertToDate,
  createVisitAttribute,
  deleteVisitAttribute,
  updateVisitAttribute,
  useAllowOverlappingVisits,
  useEarliestAllowedVisitStartDate,
  useVisitFormCallbacks,
  useVisitFormSchemaAndDefaultValues,
  visitStatuses,
  type VisitFormCallbacks,
  type VisitFormData,
} from './visit-form.resource';
import { type ChartConfig } from '../../config-schema';
import { isPatientDeceased } from '../../utils';
import { useVisitAttributeTypes } from '../hooks/useVisitAttributeType';
import BaseVisitType from './base-visit-type.component';
import LocationSelector from './location-selector.component';
import VisitAttributeTypeFields from './visit-attribute-type.component';
import VisitDateTimeSection from './visit-date-time.component';
import styles from './visit-form.scss';

interface VisitAttribute {
  attributeType: string;
  value: string;
}

/**
 * Extra visit information provided by extensions via the extra-visit-attribute-slot.
 * Extensions can use this to add custom attributes to visits.
 */
export interface ExtraVisitInfo {
  /**
   * Optional callback that extensions can provide to perform additional
   * work after the visit is created/updated (e.g. creating a bill).
   * Called after visit creation succeeds and before the workspace closes.
   * May return a Promise; it will be awaited before closing the workspace.
   */
  handleCreateExtraVisitInfo?: () => void | Promise<void>;
  /**
   * Array of visit attributes to be included in the visit payload.
   * Each attribute must have an attributeType (UUID) and a value (string).
   *
   * Note: These attributes are only included when creating a new visit.
   * They are not used when editing an existing visit because the backend
   * rejects inline attribute updates with a maxOccurs violation, and
   * these entries lack the UUIDs needed for update/delete operations.
   */
  attributes?: Array<VisitAttribute>;
}

export type VisitFormProps = {
  /**
   * A unique string identifying where the visit form is opened from.
   * This string is passed into various extensions within the form to
   * affect how / if they should be rendered.
   */
  openedFrom: string;
  /**
   * Called after the visit is saved and set as the patient chart's active visit.
   */
  onVisitStarted?: (visit: Visit) => void;
} & DeprecatedPatientWorkspaceProps;

/**
 * Window props of the visit form. Unlike for the other workspaces, `visitContext` is not the visit the
 * user is working in but the visit to edit: omit it (or pass null) to start a new visit.
 */
export type VisitFormWindowProps = Partial<PatientWorkspaceWindowProps>;

/**
 * This form is used for starting a new visit and for editing an existing visit.
 *
 * It takes the patient (and the visit to edit) from its window props, not from group props, so it can
 * be used both inside and outside the patient chart. Callers that have not migrated yet may still pass
 * `patient`, `patientUuid` and `visitContext` as (deprecated) workspace props; window props win.
 */
const VisitForm: React.FC<Workspace2DefinitionProps<VisitFormProps, VisitFormWindowProps, PatientBannerGroupProps>> = ({
  closeWorkspace,
  workspaceProps,
  windowProps,
  groupProps,
}) => {
  const { openedFrom, onVisitStarted: onVisitStartedCallback } = workspaceProps;
  const showPatientBanner = useShowPatientBanner(groupProps);
  const {
    patient: patientProp,
    patientUuid,
    visitContext: visitToEdit,
  } = getPatientAndVisitProps(windowProps, workspaceProps);
  const patient = usePatientForBanner(patientProp, patientUuid);
  const isDeceased = isPatientDeceased(patient);
  const showWorkspacePatientHeader = Boolean(showPatientBanner && hasPatientBannerData(patient) && patientUuid);
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const config = useConfig<ChartConfig>();
  const { emrConfiguration } = useEmrConfiguration();
  const [visitTypeContentSwitcherIndex, setVisitTypeContentSwitcherIndex] = useState(
    config.showRecommendedVisitTypeTab ? 0 : 1,
  );
  const visitHeaderSlotState = useMemo(() => ({ patientUuid, patient }), [patientUuid, patient]);
  const { activePatientEnrollment, isLoading } = useActivePatientEnrollment(patientUuid);
  const { activeVisit, isLoading: isLoadingVisit, mutate: mutateActiveVisit } = useVisit(patientUuid);
  const { allowOverlappingVisits, isLoading: isLoadingOverlapSetting } = useAllowOverlappingVisits();

  const { mutate: globalMutate } = useSWRConfig();
  // Outside the patient chart, the store has no entry for this patient and `setActiveVisit` does nothing
  const { setActiveVisit } = usePatientChartStore(patientUuid);

  const onVisitStarted = useCallback(
    (visit: Visit) => {
      // For visit creation, we need to update:
      // 1. Current visit data (for critical components like visit summary, action buttons)
      // 2. Visit history table (for the paginated visit list)
      mutateActiveVisit();
      // The chart's store only holds the patient's active visit. Editing a visit (possibly a past one)
      // or creating an already-ended past visit must not put that visit in the store: it could overwrite
      // the real active visit, or make `useStartVisitIfNeeded` skip the start-visit prompt, until the
      // refresh above completes. The refresh keeps the store in sync for those cases.
      if (!visitToEdit && !visit.stopDatetime) {
        setActiveVisit?.(visit);
      }
      onVisitStartedCallback?.(visit);
    },
    [mutateActiveVisit, onVisitStartedCallback, setActiveVisit, visitToEdit],
  );
  const allVisitTypes = useVisitTypes();
  const { earliestAllowedStartDate, isLoading: isLoadingBirthdateCheck } =
    useEarliestAllowedVisitStartDate(patientUuid);

  const [isVisitSaved, setIsVisitSaved] = useState(false);
  const [errorFetchingResources, setErrorFetchingResources] = useState<{
    blockSavingForm: boolean;
  } | null>(null);
  const { visitAttributeTypes } = useVisitAttributeTypes();
  const [visitFormCallbacks, setVisitFormCallbacks] = useVisitFormCallbacks();
  const [extraVisitInfo, setExtraVisitInfo] = useState<ExtraVisitInfo | null>(null);
  const {
    visitFormSchema,
    defaultValues,
    firstEncounterDateTime,
    lastEncounterDateTime,
    latestAllowedEndDate,
    isDeceasedPastVisitOnly,
  } = useVisitFormSchemaAndDefaultValues(visitToEdit, earliestAllowedStartDate, isDeceased, patient?.deceasedDateTime);

  const methods = useForm<VisitFormData>({
    mode: 'all',
    resolver: zodResolver(visitFormSchema),
    defaultValues,
  });

  const {
    handleSubmit,
    control,
    getValues,
    setValue,
    formState: { errors, isDirty, isSubmitting },
    reset,
  } = methods;

  const visitStatus = useWatch({ control, name: 'visitStatus' });
  const hasActiveVisitConflict = !visitToEdit && visitStatus !== 'past' && !!activeVisit && !allowOverlappingVisits;

  // default values are cached so form needs to be reset when they change (e.g. when default visit location finishes loading)
  useEffect(() => {
    reset(defaultValues, {
      keepDirty: true,
      keepDirtyValues: true,
      keepErrors: true,
      keepTouched: true,
    });
  }, [defaultValues, reset]);

  useEffect(() => {
    if (isDeceasedPastVisitOnly && getValues('visitStatus') !== 'past') {
      setValue('visitStatus', 'past', { shouldValidate: true });
    }
  }, [isDeceasedPastVisitOnly, getValues, setValue]);

  const handleVisitAttributes = useCallback(
    (visitAttributes: { [p: string]: string }, visitUuid: string) => {
      const existingVisitAttributeTypes =
        visitToEdit?.attributes?.map((attribute) => attribute.attributeType.uuid) || [];

      const promises = [];

      for (const [attributeType, value] of Object.entries(visitAttributes)) {
        if (attributeType && existingVisitAttributeTypes.includes(attributeType)) {
          const attributeToEdit = visitToEdit.attributes.find((attr) => attr.attributeType.uuid === attributeType);

          if (attributeToEdit) {
            // continue to next attribute if the previous value is same as new value
            const isSameValue =
              typeof attributeToEdit.value === 'object'
                ? attributeToEdit.value.uuid === value
                : attributeToEdit.value === value;

            if (isSameValue) {
              continue;
            }

            if (value) {
              // Update attribute with new value
              promises.push(
                updateVisitAttribute(visitUuid, attributeToEdit.uuid, value).catch((error) => {
                  showSnackbar({
                    title: t('errorUpdatingVisitAttribute', 'Error updating the {{attributeName}} visit attribute', {
                      attributeName: attributeToEdit.attributeType.display,
                    }),
                    kind: 'error',
                    isLowContrast: false,
                    subtitle: extractErrorMessage(error),
                  });
                  return Promise.reject(error); // short-circuit promise chain
                }),
              );
            } else {
              // Delete attribute if no value is provided
              promises.push(
                deleteVisitAttribute(visitUuid, attributeToEdit.uuid).catch((error) => {
                  showSnackbar({
                    title: t('errorDeletingVisitAttribute', 'Error deleting the {{attributeName}} visit attribute', {
                      attributeName: attributeToEdit.attributeType.display,
                    }),
                    kind: 'error',
                    isLowContrast: false,
                    subtitle: extractErrorMessage(error),
                  });
                  return Promise.reject(error); // short-circuit promise chain
                }),
              );
            }
          }
        } else {
          if (value) {
            promises.push(
              createVisitAttribute(visitUuid, attributeType, value).catch((error) => {
                showSnackbar({
                  title: t('errorCreatingVisitAttribute', 'Error creating the {{attributeName}} visit attribute', {
                    attributeName: visitAttributeTypes?.find((type) => type.uuid === attributeType)?.display,
                  }),
                  kind: 'error',
                  isLowContrast: false,
                  subtitle: extractErrorMessage(error),
                });
                return Promise.reject(error); // short-circuit promise chain
              }),
            );
          }
        }
      }

      return Promise.all(promises);
    },
    [visitToEdit, t, visitAttributeTypes],
  );

  const onSubmit = useCallback(
    async (data: VisitFormData) => {
      const {
        visitStatus,
        visitStartTimeFormat,
        visitStartDate,
        visitLocation,
        visitStartTime,
        visitType,
        visitAttributes,
        visitStopDate,
        visitStopTime,
        visitStopTimeFormat,
      } = data;

      const { handleCreateExtraVisitInfo, attributes: extraAttributes } = extraVisitInfo ?? {};
      const hasStartTime = ['ongoing', 'past'].includes(visitStatus);
      const hasStopTime = 'past' === visitStatus;
      const startDatetime = convertToDate(visitStartDate, visitStartTime, visitStartTimeFormat);
      const stopDatetime = convertToDate(visitStopDate, visitStopTime, visitStopTimeFormat);

      // For new visits, include attributes in the payload for atomic creation (avoids orphaned visits).
      // For edits, attributes are managed separately (backend rejects inline updates with maxOccurs).
      const formAttributes = !visitToEdit
        ? Object.entries(visitAttributes)
            .filter(([, value]) => value)
            .map(([attributeType, value]) => ({ attributeType, value }))
        : [];

      // Deduplicate by attributeType, with form attributes taking precedence over extra attributes
      const formAttributeTypes = new Set(formAttributes.map((attr) => attr.attributeType));
      const deduplicatedExtraAttributes = (extraAttributes ?? []).filter(
        (attr) => attr?.attributeType && !formAttributeTypes.has(attr.attributeType),
      );

      const inlineAttributes = !visitToEdit
        ? [...formAttributes, ...deduplicatedExtraAttributes].filter(
            (attr) => attr?.attributeType?.length > 0 && attr?.value?.length > 0,
          )
        : [];

      let payload: NewVisitPayload = {
        visitType: visitType,
        location: visitLocation?.uuid,
        startDatetime: hasStartTime ? startDatetime : null,
        stopDatetime: hasStopTime ? stopDatetime : null,
        // The request throws 400 (Bad request) error when the patient is passed in the update payload for existing visit
        ...(!visitToEdit && { patient: patientUuid }),
        ...(inlineAttributes.length > 0 && { attributes: inlineAttributes }),
      };

      const isAddingPastVisit = !visitToEdit && (isDeceased || visitStatus === 'past');
      const abortController = new AbortController();
      const visitRequest = visitToEdit?.uuid
        ? updateVisit(visitToEdit?.uuid, payload, abortController)
        : saveVisit(payload, abortController);

      await visitRequest
        .then((response) => {
          showSnackbar({
            isLowContrast: true,
            kind: 'success',
            subtitle: !visitToEdit
              ? isAddingPastVisit
                ? t('pastVisitAddedSuccessfully', '{{visit}} added successfully', {
                    visit: response?.data?.visitType?.display ?? t('pastVisit', 'Past visit'),
                  })
                : t('visitStartedSuccessfully', '{{visit}} started successfully', {
                    visit: response?.data?.visitType?.display ?? t('visit', 'Visit'),
                  })
              : t('visitDetailsUpdatedSuccessfully', '{{visit}} updated successfully', {
                  visit: response?.data?.visitType?.display ?? t('pastVisit', 'Past visit'),
                }),
            title: !visitToEdit
              ? isAddingPastVisit
                ? t('pastVisitAdded', 'Past visit added')
                : t('visitStarted', 'Visit started')
              : t('visitDetailsUpdated', 'Visit details updated'),
          });
          return response;
        })
        .catch((error) => {
          showSnackbar({
            title: !visitToEdit
              ? isAddingPastVisit
                ? t('errorAddingPastVisit', 'Error adding past visit')
                : t('startVisitError', 'Error starting visit')
              : t('errorUpdatingVisitDetails', 'Error updating visit details'),
            kind: 'error',
            isLowContrast: false,
            subtitle: extractErrorMessage(error),
          });
          return Promise.reject(error); // short-circuit promise chain
        })
        .then(async (response) => {
          // now that visit is created / updated, we run post-submit actions
          // to update visit attributes or any other OnVisitCreatedOrUpdated actions
          const visit = response.data;
          setIsVisitSaved(true);

          // Use targeted SWR invalidation instead of global mutateVisit
          // This will invalidate visit history and encounter tables for this patient,
          // and the current visit, which is the visit in the patient chart store
          invalidateVisitAndEncounterData(globalMutate, patientUuid);

          const visitAttributesRequest = visitToEdit
            ? handleVisitAttributes(visitAttributes, response.data.uuid).then((visitAttributesResponses) => {
                if (visitAttributesResponses.length > 0) {
                  showSnackbar({
                    isLowContrast: true,
                    kind: 'success',
                    title: t(
                      'additionalVisitInformationUpdatedSuccessfully',
                      'Additional visit information updated successfully',
                    ),
                  });
                }
              })
            : Promise.resolve();

          const onVisitCreatedOrUpdatedRequests = [...visitFormCallbacks.values()].map((callbacks) =>
            callbacks.onVisitCreatedOrUpdated(visit),
          );

          await Promise.all([visitAttributesRequest, ...onVisitCreatedOrUpdatedRequests]);
          await handleCreateExtraVisitInfo?.();
          await closeWorkspace({ discardUnsavedChanges: true });
          onVisitStarted?.(visit);
        })
        .catch(() => {
          // do nothing, this catches any reject promises used for short-circuiting
        });
    },
    [
      closeWorkspace,
      extraVisitInfo,
      globalMutate,
      handleVisitAttributes,
      isDeceased,
      onVisitStarted,
      patientUuid,
      t,
      visitFormCallbacks,
      visitToEdit,
    ],
  );

  return (
    <Workspace2
      title={
        visitToEdit
          ? t('editVisit', 'Edit visit')
          : isDeceased
            ? t('addPastVisit', 'Add past visit')
            : t('startVisitWorkspaceTitle', 'Start a visit')
      }
      hasUnsavedChanges={isDirty && !isVisitSaved}
    >
      <FormProvider {...methods}>
        <Form className={styles.form} onSubmit={handleSubmit(onSubmit)} data-openmrs-role="Start Visit Form">
          {errorFetchingResources && (
            <InlineNotification
              kind={errorFetchingResources?.blockSavingForm ? 'error' : 'warning'}
              lowContrast
              className={styles.inlineNotification}
              title={t('partOfFormDidntLoad', 'Part of the form did not load')}
              subtitle={t('refreshToTryAgain', 'Please refresh to try again')}
            />
          )}
          <div>
            {showWorkspacePatientHeader && (
              <Row className={styles.headerGridRow}>
                <ExtensionSlot
                  name="visit-form-header-slot"
                  className={styles.dataGridRow}
                  state={visitHeaderSlotState}
                />
              </Row>
            )}
            <Stack gap={4} className={styles.container}>
              {!isDeceasedPastVisitOnly && (
                <section>
                  <FormGroup legendText={t('theVisitIs', 'The visit is')}>
                    <Controller
                      name="visitStatus"
                      control={control}
                      render={({ field: { onChange, value } }) => {
                        const validVisitStatuses = visitToEdit ? ['ongoing', 'past'] : visitStatuses;
                        const idx = validVisitStatuses.indexOf(value);
                        const selectedIndex = idx >= 0 ? idx : 0;

                        // For some reason, Carbon throws NPE when trying to conditionally
                        // render a <Switch> component
                        return visitToEdit ? (
                          <ContentSwitcher
                            selectedIndex={selectedIndex}
                            onChange={({ name }) => onChange(name)}
                            size="md"
                          >
                            <Switch name="ongoing">{t('ongoing', 'Ongoing')}</Switch>
                            <Switch name="past">{t('ended', 'Ended')}</Switch>
                          </ContentSwitcher>
                        ) : (
                          <ContentSwitcher
                            selectedIndex={selectedIndex}
                            onChange={({ name }) => onChange(name)}
                            size="md"
                          >
                            <Switch name="new">{t('new', 'New')}</Switch>
                            <Switch name="ongoing">{t('ongoing', 'Ongoing')}</Switch>
                            <Switch name="past">{t('inThePast', 'In the past')}</Switch>
                          </ContentSwitcher>
                        );
                      }}
                    />
                  </FormGroup>
                </section>
              )}
              {hasActiveVisitConflict && (
                <InlineNotification
                  className={styles.inlineNotification}
                  kind="info"
                  lowContrast
                  title={t('activeVisitExists', 'This patient already has an active visit')}
                  subtitle={t('endActiveVisitFirst', 'You must end the current visit before starting a new one.')}
                />
              )}
              {!hasActiveVisitConflict && (
                <>
                  <VisitDateTimeSection
                    {...{ control, firstEncounterDateTime, lastEncounterDateTime }}
                    earliestStartDate={earliestAllowedStartDate?.getTime()}
                    latestEndDate={latestAllowedEndDate?.getTime()}
                  />
                  {/* Upcoming appointments. This get shown when config.showUpcomingAppointments is true. */}
                  {config.showUpcomingAppointments && (
                    <section>
                      <div className={styles.sectionField}>
                        <VisitFormExtensionSlot
                          name="visit-form-top-slot"
                          patientUuid={patientUuid}
                          visitFormOpenedFrom={openedFrom}
                          setVisitFormCallbacks={setVisitFormCallbacks}
                        />
                      </div>
                    </section>
                  )}

                  {/* This field lets the user select a location for the visit. The location is required for the visit to be saved. Defaults to the active session location */}
                  <LocationSelector control={control} />

                  {/* Lists available program types. This feature is dependent on the `showRecommendedVisitTypeTab` config being set
                to true. */}
                  {config.showRecommendedVisitTypeTab && (
                    <section>
                      <h1 className={styles.sectionTitle}>{t('program', 'Program')}</h1>
                      <FormGroup
                        legendText={t('selectProgramType', 'Select program type')}
                        className={styles.sectionField}
                      >
                        <Controller
                          name="programType"
                          control={control}
                          render={({ field: { onChange } }) => (
                            <RadioButtonGroup
                              orientation="vertical"
                              onChange={(uuid: string) =>
                                onChange(activePatientEnrollment.find(({ program }) => program.uuid === uuid)?.uuid)
                              }
                              name="program-type-radio-group"
                            >
                              {activePatientEnrollment.map(({ uuid, display, program }) => (
                                <RadioButton
                                  key={uuid}
                                  className={styles.radioButton}
                                  id={uuid}
                                  labelText={display}
                                  value={program.uuid}
                                />
                              ))}
                            </RadioButtonGroup>
                          )}
                        />
                      </FormGroup>
                    </section>
                  )}

                  {/* Lists available visit types if no atFacilityVisitType enabled. The content switcher only gets shown when recommended visit types are enabled */}
                  {!emrConfiguration?.atFacilityVisitType && (
                    <section>
                      <h1 className={styles.sectionTitle}>{t('visitType_title', 'Visit Type')}</h1>
                      <div className={styles.sectionField}>
                        {config.showRecommendedVisitTypeTab ? (
                          <>
                            <ContentSwitcher
                              selectedIndex={visitTypeContentSwitcherIndex}
                              onChange={({ index }) => setVisitTypeContentSwitcherIndex(index)}
                              size="md"
                            >
                              <Switch name="recommended">{t('recommended', 'Recommended')}</Switch>
                              <Switch name="all">{t('all', 'All')}</Switch>
                            </ContentSwitcher>
                            {visitTypeContentSwitcherIndex === 0 && !isLoading && (
                              <MemoizedRecommendedVisitType
                                patientUuid={patientUuid}
                                patientProgramEnrollment={(() => {
                                  return activePatientEnrollment?.find(
                                    ({ program }) => program.uuid === getValues('programType'),
                                  );
                                })()}
                                locationUuid={getValues('visitLocation')?.uuid}
                              />
                            )}
                            {visitTypeContentSwitcherIndex === 1 && <BaseVisitType visitTypes={allVisitTypes} />}
                          </>
                        ) : (
                          // Defaults to showing all possible visit types if recommended visits are not enabled
                          <BaseVisitType visitTypes={allVisitTypes} />
                        )}
                      </div>

                      {errors?.visitType && (
                        <section>
                          <div className={styles.sectionField}>
                            <InlineNotification
                              role="alert"
                              style={{ margin: '0', minWidth: '100%' }}
                              kind="error"
                              lowContrast={true}
                              title={t('missingVisitType', 'Missing visit type')}
                              subtitle={t('selectVisitType', 'Please select a Visit Type')}
                            />
                          </div>
                        </section>
                      )}
                    </section>
                  )}

                  <ExtensionSlot state={{ patientUuid, setExtraVisitInfo }} name="extra-visit-attribute-slot" />

                  {/* Visit type attribute fields. These get shown when visit attribute types are configured */}
                  <section>
                    <h1 className={styles.sectionTitle}>{isTablet && t('visitAttributes', 'Visit attributes')}</h1>
                    <div className={styles.sectionField}>
                      <VisitAttributeTypeFields setErrorFetchingResources={setErrorFetchingResources} />
                    </div>
                  </section>

                  {/* Queue location and queue fields. These get shown when config.showServiceQueueFields is true,
                      or when the form is opened from the queues app */}
                  <section>
                    <div className={styles.sectionField}>
                      <VisitFormExtensionSlot
                        name="visit-form-bottom-slot"
                        patientUuid={patientUuid}
                        visitFormOpenedFrom={openedFrom}
                        setVisitFormCallbacks={setVisitFormCallbacks}
                      />
                    </div>
                  </section>
                </>
              )}
            </Stack>
          </div>
          <ButtonSet
            className={classNames(styles.buttonSet, {
              [styles.tablet]: isTablet,
              [styles.desktop]: !isTablet,
            })}
          >
            <Button className={styles.button} kind="secondary" onClick={() => closeWorkspace()}>
              {t('discard', 'Discard')}
            </Button>
            <Button
              className={styles.button}
              disabled={
                isSubmitting ||
                isLoadingVisit ||
                isLoadingBirthdateCheck ||
                isLoadingOverlapSetting ||
                errorFetchingResources?.blockSavingForm ||
                hasActiveVisitConflict
              }
              kind="primary"
              type="submit"
            >
              {isSubmitting ? (
                <InlineLoading
                  className={styles.spinner}
                  description={
                    visitToEdit
                      ? t('updatingVisit', 'Updating visit') + '...'
                      : isDeceased
                        ? t('addingPastVisit', 'Adding past visit') + '...'
                        : t('startingVisit', 'Starting visit') + '...'
                  }
                />
              ) : (
                <span>
                  {visitToEdit
                    ? t('updateVisit', 'Update visit')
                    : isDeceased
                      ? t('addPastVisit', 'Add past visit')
                      : t('startVisit', 'Start visit')}
                </span>
              )}
            </Button>
          </ButtonSet>
        </Form>
      </FormProvider>
    </Workspace2>
  );
};

interface VisitFormExtensionSlotProps {
  name: string;
  patientUuid: string;
  visitFormOpenedFrom: string;
  setVisitFormCallbacks: React.Dispatch<React.SetStateAction<Map<string, VisitFormCallbacks>>>;
}

type VisitFormExtensionState = {
  patientUuid: string;

  /**
   * This function allows an extension to register callbacks for visit form submission.
   * This callbacks can be used to make further requests. The callbacks should handle its own UI notification
   * on success / failure, and its returned Promise MUST resolve on success and MUST reject on failure.
   * @param callback
   * @returns
   */
  setVisitFormCallbacks(callbacks: VisitFormCallbacks);

  visitFormOpenedFrom: string;
  patientChartConfig: ChartConfig;
};

const VisitFormExtensionSlot: React.FC<VisitFormExtensionSlotProps> = React.memo(
  ({ name, patientUuid, visitFormOpenedFrom, setVisitFormCallbacks }) => {
    const config = useConfig<ChartConfig>();

    return (
      <ExtensionSlot name={name}>
        {(extension: AssignedExtension) => {
          const state: VisitFormExtensionState = {
            patientUuid,
            setVisitFormCallbacks: (callbacks) => {
              setVisitFormCallbacks((old) => {
                return new Map(old).set(extension.id, callbacks);
              });
            },
            visitFormOpenedFrom,
            patientChartConfig: config,
          };
          return <Extension state={state} />;
        }}
      </ExtensionSlot>
    );
  },
);

export default VisitForm;
