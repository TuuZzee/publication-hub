import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { test } from "node:test";
import { createRailwayContext, project } from "railway/iac";
import definition from "../.railway/railway.ts";

test("Railway configuration evaluates offline with private service references", async () => {
  const { resources } = await definition(
    createRailwayContext({ environment: "production" }),
    project,
  );
  assert.deepEqual(
    resources.map(({ address }) => address),
    ["database.postgres", "service.api", "service.web"],
  );
  const [database, api, web] = resources;
  assert.equal(database.engine, "postgres");
  for (const service of [api, web]) {
    assert.equal(service.source, undefined);
    assert.equal(service.networking, undefined);
    assert.equal(service.deploy.numReplicas, 1);
    assert.equal(service.build.builder, "DOCKERFILE");
    await access(new URL(`../${service.build.dockerfilePath}`, import.meta.url));
    assert.deepEqual(service.variables.WEB_PROXY_SECRET, {
      type: "sharedReference",
      name: "WEB_PROXY_SECRET",
    });
  }
  assert.deepEqual(api.variables.DATABASE_URL, {
    type: "reference",
    resource: "database.postgres",
    output: "DATABASE_URL",
  });
  assert.equal(api.variables.SESSION_SECRET.type, "preserve");
  assert.equal(web.variables.DATABASE_URL, undefined);
  assert.equal(web.variables.SESSION_SECRET, undefined);
  assert.equal(
    web.variables.API_INTERNAL_ORIGIN.value,
    "http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000",
  );
  assert.deepEqual(api.deploy.preDeployCommand, ["node dist/database/migrate.js"]);
  assert.equal(api.deploy.healthcheckPath, "/api/health/live");
  assert.equal(web.deploy.healthcheckPath, "/health/live");
});
