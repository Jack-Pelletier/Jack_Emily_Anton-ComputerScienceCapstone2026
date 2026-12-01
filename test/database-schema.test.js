const test = require('node:test');
const assert = require('node:assert/strict');
const { checkDatabaseSchema } = require('../server');

test('startup schema checks use read-only queries without retrieving project or account data', async () => {
  const queries = [];
  await checkDatabaseSchema({
    async execute(sql) { queries.push(sql); return [[]]; }
  });
  assert.equal(queries.length, 3);
  for (const sql of queries) assert.match(sql, /^SELECT [\w, ]+ FROM \w+ LIMIT 0$/);
});

test('missing known columns identify the schema repair rather than suggesting credential changes', async t => {
  for (const [table, column] of [['Project', 'IsPublic'], ['FacultyAccount', 'NormalizedEmail']]) {
    await t.test(`${table}.${column}`, async () => {
      await assert.rejects(checkDatabaseSchema({
        async execute(sql) {
          if (sql.includes(`FROM ${table} `)) {
            throw Object.assign(new Error('Private driver details'), {
              code: 'ER_BAD_FIELD_ERROR', sqlMessage: `Unknown column '${column}' in 'field list'`
            });
          }
          return [[]];
        }
      }), error => {
        assert.ok(error.message.includes(`missing column ${table}.${column}`));
        assert.match(error.message, /existing-database setup in Readme/);
        assert.doesNotMatch(error.message, /\.env|Private driver details/);
        return true;
      });
    });
  }
});

test('a missing table names the required table without exposing the configured database name', async () => {
  await assert.rejects(checkDatabaseSchema({
    async execute(sql) {
      if (sql.includes('FROM PDFCleanup ')) {
        throw Object.assign(new Error('Private connection details'), {
          code: 'ER_NO_SUCH_TABLE', sqlMessage: "Table 'private_database.PDFCleanup' doesn't exist"
        });
      }
      return [[]];
    }
  }), error => {
    assert.match(error.message, /missing required table PDFCleanup/);
    assert.match(error.message, /database setup in Readme/);
    assert.doesNotMatch(error.message, /private_database|Private connection details/);
    return true;
  });
});

test('unexpected missing-column diagnostics fall back to known schema identifiers', async () => {
  await assert.rejects(checkDatabaseSchema({
    async execute() {
      throw Object.assign(new Error('secret-password'), {
        code: 'ER_BAD_FIELD_ERROR', sqlMessage: "Unknown column 'secret-password' in 'field list'",
        sql: 'private SQL text'
      });
    }
  }), error => {
    assert.match(error.message, /Project is missing a required column \(Industry, Approved, IsPublic\)/);
    assert.match(error.message, /Readme/);
    assert.doesNotMatch(error.message, /secret-password|private SQL text/);
    return true;
  });
});

test('connection failures retain generic setup guidance without driver details', async t => {
  for (const code of ['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR', undefined, 'secret-password\n']) {
    await t.test(code || 'missing code', async () => {
      await assert.rejects(checkDatabaseSchema({
        async execute() {
          throw Object.assign(new Error('private-host secret-password'), {
            code, sqlMessage: 'private database diagnostics', sql: 'private SQL text'
          });
        }
      }), error => {
        assert.match(error.message, /^MySQL is not ready \([A-Z_]+\)\. Check \.env and the database setup in Readme\.$/);
        assert.doesNotMatch(error.message, /private|secret-password/);
        return true;
      });
    });
  }
});
