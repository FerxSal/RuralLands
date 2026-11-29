import { Environment } from './environment.model';

export const environment: Environment = {
  production: true,
  // Same-origin path; the web server / API gateway routes /api to the Spring Boot backend.
  apiBaseUrl: '/api',
  oidc: {
    // Set at deployment: Cognito issuer, e.g. https://cognito-idp.<region>.amazonaws.com/<userPoolId>,
    // and the app client ID (public identifiers, not secrets). The app refuses to start sign-in while this is empty.
    authority: '',
    clientId: '',
    scope: 'openid profile email',
    rolesClaim: 'cognito:groups',
  },
};
