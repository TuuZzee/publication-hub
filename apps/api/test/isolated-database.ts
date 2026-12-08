import { randomUUID } from "node:crypto";
import { connectDatabase, connectTestDatabase } from "../src/database/connection.ts";

export async function createIsolatedDatabase() {
  const admin = await connectTestDatabase();
  // Only use the generated hexadecimal suffix in interpolated SQL identifiers.
  const name = `ph_test_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(admin.url);
  url.pathname = `/${name}`;

  try {
    await admin.pool.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
    try {
      const connection = await connectDatabase(url);
      return {
        ...connection,
        name,
        url,
        async dispose() {
          try {
            await connection.close();
            await admin.pool.query(`DROP DATABASE "${name}"`);
          } finally {
            await admin.close();
          }
        },
      };
    } catch (error) {
      await admin.pool.query(`DROP DATABASE "${name}"`);
      throw error;
    }
  } catch (error) {
    await admin.close();
    throw error;
  }
}
