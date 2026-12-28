import { isolatedEntry } from './app/isolated-setup/isolated-site';

/* The dedicated MSAL v5 bridge is served through the SPA fallback, before Angular starts. */
if (window.location.pathname === '/msal-bridge') {
  document.title = 'Microsoft sign-in';
  void import('@azure/msal-browser/redirect-bridge')
    .then(({ broadcastResponseToMainFrame }) => broadcastResponseToMainFrame())
    .catch(() => { document.body.textContent = 'Microsoft sign-in could not finish. Please close this window and try again.'; });
} else if (isolatedEntry(window.location) === 'setup') {
  void Promise.all([
    import('@angular/platform-browser'),
    import('./app/isolated-setup/isolated-setup.component'),
  ]).then(([{ bootstrapApplication }, { IsolatedSetupComponent }]) => bootstrapApplication(IsolatedSetupComponent))
    .catch((error: unknown) => console.error(error));
} else {
  void Promise.all([
    import('@angular/platform-browser'),
    import('./app/app.component'),
    import('./app/app.config'),
  ]).then(([{ bootstrapApplication }, { AppComponent }, { appConfig }]) => bootstrapApplication(AppComponent, appConfig))
    .catch((error: unknown) => console.error(error));
}
