const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('../server');
const session = require('express-session');

const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');

function submission(fields = {}, file = { name: 'project.pdf', contents: pdf }) {
  const form = new FormData();
  const singleContact = fields.contacts === undefined ? { contactName: 'Student' } : {};
  for (const [key, value] of Object.entries({
    projectTitle: 'Street Map', projectAbstract: 'A campus mapping project.', ...singleContact, ...fields
  })) {
    if (value !== null) form.append(key, value);
  }
  if (file) form.append('projectFile', new Blob([file.contents], { type: 'application/pdf' }), file.name);
  return form;
}

// Exercise the real HTTP routes, but keep tests independent of MySQL and Supabase.
async function setup(t, options = {}) {
  const calls = { connections: 0, queries: [], transaction: [], uploads: [], downloads: [], removals: [], signed: [] };
  const connection = {
    async beginTransaction() { calls.transaction.push('begin'); },
    async execute(sql, values) {
      calls.queries.push({ sql, values });
      if (options.failSql && sql.includes(options.failSql)) throw new Error('Internal database failure');
      return [{ insertId: sql.includes('INSERT INTO StudentInfo') ? 7 : 42 }];
    },
    async commit() {
      calls.transaction.push('commit');
      if (options.failCommit) throw new Error('Connection lost during commit');
    },
    async rollback() { calls.transaction.push('rollback'); },
    release() { calls.transaction.push('release'); }
  };
  const db = {
    async getConnection() { calls.connections++; return connection; },
    async execute(sql, values) {
      if (sql.includes('FROM FacultyAccount')) {
        return [[{ AccountID: 1, Email: 'faculty@example.edu' }]];
      }
      calls.queries.push({ sql, values });
      return [options.read ? options.read(sql, values) : []];
    }
  };
  const storage = {
    from(bucket) {
      return {
        async upload(path, contents, settings) {
          calls.uploads.push({ bucket, path, contents, settings });
          return { error: options.failUpload ? new Error('Internal storage failure') : null };
        },
        async download(path) {
          calls.downloads.push({ bucket, path });
          return options.download ? options.download(path) : { data: new Blob([pdf]), error: null };
        },
        async remove(paths) {
          calls.removals.push({ bucket, paths });
          return { error: null };
        },
        async createSignedUrl(path, seconds) {
          calls.signed.push({ bucket, path, seconds });
          return options.failSignedUrl
            ? { error: new Error('Storage unavailable') }
            : { data: { signedUrl: 'https://storage.example.com/project.pdf?token=temporary' }, error: null };
        }
      };
    }
  };
  let nonce;
  const auth = options.disableAuth ? null : {
    clientId: 'test-client', clientSecret: 'test-secret', publicOrigin: 'http://localhost',
    sessionSecret: 'test-only-session-secret-with-more-than-32-bytes', store: new session.MemoryStore(),
    googleClient: {
      generateAuthUrl(params) { nonce = params.nonce; return `https://accounts.google.com/?state=${params.state}`; },
      async getToken() { return { tokens: { id_token: 'test-token' } }; },
      async verifyIdToken() { return { getPayload: () => ({ sub: 'faculty-subject', email: 'faculty@example.edu', email_verified: true, hd: 'example.edu', nonce }) }; }
    }
  };
  const app = createApp({ db, storage, bucket: 'project-pdfs', auth, renderPdfPreview: options.renderPdfPreview });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (url, settings) => fetch(base + url, settings);
  async function signIn() {
    const start = await request('/auth/google', { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const callback = await request(`/auth/google/callback?code=test-code&state=${state}`, {
      redirect: 'manual', headers: { Cookie: start.headers.getSetCookie()[0].split(';')[0] }
    });
    assert.equal(callback.headers.get('location'), '/');
    const Cookie = callback.headers.getSetCookie()[0].split(';')[0];
    const result = await (await request('/api/auth/session', { headers: { Cookie } })).json();
    return { Cookie, Origin: 'http://localhost', 'X-CSRF-Token': result.csrfToken };
  }
  return { calls, request, signIn };
}

test('a later team member can supply the only name and keep it private', async t => {
  const { calls, request } = await setup(t);
  const contacts = [{ contactName: ' ' }, { contactName: ' Ana ', anonymous: true }];
  const response = await request('/api/projects', {
    method: 'POST', body: submission({ contacts: JSON.stringify(contacts) })
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { projectId: 42, message: 'Project submitted for faculty review.' });
  assert.deepEqual(calls.transaction, ['begin', 'commit', 'release']);
  assert.equal(calls.uploads.length, 1);
  assert.match(calls.uploads[0].path, /^42\/[a-f\d-]+\.pdf$/);
  assert.deepEqual(calls.uploads[0].settings, { contentType: 'application/pdf', upsert: false });
  const project = calls.queries.find(query => query.sql.startsWith('INSERT INTO Project ('));
  assert.deepEqual(project.values, ['Street Map', 'A campus mapping project.', null]);
  const storedPdf = calls.queries.find(query => query.sql.startsWith('INSERT INTO ProjectPDF'));
  assert.deepEqual(storedPdf.values, [42, 'project-pdfs', calls.uploads[0].path, 'project.pdf']);
  const students = calls.queries.filter(query => query.sql.includes('INSERT INTO StudentInfo'));
  assert.deepEqual(students.map(query => query.values), [[42, 'Ana', null, null, false]]);
  assert.deepEqual(calls.removals, []);
});

test('optional contacts stay private and duplicate keywords are stored once', async t => {
  const { calls, request } = await setup(t);
  const response = await request('/api/projects', {
    method: 'POST', body: submission({
      projectIndustry: 'Education', projectTags: ' JavaScript, javascript, Maps, ',
      contactName: 'Student', contactEmail: 'student@example.com', contactPhone: '555-123-4567',
      contactLinkedin: 'linkedin.com/in/student', contactGithub: 'https://github.com/student'
    })
  });
  assert.equal(response.status, 201);
  const keywords = calls.queries.filter(query => query.sql.startsWith('INSERT INTO Keywords'));
  assert.equal(keywords.length, 2);
  assert.deepEqual(keywords.map(query => query.values[0].toLowerCase()), ['javascript', 'maps']);
  const contact = calls.queries.find(query => query.sql.includes('INSERT INTO StudentInfo'));
  assert.deepEqual(contact.values, [42, 'Student', 'student@example.com', '555-123-4567', false]);
  const websites = calls.queries.filter(query => query.sql.includes('INSERT INTO StudentWebsites'));
  assert.deepEqual(websites.map(query => query.values), [
    [7, 'LinkedIn', 'https://linkedin.com/in/student'], [7, 'GitHub', 'https://github.com/student']
  ]);
});

test('every team member is saved as a private contact', async t => {
  const { calls, request } = await setup(t);
  const members = [
    { contactName: 'Ana', contactEmail: 'ana@example.com', anonymous: true },
    { contactName: 'Ben', contactGithub: 'github.com/ben', anonymous: false }
  ];
  const response = await request('/api/projects', {
    method: 'POST', body: submission({ contacts: JSON.stringify(members) })
  });
  assert.equal(response.status, 201);
  const students = calls.queries.filter(query => query.sql.includes('INSERT INTO StudentInfo'));
  assert.deepEqual(students.map(query => query.values[1]), ['Ana', 'Ben']);
  assert.deepEqual(students.map(query => query.values[4]), [false, true]);
  const bad = await request('/api/projects', {
    method: 'POST', body: submission({ contacts: JSON.stringify([{ contactEmail: 'invalid' }]) })
  });
  assert.equal(bad.status, 400);
});

test('invalid submissions are rejected before database or storage writes', async t => {
  const cases = [
    ['missing title', () => submission({ projectTitle: null })],
    ['blank abstract', () => submission({ projectAbstract: '   ' })],
    ['long title', () => submission({ projectTitle: 'x'.repeat(501) })],
    ['long abstract', () => submission({ projectAbstract: 'x'.repeat(2001) })],
    ['long industry', () => submission({ projectIndustry: 'x'.repeat(101) })],
    ['long keyword', () => submission({ projectTags: 'x'.repeat(101) })],
    ['too many keywords', () => submission({ projectTags: Array.from({ length: 21 }, (_, i) => `tag${i}`).join(',') })],
    ['no team member', () => submission({ contactName: null })],
    ['empty team list', () => submission({ contacts: '[]' })],
    ['blank legacy name with an email', () => submission({ contactName: '   ', contactEmail: 'student@example.com' })],
    ['team details without a name', () => submission({ contacts: JSON.stringify([
      { contactName: ' \t ' }, { contactEmail: 'student@example.com', anonymous: true }
    ]) })],
    ['invalid email', () => submission({ contactEmail: 'invalid' })],
    ['unsafe website', () => submission({ contactGithub: 'javascript:alert(1)' })],
    ['missing PDF', () => submission({}, null)],
    ['wrong extension', () => submission({}, { name: 'project.txt', contents: pdf })],
    ['wrong PDF contents', () => submission({}, { name: 'project.pdf', contents: 'plain text' })],
    ['long filename', () => submission({}, { name: 'x'.repeat(222) + '.pdf', contents: pdf })],
    ['repeated title', () => { const form = submission(); form.append('projectTitle', 'Another title'); return form; }],
    ['unexpected file', () => { const form = submission(); form.append('otherFile', new Blob([pdf]), 'other.pdf'); return form; }]
  ];
  for (const [name, makeBody] of cases) {
    await t.test(name, async t => {
      const { calls, request } = await setup(t);
      const response = await request('/api/projects', { method: 'POST', body: makeBody() });
      assert.equal(response.status, 400);
      assert.equal(typeof (await response.json()).error, 'string');
      assert.equal(calls.connections, 0);
      assert.deepEqual(calls.uploads, []);
    });
  }
});

test('a PDF larger than 10 MB is rejected before writes', async t => {
  const { calls, request } = await setup(t);
  const contents = Buffer.alloc(10 * 1024 * 1024 + 1);
  pdf.copy(contents);
  const response = await request('/api/projects', {
    method: 'POST', body: submission({}, { name: 'large.pdf', contents })
  });
  assert.equal(response.status, 413);
  assert.equal(calls.connections, 0);
  assert.deepEqual(calls.uploads, []);
});

test('database failure rolls back, removes the uploaded PDF, and releases the connection', async t => {
  t.mock.method(console, 'error', () => {});
  const { calls, request } = await setup(t, { failSql: 'INSERT INTO ProjectPDF' });
  const response = await request('/api/projects', { method: 'POST', body: submission() });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Something went wrong. Please try again.' });
  assert.deepEqual(calls.transaction, ['begin', 'rollback', 'release']);
  assert.deepEqual(calls.removals, [{ bucket: 'project-pdfs', paths: [calls.uploads[0].path] }]);
});

test('an unconfirmed commit preserves the PDF for reconciliation', async t => {
  t.mock.method(console, 'error', () => {});
  const { calls, request } = await setup(t, { failCommit: true });
  const response = await request('/api/projects', { method: 'POST', body: submission() });
  assert.equal(response.status, 500);
  assert.deepEqual(calls.transaction, ['begin', 'commit', 'rollback', 'release']);
  assert.equal(calls.uploads.length, 1);
  assert.deepEqual(calls.removals, []);
});

test('storage failure rolls back and attempts cleanup without exposing provider errors', async t => {
  const { calls, request } = await setup(t, { failUpload: true });
  const response = await request('/api/projects', { method: 'POST', body: submission() });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'PDF storage is unavailable. Please try again.' });
  assert.deepEqual(calls.transaction, ['begin', 'rollback', 'release']);
  assert.deepEqual(calls.removals, [{ bucket: 'project-pdfs', paths: [calls.uploads[0].path] }]);
  assert.equal(calls.queries.some(query => query.sql.includes('INSERT INTO ProjectPDF')), false);
});

function publicProjectDatabase(t) {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(`
    CREATE TABLE Project (ProjectID INTEGER PRIMARY KEY, ProjectName TEXT, ProjectDescription TEXT,
                          Industry TEXT, Approved INTEGER, IsPublic INTEGER);
    CREATE TABLE Keywords (KeywordID INTEGER PRIMARY KEY, KeywordName TEXT);
    CREATE TABLE ProjectKeywords (ProjectID INTEGER, KeywordID INTEGER);
    CREATE TABLE ProjectPDF (ProjectID INTEGER, PDFID INTEGER);
    CREATE TABLE StudentInfo (StudentID INTEGER PRIMARY KEY, ProjectID INTEGER, StudentName TEXT,
                              StudentEmail TEXT, StudentPhoneNumber TEXT, StudentInfoPublic INTEGER);
    CREATE TABLE StudentWebsites (WebsiteID INTEGER PRIMARY KEY, StudentID INTEGER, WebsiteName TEXT, WebsiteURL TEXT);
  `);
  function read(sql, values) {
    // SQLite returns its JSON aggregate as text. MySQL's driver decodes it.
    const rows = database.prepare(sql.replace('JSON_ARRAYAGG', 'json_group_array')).all(...values);
    return rows.map(row => 'Keywords' in row ? { ...row, Keywords: JSON.parse(row.Keywords) } : row);
  }
  return { database, read };
}

test('featured projects return full public details for the seven newest approved public projects', async t => {
  const { database, read } = publicProjectDatabase(t);
  const { request } = await setup(t, { read });
  const empty = await request('/api/projects/featured');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), []);

  const insert = database.prepare('INSERT INTO Project VALUES (?, ?, ?, ?, ?, ?)');
  for (let id = 1; id <= 8; id++) {
    insert.run(id, `Project ${id}`, `Abstract ${id}`, 'Education', 1, 1);
  }
  insert.run(9, 'Private project', 'Private abstract', null, 1, 0);
  insert.run(10, 'Pending project', 'Pending abstract', null, 0, 1);
  database.exec(`
    INSERT INTO Keywords VALUES (1, 'Campus');
    INSERT INTO ProjectKeywords VALUES (8, 1);
    INSERT INTO ProjectPDF VALUES (8, 42);
    INSERT INTO StudentInfo VALUES
      (1, 8, 'Sam', 'sam@example.edu', NULL, 1),
      (2, 8, 'Anonymous', 'private@example.edu', NULL, 0);
    INSERT INTO StudentWebsites VALUES (1, 1, 'GitHub', 'https://github.com/sam');
  `);

  const response = await request('/api/projects/featured');
  assert.equal(response.status, 200);
  const projects = await response.json();
  assert.deepEqual(projects.map(project => project.ProjectID), [8, 7, 6, 5, 4, 3, 2]);
  assert.deepEqual(projects[0], {
    ProjectID: 8, ProjectName: 'Project 8', ProjectDescription: 'Abstract 8', Industry: 'Education',
    Keywords: 'Campus', PDFID: 42, Team: [{
      name: 'Sam', email: 'sam@example.edu', phone: '', linkedin: '', github: 'https://github.com/sam'
    }]
  });
});

