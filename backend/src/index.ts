import "dotenv/config";
import { createApp } from "./app.js";
import { purge, send, stopJobs } from "./lib/jobs.js";
import { prisma } from "./lib/prisma.js";
import { startSantaMove, stopSantaMove } from "./lib/santaMove.js";
import { closeSessions } from "./lib/sessions.js";

const port = Number(process.env.PORT) || 3001;

const server = createApp().listen(port, () => {
  console.log(`Donegeon API listening on http://localhost:${port}`);
});

// Nothing asks the database on a clock (lib/jobs.ts), so it can sleep while the server is up. On start: what was deleted
// just before the server last went to sleep is purged (later, each change schedules a purge a minute on), and what came
// due meanwhile is sent, which sets the timer for the next planned notification (a saved plan sets it again).
void purge();
void send();
// Only on a computer running Secret Santa while the hosted database was away (lib/santaMove.ts).
startSantaMove();

// The host stops the server on every deploy and when it puts it to sleep: requests under way are answered first,
// then the database connections (Prisma's and the sessions') are closed, instead of being cut off.
function shutDown(signal: string) {
  console.log(`${signal}: stopping`);
  stopJobs();
  stopSantaMove();
  server.close(() => {
    void Promise.allSettled([prisma.$disconnect(), closeSessions()]).then(() => process.exit(0));
  });
  // Connections kept open by browsers would hold it up: they are given a few seconds.
  setTimeout(() => process.exit(0), 8000).unref();
  server.closeIdleConnections();
}
process.once("SIGTERM", () => shutDown("SIGTERM"));
process.once("SIGINT", () => shutDown("SIGINT"));
