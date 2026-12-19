export type Colour = readonly [number, number, number];

export function oklch(lightness: number, chroma: number, hue: number): Colour {
  const angle = (hue * Math.PI) / 180;
  const [a, b] = [chroma * Math.cos(angle), chroma * Math.sin(angle)];
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

export function shade([red, green, blue]: Colour, light: number): Colour {
  return [red * light, green * light, blue * light];
}

export const CLEAR = oklch(0.2, 0.03, 265);
export const STRETCHED = oklch(0.98, 0, 0);
export const BEYOND = oklch(0.45, 0.25, 264);
