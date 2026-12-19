import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule, NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';

import { of, Subject } from 'rxjs';
import { take } from 'rxjs/operators';

import { FeWrapperComponent } from './fe-wrapper.component';
import { LoaderComponent } from '../loader/loader.component';
import { Form, FormEntryModule, FormFactory } from '@openmrs/ngx-formentry';
import { ReactiveFormsModule } from '@angular/forms';
import { OpenmrsEsmApiService } from '../openmrs-api/openmrs-esm-api.service';
import { FormSchemaService } from '../form-schema/form-schema.service';
import { OpenmrsApiModule } from '../openmrs-api/openmrs-api.module';
import { LocalStorageService } from '../local-storage/local-storage.service';
import { FormDataSourceService } from '../form-data-source/form-data-source.service';
import { FormSubmissionService } from '../form-submission/form-submission.service';
import { SingleSpaPropsService } from '../single-spa-props/single-spa-props.service';
import { EncounterResourceService } from '../openmrs-api/encounter-resource.service';
import { PatientPreviousEncounterService } from '../openmrs-api/patient-previous-encounter.service';
import { ProgramResourceService } from '../openmrs-api/program-resource.service';
import { VisitResourceService } from '../openmrs-api/visit-resource.service';
import { PatientResourceService } from '../openmrs-api/patient-resource.service';
import { ConfigResourceService } from '../services/config-resource.service';
import { FormCreationService } from '../form-creation/form-creation.service';
import { ConceptReferenceRangeFormService } from '../form-creation/concept-reference-range-form.service';
import { ConceptReferenceRangeResourceService } from '../openmrs-api/concept-reference-range-resource.service';
import { ConceptReferenceRange, FormSchema } from '../types';

