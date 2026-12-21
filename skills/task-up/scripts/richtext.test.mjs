import assert from 'node:assert/strict';
import test from 'node:test';
import { docToText, inline, mdToDoc } from './richtext.mjs';

const doc = (md) => JSON.parse(mdToDoc(md));

test('문서는 앱이 알아보는 {"type":"doc" 로 시작한다', () => {
  assert.ok(mdToDoc('안녕').startsWith('{"type":"doc"'));
  assert.deepEqual(doc('').content, [{ type: 'paragraph' }]);
});

test('제목, 단락, 줄바꿈', () => {
  const { content } = doc('# 큰\n#### 깊은\n\n첫 줄\n둘째 줄');
  assert.equal(content[0].attrs.level, 1);
  assert.equal(content[1].attrs.level, 3); // 4단계 이상은 3단계로
  assert.deepEqual(content[2].content.map((n) => n.type), ['text', 'hardBreak', 'text']);
});

test('인라인 서식: 굵게·기울임·코드·취소선·링크·주소', () => {
  const marks = (md) => inline(md).map((n) => [n.text, (n.marks ?? []).map((m) => m.type)]);
  assert.deepEqual(marks('a **b** c'), [['a ', []], ['b', ['bold']], [' c', []]]);
  assert.deepEqual(marks('*i* `c` ~~s~~'), [['i', ['italic']], [' ', []], ['c', ['code']], [' ', []], ['s', ['strike']]]);
  assert.deepEqual(marks('**[링크](https://a.b)**'), [['링크', ['bold', 'link']]]);
  assert.deepEqual(marks('see https://a.b/c.'), [['see ', []], ['https://a.b/c', ['link']], ['.', []]]);
  assert.deepEqual(marks('snake_case_name 2*3*4'), [['snake_case_name 2*3*4', []]]);
});

test('목록: 중첩, 번호, 체크리스트', () => {
  const { content } = doc('- a\n  - b\n- c\n\n1. x\n2. y\n\n- [ ] t\n- [x] u');
  assert.equal(content[0].type, 'bulletList');
  assert.equal(content[0].content[0].content[1].type, 'bulletList'); // a 아래 b
  assert.equal(content[0].content.length, 2);
  assert.equal(content[1].type, 'orderedList');
  assert.equal(content[2].type, 'taskList');
  assert.deepEqual(content[2].content.map((i) => i.attrs.checked), [false, true]);
});

test('인용, 코드 블록, 구분선', () => {
  const { content } = doc('> 인용\n\n```js\nlet a = 1;\n```\n\n---');
  assert.equal(content[0].type, 'blockquote');
  assert.equal(content[1].type, 'codeBlock');
  assert.equal(content[1].attrs.language, 'js');
  assert.equal(content[1].content[0].text, 'let a = 1;');
  assert.equal(content[2].type, 'horizontalRule');
});

test('문서를 다시 글로 읽으면 마크다운이 된다', () => {
  const md = '## 제목\n\n- **굵게** 항목\n  - 하위\n\n1. 하나\n\n- [x] 끝';
  assert.equal(docToText(mdToDoc(md)), md);
  assert.equal(docToText('그냥 글'), '그냥 글');
});
