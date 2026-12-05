import type { Encounter, OpenmrsResource, Visit, Workspace2DefinitionProps } from '@openmrs/esm-framework';
import type { PatientWorkspaceWindowProps } from '../../workspaces';

export interface Concept extends OpenmrsResource {
  name?: {
    display: string;
  };
  names?: Array<{
    display: string;
  }>;
  conceptClass?: {
    uuid: string;
  };
  answers?: Array<Concept>;
  setMembers?: Array<Concept>;
}
export interface Drug {
  uuid: string;
  strength: string;
  concept: Concept;
  dosageForm: OpenmrsResource;
  display: string;
}

export type OrderAction = 'NEW' | 'REVISE' | 'DISCONTINUE' | 'RENEW';

export interface OrderBasketItem {
  action: OrderAction;
  display: string;
  uuid?: string;
  orderError?: Error & {
    responseBody?: {
      error?: {
        code?: string;
        detail?: string;
        message?: string;
      };
    };
  };
  isOrderIncomplete?: boolean;
  /**
   * An optional identifier from the fulfiller (e.g., lab system) for the specimen or record associated with the order.
   */
  accessionNumber?: string;
  concept?: Concept;
  instructions?: string;
  urgency?: OrderUrgency;
  previousOrder?: string;
  orderType?: string;
  orderNumber?: string;
  scheduledDate?: Date;
  encounterUuid?: string;
  visit: Visit | null;
}

export type OrderUrgency = 'ROUTINE' | 'STAT' | 'ON_SCHEDULED_DATE';

export type PriorityOption = {
  label: string;
  value: OrderUrgency;
};

export interface OrderPost {
  urgency?: OrderUrgency;
  action?: OrderAction;
  patient?: string;
  careSetting?: string;
  orderer?: string;
  encounter?: string;
  type?: string;
  concept?: string;
  dateActivated?: string;
  previousOrder?: string;
  asNeededCondition?: string;
  orderReasonNonCoded?: string;
  orderReason?: string;
  instructions?: string;
  accessionNumber?: string;
  orderType?: string;
  scheduledDate?: string;
}

export interface DrugOrderPost extends OrderPost {
  drug?: string;
  dose?: number;
  doseUnits?: string;
  route?: string;
  frequency?: string;
  asNeeded?: boolean;
  numRefills?: number;
  quantity?: number;
  quantityUnits?: string;
  duration?: number;
  durationUnits?: string;
  dosingType?: 'org.openmrs.FreeTextDosingInstructions' | 'org.openmrs.SimpleDosingInstructions';
  dosingInstructions?: string;
}

export type TestOrderPost = OrderPost;

export interface PatientOrderFetchResponse {
  results: Array<Order>;
}

export interface Order {
  uuid: string;
  action: OrderAction;
  asNeeded: boolean;
  asNeededCondition?: string;
  autoExpireDate?: string | null;
  brandName?: string;
  careSetting: OpenmrsResource;
  commentToFulfiller: string;
  concept: Concept;
  dateActivated: string;
  dateStopped?: string | null;
  dispenseAsWritten: boolean;
  dose: number | null;
  doseUnits: OpenmrsResource | null;
  dosingInstructions: string | null;
  dosingType?: 'org.openmrs.FreeTextDosingInstructions' | 'org.openmrs.SimpleDosingInstructions';
  drug: Drug | null;
  duration: number | null;
  durationUnits: OpenmrsResource | null;
  encounter: Encounter;
  frequency: OpenmrsResource | null;
  instructions?: string | null;
  numRefills: number | null;
  orderNumber: string;
  orderReason: string | null;
  orderReasonNonCoded: string | null;
  orderType: {
    conceptClasses: Array<any>;
    description: string;
    display: string;
    name: string;
    parent: string | null;
    retired: boolean;
    uuid: string;
  };
  orderer: {
    display: string;
    person: {
      display: string;
    };
    uuid: string;
  };
  patient: OpenmrsResource;
  previousOrder: { uuid: string; type: string; display: string } | null;
  quantity: number | null;
  quantityUnits: OpenmrsResource | null;
  route: OpenmrsResource | null;
  scheduleDate: null;
  urgency: OrderUrgency;

  // additional properties
  accessionNumber: string;
  scheduledDate: string;
  display: string;
  auditInfo: {
    creator: {
      uuid: string;
      display: string;
    };
    dateCreated: string;
    changedBy: string;
    dateChanged: string;
  };
  fulfillerStatus: FulfillerStatus;
  fulfillerComment: string;
  specimenSource: string;
  laterality: string;
  clinicalHistory: string;
  numberOfRepeats: string;
  type: string;
}

export interface OrderTypeFetchResponse {
  results: Array<OrderType>;
}

export interface OrderType {
  uuid: string;
  display: string;
  name: string;
  retired: boolean;
  description: string;
}

export type FulfillerStatus = 'RECEIVED' | 'IN_PROGRESS' | 'EXCEPTION' | 'ON_HOLD' | 'DECLINED' | 'COMPLETED';

/**
 * A function type that converts a OrderBasketItem into
 * a POST order payload
 */
export type PostDataPrepFunction = (
  order: OrderBasketItem,
  patientUuid: string,
  encounterUuid: string | null,
  orderingProviderUuid: string,
) => OrderPost;

export interface OrderBasketExtensionProps {
  patient: fhir.Patient;
  launchDrugOrderForm?(order?: DrugOrderBasketItem): void;
  launchLabOrderForm?(orderTypeUuid: string, order?: TestOrderBasketItem): void;
  launchGeneralOrderForm?(orderTypeUuid: string, order?: OrderBasketItem): void;
  /**
   * An optional array of order type UUIDs to display. If not provided, all panels are shown.
   */
  visibleOrderPanels?: Array<string>;
}

