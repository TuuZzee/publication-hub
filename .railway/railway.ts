import { defineRailway, postgres, preserve, project, service } from "railway/iac";

export default defineRailway((ctx) => {
  const database = postgres("postgres", { volume: { sizeMB: 500 } });
  const api = service("api", {
    build: { builder: "DOCKERFILE", dockerfilePath: "deployment/api.Dockerfile" },
    start: "node dist/main.js",
    preDeploy: "node dist/database/migrate.js",
    healthcheck: "/api/health/live",
    healthcheckTimeout: 120,
    replicas: 1,
    env: {
      NODE_ENV: "production",
      HOST: "::",
      PORT: "4000",
      PUBLIC_BASE_URL: ctx.shared.PUBLIC_BASE_URL,
      DATABASE_URL: database.env.DATABASE_URL,
      SESSION_SECRET: preserve(),
      WEB_PROXY_SECRET: ctx.shared.WEB_PROXY_SECRET,
      ENABLE_API_DOCS: "false",
      LOG_LEVEL: "info",
    },
  });

  const web = service("web", {
    build: { builder: "DOCKERFILE", dockerfilePath: "deployment/web.Dockerfile" },
    start: "node scripts/production.mjs",
    healthcheck: "/health/live",
    healthcheckTimeout: 120,
    replicas: 1,
    env: {
      NODE_ENV: "production",
      HOST: "::",
      PORT: "3000",
      PUBLIC_BASE_URL: ctx.shared.PUBLIC_BASE_URL,
      API_INTERNAL_ORIGIN: "http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000",
      WEB_PROXY_SECRET: ctx.shared.WEB_PROXY_SECRET,
    },
  });

  // Connect the GitHub source and generate the Web domain in the dashboard.
  return project("publication-hub", { resources: [database, api, web] });
});
