import { Logger, type OnModuleDestroy } from "@nestjs/common";
import connectPgSimple from "connect-pg-simple";
import type { Express, Response } from "express";
import session from "express-session";
import type { Pool } from "pg";
import type { SessionConfig } from "./config.ts";
import { ApiError } from "../errors/api-error.ts";
import { verifyWebTls } from "./web-proxy.ts";

const PgStore = connectPgSimple(session);
const logger = new Logger("Sessions");

export class SessionService implements OnModuleDestroy {
  private readonly store: InstanceType<typeof PgStore>;
  readonly config: SessionConfig;

  constructor(config: SessionConfig, pool: Pool) {
    this.config = config;
    this.store = new PgStore({
      pool,
      tableName: "user_sessions",
      schemaName: "public",
      createTableIfMissing: false,
      disableTouch: true,
      errorLog: () => logger.error("PostgreSQL session maintenance failed."),
    });
  }

  attach(app: Express) {
    const { proxyIp, cookieName, cookie, secret, webProxySecret } = this.config;
    if (proxyIp) {
      const normalize = (ip: string) => ip.replace(/^::ffff:/, "");
      const trustedIp = normalize(proxyIp);
      app.set("trust proxy", (ip: string, hop: number) => hop === 0 && normalize(ip) === trustedIp);
    }

    if (webProxySecret) app.use("/api", verifyWebTls(webProxySecret));
    const middleware = session({
      store: this.store,
      name: cookieName,
      cookie,
      secret,
      resave: false,
      saveUninitialized: false,
      ...(webProxySecret && { proxy: true }),
    });
    app.use("/api", (request, response, next) => {
      if (request.path === "/health/live") {
        next();
        return;
      }
      middleware(request, response, (error?: unknown) => {
        if (error) next(new ApiError("INTERNAL_ERROR"));
        else next();
      });
    });
  }

  async onModuleDestroy() {
    await this.store.close();
  }
}

export function clearSessionCookie(response: Response, { cookieName, cookie }: SessionConfig) {
  const { path, httpOnly, sameSite, secure } = cookie;
  response.clearCookie(cookieName, { path, httpOnly, sameSite, secure });
}
