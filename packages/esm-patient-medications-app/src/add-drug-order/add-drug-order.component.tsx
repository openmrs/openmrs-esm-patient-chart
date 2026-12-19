import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '@carbon/react';
import {
  ExtensionSlot,
  SearchIcon,
  ListCheckedIcon,
  showSnackbar,
  useConfig,
  type Visit,
  type Workspace2DefinitionProps,
  useLayoutType,
  Workspace2,
} from '@openmrs/esm-framework';
import {
  type DrugOrderBasketItem,
  postOrder,
  showOrderSuccessToast,
  useMutatePatientOrders,
  useOrderBasket,
  WorkspaceBackButton,
} from '@openmrs/esm-patient-common-lib';

import { type ConfigObject } from '../config-schema';
import { prepMedicationOrderPostData, useMedicationOrders } from '../api/api';
import { ordersEqual } from './drug-search/helpers';
import { useConceptSets } from './drug-search/drug-search.resource';
import { DrugOrderForm } from './drug-order-form.component';
import DrugBrowse from './drug-search/drug-browse.component';
import DrugSearch from './drug-search/drug-search.component';
import styles from './add-drug-order.scss';

export interface AddDrugOrderWorkspaceAdditionalProps {}

export interface AddDrugOrderProps {
  /**
   * The order basket item to edit. Note that this can either be an existing order that has
   * already been saved to the backend, or a new pending order in the frontend order basket.
   */
  initialOrder?: DrugOrderBasketItem;

  /**
   * This field should only be supplied for an existing order saved to the backend
   */
  orderToEditOrdererUuid?: string;

  /**
   * Optional starting value for the drug search term.
   */
  initialSearchTerm?: string;

  patient: fhir.Patient;
  patientUuid: string;
  visitContext: Visit;
  closeWorkspace: Workspace2DefinitionProps['closeWorkspace'];
  showPatientBanner?: boolean;

  /**
   * Optional launcher for the allergy form, provided when this workspace runs outside the patient
   * chart. Forwarded to the allergy "+" affordance so it opens the form in the host's workspace
   * group rather than the chart's.
   */
  launchAllergyForm?: () => void;
}

/**
 * This workspace displays the drug order form for adding or editing a drug order.
 * On form submission, it saves the drug order to the (frontend) order basket.
 * For a form that submits the drug order directly on submit,
 * see fill-prescription-form.workspace.tsx
 */
