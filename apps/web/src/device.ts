/** A computer with a Music app that takes files. `null`: a phone, or anything else. */
export type Computer = 'mac' | 'windows' | null;

function findComputer(): Computer {
  const { userAgent, maxTouchPoints } = navigator;
  if (userAgent.includes('Windows NT')) return 'windows';
  // An iPad calls itself a Macintosh too, and so does an iPhone that was asked for the desktop website.
  if (userAgent.includes('Macintosh') && maxTouchPoints <= 1) return 'mac';
  return null;
}

export const computer = findComputer();
