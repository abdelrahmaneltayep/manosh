// Runs the connection test and each trigger through Zapier's own test harness
// against a running Mannon. Usage:
//   MANNON_BASE_URL=http://127.0.0.1:3100 MANNON_API_KEY=mnn_... node try.js
const core = require("zapier-platform-core");
const app = require("./index.js");

const appTester = core.createAppTester(app);
const bundle = { authData: { apiKey: process.env.MANNON_API_KEY } };

(async () => {
  const me = await appTester(app.authentication.test, bundle);
  console.log("connection:", JSON.stringify(me));
  for (const key of Object.keys(app.triggers)) {
    const items = await appTester(app.triggers[key].operation.perform, bundle);
    console.log(`${key}: ${items.length} item(s)`, items[0] ? JSON.stringify(items[0]) : "");
  }
})().catch((e) => {
  console.error("failed:", e.message);
  process.exit(1);
});
