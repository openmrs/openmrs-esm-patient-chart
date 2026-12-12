import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { singleSpaAngular } from 'single-spa-angular';
import { AppModule } from './app/app.module';
import { environment } from './environments/environment';
import { singleSpaPropsSubject, SingleSpaProps } from './single-spa-props';

if (environment.production) {
  enableProdMode();
}

export function createLifecycles(
  platformFactory = () => platformBrowserDynamic(),
  singleSpaFactory = singleSpaAngular,
) {
  return singleSpaFactory({
    bootstrapFunction: (singleSpaProps) => {
      singleSpaPropsSubject.next(singleSpaProps as SingleSpaProps);
      return platformFactory().bootstrapModule(AppModule, { ngZone: 'noop' });
    },
    template: '<my-app-root />',
    NgZone: 'noop',
  });
}

const lifecycles = createLifecycles();

export const bootstrap = lifecycles.bootstrap;
export const mount = lifecycles.mount;
export const unmount = lifecycles.unmount;
