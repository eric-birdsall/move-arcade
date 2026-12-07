// Voice clips: checks the sentence splitting in engine/voice-key.js, and that every sentence the
// games can say has a clip in both voices' sprites.
// Run: node tools/test-voice.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { sentences, clipKey, numberWord } from '../engine/voice-key.js';
import { collect } from './voice-lines.mjs';

assert.deepEqual(sentences('Four! Two more to the bird!'), ['Four!', 'Two more to the bird!']);
assert.deepEqual(sentences('12 moles!  Great jumping!'), ['twelve moles!', 'Great jumping!']);
assert.deepEqual(sentences('Let’s slide home!'), ["Let's slide home!"]);
assert.deepEqual(sentences('Full tank! Three, two, one, blast off!'), ['Full tank!', 'Three, two, one, blast off!']);
assert.deepEqual(sentences("They're winding up… get ready to duck!"), ["They're winding up… get ready to duck!"]);
assert.equal(clipKey('Twenty-one!'), clipKey('twenty one!'));
assert.equal(clipKey('Talking: On'), 'talking on');
assert.notEqual(clipKey('Jump!'), clipKey('Jump?'));
assert.equal(clipKey('SUPER SAVE!'), clipKey('Super save!'));
assert.equal(numberWord(45), 'forty-five');
assert.equal(numberWord(120), 'one hundred twenty');

const { groups, unknown } = collect();
assert.equal(unknown.size, 0, `unknown template slots: ${[...unknown].join(', ')}`);
for (const [g, lines] of Object.entries(groups)) {
  for (const tag of ['f', 'm']) {
    const p = new URL(`../voice/${g}-${tag}.json`, import.meta.url);
    assert.ok(fs.existsSync(p), `voice/${g}-${tag}.json is missing: run tools/make_voice.sh`);
    const have = JSON.parse(fs.readFileSync(p, 'utf8'));
    const missing = [...lines.keys()].filter((k) => !have[k]);
    assert.deepEqual(missing, [], `voice/${g}-${tag} has no clip for these sentences: run tools/make_voice.sh`);
  }
}
console.log('voice ok');
