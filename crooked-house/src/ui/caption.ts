// The only words on screen: a line at the bottom, like a thought or a
// subtitle, that fades in and out. Used for what you notice when you look
// closely at something, and for what's said to you.

export interface Captions {
  say(text: string, opts?: { who?: string; seconds?: number }): void;
  clear(): void;
  hint(visible: boolean): void;      // the faint dot when something can be looked at
}

export function createCaptions(): Captions {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:50%;bottom:9vh;transform:translateX(-50%);max-width:min(760px,86vw);text-align:center;' +
    'font:italic 1.15rem/1.5 Georgia,"Times New Roman",serif;color:#d8cbb2;text-shadow:0 0 6px #000,0 0 14px #000;opacity:0;' +
    'transition:opacity .9s ease;pointer-events:none;z-index:4;letter-spacing:.02em';
  document.body.appendChild(box);
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#e8dcc0;opacity:0;transition:opacity .4s;z-index:4;pointer-events:none;box-shadow:0 0 6px #000';
  document.body.appendChild(dot);
  let timer = 0;
  const queue: { text: string; who?: string; seconds: number }[] = [];
  let busy = false;
  const next = () => {
    const item = queue.shift();
    if (!item) { busy = false; return; }
    busy = true;
    box.innerHTML = item.who ? `<span style="font-style:normal;letter-spacing:.2em;font-size:.78em;opacity:.7">${item.who}</span><br>${escape(item.text)}` : escape(item.text);
    box.style.opacity = '1';
    clearTimeout(timer);
    timer = window.setTimeout(() => { box.style.opacity = '0'; timer = window.setTimeout(next, 900); }, item.seconds * 1000);
  };
  return {
    say(text, opts = {}) {
      queue.push({ text, who: opts.who, seconds: opts.seconds ?? Math.max(2.6, text.length * 0.06) });
      if (!busy) next();
    },
    clear() { queue.length = 0; clearTimeout(timer); box.style.opacity = '0'; busy = false; },
    hint(v) { dot.style.opacity = v ? '0.55' : '0'; },
  };
}

function escape(s: string) { return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); }
