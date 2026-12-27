/**
 * play.cjs <seat> <command> [args]   e.g.  play.cjs cagri hold d+e 900
 * Chain with "/":                          play.cjs cagri hold a 600 / hold e 3000 / shot winch
 */
const http = require("node:http");
const [seat, ...rest] = process.argv.slice(2);
const steps = rest.join("\u0000").split("\u0000/\u0000").map((s) => s.split("\u0000"));

const send = (step) =>
  new Promise((ok, bad) => {
    const req = http.request(
      { host: "127.0.0.1", port: Number(process.env.PLAYTEST_PORT || 7788), method: "POST" },
      (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => ok({ out, bad: res.statusCode !== 200 }));
      }
    );
    req.on("error", bad);
    req.end(JSON.stringify([seat, ...step]));
  });

(async () => {
  for (const step of steps) {
    const { out, bad } = await send(step);
    console.log(`> ${step.join(" ")}\n${out}`);
    if (bad) process.exit(1);
  }
})().catch((e) => {
  console.error(`daemon not running? ${e.message}`);
  process.exit(1);
});
