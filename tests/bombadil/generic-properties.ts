import type { Always } from '@antithesishq/bombadil';
import { always, eventually, now } from '@antithesishq/bombadil';
import {
  failedHttpRequests,
  loadingIndicatorShown,
  pageIsBlank,
  pageOverflowsHorizontally,
  unnamedButtons,
} from './page-facts.ts';

const BLANK_PAGE_GRACE_SECONDS = 5;
const LOADING_GRACE_SECONDS = 10;

const clearsWithin = (fact: { readonly current: boolean }, graceSeconds: number): Always =>
  always(
    now(() => fact.current).implies(
      eventually(() => !fact.current).within(graceSeconds, 'seconds'),
    ),
  );

export const noBlankPage = clearsWithin(pageIsBlank, BLANK_PAGE_GRACE_SECONDS);

export const loadingEventuallyEnds = clearsWithin(loadingIndicatorShown, LOADING_GRACE_SECONDS);

export const noHorizontalOverflow = always(() => !pageOverflowsHorizontally.current);

export const everyButtonHasAName = always(() => unnamedButtons.current.length === 0);

export const noFailedHttpRequests = always(() => failedHttpRequests.current.length === 0);
