import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";

const app = await NestFactory.create(AppModule, new ExpressAdapter());
app.setGlobalPrefix("api");
await app.listen(4000, "127.0.0.1");
