// Changing the dates on the Dashboard makes cards grow or shrink (more or fewer categories, a chart or
// "Nothing spent", the "Needs your attention" card coming and going). When you're scrolled down, the
// card you're looking at should stay where it is instead of sliding away.
//
// iOS does the holding itself (ScrollView maintainVisibleContentPosition: it keeps one of the scroll
// view's direct children still, frame by frame, while the cards ease to their new sizes). This hook
// decides WHICH child that is, and tidies up the few cases iOS can't:
//  - The card at the top of what you see: the first one whose top shows below the header, or the one
//    running under the header if it fills most of the view (you're reading the chart, not the goals
//    under it). It's usually the one you're comparing across dates, so it grows or shrinks downward
//    and stays in view. The header is shorter while folded, so "below the header" follows the fold.
//    At the very end of the page, the end stays put instead.
//  - If the page gets shorter than where you are, iOS would pull everything up. The page keeps just
//    enough length to stay put, and gives it back as you scroll up (nothing moves when it does).
//  - If the card you were in shrinks so far it would end up hidden under the header (you were far down
//    a long list and it's now "Nothing spent"), the card below it is held instead, as soon as the new
//    sizes are known, so the shrunk card simply ends up just above it. If even that can't work without
//    a gap at the top, the page eases back so that card sits just under the header.
//  - At the very end of the page, if it got shorter, the page settles down to its real end.
//  - The page's own moves don't fold or unfold the header; your first touch hands control back.
import { useCallback, useRef, useState } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";
import { MOVE_MS } from "./components/period/motion";

type Opts = {
  scrollRef: React.RefObject<ScrollView | null>;
  /** The header's full height (where it ends when open) */
  headerHeight: number;
  /** How much shorter the header is while folded (the Week / 2 weeks / Month row) */
  foldedBy: number;
  /** Whether the header is folded (or folding) */
  isFolded: () => boolean;
  viewportH: number;
  /** Space at the bottom of the page covered by the tab bar */
  bottomSpace: number;
  /** The header fold's own scroll handler, and its way to take a position without folding */
  onUserScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  resyncHeaderFold: (y: number) => void;
};

type Box = { y: number; h: number };

const AT_TOP = 24;
// This close to the end of the page counts as at the end (it may still be settling from a flick)
const AT_END = 16;
// A card running under the header is the one you're looking at if it fills this much of what shows
// between the header and the tab bar
const MOSTLY_VISIBLE = 0.4;
// After a change, a card you were in that now shows less than this is brought back under the header
const MIN_SHOWING = 80;
// Empty space under the last card that's left alone rather than settling the page for it
const END_SLACK = 24;
// The space between the page's groups (the content container's gap)
const GAP = 10;

