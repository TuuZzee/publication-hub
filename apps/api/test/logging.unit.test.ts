import { expect, it } from "vitest";
import { readLogLevels } from "../src/config.ts";

it("defaults to informational development logging and quiet production logging", () => {
  expect(readLogLevels({})).toEqual(["error", "warn", "log"]);
  expect(readLogLevels({ NODE_ENV: "production" })).toEqual(["error", "warn"]);
  expect(readLogLevels({ NODE_ENV: "test" })).toEqual(["error", "warn"]);
});

it.each([
  ["error", ["error"]],
  ["warn", ["error", "warn"]],
  ["info", ["error", "warn", "log"]],
  ["debug", ["error", "warn", "log", "debug"]],
] as const)("honors LOG_LEVEL=%s", (setting, levels) => {
  expect(readLogLevels({ NODE_ENV: "production", LOG_LEVEL: setting })).toEqual(levels);
});

it("rejects unsupported values without logging the input", () => {
  for (const level of ["verbose", "", "toString", "sensitive-value"]) {
    expect(() => readLogLevels({ LOG_LEVEL: level })).toThrow(
      /^LOG_LEVEL must be error, warn, info, or debug\.$/,
    );
  }
});
