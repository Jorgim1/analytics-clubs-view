import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveIp, extrairIp } from "@/lib/oauth/ip";

const h = (obj) => new Headers(obj);

test("extrairIp: x-real-ip tem prioridade, depois o primeiro do x-forwarded-for, depois desconhecido", () => {
  assert.equal(extrairIp(h({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" })), "203.0.113.7");
  assert.equal(extrairIp(h({ "x-forwarded-for": "198.51.100.1, 10.0.0.1, 10.0.0.2" })), "198.51.100.1");
  assert.equal(extrairIp(h({ "x-forwarded-for": "  198.51.100.9  " })), "198.51.100.9");
  assert.equal(extrairIp(h({})), "desconhecido");
});

test("chaveIp: 32 hexadecimais, estavel, e IPs diferentes dao chaves diferentes", () => {
  const a = chaveIp("203.0.113.7");
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(a, chaveIp("203.0.113.7"));
  assert.notEqual(a, chaveIp("203.0.113.8"));
  assert.match(chaveIp("desconhecido"), /^[0-9a-f]{32}$/);
});

test("chaveIp: o IP nunca aparece na chave", () => {
  assert.equal(chaveIp("203.0.113.7").includes("203"), false);
});

test("chaveIp: IPv6 e agrupado pelos 64 bits superiores", () => {
  const base = chaveIp("2001:db8:abcd:12::1");
  assert.equal(chaveIp("2001:db8:abcd:12:ffff:ffff:ffff:ffff"), base);
  assert.equal(chaveIp("2001:0DB8:abcd:0012:0:0:0:5"), base);
  assert.notEqual(chaveIp("2001:db8:abcd:13::1"), base);
  assert.notEqual(chaveIp("2001:db8:abcd::1"), base);
});

test("chaveIp: IPv6 com cauda IPv4 e com colchetes ou zona nao quebra", () => {
  assert.match(chaveIp("::ffff:203.0.113.7"), /^[0-9a-f]{32}$/);
  assert.equal(chaveIp("[2001:db8::1]"), chaveIp("2001:db8::1"));
  assert.equal(chaveIp("fe80::1%eth0"), chaveIp("fe80::2"));
  // Invalido: cai no valor bruto, mas continua devolvendo uma chave.
  assert.match(chaveIp("1:2:3:4:5:6:7:8:9"), /^[0-9a-f]{32}$/);
});