const AddDrugOrder: React.FC<AddDrugOrderProps> = ({
  initialOrder,
  orderToEditOrdererUuid,
  initialSearchTerm,
  patient,
  patientUuid,
  visitContext,
  closeWorkspace,
  showPatientBanner: showPatientBannerProp,
  launchAllergyForm,
}) => {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const showPatientBanner = showPatientBannerProp ?? isTablet;
  const { orders, setOrders, clearOrders } = useOrderBasket<DrugOrderBasketItem>(
    patient,
    'medications',
    prepMedicationOrderPostData,
  );
  const [currentOrder, setCurrentOrder] = useState(initialOrder);
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm ?? '');
  const isEditingExistingOrder = currentOrder?.action === 'REVISE' || initialOrder != null;
  const { mutate: mutateOrders } = useMutatePatientOrders(patientUuid);

  const { drugCategoryConceptSets } = useConfig<ConfigObject>();

  const {
    conceptSets,
    isLoading: isLoadingConceptSets,
    error: conceptSetsError,
  } = useConceptSets(drugCategoryConceptSets);

  // Fetch active + scheduled drug orders once at this level so all children
  // (search results, browse, favorites list) share the same SWR cache entry.
  // useMedicationOrders applies the configured drugOrderTypeUUID filter, which
  // avoids the HTTP 400 that occurs when drugCustomRepresentation is requested
  // for non-drug order types (e.g. TestOrder).
  const {
    activeOrders,
    futureOrders,
    isLoading: isOrdersLoading,
    error: ordersError,
  } = useMedicationOrders(patientUuid);
  const prescribedDrugUuids = useMemo(
    () =>
      new Set(
        activeOrders
          .concat(futureOrders)
          .map((o) => o?.drug?.uuid)
          .filter(Boolean) as string[],
      ),
    [activeOrders, futureOrders],
  );

  const openOrderForm = useCallback(
    (searchResult: DrugOrderBasketItem) => {
      const existingOrder = orders.find((order) => ordersEqual(order, searchResult));
      if (existingOrder) {
        setCurrentOrder(existingOrder);
      } else {
        setCurrentOrder(searchResult);
      }
    },
    [orders],
  );

  const saveDrugOrderToBasket = useCallback(
    async (finalizedOrder: DrugOrderBasketItem) => {
      finalizedOrder.action ??= 'NEW';
      const newOrders = [...orders];
      const existingOrder = orders.find((order) => ordersEqual(order, finalizedOrder));
      if (existingOrder) {
        newOrders[orders.indexOf(existingOrder)] = {
          ...finalizedOrder,
          // Incomplete orders should be marked completed on saving the form
          isOrderIncomplete: false,
        };
      } else {
        newOrders.push(finalizedOrder);
      }
      setOrders(newOrders);
      closeWorkspace({ discardUnsavedChanges: true });
    },
    [orders, setOrders, closeWorkspace],
  );

  // For REVISE, submit directly to the server against the previous order's encounter.
  // RENEW flows through the order basket and is signed via postOrdersOnNewEncounter.
  const submitDrugOrderToServer = useCallback(
    async (finalizedOrder: DrugOrderBasketItem) => {
      const handleSuccess = () => {
        // The revised order was posted on its own, so only basket items for the order it
        // replaces are now out of date. Keep the rest of the basket, which is not signed yet.
        clearOrders({ exceptThoseMatching: (order) => order.previousOrder !== finalizedOrder.previousOrder });
        mutateOrders();

        /* Translation keys used by showOrderSuccessToast:
         * t('ordersCompleted', 'Orders completed')
         * t('orderPlaced', 'Order placed')
         * t('ordersPlaced', 'Orders placed')
         * t('orderUpdated', 'Order updated')
         * t('ordersUpdated', 'Orders updated')
         * t('orderDiscontinued', 'Order discontinued')
         * t('ordersDiscontinued', 'Orders discontinued')
         * t('orderedFor', 'Placed order for')
         * t('updated', 'Updated')
         * t('discontinued', 'Discontinued')
         */
        showOrderSuccessToast('@openmrs/esm-patient-medications-app', [finalizedOrder]);
        closeWorkspace({ discardUnsavedChanges: true });
      };

      const handleError = (error: { message?: string }) => {
        showSnackbar({
          isLowContrast: false,
          kind: 'error',
          title: t('errorSavingDrugOrder', 'Error saving drug order'),
          subtitle: error.message,
        });
        throw error;
      };

      return postOrder(
        prepMedicationOrderPostData(finalizedOrder, patientUuid, finalizedOrder?.encounterUuid, orderToEditOrdererUuid),
      )
        .then(handleSuccess)
        .catch(handleError);
    },
    [clearOrders, closeWorkspace, mutateOrders, patientUuid, t, orderToEditOrdererUuid],
  );

  const workspaceTitle =
    initialOrder?.action === 'REVISE'
      ? t('editDrugOrderWorkspaceTitle', 'Edit drug order')
      : t('addDrugOrderWorkspaceTitle', 'Add drug order');

  if (!currentOrder) {
    return (
      <Workspace2 title={workspaceTitle}>
        {showPatientBanner && patient && patientUuid && (
          <ExtensionSlot name="patient-header-slot" state={{ patient, patientUuid, hideActionsOverflow: true }} />
        )}
        {!isTablet && (
          <WorkspaceBackButton
            label={t('backToOrderBasket', 'Back to order basket')}
            onClick={() => closeWorkspace()}
          />
        )}
        {drugCategoryConceptSets?.length > 0 ? (
          <Tabs>
            <TabList contained fullWidth>
              <Tab renderIcon={SearchIcon}>{t('search', 'Search')}</Tab>
              <Tab renderIcon={ListCheckedIcon}>{t('browse', 'Browse')}</Tab>
            </TabList>
            <div className={styles.tabPanelsWrapper}>
              <TabPanels>
                <TabPanel>
                  <DrugSearch
                    patient={patient}
                    visit={visitContext}
                    closeWorkspace={closeWorkspace}
                    openOrderForm={openOrderForm}
                    searchTerm={searchTerm}
                    onSearchTermChange={setSearchTerm}
                    launchAllergyForm={launchAllergyForm}
                    prescribedDrugUuids={prescribedDrugUuids}
                    isLoadingOrders={isOrdersLoading}
                    ordersError={ordersError}
                  />
                </TabPanel>
                <TabPanel>
                  <DrugBrowse
                    conceptSets={conceptSets}
                    isLoadingConceptSets={isLoadingConceptSets}
                    conceptSetsError={conceptSetsError}
                    patient={patient}
                    visit={visitContext}
                    closeWorkspace={closeWorkspace}
                    openOrderForm={openOrderForm}
                  />
                </TabPanel>
              </TabPanels>
            </div>
          </Tabs>
        ) : (
          <div className={styles.tabPanelsWrapper}>
            <DrugSearch
              patient={patient}
              visit={visitContext}
              closeWorkspace={closeWorkspace}
              openOrderForm={openOrderForm}
              searchTerm={searchTerm}
              onSearchTermChange={setSearchTerm}
              launchAllergyForm={launchAllergyForm}
              prescribedDrugUuids={prescribedDrugUuids}
              isLoadingOrders={isOrdersLoading}
              ordersError={ordersError}
            />
          </div>
        )}
      </Workspace2>
    );
  } else {
    return (
      <DrugOrderForm
        initialOrderBasketItem={currentOrder}
        onSave={currentOrder?.action === 'REVISE' ? submitDrugOrderToServer : saveDrugOrderToBasket}
        onCancel={isEditingExistingOrder ? closeWorkspace : () => setCurrentOrder(undefined)}
        patient={patient}
        patientUuid={patientUuid}
        visitContext={visitContext}
        saveButtonText={t('saveOrder', 'Save order')}
        workspaceTitle={workspaceTitle}
        showPatientBanner={showPatientBanner}
        launchAllergyForm={launchAllergyForm}
      />
    );
  }
};

export default AddDrugOrder;
