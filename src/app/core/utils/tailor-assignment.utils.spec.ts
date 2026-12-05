import { describe, it, expect } from 'vitest';
import { TopRatedTailor } from '../models/home.models';
import { AutoAssignRules, TailorAssignment } from '../models/tailor-assignment.models';
import { autoAssignTailorId, buildAssignedTailorViews, createAssignments, upsertAssignments } from './tailor-assignment.utils';

const RULES: AutoAssignRules = {
  defaultTailorId: 't_default',
  rules: [
    { articleId: 'art_shirt', tailorId: 't_shirt' },
    { articleId: 'art_pant', tailorId: 't_pant' },
  ],
};
const SCHEDULES = [{ tailorId: 't_shirt', tentativeDeliveryDate: '2026-12-15' }];
const TAILORS: TopRatedTailor[] = [
  { id: 't_shirt', name: 'Master Shirt', specialty: '', experience: '', rating: 5, distance: '', imageUrl: 'a.jpg', contactNumber: '+91 90000 10001' },
  { id: 't_pant', name: 'Pant Studio', specialty: '', experience: '', rating: 5, distance: '', imageUrl: '' },
];

describe('tailor assignment utils', () => {
  it('should pick the tailor for an article from the rules, else the default', () => {
    expect(autoAssignTailorId('art_shirt', RULES)).toBe('t_shirt');
    expect(autoAssignTailorId('art_pant', RULES)).toBe('t_pant');
    expect(autoAssignTailorId('art_kurta', RULES)).toBe('t_default');
  });

  it('should create one assignment per cart item with the tailor’s tentative delivery date', () => {
    let n = 0;
    const result = createAssignments(
      [{ cartItemId: 'c1', tailorId: 't_shirt' }, { cartItemId: 'c2', tailorId: 't_pant' }],
      SCHEDULES, 'auto', 'now', () => `a${++n}`
    );
    expect(result).toEqual([
      { id: 'a1', cartItemId: 'c1', tailorId: 't_shirt', mode: 'auto', status: 'assigned', tentativeDeliveryDate: '2026-12-15', assignedAt: 'now' },
      { id: 'a2', cartItemId: 'c2', tailorId: 't_pant', mode: 'auto', status: 'assigned', tentativeDeliveryDate: null, assignedAt: 'now' },
    ]);
  });

  it('should replace assignments of the same cart items only', () => {
    const a = (id: string, cartItemId: string, tailorId: string): TailorAssignment => ({
      id, cartItemId, tailorId, mode: 'manual', status: 'assigned', tentativeDeliveryDate: null, assignedAt: '',
    });
    const result = upsertAssignments([a('1', 'c1', 't_shirt'), a('2', 'c2', 't_shirt')], [a('3', 'c2', 't_pant')]);
    expect(result.map((x) => [x.cartItemId, x.tailorId])).toEqual([['c1', 't_shirt'], ['c2', 't_pant']]);
  });

  it('should join assignments with tailor profiles', () => {
    const [manual, auto] = [
      ...createAssignments([{ cartItemId: 'c1', tailorId: 't_shirt' }], SCHEDULES, 'manual', '', () => 'a1'),
      ...createAssignments([{ cartItemId: 'c2', tailorId: 't_pant' }, { cartItemId: 'c3', tailorId: 'gone' }], SCHEDULES, 'auto', '', () => 'a2'),
    ];
    const views = buildAssignedTailorViews([manual, auto], TAILORS);
    expect(views.get('c1')).toMatchObject({
      tailorName: 'Master Shirt', tailorImage: 'a.jpg', contactNumber: '+91 90000 10001', contactHref: 'tel:+919000010001',
      statusLabel: 'Assigned · Booked', tentativeDeliveryDate: '2026-12-15',
    });
    expect(views.get('c2')).toMatchObject({ tailorName: 'Pant Studio', tailorImage: undefined, contactNumber: undefined, statusLabel: 'Assigned · Auto' });
    expect(views.has('c3')).toBe(false); // unknown tailor
  });
});
