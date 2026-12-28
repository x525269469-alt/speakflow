// Exercise the offline example without a server, a model or a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('demo.html');
const nodes = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m => [m[1], {dataset:{}}]));
const context = vm.createContext({document:{getElementById: id => nodes[id]}});
vm.runInContext(read('static/logic.js'), context);
vm.runInContext(html.split('<script>')[1].split('</script>')[0], context);
const course = JSON.parse(read('courses/coffee.json'));
for (const item of vm.runInContext('prompts', context)) {
  assert(course.items.some(v => v.key === item.key && v.example === item.example));
  assert.equal(nodes.target.textContent, item.example);
  assert.equal(nodes.result.dataset.state, 'check');
  nodes.match.onclick();
  assert.equal(nodes.result.dataset.state, 'pass');
  nodes.attempt.value = '';
  nodes.attempt.oninput();
  assert(nodes.summary.textContent.includes('输入'));
  nodes.next.onclick();
}
assert(nodes.summary.textContent.includes('80%'));
assert(nodes.reason.textContent.includes('not'));
console.log('PASS: coffee demo, three contrasts, input and reset');
