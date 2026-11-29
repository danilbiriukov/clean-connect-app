import { createApp } from "./server/app.js";

async function main(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT должен быть числом от 1 до 65535.");
  }
  const app = await createApp({
    ...(process.env.CATALOG_PATH
      ? { catalogPath: process.env.CATALOG_PATH }
      : {}),
    ...(process.env.DB_PATH ? { databasePath: process.env.DB_PATH } : {}),
  });
  app.enableShutdownHooks();
  try {
    await app.listen(port, "127.0.0.1");
  } catch (error) {
    await app.close();
    throw error;
  }
  console.log(`Clean Connect: http://127.0.0.1:${port}`);
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : "Не удалось запустить Clean Connect.",
  );
  process.exitCode = 1;
});
