// Run with: node --test tests/quiz-results.cjs
// Execute the real page script and question banks with a minimal DOM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.style = { setProperty(key, value) { this[key] = value; } };
    this.className = '';
    this.textContent = '';
    this.disabled = false;
    this.classList = {
      contains: key => this.className.split(' ').includes(key),
      add: (...keys) => { this.className = [...new Set([...this.className.split(' ').filter(Boolean), ...keys])].join(' '); },
      remove: (...keys) => { this.className = this.className.split(' ').filter(key => !keys.includes(key)).join(' '); }
    };
  }
  set innerHTML(value) { this.children = []; this.textContent = value; }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); return item; }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  click() { if (!this.disabled) (this.listeners.click || []).forEach(handler => handler({ target: this })); }
  focus() {}
}

function page(count = 10) {
  const elements = new Map();
  const get = selector => {
    if (!elements.has(selector)) elements.set(selector, new Element());
    return elements.get(selector);
  };
  const topic = new Element();
  topic.dataset.topic = '植物界';
  const document = {
    querySelector: get,
    querySelectorAll(selector) {
      if (selector === '[data-topic].selected') return [topic];
      if (selector === '.choice') return get('#choices').children;
      return [];
    },
    createElement: () => new Element(),
    addEventListener() {}
  };
  const window = { addEventListener() {}, setTimeout() {}, matchMedia: () => ({ matches: false }) };
  const context = vm.createContext({ window, document, URLSearchParams, location: { search: '' }, requestAnimationFrame: fn => fn() });
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  // Load local scripts in exactly the order declared by the page.
  for (const match of html.matchAll(/<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g)) {
    if (match[1] && !/^https?:/.test(match[1])) {
      vm.runInContext(fs.readFileSync(path.join(root, match[1]), 'utf8'), context);
    } else if (!match[1] && match[2].includes('const questionBank')) {
      vm.runInContext(match[2], context);
    }
  }
  const run = source => vm.runInContext(source, context);
  run(`selectedQuestionCount = ${count}; startQuiz();`);
  const answer = (correct = true) => {
    const key = run(correct ? 'questions[currentIndex].answer' : 'questions[currentIndex].choices.find(c => c.key !== questions[currentIndex].answer).key');
    const shown = get('#choices').children.map(button => button.textContent);
    get('#choices').children.find(button => button.dataset.key === key).click();
    return { key, shown, correct: run('questions[currentIndex].answer') };
  };
  return { get, run, answer };
}

test('10 drawn, one correct then finish: 10 points and 10% without perfect effects', () => {
  const p = page();
  p.answer();
  p.get('#finishButton').click();
  assert.equal(p.get('#scoreRingValue').textContent, '10');
  assert.equal(p.get('#scoreText').textContent, '目前得分：10 / 100');
  assert.match(p.get('#result').textContent, /總分：10 \/ 100/);
  assert.equal(p.get('#scoreRing').style['--pct'], '10');
  assert.equal(p.get('#scoreCard').dataset.tier, 'rose');
  assert.equal(p.get('#scoreTier').textContent, '多複習幾次會更好 📖');
  assert.equal(p.get('#scoreDetail').textContent, '答對 1／10 題｜已答 1 題，未答 9 題');
  assert.equal(p.get('#questionText').textContent, '練習已提前結束');
  assert.equal(p.get('#progressText').textContent, '練習已提前結束');
  assert.match(p.get('#feedback').textContent, /已答 1 題，未答 9 題/);
  assert.equal(p.get('#confettiLayer').children.length, 0);
  assert.equal(p.get('#wrongList').children.length, 0);
});

test('10 of 10 correct: 100 points, 100%, perfect feedback and completed message', () => {
  const p = page();
  for (let i = 0; i < 10; i++) { p.answer(); p.get('#nextButton').click(); }
  assert.equal(p.get('#scoreRingValue').textContent, '100');
  assert.equal(p.get('#scoreText').textContent, '目前得分：100 / 100');
  assert.match(p.get('#result').textContent, /總分：100 \/ 100/);
  assert.equal(p.get('#scoreRing').style['--pct'], '100');
  assert.equal(p.get('#scoreCard').dataset.tier, 'gold');
  assert.equal(p.get('#scoreTier').textContent, '滿分！全部答對 🏆');
  assert.equal(p.get('#scoreDetail').textContent, '答對 10／10 題｜已答 10 題，未答 0 題');
  assert.equal(p.get('#questionText').textContent, '練習完成');
  assert.equal(p.get('#progressText').textContent, '已完成所有題目');
  assert.equal(p.get('#feedback').textContent, '你已完成所有題目。');
  assert.equal(p.get('#confettiLayer').children.length, 90);
});

test('wrong review preserves displayed shuffled choices and excludes correct/unanswered questions', () => {
  const p = page();
  p.answer();
  p.get('#nextButton').click();
  const wrong = p.answer(false);
  const originalKeys = Array.from(p.run('questions[currentIndex].choices.map(c => c.originalKey)'));
  assert.notDeepEqual(originalKeys, ['A', 'B', 'C', 'D']);
  p.get('#finishButton').click();
  const items = p.get('#wrongList').children;
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].children[1].children.map(item => item.textContent), wrong.shown.map(text =>
    text + (text.startsWith(wrong.key + '.') ? '（你的答案）' : '') +
    (text.startsWith(wrong.correct + '.') ? '（正確答案）' : '')));
  assert.match(p.get('#scoreDetail').textContent, /已答 2 題，未答 8 題/);
});

test('cannot finish without answering; actual drawn count controls scoring when pool is smaller', () => {
  const p = page(1000);
  assert.equal(p.run('questions.length'), 300);
  p.get('#finishButton').click();
  assert.equal(p.get('#feedback').textContent, '請至少完成一題後再提前結束。');
  assert.equal(p.get('#scoreCard').classList.contains('show'), false);
  p.answer(false);
  p.get('#finishButton').click();
  assert.equal(p.get('#scoreRingValue').textContent, '0');
  assert.equal(p.get('#scoreRing').style['--pct'], '0');
  assert.match(p.get('#scoreDetail').textContent, /已答 1 題，未答 299 題/);
});
