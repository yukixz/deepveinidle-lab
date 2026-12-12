import test from 'node:test';
import assert from 'node:assert/strict';
import { startWorkerTask } from '../src/core/worker-task.js';

test('failed input cloning releases the worker and propagates the original error', () => {
  let closed = 0;
  class InvalidWorker {
    postMessage() {
      throw Error('clone failed');
    }
    terminate() {
      closed++;
    }
  }
  assert.throws(() => startWorkerTask('unused', {}, assert.fail, assert.fail, InvalidWorker), /clone failed/);
  assert.equal(closed, 1);
});
