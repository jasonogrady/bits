// node split-flap/test.mjs — the pure parts: drum paths, layout, countdown format.
import assert from 'node:assert/strict';
import './split-flap.js';
const { path, layout, fmtCountdown, VESTA, DIGITS } = globalThis.SplitFlap;

assert.deepEqual(path('A', 'D', VESTA), ['B', 'C', 'D']);           // cycles forward through the drum
assert.deepEqual(path('9', '0', DIGITS), ['0']);                    // wraps: 9 → 0 is one flap
assert.deepEqual(path('3', '2', DIGITS).length, 9);                 // never backwards
assert.deepEqual(path('5', '4', '9876543210'), ['4']);              // countdown drum: one flap per second
assert.deepEqual(path('a', 'Z', VESTA), ['Z']);                     // off-drum: one flap
assert.deepEqual(path('A', 'Z', null), ['Z']);                      // flip-clock mode
assert.deepEqual(path('X', 'X', VESTA), []);

assert.deepEqual(layout('HI', 2, 4, 'left'), ['HI  ', '    ']);
assert.deepEqual(layout('HI', 1, 5, 'center'), [' HI  ']);
assert.deepEqual(layout('HI', 1, 4, 'right'), ['  HI']);
assert.deepEqual(layout('LOAD    2.31', 1, 12), ['LOAD    2.31']);      // spacing that fits is kept
assert.deepEqual(layout('NOW SERVING TWO MODELS', 3, 11), ['NOW SERVING', 'TWO MODELS ', '           ']);
assert.deepEqual(layout(['A', 'BB']), ['A ', 'BB']);                 // auto size
assert.deepEqual(layout('ABCDEFGH', 2, 4), ['ABCD', 'EFGH']);       // long word breaks
assert.equal(layout('X\nY\nZ', 2, 1).length, 2);                    // extra rows dropped

assert.equal(fmtCountdown(0), '00:00:00');
assert.equal(fmtCountdown(1), '00:00:01');                          // rounds up
assert.equal(fmtCountdown(-5000), '00:00:00');
assert.equal(fmtCountdown(3_723_000), '01:02:03');
assert.equal(fmtCountdown(90_000_000), '25:00:00');                 // no day field: hours run past 24
assert.equal(fmtCountdown(90_000_000, 2), '01:01:00:00');
assert.equal(fmtCountdown(3_000, 2), '00:00:00:03');                // width stays fixed as days run out
console.log('split-flap: all good');
