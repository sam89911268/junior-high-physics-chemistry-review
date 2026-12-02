const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function setup() {
  const store = new Map();
  const context = vm.createContext({ window: {}, URLSearchParams, location: { hash: '' }, localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) } });
  for (const file of ['school-settings.js', 'assets/nani-curriculum.js', 'assets/curriculum.js', 'assets/settings.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  return { api: context.window.ReviewSettings, data: context.window.SCHOOL_SETTINGS, store, context };
}
test('default settings cover three schools and six semesters without guessing school ranges', () => {
  const { api, data } = setup(); api.validate(data);
  assert.deepEqual(Array.from(data.schools, row => row.name), ['丹鳳', '福營', '新莊']);
  assert.equal(data.exams.length, 0);
  for (const grade of [7, 8, 9]) for (const semester of [1, 2]) assert.ok(data.units.some(unit => unit.grade === grade && unit.semester === semester));
});

test('chapter and subsection selections follow IDs through renaming, insertion, and deletion', () => {
  const { api, context, store } = setup();
  const model = context.window.ReviewCurriculum;
  const bookData = model.load().data;
  const book = bookData.books[0];
  const target = book.chapters[1].sections[0];
  const data = api.load().data;
  data.exams.push({ id: 'danfeng-g7s1-e1', schoolId: 'danfeng', grade: 7, semester: 1, number: 1, confirmed: true, unitIds: [target.id] });
  api.save(data);
  book.chapters.unshift({ id: 'g7s1-n-c-new', name: '新章', sections: [] });
  target.name = '修訂小節';
  store.set(model.key, JSON.stringify(bookData));
  const changed = api.load().data;
  assert.deepEqual(Array.from(changed.exams[0].unitIds), [target.id]);
  assert.equal(api.unitLabel(changed.units.find(u => u.id === target.id)), '3-1 修訂小節');
  assert.equal(changed.exams[0].confirmed, true);
  book.chapters[2].sections.shift();
  store.set(model.key, JSON.stringify(bookData));
  const deleted = api.load().data;
  assert.ok(deleted.units.find(u => u.id === target.id).retired);
  assert.equal(deleted.exams[0].confirmed, false);
  assert.equal(api.scope(deleted, 'danfeng-g7s1-e1'), null);
});

test('legacy settings and ID-less tables migrate without attaching a range to the next chapter', () => {
  const { api, data, context, store } = setup();
  const model = context.window.ReviewCurriculum;
  const legacy = model.load().data;
  delete legacy.idVersion;
  legacy.books.forEach(book => book.chapters.forEach(chapter => {
    delete chapter.id;
    chapter.sections.forEach(section => { delete section.id; });
  }));
  legacy.books[0].chapters.shift();
  store.set(model.key, JSON.stringify(legacy));
  data.exams.push({ id: 'fuying-g7s1-e2', schoolId: 'fuying', grade: 7, semester: 1, number: 2, confirmed: true, unitIds: ['g7s1-n-2'] });
  api.save(data);
  const resolved = api.load().data;
  assert.equal(api.unitLabel(resolved.units.find(u => u.id === 'g7s1-n-2')), 'Ch01 生物體的營養');
  assert.equal(resolved.exams[0].confirmed, true);
  const bad = model.load().data;
  bad.books[0].chapters[0].sections[0].id = bad.books[0].chapters[0].id;
  assert.throws(() => model.validate(bad), /識別碼/);
});
test('school overrides are independent and provisional or partly backed scopes offer the available banks', () => {
  const { api, data } = setup();
  const exam = { id: api.examId('danfeng', 7, 2, 3), schoolId: 'danfeng', grade: 7, semester: 2, number: 3, confirmed: false, unitIds: ['bio-1'] };
  data.exams.push(exam); api.save(data);
  assert.equal(api.scope(data, exam.id).units[0].id, 'bio-1');
  exam.confirmed = true; api.save(data);
  assert.equal(api.scope(api.load().data, exam.id).units[0].bankTopic, '植物界');
  assert.deepEqual(Array.from(api.scope(data, api.examId('fuying', 7, 2, 3)).units, u => u.id), ['bio-3', 'bio-4']);
  exam.unitIds.push('g7s2-k-1'); api.validate(data); assert.equal(api.scope(data, exam.id).units.length, 1);
});

test('presets resolve by stable IDs, exact subsection coverage, explicit empty overrides and course', () => {
  const { api } = setup();
  const data = api.load().data;
  for (const school of data.schools) {
    let count = 0;
    for (const grade of [7, 8, 9]) for (const semester of [1, 2]) for (const number of [1, 2, 3]) {
      const exam = api.preset(data, api.examId(school.id, grade, semester, number));
      if (!exam) { assert.deepEqual([grade, semester, number], [9, 2, 3]); continue; }
      assert.ok(!exam.confirmed && exam.unitIds.every(id => data.units.some(u => u.id === id && u.grade === grade && u.semester === semester)));
      count++;
    }
    assert.equal(count, 17);
  }
  const id = 'danfeng-g7s2-e2';
  assert.deepEqual(Array.from(api.scope(data, id).units, u => u.bankTopic), ['植物界', '動物界']);
  const exam = api.preset(data, id); data.exams.push(exam);
  exam.unitIds = ['g7s2-n-3-s4', 'bio-1'];
  assert.deepEqual(Array.from(api.scope(data, id).units, u => u.id), ['bio-1']);
  exam.unitIds = ['g7s2-n-4-s1'];
  assert.equal(api.scope(data, id), null);
  exam.unitIds = []; assert.equal(api.scope(data, id), null);
  assert.equal(api.scope(data, 'missing'), null);
});

test('a fresh student loads the exported curriculum and exam from website files alone', () => {
  const teacher = setup();
  const table = teacher.context.window.ReviewCurriculum.load().data;
  const section = table.books[5].chapters[0].sections[1];
  section.name = '新版小節';
  const draft = teacher.api.load().data;
  draft.exams.push({ id: 'xinzhuang-g9s2-e3', schoolId: 'xinzhuang', grade: 9, semester: 2, number: 3, confirmed: true, unitIds: [section.id] });
  const student = setup();
  student.context.window.NANI_CURRICULUM = table;
  student.context.window.SCHOOL_SETTINGS = draft;
  const published = student.api.load();
  assert.equal(published.draft, false);
  assert.equal(published.data.exams[0].unitIds[0], section.id);
  assert.equal(student.api.unitLabel(published.data.units.find(u => u.id === section.id)), '1-2 新版小節');
  assert.equal(student.api.scope(published.data, 'xinzhuang-g9s2-e3'), null);
});

test('shared section presets survive publishing, reject wrong books and flag removed sections', () => {
  const { api, context } = setup();
  const data = api.load(false).data;
  const id = 'g8s1-n-2-s2';
  data.sharedPresets = [{ id: 'g8s1-e1', grade: 8, semester: 1, number: 1, unitIds: [id] }];
  const student = setup();
  student.context.window.SCHOOL_SETTINGS = api.validate(data);
  assert.deepEqual(Array.from(student.api.effectiveExam(student.api.load(false).data, 'danfeng-g8s1-e1').unitIds), [id]);
  const model = context.window.ReviewCurriculum;
  const table = model.load(false).data;
  table.books[2].chapters[1].sections = table.books[2].chapters[1].sections.filter(s => s.id !== id);
  const updated = api.validate(model.apply(data, table));
  assert.ok(updated.units.find(unit => unit.id === id).retired);
  assert.equal(api.scope(updated, 'fuying-g8s1-e1'), null);
  data.sharedPresets[0].unitIds = ['g7s1-n-1'];
  assert.throws(() => api.validate(data), /不同冊別/);
});
test('invalid imports reject missing references, duplicate banks, mismatched grade and empty confirmed scope', () => {
  const { api, data } = setup();
  const exam = { id: api.examId('danfeng', 7, 2, 1), schoolId: 'danfeng', grade: 7, semester: 2, number: 1, confirmed: true, unitIds: ['missing'] }; data.exams.push(exam);
  assert.throws(() => api.validate(data), /不存在/);
  exam.unitIds = ['g8s1-k-1']; assert.throws(() => api.validate(data), /不同冊別/);
  exam.unitIds = []; assert.throws(() => api.validate(data), /先選擇/);
  exam.unitIds = ['bio-1', 'bio-2']; data.units.find(row => row.id === 'bio-2').bankTopic = '植物界'; assert.throws(() => api.validate(data), /重複指定/);
});
test('corrupt local storage falls back to website settings; URL preview works independently of file storage', () => {
  const { api, data, store, context } = setup();
  store.set('science-review-settings-v1', '{bad');
  assert.match(api.load().warning, /無法讀取/);
  const draft = api.clone(data); draft.units[0].name = '老師改名'; context.location.hash = '#draft=' + encodeURIComponent(JSON.stringify(draft));
  assert.equal(api.load().data.units[0].name, '老師改名'); assert.equal(api.load().draft, true);
});

test('exam notes, announcement source and verification date survive storage and reject malformed imports', () => {
  const { api, data } = setup();
  const exam = { id: 'danfeng-g7s2-e1', schoolId: 'danfeng', grade: 7, semester: 2, number: 1, unitIds: ['bio-1'],
    confirmed: true, rangeNote: '實驗 2 不考', source: '紙本公告', checkedOn: '2024-02-29' };
  data.exams.push(exam);
  api.save(data);
  const loaded = api.load().data.exams[0];
  for (const key of ['rangeNote', 'source', 'checkedOn']) assert.equal(exam[key], loaded[key]);
  for (const fields of [{ checkedOn: '2026-02-29' }, { checkedOn: 123 }, { source: [] }, { rangeNote: '一'.repeat(2001) }]) {
    assert.throws(() => api.validate({ ...data, exams: [{ ...exam, ...fields }] }));
  }
});
