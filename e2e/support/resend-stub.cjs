// Loaded into the server under test only, like siteverify-stub.cjs. It answers
// Resend's send call locally, so no test sends an email, and writes what would
// have been sent to a file the tests read. Nothing in src/ knows about it.
/* eslint-disable @typescript-eslint/no-require-imports -- loaded with --require */
const { appendFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

const SEND_URL = "https://api.resend.com/emails";
const SENT_FILE = path.join(process.cwd(), ".e2e", "sent-emails.jsonl");

const realFetch = globalThis.fetch;

globalThis.fetch = function patchedFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url !== SEND_URL) return realFetch.apply(this, arguments);

  mkdirSync(path.dirname(SENT_FILE), { recursive: true });
  appendFileSync(SENT_FILE, `${init.body}\n`);
  console.error("[e2e stub] email recorded, not sent");
  return Promise.resolve(Response.json({ id: "e2e" }));
};
