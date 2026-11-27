export const patternBaseUnit = 40;

const heartPathData =
  "M0 7.2C-7 2.6 -9.6 -0.4 -9.6 -3.8C-9.6 -6.5 -7.7 -8.2 -5.3 -8.2C-3 -8.2 -1.1 -7 0 -5C1.1 -7 3 -8.2 5.3 -8.2C7.7 -8.2 9.6 -6.5 9.6 -3.8C9.6 -0.4 7 2.6 0 7.2Z";
const heartWidth = 19.2;

type DrawArgs = {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  color: string;
  background: string;
  unit: number;
};

function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function paintRotated(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  angle: number,
  paint: (extent: number) => void,
) {
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate(angle);
  paint(Math.hypot(width, height) / 2);
  context.restore();
}

function eachStaggered(
  extent: number,
  spacing: number,
  rowSpacing: number,
  visit: (x: number, y: number) => void,
) {
  let rowIndex = 0;
  for (let y = -extent; y <= extent; y += rowSpacing) {
    const offset = rowIndex % 2 === 0 ? 0 : spacing / 2;
    for (let x = -extent - spacing; x <= extent + spacing; x += spacing) {
      visit(x + offset, y);
    }
    rowIndex++;
  }
}

function traceStar(
  context: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  outerRadius: number,
  innerRadius: number,
) {
  for (let index = 0; index < 10; index++) {
    const radius = index % 2 === 0 ? outerRadius : innerRadius;
    const angle = (index * Math.PI) / 5 - Math.PI / 2;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    if (index === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }
  context.closePath();
}

function traceSparkle(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const waist = radius * 0.22;
  context.moveTo(x, y - radius);
  context.quadraticCurveTo(x + waist, y - waist, x + radius, y);
  context.quadraticCurveTo(x + waist, y + waist, x, y + radius);
  context.quadraticCurveTo(x - waist, y + waist, x - radius, y);
  context.quadraticCurveTo(x - waist, y - waist, x, y - radius);
  context.closePath();
}

function drawStripes({ context, width, height, color, unit }: DrawArgs) {
  context.fillStyle = color;
  paintRotated(context, width, height, -Math.PI / 4, (extent) => {
    for (let x = -extent; x <= extent; x += unit * 0.9) {
      context.fillRect(x, -extent, unit * 0.4, extent * 2);
    }
  });
}

function drawHearts({ context, width, height, color, unit }: DrawArgs) {
  const heart = new Path2D(heartPathData);
  const spacing = unit * 2.1;
  const scale = (spacing * 0.5) / heartWidth;
  context.fillStyle = color;
  paintRotated(context, width, height, -Math.PI / 10, (extent) => {
    eachStaggered(extent, spacing, spacing * 0.62, (x, y) => {
      context.save();
      context.translate(x, y);
      context.scale(scale, scale);
      context.fill(heart);
      context.restore();
    });
  });
}

function drawDots({ context, width, height, color, unit }: DrawArgs) {
  const spacing = unit * 1.5;
  context.fillStyle = color;
  paintRotated(context, width, height, 0, (extent) => {
    context.beginPath();
    eachStaggered(extent, spacing, spacing * 0.866, (x, y) => {
      context.moveTo(x + unit * 0.24, y);
      context.arc(x, y, unit * 0.24, 0, Math.PI * 2);
    });
    context.fill();
  });
}

function drawShining({ context, width, height, color, unit }: DrawArgs) {
  const random = createRandom(2024);
  const cell = unit * 1.9;
  context.fillStyle = color;
  let rowIndex = 0;
  for (let top = -cell; top < height + cell; top += cell * 0.75) {
    const shift = rowIndex % 2 === 0 ? 0 : cell / 2;
    for (let left = -cell; left < width + cell; left += cell) {
      const x = left + shift + cell * (0.35 + random() * 0.3);
      const y = top + cell * (0.35 + random() * 0.3);
      const isLarge = (rowIndex + Math.round(left / cell)) % 3 === 0;
      const radius = unit * (isLarge ? 0.7 : 0.42);
      context.globalAlpha = isLarge ? 1 : 0.75;
      context.beginPath();
      traceSparkle(context, x, y, radius);
      context.fill();
    }
    rowIndex++;
  }
  context.globalAlpha = 1;
}

function drawGingham({ context, width, height, color, unit }: DrawArgs) {
  const band = unit * 0.7;
  context.fillStyle = color;
  context.globalAlpha = 0.4;
  for (let y = 0; y < height; y += band * 2) {
    context.fillRect(0, y, width, band);
  }
  for (let x = 0; x < width; x += band * 2) {
    context.fillRect(x, 0, band, height);
  }
  context.globalAlpha = 1;
}

function drawGrid({ context, width, height, color, unit }: DrawArgs) {
  const cell = unit * 1.5;
  context.strokeStyle = color;
  context.lineWidth = Math.max(4, unit * 0.14);
  context.beginPath();
  for (let x = 0; x <= width; x += cell) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let y = 0; y <= height; y += cell) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();
}

