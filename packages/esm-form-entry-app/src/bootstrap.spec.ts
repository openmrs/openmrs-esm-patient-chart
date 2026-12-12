import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { singleSpaAngular } from 'single-spa-angular';
import { AppModule } from './app/app.module';
import { createLifecycles } from './bootstrap';
import { singleSpaPropsSubject, SingleSpaProps } from './single-spa-props';

describe('bootstrap (zoneless)', () => {
  let originalI18next: typeof window.i18next;

  beforeEach(() => {
    originalI18next = window.i18next;
    window.i18next = { language: 'en' } as typeof window.i18next;
  });

  afterEach(() => {
    window.i18next = originalI18next;
  });

  it('configures AppModule with provideZonelessChangeDetection (NoopNgZone)', () => {
    TestBed.configureTestingModule({
      imports: [AppModule],
    });

    const ngZone = TestBed.inject(NgZone);
    let insideAngularZone = true;
    ngZone.run(() => {
      insideAngularZone = NgZone.isInAngularZone();
    });

    expect(insideAngularZone).toBeFalse();
  });

  it('passes NgZone: "noop" and omits getSingleSpaExtraProviders when bootstrapping single-spa', async () => {
    const mockModuleRef = {
      injector: { get: () => null },
      destroy: jasmine.createSpy('destroy'),
    } as any;
    const bootstrapModuleSpy = jasmine.createSpy('bootstrapModule').and.returnValue(Promise.resolve(mockModuleRef));
    const platformFactorySpy = jasmine.createSpy('platformFactory').and.returnValue({
      bootstrapModule: bootstrapModuleSpy,
    } as any);

    let capturedOptions: Parameters<typeof singleSpaAngular>[0] | undefined;
    const singleSpaFactorySpy = ((options: Parameters<typeof singleSpaAngular>[0]) => {
      capturedOptions = options;
      return singleSpaAngular(options);
    }) as typeof singleSpaAngular;

    const lifecycles = createLifecycles(platformFactorySpy as any, singleSpaFactorySpy);

    expect(capturedOptions?.NgZone).toBe('noop');
    expect(capturedOptions?.template).toBe('<my-app-root />');

    const container = document.createElement('div');
    document.body.appendChild(container);

    const props = {
      name: '@openmrs/esm-form-entry-app',
      domElement: container,
      view: 'form',
      formUuid: 'form-uuid',
      patientUuid: 'patient-uuid',
      patient: { id: 'patient-uuid' },
      visitStartDatetime: '',
      visitStopDatetime: '',
      closeWorkspace: jasmine.createSpy('closeWorkspace'),
      mountParcel: jasmine.createSpy('mountParcel'),
      singleSpa: {} as any,
    } as unknown as SingleSpaProps;

    const emittedProps: SingleSpaProps[] = [];
    const sub = singleSpaPropsSubject.subscribe((prop) => emittedProps.push(prop));

    try {
      const bootstrapFn = Array.isArray(lifecycles.bootstrap) ? lifecycles.bootstrap[0] : lifecycles.bootstrap;
      const mountFn = Array.isArray(lifecycles.mount) ? lifecycles.mount[0] : lifecycles.mount;
      const unmountFn = Array.isArray(lifecycles.unmount) ? lifecycles.unmount[0] : lifecycles.unmount;

      await bootstrapFn(props);
      await mountFn(props);

      expect(platformFactorySpy).toHaveBeenCalledWith();
      expect(bootstrapModuleSpy).toHaveBeenCalledWith(AppModule, { ngZone: 'noop' });
      expect(emittedProps[emittedProps.length - 1]).toBe(props);

      await unmountFn(props);
      expect(mockModuleRef.destroy).toHaveBeenCalled();
    } finally {
      sub.unsubscribe();
      container.remove();
    }
  });
});
