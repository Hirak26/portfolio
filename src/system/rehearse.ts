// A way to press the site's real controls from a script, for checking it.
//
// Nothing can be clicked in a headless screenshot. So a page opened with
// `?press=…` presses the controls named there itself, one after another, as
// a visitor's clicks would (the element's own `click`, which runs whatever
// the site has attached to it), and then lets the photograph be taken:
//
//   ?hold=a1&later&press=The Raven’s trial|Held back|Run it again
//
// A step is the words on a button, link or summary (the first one showing
// that contains them); or `css:<selector>` for anything else; or
// `type:<selector>=<text>` to type into a box; or `wait:<milliseconds>`; or
// `audit`, which has the page as it then stands examined for faults of
// accessibility (by axe-core, on the development server only) and logs them.
//
// It works only on a page served from this machine or its own network. On
// the public site the switch does nothing: a link must never be able to
// press a visitor's buttons for them.

import { releaseShutter } from './shutter';

const AT_HOME = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

const pause = (milliseconds: number) => new Promise<void>((done) => setTimeout(done, milliseconds));
const showing = (element: Element) => element.getClientRects().length > 0 && !element.closest('[inert]');

function seek(step: string): HTMLElement | undefined {
  if (step.startsWith('css:')) return [...document.querySelectorAll(step.slice(4))].find((element): element is HTMLElement => element instanceof HTMLElement && showing(element));
  const wanted = step.toLowerCase();
  // Buttons before links: a place's name is on a link in the margin as well as on the button that opens its system.
  for (const kind of ['button, summary, [role="tab"]', 'a']) {
    const found = [...document.querySelectorAll(kind)].find(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && showing(element) && !(element as HTMLButtonElement).disabled && (element.textContent ?? '').toLowerCase().includes(wanted),
    );
    if (found) return found;
  }
  return undefined;
}

/** Wait for something to press to be on the page: systems load when they are opened, and answers take a moment. */
async function find(step: string): Promise<HTMLElement | undefined> {
  for (let tries = 0; tries < 80; tries++) {
    const found = seek(step);
    if (found) return found;
    await pause(150);
  }
  return undefined;
}

function type(box: HTMLElement, text: string): void {
  const kind = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  // (The page's own code listens for what the browser reports, so the value is set as the browser would set it.)
  Object.getOwnPropertyDescriptor(kind, 'value')?.set?.call(box, text);
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Examine the page for faults of accessibility, and log each kind found with one place it was found. */
async function audit(): Promise<void> {
  if (!import.meta.env.DEV) {
    console.error('rehearsal: the audit runs on the development server only');
    return;
  }
  const { default: axe } = await import('axe-core');
  const found = await axe.run(document, { resultTypes: ['violations', 'incomplete'] });
  for (const fault of found.violations) {
    const [first] = fault.nodes;
    console.warn(`audit: [${fault.impact}] ${fault.id}, ${fault.nodes.length} place(s): ${fault.help}. First: ${first?.target.join(' ')} :: ${first?.failureSummary?.replace(/\s+/g, ' ').slice(0, 260)}`);
  }
  // (What it could not decide by itself, most often the contrast of words over a picture or a gradient, is left to a person's eye.)
  const undecided = found.incomplete.map((rule) => `${rule.id} ×${rule.nodes.length}`).join(', ');
  console.info(`audit: ${found.violations.length} kind(s) of fault in ${found.passes.length + found.violations.length} rules tried${undecided ? `; could not decide: ${undecided}` : ''}`);
}

export function rehearse(): void {
  const script = new URLSearchParams(location.search).get('press');
  if (!script || !AT_HOME.test(location.hostname)) return;
  void (async () => {
    for (const step of script.split('|').map((part) => part.trim()).filter(Boolean)) {
      const waiting = /^wait:(\d+)$/.exec(step);
      if (waiting) {
        await pause(Number(waiting[1]));
        continue;
      }
      if (step === 'audit') {
        await audit();
        continue;
      }
      const typing = /^type:(.+?)=(.*)$/.exec(step);
      const element = await find(typing ? `css:${typing[1]}` : step);
      if (!element) {
        console.error(`rehearsal: found nothing for “${step}”`);
        break;
      }
      if (typing) type(element, typing[2] ?? '');
      else element.click();
      console.info(`rehearsal: ${typing ? 'typed into' : 'pressed'} “${typing ? typing[1] : step}”`);
      await pause(400);
    }
    await pause(500);
    releaseShutter();
  })();
}
