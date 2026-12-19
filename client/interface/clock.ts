export type Clock = () => number;

export const liveClock: Clock = () => Math.round(performance.now() * 1000);
