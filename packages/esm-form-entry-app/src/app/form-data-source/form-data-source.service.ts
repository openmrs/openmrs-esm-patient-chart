import { Injectable } from '@angular/core';

import { take, map, tap, switchMap } from 'rxjs/operators';
import { Observable, Subject, of, timer } from 'rxjs';

import { FetchResponse, fhirBaseUrl, FHIRResource, openmrsFetch } from '@openmrs/esm-framework';

import { ProviderResourceService } from '../openmrs-api/provider-resource.service';
import { LocationResourceService } from '../openmrs-api/location-resource.service';
import { ConceptResourceService } from '../openmrs-api/concept-resource.service';
import { LocalStorageService } from '../local-storage/local-storage.service';
import { resolveConceptUuid } from '../form-schema/concept-reference-ranges';
import type {
  Concept,
  ConceptMapping,
  FormSchema,
  Identifier,
  Location,
  Observation,
  PatientModel,
  Provider,
  Questions,
} from '../types';

const conceptWithMappingsRep =
  'custom:(uuid,name,conceptClass,mappings:(conceptMapType:(uuid,display),conceptReferenceTerm:(code,conceptSource:(uuid))))';
const sameAsConceptMapTypeUuid = '35543629-7d8c-11e1-909d-c80aa9edcf4e';

function getConceptCode(concept: Concept, conceptSourceUuid: string): string | undefined {
  const mappingsToSource: Array<ConceptMapping> =
    concept.mappings?.filter((mapping) => mapping.conceptReferenceTerm?.conceptSource?.uuid === conceptSourceUuid) ??
    [];
  const sameAsMapping = mappingsToSource.find(
    (mapping) =>
      mapping.conceptMapType?.uuid === sameAsConceptMapTypeUuid ||
      mapping.conceptMapType?.display?.toUpperCase() === 'SAME-AS',
  );
  return (sameAsMapping ?? mappingsToSource[0])?.conceptReferenceTerm?.code;
}

@Injectable()
export class FormDataSourceService {
  private readonly personAttributeUrl = 'http://fhir.openmrs.org/ext/person-attribute';

  constructor(
    private providerResourceService: ProviderResourceService,
    private locationResourceService: LocationResourceService,
    private conceptResourceService: ConceptResourceService,
    private localStorageService: LocalStorageService,
  ) {}

  public getDataSources(formSchema: FormSchema) {
    return {
      location: {
        resolveSelectedValue: this.getLocationByUuid.bind(this),
        searchOptions: this.findLocation.bind(this),
      },
      provider: {
        resolveSelectedValue: this.getProviderByUuid.bind(this),
        searchOptions: this.findProvider.bind(this),
      },
      drug: {
        resolveSelectedValue: this.resolveConcept.bind(this),
        searchOptions: this.findDrug.bind(this),
      },
      problem: {
        resolveSelectedValue: this.resolveConcept.bind(this),
        searchOptions: this.findProblem.bind(this),
      },
      diagnoses: {
        resolveSelectedValue: this.resolveConcept.bind(this),
        searchOptions: this.findDiagnoses.bind(this),
      },
      conceptAnswers: this.getWhoStagingCriteriaDataSource(),
      recentObs: this.getMostRecentObsDataSource(formSchema),
    };
  }

  private getWhoStagingCriteriaDataSource() {
    const sourceChangedSubject = new Subject();

    const datasource = {
      cachedOptions: [],
      dataSourceOptions: {
        concept: undefined,
      },
      resolveSelectedValue: undefined,
      searchOptions: undefined,
      dataFromSourceChanged: sourceChangedSubject.asObservable(),
      changeConcept: undefined,
    };

    const find = (uuid: string) => {
      if (datasource.cachedOptions.length > 0) {
        return Observable.create((observer: Subject<any>) => {
          observer.next(datasource.cachedOptions);
        });
      }
      const valuesObservable = this.getConceptSetMembers(datasource.dataSourceOptions.concept);
      valuesObservable.subscribe((results) => {
        datasource.cachedOptions = results;
      });
      return valuesObservable;
    };
    const resolve = (uuid: string) => {
      return this.resolveConcept(uuid);
    };

    const changeConcept = (uuid: string) => {
      datasource.dataSourceOptions.concept = uuid;
      datasource.cachedOptions = [];
      sourceChangedSubject.next([]);
      find(uuid).subscribe((results) => {
        sourceChangedSubject.next(results);
      });
    };

    datasource.resolveSelectedValue = resolve;
    datasource.searchOptions = find;
    datasource.changeConcept = changeConcept;

    return datasource;
  }

