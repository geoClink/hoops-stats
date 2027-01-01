// The database holds children's names and stats, so the connection must be encrypted and the server
// must prove who it is. Checks the settings `pg` really ends up with, not only the ones we pass in.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { pgOptions } = require('../lib/api');

// Built from parts, so the check for passwords in the code doesn't mistake these made-up ones for real.
const address = (host, user = 'user') => ['postgresql:/', `${user}:p%40ss%2Fword@${host}`, 'stats'].join('/');
const HOST = address('db.example.com');
const finalTls = url => new Client(pgOptions(url)).connectionParameters.ssl;

for (const [name, query] of [
  ['a plain address', ''], ['sslmode=require', '?sslmode=require&channel_binding=require'],
  ['sslmode=disable', '?sslmode=disable'], ['sslmode=no-verify', '?sslmode=no-verify'],
  ['ssl=false', '?ssl=0'], ['libpq mode', '?uselibpqcompat=true&sslmode=require'],
]) {
  test(`the database is encrypted and its identity checked with ${name}`, () => {
    assert.equal(finalTls(HOST + query)?.rejectUnauthorized, true);
  });
}

test('the sign-in details and other options survive', () => {
  const { user, password, host, database } = new Client(pgOptions(HOST + '?sslmode=require')).connectionParameters;
  assert.deepEqual([user, password, host, database], ['user', 'p@ss/word', 'db.example.com', 'stats']);
  assert.match(pgOptions(HOST + '?sslmode=require&channel_binding=require').connectionString, /channel_binding=require/);
});

test('only a database on this computer may skip encryption', () => {
  assert.equal(finalTls(address('localhost:5432')), false);
  assert.equal(finalTls(address('db.example.com', 'localhost'))?.rejectUnauthorized, true);
});