export interface DrugOrderBasketItem extends OrderBasketItem {
  drug: Drug;
  unit: DosingUnit | null;
  commonMedicationName: string;
  dosage: number | null;
  frequency: MedicationFrequency | null;
  route: MedicationRoute | null;
  quantityUnits: QuantityUnit | null;
  patientInstructions: string | null;
  asNeeded: boolean;
  asNeededCondition: string | null;
  durationUnit: DurationUnit | null;
  duration: number | null;
  pillsDispensed: number | null;
  isQuantityManual?: boolean;
  numRefills: number | null;
  indication: string | null;
  isFreeTextDosage: boolean;
  freeTextDosage: string;
  previousOrder?: string;
  /**
   * The dateActivated of the order being revised. Set by buildMedicationOrder for
   * REVISE so the form can enforce dateActivated > previousOrderDateActivated (the
   * backend computes previous.dateStopped = new.dateActivated - 1s).
   */
  previousOrderDateActivated?: string;
  template?: OrderTemplate;
}

export interface DrugOrderTemplate {
  uuid: string;
  name: string;
  drug: Drug;
  template: OrderTemplate;
}

export interface OrderTemplate {
  type: string;
  dosingType: string;
  dosingInstructions: DosingInstructions;
}

export interface DosingInstructions {
  dose: Array<MedicationDosage>;
  units: Array<DosingUnit>;
  route: Array<MedicationRoute>;
  frequency: Array<MedicationFrequency>;
  instructions?: Array<MedicationInstructions>;
  durationUnits?: Array<DurationUnit>;
  quantityUnits?: Array<QuantityUnit>;
  asNeeded?: boolean;
  asNeededCondition?: string;
}

export interface MedicationDosage extends Omit<CommonMedicationProps, 'value'> {
  value: number;
}

export interface MedicationFrequency extends CommonMedicationValueCoded {
  frequencyPerDay?: number | null;
}

export type MedicationRoute = CommonMedicationValueCoded;

export type MedicationInstructions = CommonMedicationProps;

export type DosingUnit = CommonMedicationValueCoded;

export type QuantityUnit = CommonMedicationValueCoded;

export type DurationUnit = CommonMedicationValueCoded;

interface CommonMedicationProps {
  value: string;
  default?: boolean;
}

export interface CommonMedicationValueCoded extends CommonMedicationProps {
  valueCoded: string;
  names?: string[];
}
export interface TestOrderBasketItem extends OrderBasketItem {
  testType: {
    label: string;
    conceptUuid: string;
  };
  orderReason?: string;
  specimenSource?: string;
  /**
   * Extra order properties contributed by extensions in `lab-order-form-additional-fields-slot`
   * (see {@link LabOrderFormAdditionalFieldsSlotState}). They are sent as-is on the order POST, so
   * the keys must be properties the backend's order resource accepts (for example the fields of a
   * module that extends TestOrder). Values must be JSON-ready; `undefined` values are left out.
   */
  additionalProperties?: Record<string, unknown>;
}

/**
 * State passed to each extension in `lab-order-form-additional-fields-slot`.
 *
 * Every extension attached to the slot must call `reportValidity` at least once after it mounts
 * (an extension with nothing required reports `true`). Until each attached extension has reported,
 * the form's Save button is disabled, so an order cannot be saved while an extension is still
 * loading and its required fields have not been shown yet.
 */
export type LabOrderFormAdditionalFieldsSlotState = {
  order: TestOrderBasketItem;
  additionalProperties: Record<string, unknown>;
  setAdditionalProperties: (values: Record<string, unknown>, options?: { markDirty?: boolean }) => void;
  /** Reports whether this extension's field(s) under `key` are valid. Scoped to the calling extension. */
  reportValidity: (key: string, isValid: boolean) => void;
  showErrors: boolean;
  size: 'sm' | 'lg';
};

/**
 * Window props of the order basket window (`patient-chart-order-basket`), taken by the order basket
 * and the add drug / lab / general order workspaces. In the patient chart, the patient / visit are
 * supplied by `getPatientChartWindowProps`; other apps supply them themselves, along with the
 * names of the child workspaces they have registered into the window.
 */
export interface OrderBasketWindowProps extends PatientWorkspaceWindowProps {
  /**
   * Names of the workspaces the order basket launches as child workspaces. Optional: if none of the
   * three is supplied, the patient chart's own `add-drug-order`, `add-lab-order` and
   * `orderable-concept-workspace` are used. If any is supplied, only the supplied ones are launchable,
   * so a host can limit the basket to the order types it registered workspaces for.
   */
  drugOrderWorkspaceName?: string;
  labOrderWorkspaceName?: string;
  generalOrderWorkspaceName?: string;
  /**
   * Name of a workspace, registered by the host into the order basket window, that renders the
   * allergy form. Supplied when the order basket runs outside the patient chart so the allergy
   * "+" affordance can launch the form in the host's workspace group instead of the chart's.
   */
  allergyFormWorkspaceName?: string;
  onOrderBasketSubmitted?: (encounterUuid: string, postedOrders: Array<Order>) => void;
  /**
   * An optional array of order type UUIDs to display. If not provided, all panels are shown.
   */
  visibleOrderPanels?: Array<string>;
}

/**
 * @deprecated Use `OrderBasketWindowProps`.
 */
export type ExportedOrderBasketWindowProps = OrderBasketWindowProps;
