import { extract, getFingerprint } from '@antithesishq/bombadil/browser';
import { isNetworkQuiet } from './network-watch.ts';
import { EXPECTED_FAILED_REQUESTS } from './project.ts';

const CONTROL_SELECTOR = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';
const LOADING_SELECTOR =
  '[aria-busy="true"], [role="progressbar"], progress:not([value]), [role="status"]';
const BUTTON_SELECTOR = 'button, [role="button"], input[type="button"], input[type="submit"]';
const LOADING_TEXT = /loading|please wait|spinner/i;
const RESOURCE_BUFFER_SIZE = 100_000;
const FAILED_STATUS_FLOOR = 400;

const isRendered = (element: Element, view: Window): boolean => {
  const style = view.getComputedStyle(element);
  return element.getClientRects().length > 0 && style.visibility !== 'hidden';
};

const renderedMatches = (
  state: { document: Document; window: Window },
  selector: string,
): Array<Element> => {
  const { document: page, window: view } = state;
  return [...page.querySelectorAll(selector)].filter((element) => isRendered(element, view));
};

export const pageIsBlank = extract(
  (state) =>
    state.document.body.innerText.trim() === '' &&
    renderedMatches(state, CONTROL_SELECTOR).length === 0,
);

export const loadingIndicatorShown = extract((state) =>
  renderedMatches(state, LOADING_SELECTOR).some(
    (indicator) =>
      !indicator.matches('[role="status"]') || LOADING_TEXT.test(indicator.textContent),
  ),
);

export const pageOverflowsHorizontally = extract((state) => {
  const { documentElement, body } = state.document;
  return Math.max(documentElement.scrollWidth, body.scrollWidth) > documentElement.clientWidth;
});

const referencedText = (element: Element): string => {
  const ids = element.getAttribute('aria-labelledby')?.split(/\s+/) ?? [];
  return ids
    .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? '')
    .join(' ')
    .trim();
};

const hasAccessibleName = (element: Element): boolean => {
  const candidates = [
    element.getAttribute('aria-label'),
    referencedText(element),
    element.textContent,
    element.getAttribute('title'),
    element.getAttribute('value'),
    element.querySelector('img[alt]')?.getAttribute('alt'),
  ];
  return candidates.some((candidate) => (candidate ?? '').trim() !== '');
};

export const unnamedButtons = extract((state) =>
  renderedMatches(state, BUTTON_SELECTOR)
    .filter((control) => !hasAccessibleName(control))
    .map((control) => getFingerprint(control).structuralPath ?? control.tagName),
);

const isExpectedFailure = (status: number, url: string): boolean =>
  EXPECTED_FAILED_REQUESTS.some(
    (expected) => expected.status === status && expected.urlPattern.test(url),
  );

export const failedHttpRequests = extract((state) => {
  const timeline = state.window.performance;
  timeline.setResourceTimingBufferSize(RESOURCE_BUFFER_SIZE);
  return timeline
    .getEntriesByType('resource')
    .map((entry) => entry as PerformanceResourceTiming)
    .filter(
      (entry) =>
        entry.responseStatus >= FAILED_STATUS_FLOOR &&
        !isExpectedFailure(entry.responseStatus, entry.name),
    )
    .map((entry) => `${entry.responseStatus} ${entry.name}`);
});

export const networkIsQuiet = extract((state) => isNetworkQuiet(state.window));
