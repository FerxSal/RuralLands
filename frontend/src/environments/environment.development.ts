import { Environment } from './environment.model';

export const environment: Environment = {
  production: false,
  // In dev, `ng serve` proxies /api to http://localhost:8080 (see proxy.conf.json), so no CORS is needed.
  apiBaseUrl: '/api',
  map: {
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  oidc: {
    // Local Keycloak from docker-compose.yml (realm and client come from docker/keycloak/rurallands-realm.json).
    authority: 'http://localhost:8081/realms/rurallands',
    clientId: 'rurallands-spa',
    scope: 'openid profile email',
    rolesClaim: 'cognito:groups',
  },
};
