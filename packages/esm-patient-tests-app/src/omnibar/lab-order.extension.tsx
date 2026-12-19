import { type FC, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfig } from '@openmrs/esm-framework';
import {
  isServerUnreachable,
  type OmnibarProviderProps,
  type OmnibarResult,
  type TestOrderBasketItem,
  useOrderBasket,
} from '@openmrs/esm-patient-common-lib';
import { type ConfigObject } from '../config-schema';
import { createEmptyLabOrder, ordersEqual } from '../test-orders/add-test-order/test-order';
import { useTestTypes } from '../test-orders/add-test-order/useTestTypes';

/* The omnibar reads the /order command's texts from this module's translations, merged with the
 * medications app's, which declares the same command for drugs:
 * t('omnibarCommand.order.label', 'Order')
 * t('omnibarCommand.order.description', 'Order a drug or lab test for this patient')
 * t('omnibarCommand.order.aliases', 'order, rx, prescribe')
 * t('omnibarCommand.order.examples', 'cbc')
 */

const orderWords = ['order', 'rx', 'prescribe'];
const maxTests = 5;

/**
 * The test a query asks to order, or null. Under `/order` it is the whole query; as plain text the query
 * must start with an order word ("order cbc"), so a bare test name stays with chart lookup.
 */
export function readTestTerm(query: string, underOrderCommand: boolean): string | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!underOrderCommand) {
    if (!orderWords.includes(words[0]?.toLowerCase())) {
      return null;
    }
    words.shift();
  }
  const term = words.join(' ');
  return term.length >= 2 ? term : null;
}

/**
 * Omnibar provider that finds orderable lab tests for the chart's patient, beside the medications app's
 * drugs under the same `/order` command. A row opens the lab order form with the test pre-selected, matching
 * the order basket search; saving puts it in the basket, and nothing is ordered until the basket is signed.
 * Without a visit, the form prompts to start one.
 */
const LabOrderOmnibarProvider: FC<OmnibarProviderProps> = ({ query, context, report }) => {
  const { t } = useTranslation();
  const { scope, patientUuid } = context;
  const { orders } = useConfig<ConfigObject>();
  const term = scope === 'patient' && patientUuid ? readTestTerm(query, context.command?.id === 'order') : null;
  // The basket's own search over the lab's orderable concepts, fetched only once a query asks for an order
  const { testTypes, isLoading, error } = useTestTypes(term ?? '', term ? orders.labOrderableConcepts : []);
  const basketPatient = useMemo(() => ({ id: patientUuid ?? '' }) as fhir.Patient, [patientUuid]);
  const { orders: basketOrders } = useOrderBasket<TestOrderBasketItem>(basketPatient, orders.labOrderTypeUuid);
  const title = t('omnibarLabOrderGroup', 'Order a lab test');

  useEffect(() => {
    if (!term) {
      report({ query, title, status: 'idle' });
      return;
    }
    if (error) {
      report({
        query,
        title,
        status: 'error',
        ...(isServerUnreachable(error) && { detail: { state: 'unavailable' as const } }),
      });
      return;
    }
    if (isLoading) {
      report({ query, title, status: 'loading' });
      return;
    }
    const results: Array<OmnibarResult> = testTypes.slice(0, maxTests).map((testType) => {
      // No visit on the template: the form takes the chart's, as for a test picked in the basket's lab search
      const emptyOrder = createEmptyLabOrder(testType, undefined, null);
      // Reuse any pending NEW lab order already in the basket (matching saveLabOrderToBasket) so earlier details are not overwritten
      const order = basketOrders.find((basketOrder) => ordersEqual(basketOrder, emptyOrder)) ?? emptyOrder;

      return {
        id: testType.conceptUuid,
        title: testType.label,
        subtitle: t('omnibarLabOrderSubtitle', 'Lab test · Open the lab order form'),
        target: {
          type: 'workspace',
          workspaceName: 'add-lab-order',
          workspaceProps: {
            order,
            orderTypeUuid: orders.labOrderTypeUuid,
          },
          requiresOpenGroup: { workspaceName: 'add-lab-order', patientUuid },
        },
      };
    });
    report({ query, title, status: 'ready', results });
  }, [term, query, title, report, t, testTypes, isLoading, error, orders.labOrderTypeUuid, basketOrders, patientUuid]);

  return null;
};

export default LabOrderOmnibarProvider;
