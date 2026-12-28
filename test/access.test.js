import test from "node:test";
import assert from "node:assert/strict";
import { allowedEmail, authorized } from "../src/access.js";

test("solo el dominio corporativo exacto", () => {
  assert.equal(allowedEmail("fito@FAS.COM.UY"), true);
  for (const email of ["a@evilfas.com.uy", "a@fas.com.uy.ejemplo.com", "a@sub.fas.com.uy", "", null])
    assert.equal(allowedEmail(email), false);
});
test("requiere identidad validada por Access", async () => {
  assert.equal(await authorized({}), false);
  assert.equal(await authorized({access:{getIdentity:async()=>({email:"a@fas.com.uy"})}}), true);
  assert.equal(await authorized({access:{getIdentity:async()=>{throw Error("fallo")}}}), false);
});
