export type Rgba = { r: number; g: number; b: number; a: number };

export type ColorForm =
  | { kind: "hex"; digits: 3 | 4 | 6 | 8; upper: boolean }
  | { kind: "name"; name: string }
  | { kind: "rgb"; name: "rgb" | "rgba"; commas: boolean; percent: boolean; alpha: AlphaStyle; alphaPercent: boolean }
  | { kind: "hsl"; name: "hsl" | "hsla"; commas: boolean; alpha: AlphaStyle; alphaPercent: boolean }
  | { kind: "hwb"; alpha: boolean; alphaPercent: boolean }
  | { kind: "oklch"; percentL: boolean; alpha: boolean; alphaPercent: boolean }
  | { kind: "oklab"; percentL: boolean; alpha: boolean; alphaPercent: boolean };

type AlphaStyle = "none" | "comma" | "slash";

export type ParsedColor = { from: number; to: number; rgba: Rgba; form: ColorForm };

const NAMED_TEXT = `
aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc
bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a
burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50
cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b
darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9
darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc
darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f
darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff
dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0
forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700
goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0
hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa
lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080
lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3
lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899
lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32
linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd
mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee
mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970
mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6
olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa
palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9
peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399
red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460
seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd
slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c
teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff
whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32
`;

const NAMED = new Map<string, number>();
const namedParts = NAMED_TEXT.trim().split(/\s+/);
for (let index = 0; index < namedParts.length; index += 2) {
  const name = namedParts[index];
  const hex = namedParts[index + 1];
  if (name && hex) NAMED.set(name, Number.parseInt(hex, 16));
}

const FUNCS = new Set(["rgb", "rgba", "hsl", "hsla", "hwb", "oklch", "oklab"]);

export function parseColor(text: string): { rgba: Rgba; form: ColorForm; end: number } | null {
  const found = colorAt(text, 0);
  if (!found) return null;
  return { rgba: found.rgba, form: found.form, end: found.to };
}

