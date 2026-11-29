// Cancelling a view must not cancel the shared model cache's other consumers.
// Release its wait immediately, and dispose any model that arrives afterwards.
export function evolutionLoad({ signal, onProgress, timeoutMs = 20000 } = {}) {
    const controller = new AbortController();
    const cancel = () => controller.abort(new DOMException('已取消，应援未扣除。', 'AbortError'));
    const timer = setTimeout(() => controller.abort(new DOMException('准备时间过长，应援未扣除。可以重试或返回战场。', 'TimeoutError')), timeoutMs);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const check = () => { if (controller.signal.aborted) throw controller.signal.reason; };
    return {
        cancel, check,
        report(text) { check(); onProgress?.(text); },
        wait(promise, disposeLate) {
            return new Promise((resolve, reject) => {
                const cleanup = () => controller.signal.removeEventListener('abort', abort);
                const abort = () => { cleanup(); reject(controller.signal.reason); };
                controller.signal.addEventListener('abort', abort, { once: true });
                if (controller.signal.aborted) abort();
                Promise.resolve(promise).then(value => {
                    cleanup();
                    if (controller.signal.aborted) {
                        try { disposeLate?.(value); } catch (error) { console.warn('Late evolution model cleanup:', error); }
                        reject(controller.signal.reason);
                    } else resolve(value);
                }, error => { cleanup(); reject(error); });
            });
        },
        finish() { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
    };
}
