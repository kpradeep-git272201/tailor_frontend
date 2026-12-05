import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { firstValueFrom, of } from 'rxjs';
import { MeasurementService, MeasurementValidationError } from './measurement.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { MeasurementTemplate } from '../models/account.models';

const templates: MeasurementTemplate[] = [
  {
    articleId: 'art_shirt',
    articleName: 'Shirt',
    fields: [
      { id: 'chest', label: 'Chest', hint: '', required: true, minIn: 26, maxIn: 60 },
      { id: 'bicep', label: 'Bicep', hint: '', required: false, minIn: 8, maxIn: 24 },
    ],
  },
];

describe('MeasurementService', () => {
  let service: MeasurementService;
  let user: ReturnType<typeof signal<{ id: string } | null>>;
  let templatesFile: unknown;
  const input = { articleId: 'art_shirt', name: ' Me ', unit: 'in' as const, values: { chest: 40.04 }, notes: ' loose ' };

  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: MockDataService, useValue: { load: vi.fn((_p: string, empty: unknown) => of(templatesFile ?? empty)) } },
      ],
    });
    service = TestBed.inject(MeasurementService);
  }

  beforeEach(() => {
    localStorage.clear();
    user = signal({ id: 'usr_1' });
    templatesFile = templates;
    create();
  });
  afterEach(() => localStorage.clear());

  it('should return null templates when they could not be loaded', async () => {
    templatesFile = undefined;
    create();
    expect(await firstValueFrom(service.getTemplates())).toBeNull();
  });

  it('should save a set for the user, cleaned, and keep it on this device', async () => {
    const saved = await firstValueFrom(service.saveMeasurement(input));
    expect(saved).toMatchObject({ userId: 'usr_1', name: 'Me', notes: 'loose', values: { chest: 40 } });
    expect(saved.id).toMatch(/^msr_/);
    create(); // a fresh service reads localStorage
    expect((await firstValueFrom(service.getMeasurements())).map((m) => m.id)).toEqual([saved.id]);
  });

  it('should update an existing set, keeping its id and creation time', async () => {
    const first = await firstValueFrom(service.saveMeasurement(input));
    const second = await firstValueFrom(service.saveMeasurement({ ...input, name: 'Regular' }, first.id));
    expect(second.id).toBe(first.id);
    expect(second.createdAt).toBe(first.createdAt);
    expect(await firstValueFrom(service.getMeasurements())).toHaveLength(1);
  });

  it('should refuse invalid values, unknown articles, unknown ids and guests', async () => {
    await expect(firstValueFrom(service.saveMeasurement({ ...input, values: { chest: 99 } }))).rejects.toBeInstanceOf(MeasurementValidationError);
    await expect(firstValueFrom(service.saveMeasurement({ ...input, articleId: 'art_x' }))).rejects.toThrow('not available');
    await expect(firstValueFrom(service.saveMeasurement(input, 'msr_missing'))).rejects.toThrow('not found');
    user.set(null);
    await expect(firstValueFrom(service.saveMeasurement(input))).rejects.toThrow('sign in');
  });

  it('should show only the signed-in user’s sets and delete only theirs', async () => {
    const mine = await firstValueFrom(service.saveMeasurement(input));
    user.set({ id: 'usr_2' });
    expect(await firstValueFrom(service.getMeasurements())).toEqual([]);
    expect(service.deleteMeasurement(mine.id)).toBe(false);
    user.set({ id: 'usr_1' });
    expect(service.deleteMeasurement(mine.id)).toBe(true);
    expect(await firstValueFrom(service.getMeasurements())).toEqual([]);
  });

  it('should clear every set of a user', async () => {
    await firstValueFrom(service.saveMeasurement(input));
    service.clearForUser('usr_1');
    expect(await firstValueFrom(service.getMeasurements())).toEqual([]);
  });
});
