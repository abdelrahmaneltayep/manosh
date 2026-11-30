// Checks the app definition against Zapier's own schema (no Zapier account needed):
// the core compiles the app the way `zapier push` does, then the schema validates it.
const core = require("zapier-platform-core");
const schema = require("zapier-platform-schema");
const app = require("./index.js");

core.createAppHandler(app)({ command: "definition", platformVersion: core.version }, {}, (err, res) => {
  if (err) {
    console.error(err.message || err);
    process.exit(1);
  }
  const { errors } = schema.validateAppDefinition(res.results);
  if (errors.length) {
    for (const e of errors) console.error(`${e.property}: ${e.message}`);
    process.exit(1);
  }
  console.log("App definition is valid.");
});
