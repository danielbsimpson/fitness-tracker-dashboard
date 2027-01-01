import bike from '../assets/workouts/bike.webp';
import elliptical from '../assets/workouts/elliptical.webp';
import incline from '../assets/workouts/incline.webp';
import jog from '../assets/workouts/jog.webp';
import manual from '../assets/workouts/manual.webp';
import mixed from '../assets/workouts/mixed.webp';
import mobility from '../assets/workouts/mobility.webp';
import muayThai from '../assets/workouts/muay-thai.webp';
import rowing from '../assets/workouts/rowing.webp';
import stairs from '../assets/workouts/stairs.webp';
import treadmill from '../assets/workouts/treadmill.webp';

const activities: [RegExp, string][] = [
  [/\bmobility\b/i, mobility],
  [/\bmuay[ -]?thai\b/i, muayThai],
  [/\b(bike|cycling|spin|bicycle)\b/i, bike],
  [/\b(manual|curved) treadmill\b/i, manual],
  [/\bincline(d)?\b/i, incline],
  [/\btreadmill\b/i, treadmill],
  [/\bstair(s|[ -]?(master|climber|mill))?\b/i, stairs],
  [/\b(elliptical|cross[ -]?trainer)\b/i, elliptical],
  [/\b(jog(ging)?|walk(ing)?|run(ning)?)\b/i, jog],
  [/\b(erg(ometer)?|row(er|ing)?)\b/i, rowing],
  [/\b(mixed cardio|jump rope|skipping)\b/i, mixed],
];

// Mixed sessions use the first activity mentioned, even inside a tempo/interval label.
function firstActivity(label: string) {
  let first = Infinity;
  let artwork: string | undefined;
  for (const [pattern, image] of activities) {
    const index = label.search(pattern);
    if (index >= 0 && index < first) {
      first = index;
      artwork = image;
    }
  }
  return artwork;
}

export function workoutArtwork(plannedCardio: string, actualMode: string) {
  return firstActivity(actualMode) ?? firstActivity(plannedCardio);
}