export function useKeepCardInView(o: Opts) {
  const opts = useRef(o);
  opts.current = o;

  const scrollY = useRef(0);
  const contentH = useRef(0);
  const naturalEnd = useRef(0); // where the cards end, without any held length
  const boxes = useRef<Record<string, Box>>({});
  const order = useRef<string[]>([]);
  const [anchorIdx, setAnchorIdx] = useState(0);
  const anchorKey = useRef<string | null>(null);
  const [holdH, setHoldH] = useState(0);
  const holdRef = useRef(0);
  holdRef.current = holdH;
  // Until this time, scrolling is the page moving itself (keeping your card still, or easing back)
  const autoUntil = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const headerBottom = () => {
    const { headerHeight, foldedBy, isFolded } = opts.current;
    return headerHeight - (isFolded() ? foldedBy : 0);
  };

  const pick = useCallback((y: number) => {
    const keys = order.current;
    if (y <= AT_TOP || !keys.length) return 0;
    const { viewportH, bottomSpace } = opts.current;
    // At the very end of the page: the end stays put (the last card), whatever changes above it
    if (naturalEnd.current > 0 && y >= naturalEnd.current + bottomSpace - viewportH - AT_END) return keys.length - 1;
    const visTop = y + headerBottom();
    const visH = Math.max(1, y + viewportH - bottomSpace - visTop);
    for (let i = 0; i < keys.length; i++) {
      const b = boxes.current[keys[i]];
      if (!b) continue;
      const bottom = b.y + b.h;
      if (bottom <= visTop) continue; // all of it is above, under the header
      if (b.y >= visTop - 0.5) return i; // the first card whose top shows
      if (bottom - visTop >= MOSTLY_VISIBLE * visH) return i; // runs under the header but fills the view
    }
    return keys.length - 1;
  }, []);

  const updateAnchor = useCallback(
    (y: number) => {
      const i = pick(y);
      anchorKey.current = order.current[i] ?? null;
      setAnchorIdx((cur) => (cur === i ? cur : i));
    },
    [pick]
  );

  /** Give back held length that isn't needed to stay where you are */
  const trimHold = useCallback(() => {
    if (!holdRef.current) return;
    const { viewportH, bottomSpace } = opts.current;
    const naturalLen = naturalEnd.current + bottomSpace;
    const need = scrollY.current + viewportH;
    const next = need <= naturalLen + 1 ? 0 : Math.ceil(need);
    if (next !== holdRef.current) {
      holdRef.current = next;
      setHoldH(next);
    }
  }, []);

  // Where each card was on screen when you tapped, to re-decide once the new sizes are known
  const snap = useRef<{ tops: Record<string, number>; retargeted: boolean } | null>(null);

  /** A frame after the new dates render, the new sizes are known: if the card being held is going to
   *  end up hidden under the header (it shrank a lot and you were far down inside it), hold the card
   *  below it instead, so the shrunk card simply ends up just above it. Not if that would leave a gap
   *  at the top of the page; then the page eases back once it has settled (see afterChange). */
  const retarget = useCallback(() => {
    const sn = snap.current;
    if (!sn || sn.retargeted) return;
    sn.retargeted = true;
    const keys = order.current;
    const a = anchorKey.current;
    const i = a ? keys.indexOf(a) : -1;
    const A = a ? boxes.current[a] : undefined;
    if (i < 0 || !A || sn.tops[a!] === undefined) return;
    const hb = headerBottom();
    const aBottom = sn.tops[a!] + A.h; // where its bottom lands if its top stays put
    if (aBottom >= hb + Math.min(MIN_SHOWING, A.h)) return; // still shows: keep holding it
    const n = keys[i + 1];
    if (!n || sn.tops[n] === undefined) return;
    const nY = A.y + A.h + GAP; // where the next card now starts (it may not have reported yet)
    if (nY - sn.tops[n] < 0) return; // holding it would open a gap at the top
    anchorKey.current = n;
    setAnchorIdx(i + 1);
  }, []);

  /** Call just before changing the dates or Week / 2 weeks / Month */
  const beforeChange = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    snap.current = null;
    const y = scrollY.current;
    updateAnchor(y);
    if (y <= AT_TOP) return;
    autoUntil.current = Date.now() + 4000; // until the new dates are in (capped in case they never come)
    const tops: Record<string, number> = {};
    for (const k of order.current) if (boxes.current[k]) tops[k] = boxes.current[k].y - y;
    snap.current = { tops, retargeted: false };
    // Room to stay put if the page gets shorter; trimmed once the cards have their new sizes
    if (contentH.current > 0) {
      const h = Math.ceil(contentH.current);
      holdRef.current = h;
      setHoldH(h);
    }
  }, [updateAnchor]);

  /** Call when the new dates have rendered */
  const afterChange = useCallback(() => {
    if (Date.now() > autoUntil.current) return; // not a change we prepared for (a refresh, at the top)
    autoUntil.current = Date.now() + MOVE_MS + 400;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      snap.current = null;
      const y = scrollY.current;
      const hb = headerBottom();
      const key = anchorKey.current;
      const b = key ? boxes.current[key] : undefined;
      const { viewportH, bottomSpace } = opts.current;
      const endY = Math.max(0, naturalEnd.current + bottomSpace - viewportH); // the page's real end
      let to: number | null = null;
      if (y < -0.5) to = 0;
      else if (b && b.y + b.h < y + hb + Math.min(MIN_SHOWING, b.h)) to = Math.max(0, b.y - hb - 4);
      // At the bottom and the page got shorter: empty space would show under the last card, so the
      // page settles down to its real end (a small amount isn't worth moving for)
      else if (y > endY + END_SLACK) to = endY;
      if (to !== null) to = Math.min(to, endY);
      if (to !== null && Math.abs(to - y) > 1) {
        autoUntil.current = Date.now() + 600;
        opts.current.scrollRef.current?.scrollTo({ y: to, animated: true });
        settleTimer.current = setTimeout(() => {
          settleTimer.current = null;
          trimHold();
        }, 500);
      } else {
        trimHold();
      }
    }, MOVE_MS + 60);
  }, [trimHold]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      scrollY.current = y;
      if (Date.now() > autoUntil.current) {
        opts.current.onUserScroll(e);
        updateAnchor(y);
      } else {
        // The page moving itself isn't you scrolling: the header neither folds nor unfolds
        opts.current.resyncHeaderFold(y);
      }
      // Back where the cards really end: the page takes its own length again, with nothing moving
      const { viewportH, bottomSpace } = opts.current;
      if (holdRef.current && y + viewportH <= naturalEnd.current + bottomSpace + 1) {
        holdRef.current = 0;
        setHoldH(0);
      }
    },
    [updateAnchor]
  );

  // Your touch: the page stops moving itself
  const onScrollBeginDrag = useCallback(() => {
    autoUntil.current = 0;
    snap.current = null;
    if (settleTimer.current) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
  }, []);
  const onScrollEnd = useCallback(() => {
    if (Date.now() > autoUntil.current) trimHold();
  }, [trimHold]);

  const onContentSizeChange = useCallback((_w: number, h: number) => {
    contentH.current = h;
  }, []);
  const onEndLayout = useCallback((e: LayoutChangeEvent) => {
    naturalEnd.current = e.nativeEvent.layout.y;
  }, []);
  const measure = useCallback(
    (key: string) => (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      boxes.current[key] = { y, h: height };
      // The new dates changed the held card's size: re-decide straight away
      if (key === anchorKey.current && snap.current && !snap.current.retargeted && Date.now() < autoUntil.current) {
        retarget();
      }
    },
    []
  );
  /** The scroll view's direct children, top to bottom; set on every render */
  const setOrder = (keys: string[]) => {
    order.current = keys;
  };

  return {
    anchorIdx,
    holdH,
    setOrder,
    measure,
    beforeChange,
    afterChange,
    scrollProps: { onScroll, onScrollBeginDrag, onScrollEndDrag: onScrollEnd, onMomentumScrollEnd: onScrollEnd, onContentSizeChange },
    onEndLayout,
  };
}
