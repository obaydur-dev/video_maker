import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { resetCorruptedSavedState } from './engine/projectStorage.ts';
import './index.css';

// Polyfill ctx.roundRect on older embedded browsers/webviews so canvas never throws
try {
  if (
    typeof CanvasRenderingContext2D !== 'undefined' &&
    !CanvasRenderingContext2D.prototype.roundRect
  ) {
    CanvasRenderingContext2D.prototype.roundRect = function (
      x: number,
      y: number,
      w: number,
      h: number,
      radii?: number | DOMPointInit | (number | DOMPointInit)[]
    ) {
      const r = typeof radii === 'number' ? Math.max(0, Math.min(radii, Math.abs(w) / 2, Math.abs(h) / 2)) : 8;
      this.moveTo(x + r, y);
      this.arcTo(x + w, y, x + w, y + h, r);
      this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r);
      this.arcTo(x, y, x + w, y, r);
      this.closePath();
    };
  }
} catch {
  // ignore prototype polyfill failures
}

function renderBootErrorScreen(reason: string) {
  try {
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    rootEl.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'min-h-screen bg-[#0F1117] text-slate-100 flex items-center justify-center p-6';

    const card = document.createElement('div');
    card.className =
      'w-full max-w-lg rounded-2xl bg-[#181B24] border border-amber-500/40 p-6 space-y-4 shadow-2xl';

    const title = document.createElement('h2');
    title.className = 'text-lg font-bold text-[#F5A623]';
    title.textContent = 'BanglaMotion স্টুডিও চালু হতে সমস্যা হয়েছে';

    const desc = document.createElement('p');
    desc.className = 'text-xs text-slate-300 leading-relaxed';
    desc.textContent = reason || 'অপ্রত্যাশিত ত্রুটির কারণে নিরাপদ রিকভারি স্ক্রিন দেখানো হচ্ছে।';

    const btn = document.createElement('button');
    btn.className =
      'px-4 py-2.5 rounded-xl bg-[#F5A623] text-[#0F1117] text-xs font-bold cursor-pointer';
    btn.textContent = 'সেভ করা ডেটা রিসেট ও রিলোড করুন';
    btn.onclick = () => {
      void resetCorruptedSavedState().finally(() => {
        try {
          window.location.reload();
        } catch {
          // ignore
        }
      });
    };

    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(btn);
    wrap.appendChild(card);
    rootEl.appendChild(wrap);
  } catch {
    // ignore fallback DOM failures
  }
}

function isExternalExtensionError(source?: string, stack?: string, msg?: string): boolean {
  const combined = `${source || ''} ${stack || ''} ${msg || ''}`;
  return (
    combined.includes('chrome-extension://') ||
    combined.includes('moz-extension://') ||
    combined.includes('safari-extension://')
  );
}

let appMounted = false;
if (typeof window !== 'undefined') {
  window.addEventListener('error', (ev) => {
    const stack = ev?.error instanceof Error ? ev.error.stack : undefined;
    if (isExternalExtensionError(ev?.filename, stack, ev?.message)) {
      return;
    }
    if (!appMounted) {
      renderBootErrorScreen(ev?.message || 'স্টার্টআপ স্ক্রিপ্ট ত্রুটি হয়েছে।');
    }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev?.reason;
    const stack = reason instanceof Error ? reason.stack : undefined;
    const msg = reason instanceof Error ? reason.message : String(reason || 'অপ্রত্যাশিত ত্রুটি');
    if (isExternalExtensionError(undefined, stack, msg)) {
      return;
    }
    if (!appMounted) {
      renderBootErrorScreen(msg);
    }
  });
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Root element পাওয়া যায়নি।');
  }
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
  appMounted = true;
} catch (err) {
  const msg = err instanceof Error ? err.message : 'অ্যাপ মাউন্ট করা যায়নি।';
  renderBootErrorScreen(msg);
}