  private getMostRecentObsDataSource(formSchema: FormSchema) {
    const conceptIdentifiers: Set<string> = new Set();

    // Form-level dependent concepts: fetched even when no question captures them, so expressions
    // can depend on a prior observation that is not part of the form.
    for (const concept of formSchema.dependentObsConcepts ?? []) {
      const uuid = resolveConceptUuid(formSchema, concept);
      if (uuid) {
        conceptIdentifiers.add(uuid);
      }
    }

    for (const page of formSchema.pages ?? []) {
      for (const section of page.sections) {
        this.extractMostRecentObsConceptIds(section.questions, conceptIdentifiers);
      }
    }

    return (patient: string) => {
      return this.fetchMostRecentObsValue(patient, [...conceptIdentifiers]);
    };
  }

  private extractMostRecentObsConceptIds(questions: Array<Questions>, concepts: Set<string>) {
    for (const question of questions) {
      const useMostRecentValue = question.questionOptions?.useMostRecentValue ?? false;
      if (useMostRecentValue === 'true' || (typeof useMostRecentValue === 'boolean' && useMostRecentValue)) {
        if (typeof question.concept === 'string') {
          concepts.add(question.concept);
          continue;
        }

        if (typeof question.questionOptions?.concept === 'string') {
          concepts.add(question.questionOptions.concept);
          continue;
        }

        if (Array.isArray(question.questions)) {
          this.extractMostRecentObsConceptIds(question.questions, concepts);
        }
      }
    }
  }

  public findProvider(searchText: string): Observable<any[]> {
    const trimmedSearchText = searchText?.trim() ?? '';

    if (!trimmedSearchText) {
      return of([]);
    }

    // Return a cold observable with 300ms delay
    // Each call gets its own independent observable
    // The component's switchMap cancels previous subscriptions for true debouncing
    return timer(300).pipe(
      switchMap(() =>
        this.providerResourceService.searchProvider(trimmedSearchText).pipe(
          map((providers) => providers.filter((provider) => !!provider.person).map(this.mapProvider)),
          tap((result) => this.setCachedProviderSearchResults(result)),
        ),
      ),
    );
  }

  public getProviderByUuid(uuid: string): Observable<any> {
    return this.providerResourceService.getProviderByUuid(uuid).pipe(map(this.mapProvider));
  }

  private mapProvider(provider?: Provider) {
    return (
      provider && {
        label: provider.display,
        value: provider.uuid,
        providerUuid: provider.uuid,
      }
    );
  }

  public findLocation(searchText) {
    return this.locationResourceService.searchLocation(searchText).pipe(
      map((locations) => locations.map(this.mapLocation)),
      take(10),
    );
  }

