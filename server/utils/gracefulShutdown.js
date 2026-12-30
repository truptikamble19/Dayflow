function createGracefulShutdown({
  getServer,
  stopReminderScheduler,
  disconnectDatabase,
  logger = console,
  exit = process.exit,
}) {
  let shutdownPromise = null;

  return function shutdown(signal) {
    if (shutdownPromise) return shutdownPromise;

    shutdownPromise = (async () => {
      let exitCode = 0;
      logger.log(`Received ${signal}; shutting down Dayflow gracefully.`);

      try {
        const server = getServer();
        if (server?.listening) {
          await new Promise((resolve) => {
            server.close((error) => {
              if (error) {
                exitCode = 1;
                logger.error("HTTP server shutdown failed:", error);
              }
              resolve();
            });
          });
        }
      } catch (error) {
        exitCode = 1;
        logger.error("HTTP server shutdown failed:", error);
      }

      try {
        await stopReminderScheduler();
      } catch (error) {
        exitCode = 1;
        logger.error("Reminder scheduler shutdown failed:", error);
      }

      try {
        await disconnectDatabase();
      } catch (error) {
        exitCode = 1;
        logger.error("MongoDB shutdown failed:", error);
      }

      logger.log("Dayflow shutdown complete.");
      exit(exitCode);
    })();

    return shutdownPromise;
  };
}

module.exports = { createGracefulShutdown };
