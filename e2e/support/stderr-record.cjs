// Loaded into the server under test only. Copies what the server writes to
// stderr into a file, so a test can check what a failure leaves in the logs.
/* eslint-disable @typescript-eslint/no-require-imports -- loaded with --require */
const { appendFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

const LOG_FILE = path.join(process.cwd(), ".e2e", "server-errors.log");
const write = process.stderr.write;

process.stderr.write = function recordedWrite(chunk, ...rest) {
  mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  appendFileSync(LOG_FILE, chunk);
  return write.call(this, chunk, ...rest);
};