test('public search requests approved public projects with parameterized search and no contact fields', async t => {
  const search = "maps' OR 1=1 --";
  const keywords = Array.from({ length: 20 }, (_, i) => `Topic ${String(i).padStart(2, '0')} ${'x'.repeat(70)}`);
  const expectedKeywords = keywords.join(', ');
  const project = { ProjectID: 42, ProjectName: 'Street Map', ProjectDescription: 'Mapping', Industry: 'Education', Keywords: [...keywords].reverse(), PDFID: 1 };
  const { request } = await setup(t, {
    read(sql, values) {
      if (/FROM StudentInfo/.test(sql)) {
        assert.match(sql, /StudentInfoPublic = TRUE/);
        assert.deepEqual(values, [42]);
        return [{ StudentID: 1, ProjectID: 42, StudentName: 'Ben', StudentEmail: 'ben@example.com', StudentPhoneNumber: null, WebsiteName: 'GitHub', WebsiteURL: 'https://github.com/ben' }];
      }
      assert.match(sql, /JSON_ARRAYAGG/);
      assert.doesNotMatch(sql, /StudentInfo|StudentEmail|StudentPhoneNumber|SELECT \*/);
      assert.ok(!sql.includes("maps'"));
      assert.ok(values.some(value => value.includes("maps'")));
      return [project];
    }
  });
  const response = await request(`/api/projects?search=${encodeURIComponent(search)}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(expectedKeywords.length > 1024);
  assert.deepEqual(await response.json(), [{ ...project, Keywords: expectedKeywords, Team: [{ name: 'Ben', email: 'ben@example.com', phone: '', linkedin: '', github: 'https://github.com/ben' }] }]);
});

test('public search matches across fields, ranks titles first, and only lists approved public projects', async t => {
  const { database, read } = publicProjectDatabase(t);
  database.exec(`
    INSERT INTO Project VALUES
      (1, 'campus map', '100% coverage', NULL, 1, 1),
      (2, 'mobile campus maps', 'server_path', NULL, 1, 1),
      (3, 'campus guide', 'map nearby events', 'education', 1, 1),
      (4, 'shuttle', 'C:\\routes', 'education', 1, 1),
      (5, 'campus', '', NULL, 1, 1),
      (6, 'campus map', '', NULL, 1, 0),
      (7, 'campus map', '', NULL, 0, 1);
    INSERT INTO Keywords VALUES (1, 'campus'), (2, 'maps');
    INSERT INTO ProjectKeywords VALUES (4, 1), (4, 2);
  `);
  const { request, signIn } = await setup(t, { read });
  async function searchIds(search, headers) {
    const response = await request(`/api/projects?search=${encodeURIComponent(search)}`, { headers });
    assert.equal(response.status, 200);
    return (await response.json()).map(project => project.ProjectID);
  }
  assert.deepEqual(await searchIds('campus\t  map'), [1, 2, 4, 3]);
  assert.deepEqual(await searchIds('education campus'), [4, 3]);
  assert.deepEqual(await searchIds('campus missing'), []);
  assert.deepEqual(await searchIds('%'), [1]);
  assert.deepEqual(await searchIds('_'), [2]);
  assert.deepEqual(await searchIds('\\'), [4]);
  assert.deepEqual(await searchIds('  '), [5, 4, 3, 2, 1]);
  assert.deepEqual(await searchIds('campus map', await signIn()), [1, 2, 4, 3]);
});

test('faculty routes require a faculty session before reading or changing data', async t => {
  const { calls, request, signIn } = await setup(t, { read: () => [{ ProjectID: 42, Approved: 0 }] });
  for (const [url, method] of [['/api/admin/projects', 'GET'], ['/api/admin/projects/42', 'GET'], ['/api/admin/projects/42', 'PATCH']]) {
    const response = await request(url, { method, headers: { Authorization: 'Bearer wrong-key' } });
    assert.equal(response.status, 401);
  }
  assert.deepEqual(calls.queries, []);
  const authorized = await request('/api/admin/projects', { headers: await signIn() });
  assert.equal(authorized.status, 200);
  assert.match(calls.queries[0].sql, /Approved = FALSE/);
});

test('faculty access is disabled when login is not configured', async t => {
  const { calls, request } = await setup(t, { disableAuth: true });
  const response = await request('/api/admin/projects', { headers: { Authorization: 'Bearer faculty-test-key' } });
  assert.equal(response.status, 401);
  assert.deepEqual(calls.queries, []);
});

test('approval accepts a boolean and publishes only the requested project', async t => {
  const { calls, request, signIn } = await setup(t, { read: () => ({ affectedRows: 1 }) });
  const headers = { ...await signIn(), 'Content-Type': 'application/json' };
  const invalid = await request('/api/admin/projects/42', { method: 'PATCH', headers, body: JSON.stringify({ approved: 'true' }) });
  assert.equal(invalid.status, 400);
  assert.deepEqual(calls.queries, []);
  const approved = await request('/api/admin/projects/42', { method: 'PATCH', headers, body: JSON.stringify({ approved: true }) });
  assert.equal(approved.status, 200);
  assert.deepEqual(calls.queries[0], { sql: 'UPDATE Project SET Approved = ?, IsPublic = ? WHERE ProjectID = ?', values: [true, true, 42] });
});

test('approved public PDFs redirect to short-lived signed URLs', async t => {
  const { calls, request } = await setup(t, {
    read(sql, values) {
      assert.match(sql, /\(\(p\.Approved = TRUE AND p\.IsPublic = TRUE\) OR \? = TRUE\)/);
      assert.deepEqual(values, [42, false]);
      return [{ PDFBucket: 'project-pdfs', PDFPath: '42/file.pdf' }];
    }
  });
  const response = await request('/api/projects/42/pdf', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://storage.example.com/project.pdf?token=temporary');
  assert.deepEqual(calls.signed, [{ bucket: 'project-pdfs', path: '42/file.pdf', seconds: 60 }]);
});

test('approved private PDFs are hidden from anonymous visitors and remain accessible to faculty', async t => {
  const { calls, request, signIn } = await setup(t, {
    read(sql, values) {
      assert.match(sql, /\(\(p\.Approved = TRUE AND p\.IsPublic = TRUE\) OR \? = TRUE\)/);
      assert.equal(values[0], 42);
      return values[1] ? [{ PDFBucket: 'project-pdfs', PDFPath: '42/private.pdf' }] : [];
    }
  });
  const anonymous = await request('/api/projects/42/pdf', { redirect: 'manual' });
  assert.equal(anonymous.status, 404);
  assert.deepEqual(calls.signed, []);
  const faculty = await request('/api/projects/42/pdf', { headers: await signIn(), redirect: 'manual' });
  assert.equal(faculty.status, 302);
  assert.deepEqual(calls.signed, [{ bucket: 'project-pdfs', path: '42/private.pdf', seconds: 60 }]);
});

test('pending PDFs are hidden publicly and accessible to faculty', async t => {
  const { calls, request, signIn } = await setup(t, {
    read(sql, values) { return values[1] ? [{ PDFBucket: 'project-pdfs', PDFPath: '42/pending.pdf' }] : []; }
  });
  const publicResponse = await request('/api/projects/42/pdf', { redirect: 'manual' });
  assert.equal(publicResponse.status, 404);
  assert.deepEqual(calls.signed, []);
  const facultyResponse = await request('/api/projects/42/pdf', { headers: await signIn(), redirect: 'manual' });
  assert.equal(facultyResponse.status, 302);
  assert.equal(calls.signed.length, 1);
});

test('PDF signing failure returns a readable error and invalid IDs never reach MySQL', async t => {
  const { calls, request } = await setup(t, {
    failSignedUrl: true, read: () => [{ PDFBucket: 'project-pdfs', PDFPath: '42/file.pdf' }]
  });
  const invalid = await request('/api/projects/42oops/pdf');
  assert.equal(invalid.status, 400);
  assert.deepEqual(calls.queries, []);
  const response = await request('/api/projects/42/pdf');
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'The PDF could not be opened. Please try again.' });
});

test('PDF previews recheck visibility even after the thumbnail is cached', async t => {
  let isPublic = true;
  const thumbnail = Buffer.from('rendered image');
  const { calls, request, signIn } = await setup(t, {
    read(sql, [id, faculty]) {
      assert.match(sql, /\(\(p\.Approved = TRUE AND p\.IsPublic = TRUE\) OR \? = TRUE\)/);
      assert.equal(id, 42);
      return isPublic || faculty ? [{ PDFBucket: 'project-pdfs', PDFPath: '42/project.pdf' }] : [];
    },
    async renderPdfPreview(contents) {
      assert.deepEqual(contents, pdf);
      return thumbnail;
    }
  });
  const url = '/api/projects/42/pdf/preview';
  const first = await request(url);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/png');
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), thumbnail);

  isPublic = false;
  assert.equal((await request(url)).status, 404);
  const faculty = await request(url, { headers: await signIn() });
  assert.equal(faculty.status, 200);
  assert.deepEqual(Buffer.from(await faculty.arrayBuffer()), thumbnail);
  assert.deepEqual(calls.downloads, [{ bucket: 'project-pdfs', path: '42/project.pdf' }]);
  assert.deepEqual(calls.signed, []);
});

test('replacing a PDF refreshes the image at the same preview URL', async t => {
  let path = '42/original.pdf';
  const { calls, request } = await setup(t, {
    read: () => [{ PDFBucket: 'project-pdfs', PDFPath: path }],
    download: file => ({ data: new Blob([file]) }),
    renderPdfPreview: contents => Buffer.from('thumbnail of ' + contents.toString())
  });
  const url = '/api/projects/42/pdf/preview';
  assert.equal(await (await request(url)).text(), 'thumbnail of 42/original.pdf');
  path = '42/replacement.pdf';
  assert.equal(await (await request(url)).text(), 'thumbnail of 42/replacement.pdf');
  assert.deepEqual(calls.downloads.map(call => call.path), ['42/original.pdf', '42/replacement.pdf']);
});

test('PDF preview failures leave the full link usable and later preview requests can retry', async t => {
  let attempts = 0;
  let renders = 0;
  const { request } = await setup(t, {
    read: () => [{ PDFBucket: 'project-pdfs', PDFPath: '42/project.pdf' }],
    download() {
      if (++attempts === 1) return { error: new Error('Internal storage failure') };
      return { data: new Blob([pdf]) };
    },
    async renderPdfPreview() {
      if (++renders === 1) throw new Error('Internal renderer failure');
      return Buffer.from('rendered image');
    }
  });
  const url = '/api/projects/42/pdf/preview';
  for (const failure of ['download', 'render']) {
    const response = await request(url);
    assert.equal(response.status, 502, failure);
    assert.doesNotMatch((await response.json()).error, /internal/i);
  }
  assert.equal((await request('/api/projects/42/pdf', { redirect: 'manual' })).status, 302);
  assert.equal((await request(url)).status, 200);
});

test('public pages work while local source and configuration stay inaccessible', async t => {
  const { request } = await setup(t);
  for (const url of ['/', '/home.html', '/upload.html', '/projects.html', '/about.html', '/style.css', '/script.js', '/project-search.js', '/project-details.js', '/auth-ui.js', '/images/CapstoneStreetLogo.png']) {
    const response = await request(url);
    assert.equal(response.status, 200, url);
    await response.arrayBuffer();
  }
  for (const url of [
    '/server.js', '/test/server.test.js', '/auth.js', '/test/auth.test.js', '/.env', '/.env.local', '/.env.example',
    '/test/admin-projects.test.js', '/test/admin-users.test.js', '/test/pdf-cleanup.test.js',
    '/DBCreation.sql', '/package.json', '/package-lock.json', '/settings.json', '/Readme', '/.git/config',
    '/node_modules/express/package.json', '/migrations/001-dev-faculty-accounts.sql',
    '/images/.env', '/images/.git/config', '/images/%2e%2e%2f.env', '/images/%2e%2e%2fserver.js',
    '/images/%2e%2e%2fauth.js', '/images/%2e%2e%2fAdminDashboard.html', '/images/%252e%252e%252f.env'
  ]) {
    const response = await request(url);
    assert.equal(response.status, 404, url);
    assert.deepEqual(await response.json(), { error: 'Not found.' });
  }
});
