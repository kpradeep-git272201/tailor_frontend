import { describe, it, expect, afterEach } from 'vitest';
import { fabricHeroAnimation, heroBoxStyles, isVisibleBox } from './fabric-hero.animation';

describe('fabricHeroAnimation', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should convert a box to fixed-position styles', () => {
    expect(heroBoxStyles({ left: 10, top: 20, width: 100, height: 50 })).toEqual({
      left: '10px', top: '20px', width: '100px', height: '50px',
    });
  });

  it('should only treat sized, on-screen boxes as visible', () => {
    expect(isVisibleBox({ left: 10, top: 10, width: 100, height: 100 }, 390, 844)).toBe(true);
    expect(isVisibleBox({ left: 0, top: 0, width: 0, height: 0 }, 390, 844)).toBe(false);
    expect(isVisibleBox({ left: 10, top: 900, width: 100, height: 100 }, 390, 844)).toBe(false);
    expect(isVisibleBox({ left: 10, top: -200, width: 100, height: 100 }, 390, 844)).toBe(false);
  });

  function pages() {
    const listing = document.createElement('div');
    listing.innerHTML = '<div data-hero-id="fab_1"><img src="card.png"></div>';
    const details = document.createElement('div');
    details.innerHTML = '<div data-hero-target="fab_1" data-hero-src="front.png"><img src="front.png"></div>';
    document.body.append(listing, details);
    const box = (el: Element, left: number, top: number, size: number) =>
      ((el as HTMLElement).getBoundingClientRect = () =>
        ({ left, top, width: size, height: size, right: left + size, bottom: top + size, x: left, y: top, toJSON: () => ({}) }) as DOMRect);
    box(listing.firstElementChild!, 16, 400, 150);
    box(details.firstElementChild!, 16, 60, 350);
    return { listing, details };
  }

  it('should build a page transition with a flying image when both ends exist', () => {
    const { listing, details } = pages();
    const animation = fabricHeroAnimation(document.body, { enteringEl: details, leavingEl: listing, direction: 'forward' });
    expect(animation).toBeTruthy();
    const ghost = document.querySelector<HTMLImageElement>('.fabric-hero-ghost');
    expect(ghost?.getAttribute('src')).toContain('card.png');
    expect(ghost?.style.left).toBe('16px');
    expect(ghost?.style.top).toBe('400px');
  });

  it('should fly the current details photo back to its card', () => {
    const { listing, details } = pages();
    fabricHeroAnimation(document.body, { enteringEl: listing, leavingEl: details, direction: 'back' });
    const ghost = document.querySelector<HTMLImageElement>('.fabric-hero-ghost');
    expect(ghost?.getAttribute('src')).toContain('front.png');
    expect(ghost?.style.top).toBe('60px');
  });

  it('should fall back to a plain cross-fade when the card is missing', () => {
    const details = document.createElement('div');
    details.innerHTML = '<div data-hero-target="fab_1"><img src="front.png"></div>';
    const animation = fabricHeroAnimation(document.body, { enteringEl: details, leavingEl: document.createElement('div') });
    expect(animation).toBeTruthy();
    expect(document.querySelector('.fabric-hero-ghost')).toBeNull();
  });
});
