import { join } from "node:path";
import { $ } from "bun";

const site = join(import.meta.dirname, "zig-out");
await $`zig build site`.cwd(import.meta.dirname);
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const file = Bun.file(
      join(site, pathname.endsWith("/") ? `${pathname}index.html` : pathname),
    );
    return (await file.exists())
      ? new Response(file)
      : new Response("not found", { status: 404 });
  },
});
console.log(`http://127.0.0.1:${server.port}/`);
