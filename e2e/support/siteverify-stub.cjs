// Loaded into the server under test only (NODE_OPTIONS=--require, see
// playwright.config.ts). It answers Cloudflare's siteverify call the way
// Cloudflare's *test* secret does (developers.cloudflare.com/turnstile/
// troubleshooting/testing): the passing test secret accepts the dummy token and
// nothing else. The suite then needs no internet and cannot fail because
// Cloudflare is slow or unreachable. Nothing in src/ knows about this file; the
// app still sends its normal request.
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PASSING_TEST_SECRET = "1x0000000000000000000000000000000AA";
const DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

const realFetch = globalThis.fetch;

globalThis.fetch = function patchedFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url !== SITEVERIFY) return realFetch.apply(this, arguments);

  const body = init && init.body instanceof URLSearchParams ? init.body : new URLSearchParams();
  const ok = body.get("secret") === PASSING_TEST_SECRET && body.get("response") === DUMMY_TOKEN;
  console.error(`[e2e stub] siteverify answered locally: ${ok ? "success" : "refused"}`);
  const answer = ok
    ? { success: true, challenge_ts: new Date().toISOString(), hostname: "example.com", "error-codes": [] }
    : { success: false, "error-codes": ["invalid-input-response"] };
  return Promise.resolve(Response.json(answer));
};
