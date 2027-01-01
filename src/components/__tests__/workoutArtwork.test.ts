import { describe, expect, it } from 'vitest';
import { SESSION_TEMPLATES } from '../../data/templateData';
import { workoutArtwork } from '../workoutArtwork';

describe('workout artwork', () => {
  it('covers every scheduled session', () => {
    for (const { plannedCardio } of SESSION_TEMPLATES) {
      expect(workoutArtwork(plannedCardio, ''), plannedCardio).toBeTruthy();
    }
  });

  it.each([
    ['Mobility + recovery bike', 'mobility'],
    ['Muay Thai + StairMaster', 'muay-thai'],
    ['Threshold tempo (bike / elliptical)', 'bike'],
    ['Manual treadmill intervals', 'manual'],
    ['Incline treadmill + bike', 'incline'],
    ['Standardized treadmill test', 'treadmill'],
    ['Stair climber', 'stairs'],
    ['VO2 booster intervals (elliptical / bike)', 'elliptical'],
    ['Easy jog/walk', 'jog'],
    ['Rowing erg', 'rowing'],
    ['Easy mixed cardio', 'mixed'],
  ])('uses the first activity in %s', (label, file) => {
    expect(workoutArtwork(label, '')).toContain('/' + file + '.webp');
  });

  it('uses a known actual mode, then the plan, then the plain landscape', () => {
    expect(workoutArtwork('Easy bike / StairMaster', 'StairMaster')).toContain('/stairs.webp');
    expect(workoutArtwork('Bike', 'Other')).toContain('/bike.webp');
    expect(workoutArtwork('Other', '')).toBeUndefined();
  });
});
