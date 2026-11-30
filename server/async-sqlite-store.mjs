import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { once } from 'node:events';
import { createSqliteStore } from './sqlite-store.mjs';

if (!isMainThread) {
    const store = createSqliteStore(workerData);
    parentPort.on('message', ({ id, method, args }) => {
        try {
            const result = store[method](...args);
            parentPort.postMessage({ id, result });
            if (method === 'close') parentPort.close();
        } catch (error) {
            parentPort.postMessage({ id, error: error.message });
        }
    });
    parentPort.postMessage('ready');
}

// SQLite and its lock waits live on one worker, preserving request order.
export async function openSqliteStore(filename) {
    const worker = new Worker(new URL(import.meta.url), { workerData: filename });
    await once(worker, 'message');
    let serial = 0;
    let failure;
    const pending = new Map();
    function fail(error) {
        failure = error;
        for (const request of pending.values()) request.reject(error);
        pending.clear();
    }
    worker.on('error', fail);
    worker.on('exit', code => fail(new Error('SQLite worker exited (' + code + ')')));
    worker.on('message', ({ id, result, error }) => {
        const request = pending.get(id);
        if (!request) return;
        pending.delete(id);
        if (error) request.reject(new Error(error));
        else request.resolve(result);
    });
    function call(method, ...args) {
        if (failure) return Promise.reject(failure);
        const id = ++serial;
        return new Promise((resolve, reject) => {
            worker.postMessage({ id, method, args });
            pending.set(id, { resolve, reject });
        });
    }
    return {
        list: (mode, limit) => call('list', mode, limit),
        save: result => call('save', result),
        close: () => call('close'),
    };
}