function drawZigzag({ context, width, height, color, unit }: DrawArgs) {
  const amplitude = unit * 0.36;
  const step = unit * 0.72;
  const rowSpacing = unit * 1.4;
  context.strokeStyle = color;
  context.lineWidth = Math.max(4, unit * 0.18);
  context.lineJoin = "miter";
  context.lineCap = "butt";
  for (let y = rowSpacing / 2; y < height + rowSpacing; y += rowSpacing) {
    context.beginPath();
    let isUp = false;
    for (let x = 0; x <= width + step; x += step) {
      const targetY = y + (isUp ? -amplitude : amplitude);
      if (x === 0) {
        context.moveTo(x, targetY);
      } else {
        context.lineTo(x, targetY);
      }
      isUp = !isUp;
    }
    context.stroke();
  }
}

function drawWaves({ context, width, height, color, unit }: DrawArgs) {
  const amplitude = unit * 0.38;
  const period = unit * 2.6;
  const rowSpacing = unit * 1.15;
  context.strokeStyle = color;
  context.lineWidth = Math.max(3, unit * 0.2);
  context.lineCap = "round";
  for (let y = rowSpacing / 2; y < height + rowSpacing; y += rowSpacing) {
    context.beginPath();
    for (let x = 0; x <= width + 4; x += 4) {
      const waveY = y + Math.sin((x * Math.PI * 2) / period) * amplitude;
      if (x === 0) {
        context.moveTo(x, waveY);
      } else {
        context.lineTo(x, waveY);
      }
    }
    context.stroke();
  }
}

function drawStars({ context, width, height, color, unit }: DrawArgs) {
  const spacing = unit * 2;
  context.fillStyle = color;
  paintRotated(context, width, height, 0, (extent) => {
    context.beginPath();
    eachStaggered(extent, spacing, spacing * 0.6, (x, y) => {
      traceStar(context, x, y, spacing * 0.22, spacing * 0.095);
    });
    context.fill();
  });
}

function drawSunburst({ context, width, height, color, unit }: DrawArgs) {
  const pairs = Math.max(8, Math.round(width / (unit * 1.6)));
  const step = Math.PI / pairs;
  const reach = Math.hypot(width, height) * 1.6;
  const centerX = width / 2;
  const centerY = -height * 0.2;
  context.fillStyle = color;
  context.globalAlpha = 0.6;
  context.beginPath();
  for (let index = 0; index < pairs * 2; index += 2) {
    const angle = index * step;
    context.moveTo(centerX, centerY);
    context.lineTo(centerX + Math.cos(angle) * reach, centerY + Math.sin(angle) * reach);
    context.lineTo(
      centerX + Math.cos(angle + step) * reach,
      centerY + Math.sin(angle + step) * reach,
    );
    context.closePath();
  }
  context.fill();
  context.globalAlpha = 1;
}

function drawDiamonds({ context, width, height, color, unit }: DrawArgs) {
  const size = unit * 1.15;
  context.fillStyle = color;
  context.globalAlpha = 0.55;
  paintRotated(context, width, height, Math.PI / 4, (extent) => {
    const count = Math.ceil(extent / size);
    for (let row = -count; row <= count; row++) {
      for (let column = -count; column <= count; column++) {
        if ((Math.abs(row) + Math.abs(column)) % 2 === 0) {
          context.fillRect(column * size, row * size, size, size);
        }
      }
    }
  });
  context.globalAlpha = 1;
}

