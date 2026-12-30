import t from "tap";
import { buildApp } from "./index.js";

const PASSWORD = /^[a-zA-Z0-9]+$/;

t.test("GET / returns a 16-character password by default", async (t) => {
  const app = buildApp();
  t.teardown(() => app.close());

  const response = await app.inject({ method: "GET", url: "/" });
  t.equal(response.statusCode, 200, "returns a status code of 200");

  const body = response.json();
  t.equal(body.success, true, "returns success true");
  t.equal(body.password.length, 16, "password has the default length");
  t.match(body.password, PASSWORD, "password uses only letters and digits");
  t.type(body.createdAt, "number", "createdAt is a timestamp");
});

t.test("GET /?size=32 returns a password of that length", async (t) => {
  const app = buildApp();
  t.teardown(() => app.close());

  const response = await app.inject({ method: "GET", url: "/?size=32" });
  t.equal(response.statusCode, 200);
  t.equal(response.json().password.length, 32);
});

t.test("GET / rejects an invalid size", async (t) => {
  const app = buildApp();
  t.teardown(() => app.close());

  for (const size of ["abc", "2", "1000"]) {
    const response = await app.inject({ method: "GET", url: `/?size=${size}` });
    t.equal(response.statusCode, 400, `size=${size} is rejected`);
  }
});