  private fetchMostRecentObsValue(patient: string, concepts: string | Array<string>) {
    if (!patient) {
      throw new Error('patient must be provided in call to fetchMostRecentObsValue');
    }

    if (!concepts) {
      throw new Error('at least one concept must be provided in call to fetchMostRecentObsValue');
    }

    if (typeof concepts === 'string') {
      concepts = [concepts];
    }

    if (!Array.isArray(concepts)) {
      throw new Error(
        `concepts must be supplied to fetchMostRecentObsValue as either a string or array or strings. Instead, we got ${JSON.stringify(
          concepts,
        )}`,
      );
    }

    const urlParams = new URLSearchParams({
      patient,
      code: concepts.join(','),
      max: '1',
      _summary: 'data',
    });

    return openmrsFetch<{ entry: Array<FHIRResource> }>(
      `${fhirBaseUrl}/Observation/$lastn?${urlParams.toString()}`,
      // TODO: Why do we need the duplicate type signature here?
    ).then((response: FetchResponse<{ entry: Array<FHIRResource> }>) =>
      response.ok
        ? // The output of this reduce() call is intended to be an object similar to an OpenMRS REST Encounter
          // This allows it to be consumed by the historical data source
          response.data.entry?.reduce<{ obs: Array<Partial<Observation>> }>(
            (acc, entry) => {
              if (entry.resource && entry.resource.resourceType === 'Observation' && entry.resource.code) {
                const code = entry.resource.code.coding.find((c) => !Boolean(c.system))?.code;
                let value: string | number | { uuid: string };
                if (typeof entry.resource.valueString !== 'undefined' && entry.resource.valueString !== null) {
                  value = entry.resource.valueString;
                } else if (
                  typeof entry.resource.valueQuantity?.value !== 'undefined' &&
                  entry.resource.valueQuantity?.value !== null
                ) {
                  value = entry.resource.valueQuantity.value;
                } else {
                  const coding = entry.resource.valueCodeableConcept?.coding?.find((c) => !Boolean(c.system))?.code;
                  if (typeof coding !== 'undefined' && coding !== null) {
                    value = { uuid: coding };
                  }
                }

                if (typeof code !== 'undefined' && code !== null && typeof value !== 'undefined') {
                  acc.obs.push({
                    concept: { uuid: code, display: null, conceptClass: null },
                    value,
                  });
                }
              }

              return acc;
            },
            { obs: [] },
          )
        : { obs: [] },
    );
  }

  public getLocationByUuid(uuid: string) {
    return this.locationResourceService.getLocationByUuid(uuid).pipe(map(this.mapLocation));
  }

  private mapLocation(location?: Location) {
    return (
      location && {
        label: location.display,
        value: location.uuid,
      }
    );
  }

  public resolveConcept(uuid: string, dataSourceOptions?: Record<string, unknown>) {
    const conceptSourceUuid = this.getConceptSourceUuid(dataSourceOptions);
    return this.conceptResourceService
      .getConceptByUuid(uuid, false, conceptSourceUuid ? conceptWithMappingsRep : undefined)
      .pipe(map((concept) => this.mapConcept(concept as Concept, conceptSourceUuid)));
  }

  public getConceptAnswers(uuid: string) {
    return this.conceptResourceService
      .getConceptByUuid(uuid)
      .pipe(map((concept) => concept.answers.map(this.mapConcept)));
  }

  public getConceptSetMembers(uuid: string) {
    return this.conceptResourceService
      .getConceptByUuid(uuid)
      .pipe(map((concept) => concept.setMembers.map(this.mapConcept).sort((a, b) => (a.label > b.label ? 1 : 0))));
  }

  public findDrug(searchText) {
    const drugClass = '8d490dfc-c2cc-11de-8d13-0010c6dffd0f';
    return this.conceptResourceService
      .searchConcept(searchText)
      .pipe(
        map((concepts) =>
          concepts
            .filter((concept) => concept.conceptClass && concept.conceptClass.uuid === drugClass)
            .map(this.mapConcept),
        ),
      );
  }

  public findProblem(searchText) {
    const allowedConceptClasses = [
      '8d4918b0-c2cc-11de-8d13-0010c6dffd0f',
      '8d492b2a-c2cc-11de-8d13-0010c6dffd0f',
      '8d492954-c2cc-11de-8d13-0010c6dffd0f',
      '8d491a9a-c2cc-11de-8d13-0010c6dffd0f',
    ];

    return this.conceptResourceService
      .searchConcept(searchText)
      .pipe(
        map((concepts) =>
          concepts
            .filter((concept) => concept.conceptClass && allowedConceptClasses.includes(concept.conceptClass.uuid))
            .map(this.mapConcept),
        ),
      );
  }
  public findDiagnoses(searchText: string, dataSourceOptions?: Record<string, unknown>) {
    const allowedConceptClasses = ['8d4918b0-c2cc-11de-8d13-0010c6dffd0f'];
    const conceptSourceUuid = this.getConceptSourceUuid(dataSourceOptions);

    return this.conceptResourceService
      .searchConcept(searchText, false, conceptSourceUuid ? conceptWithMappingsRep : null)
      .pipe(
        map((concepts) =>
          concepts
            .filter((concept) => concept.conceptClass && allowedConceptClasses.includes(concept.conceptClass.uuid))
            .map((concept) => this.mapConcept(concept, conceptSourceUuid)),
        ),
      );
  }