describe('FeWrapperComponent', () => {
  let component: FeWrapperComponent;
  let fixture: ComponentFixture<FeWrapperComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [FeWrapperComponent],
      imports: [
        BrowserModule,
        BrowserAnimationsModule,
        FormEntryModule,
        ReactiveFormsModule,
        OpenmrsApiModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        OpenmrsEsmApiService,
        FormSchemaService,
        LocalStorageService,
        FormDataSourceService,
        FormSubmissionService,
        SingleSpaPropsService,
        VisitResourceService,
        PatientResourceService,
        ConfigResourceService,
        FormCreationService,
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(FeWrapperComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // TODO: This test needs many more providers - skip for now
  xit('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('FeWrapperComponent submission while reference ranges load', () => {
  let form: Form;
  let loading: boolean;
  let loaded: Subject<void>;
  let formSubmission: jasmine.SpyObj<FormSubmissionService>;
  let component: FeWrapperComponent;
  let changeState: jasmine.Spy;
  let originalI18next: typeof window.i18next;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FormEntryModule, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    form = TestBed.inject(FormFactory).createForm({
      name: 'Vitals',
      pages: [
        {
          label: 'Vitals',
          sections: [
            {
              label: 'Vitals',
              isExpanded: 'true',
              questions: [
                {
                  id: 'temperature',
                  label: 'Temperature',
                  type: 'obs',
                  required: 'true',
                  questionOptions: { rendering: 'number', concept: 'temperature-uuid' },
                },
              ],
            },
          ],
        },
      ],
    });

    originalI18next = window.i18next;
    window.i18next = { language: 'en' } as typeof window.i18next;

    loading = true;
    loaded = new Subject<void>();
    const referenceRanges = jasmine.createSpyObj<ConceptReferenceRangeFormService>('referenceRanges', [
      'isLoading',
      'whenLoaded',
    ]);
    referenceRanges.isLoading.and.callFake(() => loading);
    referenceRanges.whenLoaded.and.callFake(() => loaded.pipe(take(1)));
    formSubmission = jasmine.createSpyObj<FormSubmissionService>('formSubmission', ['buildEncounterPayload']);
    const singleSpaProps = jasmine.createSpyObj<SingleSpaPropsService>('singleSpaProps', ['getProp']);

    // Only the services that submission touches are needed.
    component = new FeWrapperComponent(
      null,
      null,
      null,
      formSubmission,
      null,
      null,
      singleSpaProps,
      null,
      null,
      null,
      null,
      null,
      null,
      referenceRanges,
    );
    component.form = form;
    changeState = spyOn<any>(component, 'changeState').and.callThrough();
  });

  afterEach(() => {
    window.i18next = originalI18next;
  });

  it('shows the submitting state and validates once the reference ranges finish loading', () => {
    component.onSubmit();
    expect(changeState.calls.allArgs()).toEqual([['submitting']]);
    expect(form.showErrors).toBeFalsy();

    loading = false;
    loaded.next();
    expect(changeState.calls.allArgs()).toEqual([['submitting'], ['initial'], ['readyWithValidationErrors']]);
    expect(form.showErrors).toBe(true);
    expect(formSubmission.buildEncounterPayload).not.toHaveBeenCalled();
  });

  it('ignores another submission while one waits for the reference ranges', () => {
    component.onSubmit();
    component.onSubmit();
    expect(changeState.calls.allArgs()).toEqual([['submitting']]);

    loading = false;
    loaded.next();
    expect(changeState.calls.allArgs()).toEqual([['submitting'], ['initial'], ['readyWithValidationErrors']]);

    loading = true;
    component.onSubmit();
    expect(changeState.calls.mostRecent().args).toEqual(['submitting']);
  });

  it('drops a pending submission when the form is destroyed', () => {
    component.onSubmit();
    component.ngOnDestroy();

    loading = false;
    loaded.next();
    expect(changeState.calls.allArgs()).toEqual([['submitting']]);
    expect(form.showErrors).toBeFalsy();
  });
});

describe('FeWrapperComponent zoneless async refresh', () => {
  let originalI18next: typeof window.i18next;
  let schema$: Subject<FormSchema>;
  let currentFormUuid: string;
  let props: Record<string, any>;

  const vitalsSchema = {
    uuid: 'vitals-form-uuid',
    name: 'Vitals',
    pages: [
      {
        label: 'Vitals',
        sections: [
          {
            label: 'Vitals',
            isExpanded: 'true',
            questions: [
              {
                id: 'temperature',
                label: 'Temperature',
                type: 'obs',
                required: 'true',
                questionOptions: { rendering: 'number', concept: 'temperature-uuid' },
              },
            ],
          },
        ],
      },
    ],
  } as unknown as FormSchema;

  beforeEach(async () => {
    originalI18next = window.i18next;
    window.i18next = { language: 'en' } as typeof window.i18next;
    schema$ = new Subject<FormSchema>();
    currentFormUuid = `form-${Math.random().toString(36).slice(2)}`;
    props = {
      formUuid: currentFormUuid,
      patientUuid: 'patient-1',
      patient: { id: 'patient-1', identifier: [] },
      promptBeforeClosing: jasmine.createSpy('promptBeforeClosing'),
      handleOnValidate: jasmine.createSpy('handleOnValidate'),
      closeWorkspace: jasmine.createSpy('closeWorkspace'),
      showDiscardSubmitButtons: true,
    };

    const formSchemaService = jasmine.createSpyObj<FormSchemaService>('FormSchemaService', ['getFormSchemaByUuid']);
    formSchemaService.getFormSchemaByUuid.and.returnValue(schema$.asObservable());

    const openmrsApi = jasmine.createSpyObj<OpenmrsEsmApiService>('OpenmrsEsmApiService', ['getCurrentSession']);
    openmrsApi.getCurrentSession.and.returnValue(of({ authenticated: true } as any));

    const patientPreviousEncounter = jasmine.createSpyObj<PatientPreviousEncounterService>(
      'PatientPreviousEncounterService',
      ['getPreviousEncounter'],
    );
    patientPreviousEncounter.getPreviousEncounter.and.returnValue(Promise.resolve(undefined));

    let createdForm: Form;
    const formCreationService = jasmine.createSpyObj<FormCreationService>('FormCreationService', ['initAndCreateForm']);
    formCreationService.initAndCreateForm.and.callFake(() => Promise.resolve(createdForm));

    const singleSpaPropsService = jasmine.createSpyObj<SingleSpaPropsService>('SingleSpaPropsService', [
      'getProp',
      'getPropOrThrow',
    ]);
    singleSpaPropsService.getProp.and.callFake((name) => props[name as string]);
    singleSpaPropsService.getPropOrThrow.and.callFake((name) => props[name as string]);

    const formDataSourceService = jasmine.createSpyObj<FormDataSourceService>('FormDataSourceService', [
      'getPatientObject',
    ]);
    formDataSourceService.getPatientObject.and.returnValue({ identifiers: [] } as any);

    const conceptReferenceRangeFormService = jasmine.createSpyObj<ConceptReferenceRangeFormService>(
      'ConceptReferenceRangeFormService',
      ['connect', 'isLoading', 'whenLoaded'],
    );
    conceptReferenceRangeFormService.isLoading.and.returnValue(false);

    await TestBed.configureTestingModule({
      declarations: [FeWrapperComponent, LoaderComponent],
      imports: [
        FormEntryModule,
        NoopAnimationsModule,
        ReactiveFormsModule,
        OpenmrsApiModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OpenmrsEsmApiService, useValue: openmrsApi },
        { provide: FormSchemaService, useValue: formSchemaService },
        {
          provide: EncounterResourceService,
          useValue: jasmine.createSpyObj<EncounterResourceService>('EncounterResourceService', ['getEncounterByUuid']),
        },
        {
          provide: FormSubmissionService,
          useValue: jasmine.createSpyObj<FormSubmissionService>('FormSubmissionService', [
            'buildEncounterPayload',
            'submitPayload',
          ]),
        },
        { provide: PatientPreviousEncounterService, useValue: patientPreviousEncounter },
        { provide: FormCreationService, useValue: formCreationService },
        { provide: SingleSpaPropsService, useValue: singleSpaPropsService },
        {
          provide: ProgramResourceService,
          useValue: jasmine.createSpyObj<ProgramResourceService>('ProgramResourceService', [
            'handlePatientCareProgram',
          ]),
        },
        { provide: FormDataSourceService, useValue: formDataSourceService },
        {
          provide: PatientResourceService,
          useValue: jasmine.createSpyObj<PatientResourceService>('PatientResourceService', ['validateIdentifiers']),
        },
        {
          provide: VisitResourceService,
          useValue: jasmine.createSpyObj<VisitResourceService>('VisitResourceService', ['updateVisitDates']),
        },
        { provide: ConceptReferenceRangeFormService, useValue: conceptReferenceRangeFormService },
      ],
    }).compileComponents();

    createdForm = TestBed.inject(FormFactory).createForm(vitalsSchema as any);
  });

  afterEach(() => {
    window.i18next = originalI18next;
  });

  it('transitions from loading to ready in the DOM when form data arrives asynchronously', async () => {
    const fixture = TestBed.createComponent(FeWrapperComponent);
    await fixture.whenStable();

    expect(fixture.componentInstance.formState).toBe('loading');
    expect(fixture.nativeElement.querySelector('.loader-container')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();

    schema$.next(vitalsSchema);
    schema$.complete();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(fixture.componentInstance.formState).toBe('ready');
    expect(fixture.nativeElement.querySelector('.loader-container')).toBeNull();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
  });

  it('renders loadingError in the DOM when async form loading fails', async () => {
    const fixture = TestBed.createComponent(FeWrapperComponent);
    await fixture.whenStable();

    schema$.error(new Error('network failure'));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(fixture.componentInstance.formState).toBe('loadingError');
    expect(fixture.nativeElement.querySelector('.error-tile')).not.toBeNull();
  });

  it('updates validation error state in the DOM when validateForm action runs on an invalid form', async () => {
    const fixture = TestBed.createComponent(FeWrapperComponent);
    await fixture.whenStable();

    schema$.next(vitalsSchema);
    schema$.complete();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    window.dispatchEvent(
      new CustomEvent('ampath-form-action', {
        detail: {
          formUuid: currentFormUuid,
          patientUuid: 'patient-1',
          action: 'validateForm',
        },
      }),
    );
    await fixture.whenStable();

    expect(fixture.componentInstance.formState).toBe('readyWithValidationErrors');
    expect(fixture.componentInstance.form.showErrors).toBeTrue();
    expect(fixture.nativeElement.querySelector('.error')).not.toBeNull();
  });
});

describe('FeWrapperComponent zoneless reference ranges', () => {
  let originalI18next: typeof window.i18next;
  let createdForm: Form;
  let rangeRequests: Array<Subject<Map<string, ConceptReferenceRange>>>;

  const rangeSchema = {
    uuid: 'range-form-uuid',
    name: 'Vitals',
    pages: [
      {
        label: 'Vitals',
        sections: [
          {
            label: 'Vitals',
            isExpanded: 'true',
            questions: [
              { id: 'encDate', type: 'encounterDatetime', questionOptions: { rendering: 'date' } },
              {
                id: 'temperature',
                label: 'Temperature',
                type: 'obs',
                alert: { useConceptReferenceRange: true },
                questionOptions: { rendering: 'number', concept: 'temperature-uuid' },
              },
            ],
          },
        ],
      },
    ],
  } as unknown as FormSchema;

  beforeEach(async () => {
    originalI18next = window.i18next;
    window.i18next = { language: 'en' } as typeof window.i18next;
    rangeRequests = [];

    const formUuid = `range-form-${Math.random().toString(36).slice(2)}`;
    const props: Record<string, any> = {
      formUuid,
      patientUuid: 'patient-1',
      patient: { id: 'patient-1', identifier: [] },
      promptBeforeClosing: jasmine.createSpy('promptBeforeClosing'),
      handleOnValidate: jasmine.createSpy('handleOnValidate'),
      closeWorkspace: jasmine.createSpy('closeWorkspace'),
      showDiscardSubmitButtons: true,
    };

    const formSchemaService = jasmine.createSpyObj<FormSchemaService>('FormSchemaService', ['getFormSchemaByUuid']);
    formSchemaService.getFormSchemaByUuid.and.returnValue(of(rangeSchema));

    const openmrsApi = jasmine.createSpyObj<OpenmrsEsmApiService>('OpenmrsEsmApiService', ['getCurrentSession']);
    openmrsApi.getCurrentSession.and.returnValue(of({ authenticated: true } as any));

    const patientPreviousEncounter = jasmine.createSpyObj<PatientPreviousEncounterService>(
      'PatientPreviousEncounterService',
      ['getPreviousEncounter'],
    );
    patientPreviousEncounter.getPreviousEncounter.and.returnValue(Promise.resolve(undefined));

    const formCreationService = jasmine.createSpyObj<FormCreationService>('FormCreationService', ['initAndCreateForm']);
    formCreationService.initAndCreateForm.and.callFake(() => Promise.resolve(createdForm));

    const singleSpaPropsService = jasmine.createSpyObj<SingleSpaPropsService>('SingleSpaPropsService', [
      'getProp',
      'getPropOrThrow',
    ]);
    singleSpaPropsService.getProp.and.callFake((name) => props[name as string]);
    singleSpaPropsService.getPropOrThrow.and.callFake((name) => props[name as string]);

    const formDataSourceService = jasmine.createSpyObj<FormDataSourceService>('FormDataSourceService', [
      'getPatientObject',
    ]);
    formDataSourceService.getPatientObject.and.returnValue({ identifiers: [] } as any);

    const rangeResource = jasmine.createSpyObj<ConceptReferenceRangeResourceService>(
      'ConceptReferenceRangeResourceService',
      ['getConceptReferenceRanges'],
    );
    rangeResource.getConceptReferenceRanges.and.callFake(() => {
      const response$ = new Subject<Map<string, ConceptReferenceRange>>();
      rangeRequests.push(response$);
      return response$.asObservable();
    });

    await TestBed.configureTestingModule({
      declarations: [FeWrapperComponent, LoaderComponent],
      imports: [
        FormEntryModule,
        NoopAnimationsModule,
        ReactiveFormsModule,
        OpenmrsApiModule,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OpenmrsEsmApiService, useValue: openmrsApi },
        { provide: FormSchemaService, useValue: formSchemaService },
        {
          provide: EncounterResourceService,
          useValue: jasmine.createSpyObj<EncounterResourceService>('EncounterResourceService', ['getEncounterByUuid']),
        },
        {
          provide: FormSubmissionService,
          useValue: jasmine.createSpyObj<FormSubmissionService>('FormSubmissionService', [
            'buildEncounterPayload',
            'submitPayload',
          ]),
        },
        { provide: PatientPreviousEncounterService, useValue: patientPreviousEncounter },
        { provide: FormCreationService, useValue: formCreationService },
        { provide: SingleSpaPropsService, useValue: singleSpaPropsService },
        {
          provide: ProgramResourceService,
          useValue: jasmine.createSpyObj<ProgramResourceService>('ProgramResourceService', [
            'handlePatientCareProgram',
          ]),
        },
        { provide: FormDataSourceService, useValue: formDataSourceService },
        {
          provide: PatientResourceService,
          useValue: jasmine.createSpyObj<PatientResourceService>('PatientResourceService', ['validateIdentifiers']),
        },
        {
          provide: VisitResourceService,
          useValue: jasmine.createSpyObj<VisitResourceService>('VisitResourceService', ['updateVisitDates']),
        },
        { provide: ConceptReferenceRangeResourceService, useValue: rangeResource },
      ],
    }).compileComponents();

    createdForm = TestBed.inject(FormFactory).createForm(rangeSchema as any);
    createdForm.searchNodeByQuestionId('encDate')[0].control.setValue('2020-01-01T00:00:00Z');
    createdForm.searchNodeByQuestionId('temperature')[0].control.setValue(37);
  });

  afterEach(() => {
    window.i18next = originalI18next;
  });

  it('refreshes reference range warnings in the DOM when ranges load and reload without zone.js', async () => {
    const fixture = TestBed.createComponent(FeWrapperComponent);
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();

    expect(fixture.componentInstance.formState).toBe('ready');
    expect(rangeRequests.length).toBe(1);
    expect(fixture.nativeElement.querySelector('.reference-range-warning')).toBeNull();

    rangeRequests[0].next(
      new Map([['temperature-uuid', { uuid: 'early-range', concept: 'temperature-uuid', hiNormal: 35 }]]),
    );
    rangeRequests[0].complete();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.reference-range-warning')).not.toBeNull();

    createdForm.searchNodeByQuestionId('encDate')[0].control.setValue('2021-01-01T00:00:00Z');
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(rangeRequests.length).toBe(2);

    rangeRequests[1].next(
      new Map([['temperature-uuid', { uuid: 'later-range', concept: 'temperature-uuid', hiNormal: 40 }]]),
    );
    rangeRequests[1].complete();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.reference-range-warning')).toBeNull();
  });
});
