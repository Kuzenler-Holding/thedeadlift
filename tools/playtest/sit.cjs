/** sit.cjs <port> <SEAT> <command> ... / <command> ... : one or more commands at a table.ts table. */
const http = require("node:http");
const [port, seat, ...rest] = process.argv.slice(2);
const steps = rest.join("\u0000").split("\u0000/\u0000").map((x) => x.split("\u0000"));
const send = (step) =>
  new Promise((ok, bad) => {
    const req = http.request({ host: "127.0.0.1", port: Number(port), method: "POST" }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => ok(out));
    });
    req.on("error", bad);
    req.end(JSON.stringify([seat, ...step]));
  });
(async () => {
  for (const step of steps) console.log(`> ${step.join(" ")}\n${await send(step)}`);
})().catch((e) => {
  console.error(`no table there? ${e.message}`);
  process.exit(1);
});