  public mapConcept(concept?: Concept, conceptSourceUuid?: string) {
    if (!concept) {
      return concept;
    }
    // mapConcept is also used as an unbound Array.map callback, which passes
    // the element index as the second argument and no `this` context. Only
    // dereference the code lookup for an explicitly provided source string.
    const code =
      typeof conceptSourceUuid === 'string' && conceptSourceUuid
        ? getConceptCode(concept, conceptSourceUuid)
        : undefined;
    return {
      value: concept.uuid,
      label: concept.name.display,
      ...(code ? { code } : {}),
    };
  }

  private getConceptSourceUuid(dataSourceOptions?: Record<string, unknown>): string | undefined {
    const conceptSourceUuid = dataSourceOptions?.conceptSourceUuid;
    return typeof conceptSourceUuid === 'string' && conceptSourceUuid ? conceptSourceUuid : undefined;
  }

  public getCachedProviderSearchResults() {
    const sourcekey = 'cachedproviders';
    return this.localStorageService.getObject<Array<object>>(sourcekey);
  }

  private setCachedProviderSearchResults(searchProviderResults): void {
    const sourcekey = 'cachedproviders';
    this.localStorageService.setObject(sourcekey, searchProviderResults);
  }
  private getGender(gender): string {
    switch (gender) {
      case 'male':
        return 'M';
      case 'female':
        return 'F';
      case 'other':
        return 'O';
      case 'unknown':
        return 'U';
      default:
        return 'U';
    }
  }
  public getPatientObject(patient: fhir.Patient): PatientModel {
    return {
      ...patient,
      patientUuid: patient.id,
      sex: this.getGender(patient.gender),
      birthdate: patient.birthDate ? new Date(patient.birthDate) : undefined,
      age: this.calculateAge(patient.birthDate),
      gendercreatconstant: patient.gender === 'female' ? 0.85 : patient.gender === 'male' ? 1 : undefined,
      identifiers: this.mapFHIRPatientIdentifiersToOpenMRSIdentifiers(patient),
      attributes: this.mapFHIRPatientExtensionsToPersonAttributes(patient),
    };
  }

  private mapFHIRPatientExtensionsToPersonAttributes(patient: fhir.Patient): Record<string, string> {
    const extensions = patient?.extension?.filter((ext) => ext.url === this.personAttributeUrl) ?? [];

    return extensions.reduce<Record<string, string>>((attributes, extension) => {
      const attributeType = this.getNestedExtensionValue(extension, 'person-attribute-type');
      const value = this.getNestedExtensionValue(extension, 'person-attribute-value');

      if (attributeType && value) {
        attributes[attributeType] = value;
      }

      return attributes;
    }, {});
  }

  private getNestedExtensionValue(parent: fhir.Extension, name: string): string | undefined {
    return parent.extension?.find((ext) => ext.url === `http://fhir.openmrs.org/ext/${name}`)?.valueString;
  }

  private calculateAge(birthday) {
    const ageDifMs = Date.now() - new Date(birthday).getTime();
    const ageDate = new Date(ageDifMs);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  }

  private mapFHIRPatientIdentifiersToOpenMRSIdentifiers(patient): Array<Identifier> {
    const identifiers = patient?.identifier ?? [];

    return identifiers?.map((patientIdentifier) => ({
      uuid: patientIdentifier?.id,
      identifierType: {
        uuid: patientIdentifier?.type?.coding?.[0]?.code,
        display: patientIdentifier?.type?.text,
      },
      identifier: patientIdentifier?.value,
      location: {
        uuid: this.extractLocationUuid(patientIdentifier?.extension?.[0]?.valueReference?.reference),
        display: patientIdentifier?.extension?.[0]?.valueReference?.display,
      },
    }));
  }

  private extractLocationUuid(locationReference: string): string | null {
    const lastIndexOf = locationReference?.lastIndexOf('/');
    if (lastIndexOf !== -1) {
      return locationReference?.substring(lastIndexOf + 1);
    }
    return '';
  }
}
