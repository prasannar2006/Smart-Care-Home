import { port } from "./config/env";
import app from "./app";
import { prisma } from "./config/database";

const server = app.listen(port, () => console.log(`Smart Care Home API listening on http://localhost:${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  }));
}
