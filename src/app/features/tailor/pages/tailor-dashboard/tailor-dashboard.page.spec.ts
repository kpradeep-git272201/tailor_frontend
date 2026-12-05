import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NavController } from '@ionic/angular';
import { TailorDashboardPage } from './tailor-dashboard.page';
import { API_CONFIG } from '../../../../core/api/api.config';
import { MOCK_SCENARIO_KEY } from '../../../../core/api/mock/mock-api.service';
import { OrderService } from '../../../../core/services/order.service';
import { TEST_API_CONFIG, fixtureHttp, setTestSession } from '../../../../core/testing/mock-api-fixtures';

/** The dashboard on the real tailor services and mock API (fixtures in src/assets/mock-api). */
describe('TailorDashboardPage', () => {
  let fixture: ComponentFixture<TailorDashboardPage>;
  let navCtrl: Record<'navigateRoot' | 'navigateForward', ReturnType<typeof vi.fn>>;

  async function open() {
    navCtrl = { navigateRoot: vi.fn(), navigateForward: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [TailorDashboardPage],
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: NavController, useValue: navCtrl },
        { provide: OrderService, useValue: { orders: signal([]), recordFulfilmentStatus: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TailorDashboardPage);
    await settle();
  }

  async function settle() {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  beforeEach(() => {
    localStorage.clear();
    setTestSession();
  });
  afterEach(() => localStorage.clear());

  it('should welcome the tailor and show the day at a glance', async () => {
    await open();
    expect(text('.welcome-name')).toBeTruthy();
    expect(el().querySelector('.online-switch')?.getAttribute('aria-checked')).toBe('true');
    expect(text('[data-tile="new"] .t-tile-value')).toBe('2');
    expect(el().querySelectorAll('app-tailor-order-card').length).toBeGreaterThanOrEqual(2);
    expect(el().querySelector('.earnings-card')).not.toBeNull();
    expect(el().querySelectorAll('[data-quick]').length).toBe(4);
    expect(el().querySelector('app-tailor-tab-bar')).not.toBeNull();
  });

  it('should accept a new request from the dashboard', async () => {
    await open();
    (el().querySelector('.t-order[data-status="requested"] .accept-btn') as HTMLElement).click();
    await settle();
    expect(text('.notice')).toContain('accepted');
    expect(text('[data-tile="new"] .t-tile-value')).toBe('1');
  });

  it('should go offline and back online', async () => {
    await open();
    (el().querySelector('.online-switch') as HTMLElement).click();
    await settle();
    expect(el().querySelector('.online-switch')?.getAttribute('aria-checked')).toBe('false');
    expect(text('.notice')).toContain('offline');
  });

  it('should open the tabs and pages from tiles and quick actions', async () => {
    await open();
    (el().querySelector('[data-tile="new"]') as HTMLElement).click();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/tailor/orders', { animated: false, queryParams: { tab: 'new' } });
    (el().querySelector('[data-quick="pricing"]') as HTMLElement).click();
    expect(navCtrl.navigateForward).toHaveBeenCalledWith('/tailor/pricing');
  });

  it('should show an error with Retry when the server fails', async () => {
    localStorage.setItem(MOCK_SCENARIO_KEY, 'server_error');
    await open();
    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    localStorage.removeItem(MOCK_SCENARIO_KEY);
    const retry = [...el().querySelectorAll<HTMLButtonElement>('button')].find((b) => /try again|retry/i.test(b.textContent ?? ''));
    expect(retry).toBeTruthy();
    retry!.click();
    await settle();
    expect(text('[data-tile="new"] .t-tile-value')).toBe('2');
  });
});