export function colorAt(text: string, index: number): ParsedColor | null {
  if (index > 0 && /[\w-]/.test(text[index - 1] ?? "")) return null;
  const slice = text.slice(index);
  const hex = /^(#[0-9a-fA-F]{8}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{4}|#[0-9a-fA-F]{3})(?![0-9a-fA-F])/.exec(slice);
  if (hex) {
    const raw = hex[1] ?? "";
    return { from: index, to: index + raw.length, rgba: hexToRgba(raw), form: { kind: "hex", digits: (raw.length - 1) as 3 | 4 | 6 | 8, upper: raw.slice(1) === raw.slice(1).toUpperCase() && /[A-F]/.test(raw) } };
  }
  const word = /^[A-Za-z]+(?![A-Za-z0-9_-])/.exec(slice);
  if (word) {
    const name = (word[0] ?? "").toLowerCase();
    if (name === "transparent") {
      return { from: index, to: index + word[0].length, rgba: { r: 0, g: 0, b: 0, a: 0 }, form: { kind: "name", name } };
    }
    const packed = NAMED.get(name);
    if (packed !== undefined) {
      return { from: index, to: index + word[0].length, rgba: { r: (packed >> 16) & 255, g: (packed >> 8) & 255, b: packed & 255, a: 1 }, form: { kind: "name", name } };
    }
  }
  const call = /^([A-Za-z]+)\(/.exec(slice);
  if (!call || !FUNCS.has((call[1] ?? "").toLowerCase())) return null;
  const open = index + call[0].length - 1;
  const body = balanced(text, open);
  if (body === null) return null;
  const end = open + 1 + body.length + 1;
  const parsed = parseFunction((call[1] ?? "").toLowerCase(), body);
  if (!parsed) return null;
  return { from: index, to: end, rgba: parsed.rgba, form: parsed.form };
}

export function colorsInCss(text: string): ParsedColor[] {
  const found: ParsedColor[] = [];
  let index = 0;
  let value = false;
  while (index < text.length) {
    if (text.startsWith("/*", index)) {
      const end = text.indexOf("*/", index + 2);
      index = end < 0 ? text.length : end + 2;
      continue;
    }
    if (text.startsWith("//", index)) break;
    if (/^url\(/i.test(text.slice(index))) {
      const open = text.indexOf("(", index);
      const body = balanced(text, open);
      index = body === null ? text.length : open + body.length + 2;
      continue;
    }
    const quote = text[index];
    if (quote === '"' || quote === "'") {
      index += 1;
      while (index < text.length && text[index] !== quote) {
        index += text[index] === "\\" ? 2 : 1;
      }
      index += 1;
      continue;
    }
    const char = text[index] ?? "";
    if (char === ":") {
      value = true;
      index += 1;
      continue;
    }
    if (char === ";" || char === "{" || char === "}") {
      value = false;
      index += 1;
      continue;
    }
    if (value) {
      const color = colorAt(text, index);
      if (color) {
        found.push(color);
        index = color.to;
        continue;
      }
    }
    index += 1;
  }
  return found;
}

export function formatColor(rgba: Rgba, form: ColorForm): string {
  const color = clampRgba(rgba);
  if (form.kind === "name") {
    if (form.name === "transparent" && color.a === 0) return "transparent";
    const packed = NAMED.get(form.name);
    if (packed !== undefined && color.a === 1 && color.r === ((packed >> 16) & 255) && color.g === ((packed >> 8) & 255) && color.b === (packed & 255)) {
      return form.name;
    }
    return formatColor(color, { kind: "hex", digits: color.a < 1 ? 8 : 6, upper: false });
  }
  if (form.kind === "hex") return formatHex(color, form);
  if (form.kind === "rgb") return formatRgb(color, form);
  if (form.kind === "hsl") return formatHsl(color, form);
  if (form.kind === "hwb") return formatHwb(color, form);
  if (form.kind === "oklch") return formatOklch(color, form);
  return formatOklab(color, form);
}

export function rgbaCss(rgba: Rgba): string {
  const color = clampRgba(rgba);
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${trim(color.a)})`;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { h: hue, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const chroma = v * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (sector < 1) [red, green, blue] = [chroma, x, 0];
  else if (sector < 2) [red, green, blue] = [x, chroma, 0];
  else if (sector < 3) [red, green, blue] = [0, chroma, x];
  else if (sector < 4) [red, green, blue] = [0, x, chroma];
  else if (sector < 5) [red, green, blue] = [x, 0, chroma];
  else [red, green, blue] = [chroma, 0, x];
  const match = v - chroma;
  return { r: Math.round((red + match) * 255), g: Math.round((green + match) * 255), b: Math.round((blue + match) * 255) };
}

function parseFunction(name: string, body: string): { rgba: Rgba; form: ColorForm } | null {
  const slash = body.indexOf("/");
  const alphaRaw = slash >= 0 ? body.slice(slash + 1).trim() : "";
  const main = (slash >= 0 ? body.slice(0, slash) : body).trim();
  const commas = main.includes(",");
  const parts = (commas ? main.split(",") : main.split(/\s+/)).map((part) => part.trim()).filter(Boolean);
  if (slash < 0 && parts.length >= 4 && (name === "rgb" || name === "rgba" || name === "hsl" || name === "hsla")) {
    return finish(name, parts.slice(0, 3), parts[3] ?? "", true, false);
  }
  if (parts.length < 3) return null;
  return finish(name, parts.slice(0, 3), alphaRaw, commas, slash >= 0);
}

function finish(name: string, channels: string[], alphaRaw: string, commas: boolean, slash: boolean): { rgba: Rgba; form: ColorForm } | null {
  const alpha = alphaRaw ? amount(alphaRaw) : null;
  if (alphaRaw && !alpha) return null;
  const alphaValue = alpha ? (alpha.percent ? alpha.value / 100 : alpha.value) : 1;
  const alphaStyle: AlphaStyle = slash ? "slash" : alphaRaw ? "comma" : "none";
  if (name === "oklab" || name === "oklch") return parseOklab(name, channels, alphaValue, alphaRaw.length > 0, alpha?.percent ?? false);
  if (name === "rgb" || name === "rgba") {
    const values = channels.map(amount);
    if (values.some((item) => !item)) return null;
    const percent = values.every((item) => item?.percent);
    const [red, green, blue] = values.map((item) => (item?.percent ? (item.value / 100) * 255 : item?.value ?? 0));
    return {
      rgba: { r: red ?? 0, g: green ?? 0, b: blue ?? 0, a: alphaValue },
      form: { kind: "rgb", name: name === "rgba" ? "rgba" : "rgb", commas, percent, alpha: alphaStyle, alphaPercent: alpha?.percent ?? false },
    };
  }
  const hue = hueOf(channels[0] ?? "");
  const second = amount(channels[1] ?? "");
  const third = amount(channels[2] ?? "");
  if (hue === null || !second || !third) return null;
  if (name === "hsl" || name === "hsla") {
    return {
      rgba: { ...hslToRgb(hue, unit(second), unit(third)), a: alphaValue },
      form: { kind: "hsl", name: name === "hsla" ? "hsla" : "hsl", commas, alpha: alphaStyle, alphaPercent: alpha?.percent ?? false },
    };
  }
  return {
    rgba: { ...hwbToRgb(hue, unit(second), unit(third)), a: alphaValue },
    form: { kind: "hwb", alpha: alphaRaw.length > 0, alphaPercent: alpha?.percent ?? false },
  };
}

function parseOklab(name: string, channels: string[], alpha: number, hasAlpha: boolean, alphaPercent: boolean): { rgba: Rgba; form: ColorForm } | null {
  const first = amount(channels[0] ?? "");
  const second = amount(channels[1] ?? "");
  if (!first || !second) return null;
  if (name === "oklab") {
    const third = amount(channels[2] ?? "");
    if (!third) return null;
    return {
      rgba: { ...oklabToRgb(secondPercent(first), second.value, third.value), a: alpha },
      form: { kind: "oklab", percentL: first.percent, alpha: hasAlpha, alphaPercent },
    };
  }
  const hue = hueOf(channels[2] ?? "");
  if (hue === null) return null;
  return {
    rgba: { ...oklabToRgb(secondPercent(first), second.value * Math.cos((hue * Math.PI) / 180), second.value * Math.sin((hue * Math.PI) / 180)), a: alpha },
    form: { kind: "oklch", percentL: first.percent, alpha: hasAlpha, alphaPercent },
  };
}

function formatHex(color: Rgba, form: { digits: 3 | 4 | 6 | 8; upper: boolean }): string {
  const digits = form.digits <= 4 && nibble(color) ? form.digits : color.a < 1 ? 8 : 6;
  const text = `${byte(color.r)}${byte(color.g)}${byte(color.b)}`;
  const withAlpha = digits === 4 || digits === 8 ? `${text}${byte(Math.round(color.a * 255))}` : text;
  const short = digits === 3 || digits === 4 ? withAlpha.split("").filter((_, index) => index % 2 === 0).join("") : withAlpha;
  return `#${form.upper ? short.toUpperCase() : short}`;
}

function formatRgb(color: Rgba, form: Extract<ColorForm, { kind: "rgb" }>): string {
  const channel = (value: number) => (form.percent ? `${Math.round((value / 255) * 100)}%` : String(clampByte(value)));
  const body = [channel(color.r), channel(color.g), channel(color.b)].join(form.commas ? ", " : " ");
  return `${form.name}(${body}${formatAlpha(color.a, form.alpha, form.alphaPercent, form.commas)})`;
}

function formatHsl(color: Rgba, form: Extract<ColorForm, { kind: "hsl" }>): string {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  const body = [`${Math.round(hsl.h)}`, `${Math.round(hsl.s * 100)}%`, `${Math.round(hsl.l * 100)}%`].join(form.commas ? ", " : " ");
  return `${form.name}(${body}${formatAlpha(color.a, form.alpha, form.alphaPercent, form.commas)})`;
}

function formatHwb(color: Rgba, form: Extract<ColorForm, { kind: "hwb" }>): string {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  const white = Math.min(color.r, color.g, color.b) / 255;
  const black = 1 - Math.max(color.r, color.g, color.b) / 255;
  const body = `${Math.round(hsl.h)} ${Math.round(white * 100)}% ${Math.round(black * 100)}%`;
  return `hwb(${body}${form.alpha || color.a < 1 ? formatAlpha(color.a, "slash", form.alphaPercent, false) : ""})`;
}

function formatOklch(color: Rgba, form: Extract<ColorForm, { kind: "oklch" }>): string {
  const lab = rgbToOklab(color.r, color.g, color.b);
  const chroma = Math.hypot(lab.a, lab.b);
  let hue = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  const light = form.percentL ? `${trim(lab.L * 100)}%` : trim(lab.L);
  return `oklch(${light} ${trim(chroma)} ${trim(hue)}${form.alpha || color.a < 1 ? formatAlpha(color.a, "slash", form.alphaPercent, false) : ""})`;
}

function formatOklab(color: Rgba, form: Extract<ColorForm, { kind: "oklab" }>): string {
  const lab = rgbToOklab(color.r, color.g, color.b);
  const light = form.percentL ? `${trim(lab.L * 100)}%` : trim(lab.L);
  return `oklab(${light} ${trim(lab.a)} ${trim(lab.b)}${form.alpha || color.a < 1 ? formatAlpha(color.a, "slash", form.alphaPercent, false) : ""})`;
}

function formatAlpha(alpha: number, style: AlphaStyle, percent: boolean, commas: boolean): string {
  if (style === "none" && alpha >= 0.999) return "";
  const body = percent ? `${Math.round(alpha * 100)}%` : trim(alpha);
  if (style === "comma" || (style === "none" && commas)) return `, ${body}`;
  return ` / ${body}`;
}

function hexToRgba(raw: string): Rgba {
  const digits = raw.slice(1);
  const wide = digits.length >= 6;
  const take = (index: number) => {
    const part = wide ? digits.slice(index * 2, index * 2 + 2) : digits[index] ?? "0";
    const value = Number.parseInt(wide ? part : part + part, 16);
    return Number.isNaN(value) ? 0 : value;
  };
  const alpha = digits.length === 4 || digits.length === 8 ? take(3) / 255 : 1;
  return { r: take(0), g: take(1), b: take(2), a: alpha };
}

function balanced(text: string, open: number): string | null {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, index);
    }
  }
  return null;
}

