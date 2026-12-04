import { Animation, AnimationBuilder, createAnimation } from '@ionic/angular';

/**
 * Shared-element ("hero") page transition between a fabric card on the
 * Article listing and the photo on Article Details.
 *
 * Markup contract:
 *   listing card image  → [data-hero-id="<fabricId>"]
 *   details photo frame → [data-hero-target="<fabricId>"] (+ optional data-hero-src = current photo)
 *
 * A copy of the image flies from one box to the other while the pages
 * cross-fade. If either element is missing (e.g. a deep link), only the
 * cross-fade runs. Ionic re-uses this builder automatically for the way back.
 */

export const HERO_DURATION_MS = 460;
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const GHOST_CLASS = 'fabric-hero-ghost';

export interface HeroBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** CSS (px) for placing the flying image over a box. */
export function heroBoxStyles(box: HeroBox): Record<'left' | 'top' | 'width' | 'height', string> {
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  };
}

/** A box worth animating to: has a size and is at least partly on screen. */
export function isVisibleBox(box: HeroBox, viewportWidth: number, viewportHeight: number): boolean {
  return (
    box.width > 0 &&
    box.height > 0 &&
    box.left < viewportWidth &&
    box.top < viewportHeight &&
    box.left + box.width > 0 &&
    box.top + box.height > 0
  );
}

function findPair(entering: HTMLElement, leaving: HTMLElement | undefined, back: boolean) {
  const details = back ? leaving : entering;
  const listing = back ? entering : leaving;
  const frame = details?.querySelector<HTMLElement>('[data-hero-target]');
  const fabricId = frame?.getAttribute('data-hero-target');
  if (!frame || !fabricId || !listing) return null;
  const card = listing.querySelector<HTMLElement>(`[data-hero-id="${CSS.escape(fabricId)}"]`);
  if (!card) return null;
  return { frame, card };
}

function heroAnimation(from: HTMLElement, to: HTMLElement, imageSource: HTMLElement): Animation | null {
  const fromBox = from.getBoundingClientRect();
  const toBox = to.getBoundingClientRect();
  if (!isVisibleBox(fromBox, innerWidth, innerHeight) || !isVisibleBox(toBox, innerWidth, innerHeight)) {
    return null;
  }
  // The details frame names its current photo in data-hero-src; a card has a single <img>.
  const img = imageSource.querySelector('img');
  const src = imageSource.getAttribute('data-hero-src') || img?.currentSrc || img?.src;
  if (!src) return null;

  const ghost = document.createElement('img');
  ghost.src = src;
  ghost.alt = '';
  ghost.className = GHOST_CLASS;
  Object.assign(ghost.style, {
    position: 'fixed',
    zIndex: '9999',
    objectFit: 'cover',
    pointerEvents: 'none',
    margin: '0',
    ...heroBoxStyles(fromBox),
  });
  document.body.appendChild(ghost);

  const radius = (el: HTMLElement) => getComputedStyle(el).borderRadius || '0px';
  const fromStyles = heroBoxStyles(fromBox);
  const toStyles = heroBoxStyles(toBox);

  return createAnimation()
    .addElement(ghost)
    .fromTo('left', fromStyles.left, toStyles.left)
    .fromTo('top', fromStyles.top, toStyles.top)
    .fromTo('width', fromStyles.width, toStyles.width)
    .fromTo('height', fromStyles.height, toStyles.height)
    .fromTo('borderRadius', radius(from), radius(to))
    .onFinish(() => removeGhostWhenTargetReady(ghost, to));
}

/** Keep the copy on top until the real image underneath has loaded, then fade it out. */
function removeGhostWhenTargetReady(ghost: HTMLElement, target: HTMLElement): void {
  const img = target.querySelector('img');
  const fadeOut = () => {
    ghost.style.transition = 'opacity 140ms ease';
    ghost.style.opacity = '0';
    setTimeout(() => ghost.remove(), 160);
  };
  if (!img || img.complete) {
    fadeOut();
    return;
  }
  const done = () => fadeOut();
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
  setTimeout(done, 1500);
}

interface HeroTransitionOptions {
  enteringEl: HTMLElement;
  leavingEl?: HTMLElement;
  direction?: 'forward' | 'back';
}

export const fabricHeroAnimation: AnimationBuilder = (
  _baseEl: HTMLElement,
  opts: HeroTransitionOptions
): Animation => {
  const entering = opts.enteringEl;
  const leaving = opts.leavingEl;
  const back = opts.direction === 'back';
  const reduceMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = createAnimation()
    .duration(reduceMotion ? 0 : HERO_DURATION_MS)
    .easing(EASING);

  const enter = createAnimation()
    .addElement(entering)
    .beforeRemoveClass('ion-page-invisible')
    .fromTo('opacity', '0', '1');
  if (!back) {
    enter.fromTo('transform', 'translateY(18px)', 'translateY(0)');
  }
  root.addAnimation(enter);

  if (leaving) {
    const leave = createAnimation().addElement(leaving).fromTo('opacity', '1', '0');
    if (back) {
      leave.fromTo('transform', 'translateY(0)', 'translateY(18px)');
    }
    root.addAnimation(leave);
  }

  const pair = reduceMotion ? null : findPair(entering, leaving, back);
  if (pair) {
    const [from, to] = back ? [pair.frame, pair.card] : [pair.card, pair.frame];
    const hero = heroAnimation(from, to, from);
    if (hero) {
      // Hide both real elements while the copy is flying.
      const hide = createAnimation()
        .addElement([pair.card, pair.frame])
        .beforeStyles({ visibility: 'hidden' })
        .afterClearStyles(['visibility']);
      root.addAnimation([hero, hide]);
    }
  }
  return root;
};