function drawConfetti({ context, width, height, color, unit }: DrawArgs) {
  const random = createRandom(77);
  const cell = unit * 1.5;
  context.fillStyle = color;
  let rowIndex = 0;
  for (let top = -cell; top < height + cell; top += cell * 0.8) {
    const shift = rowIndex % 2 === 0 ? 0 : cell / 2;
    for (let left = -cell; left < width + cell; left += cell) {
      const x = left + shift + cell * (0.3 + random() * 0.4);
      const y = top + cell * (0.3 + random() * 0.4);
      const size = unit * (0.3 + random() * 0.1);
      const shape = Math.floor(random() * 3);
      context.save();
      context.translate(x, y);
      context.rotate(random() * Math.PI);
      context.beginPath();
      if (shape === 0) {
        context.roundRect(-size, -size * 0.35, size * 2, size * 0.7, size * 0.15);
      } else if (shape === 1) {
        context.arc(0, 0, size * 0.6, 0, Math.PI * 2);
      } else {
        context.moveTo(0, -size * 0.9);
        context.lineTo(size * 0.9, size * 0.7);
        context.lineTo(-size * 0.9, size * 0.7);
        context.closePath();
      }
      context.fill();
      context.restore();
    }
    rowIndex++;
  }
}

function drawFlowers({ context, width, height, color, unit }: DrawArgs) {
  const spacing = unit * 2.6;
  const petalRadius = spacing * 0.14;
  const petalDistance = spacing * 0.17;
  paintRotated(context, width, height, 0, (extent) => {
    eachStaggered(extent, spacing, spacing * 0.6, (x, y) => {
      context.fillStyle = color;
      context.globalAlpha = 0.55;
      context.beginPath();
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal * Math.PI * 2) / 5 - Math.PI / 2;
        const petalX = x + Math.cos(angle) * petalDistance;
        const petalY = y + Math.sin(angle) * petalDistance;
        context.moveTo(petalX + petalRadius, petalY);
        context.arc(petalX, petalY, petalRadius, 0, Math.PI * 2);
      }
      context.fill();
      context.globalAlpha = 1;
      context.beginPath();
      context.arc(x, y, petalRadius * 0.6, 0, Math.PI * 2);
      context.fill();
    });
  });
}

export const patterns = [
  { id: "stripes", label: "Strip Miring", draw: drawStripes },
  { id: "hearts", label: "Love Miring", draw: drawHearts },
  { id: "dots", label: "Polkadot", draw: drawDots },
  { id: "shining", label: "Shining", draw: drawShining },
  { id: "gingham", label: "Kotak-kotak", draw: drawGingham },
  { id: "grid", label: "Kisi Tipis", draw: drawGrid },
  { id: "zigzag", label: "Zigzag", draw: drawZigzag },
  { id: "waves", label: "Gelombang", draw: drawWaves },
  { id: "stars", label: "Bintang", draw: drawStars },
  { id: "sunburst", label: "Sinar", draw: drawSunburst },
  { id: "diamonds", label: "Berlian", draw: drawDiamonds },
  { id: "confetti", label: "Konfeti", draw: drawConfetti },
  { id: "flowers", label: "Bunga", draw: drawFlowers },
] as const;

export type PatternId = (typeof patterns)[number]["id"];
export type FramePatternId = PatternId | "none";

let cachedPattern: { key: string; canvas: HTMLCanvasElement } | null = null;

function paintPattern(
  canvas: HTMLCanvasElement,
  patternId: PatternId,
  color: string,
  background: string,
  unit: number,
) {
  const context = canvas.getContext("2d")!;
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  patterns
    .find((pattern) => pattern.id === patternId)!
    .draw({ context, width: canvas.width, height: canvas.height, color, background, unit });
}

export function getPatternCanvas(
  patternId: PatternId,
  width: number,
  height: number,
  color: string,
  background: string,
  scalePercent: number,
) {
  const unit = (patternBaseUnit * scalePercent) / 100;
  const key = `${patternId}|${width}|${height}|${color}|${background}|${unit}`;
  if (cachedPattern?.key === key) {
    return cachedPattern.canvas;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paintPattern(canvas, patternId, color, background, unit);
  cachedPattern = { key, canvas };
  return canvas;
}

export function createPatternPreview(
  patternId: PatternId,
  size: number,
  color: string,
  background: string,
) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  paintPattern(canvas, patternId, color, background, 16);
  return canvas.toDataURL("image/png");
}