function amount(raw: string): { value: number; percent: boolean } | null {
  const match = /^(-?(?:\d+\.\d+|\d+|\.\d+))(%?)$/.exec(raw.trim());
  if (!match) return null;
  return { value: Number(match[1]), percent: match[2] === "%" };
}

function hueOf(raw: string): number | null {
  const match = /^(-?(?:\d+\.\d+|\d+|\.\d+))(deg|rad|grad|turn)?$/.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  if (match[2] === "rad") return (value * 180) / Math.PI;
  if (match[2] === "grad") return value * 0.9;
  if (match[2] === "turn") return value * 360;
  return value;
}

function unit(part: { value: number; percent: boolean }): number {
  if (part.percent) return part.value / 100;
  return part.value > 1 ? part.value / 100 : part.value;
}

function secondPercent(part: { value: number; percent: boolean }): number {
  return part.percent ? part.value / 100 : part.value;
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (sector < 1) [red, green, blue] = [chroma, x, 0];
  else if (sector < 2) [red, green, blue] = [x, chroma, 0];
  else if (sector < 3) [red, green, blue] = [0, chroma, x];
  else if (sector < 4) [red, green, blue] = [0, x, chroma];
  else if (sector < 5) [red, green, blue] = [x, 0, chroma];
  else [red, green, blue] = [chroma, 0, x];
  const match = l - chroma / 2;
  return { r: Math.round((red + match) * 255), g: Math.round((green + match) * 255), b: Math.round((blue + match) * 255) };
}

