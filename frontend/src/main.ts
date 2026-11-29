import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';

// The config is imported lazily so that a configuration error (e.g. missing OIDC settings in a production build)
// is caught here and shown, instead of leaving a blank page with only a console error.
import('./app/app.config')
  .then(({ appConfig }) => bootstrapApplication(App, appConfig))
  .catch((err: unknown) => {
    console.error(err);
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = 'RuralLands could not start. Check the application configuration.';
    document.body.replaceChildren(message);
  });