function hwbToRgb(h: number, white: number, black: number): { r: number; g: number; b: number } {
  if (white + black >= 1) {
    const gray = Math.round((white / (white + black)) * 255);
    return { r: gray, g: gray, b: gray };
  }
  const pure = hslToRgb(h, 1, 0.5);
  const scale = (channel: number) => Math.round((channel / 255) * (1 - white - black) * 255 + white * 255);
  return { r: scale(pure.r), g: scale(pure.g), b: scale(pure.b) };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const light = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l: light };
  const sat = delta / (1 - Math.abs(2 * light - 1));
  let hue = 0;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { h: hue, s: sat, l: light };
}

function rgbToOklab(r: number, g: number, b: number): { L: number; a: number; b: number } {
  const red = linear(r / 255);
  const green = linear(g / 255);
  const blue = linear(b / 255);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToRgb(L: number, a: number, b: number): { r: number; g: number; b: number } {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: srgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: srgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: srgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

function linear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function srgb(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  const encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return clampByte(Math.round(encoded * 255));
}

function nibble(color: Rgba): boolean {
  return [color.r, color.g, color.b, Math.round(color.a * 255)].every((value) => (value >> 4) === (value & 15));
}

function byte(value: number): string {
  return clampByte(value).toString(16).padStart(2, "0");
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

function clampRgba(rgba: Rgba): Rgba {
  return { r: clampByte(rgba.r), g: clampByte(rgba.g), b: clampByte(rgba.b), a: Math.min(1, Math.max(0, rgba.a)) };
}

function trim(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
