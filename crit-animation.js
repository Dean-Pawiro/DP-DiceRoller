import { playCritSound } from "./sound.js";

const LAND_MS = 1100;
const SHATTER_MS = 1650;
const FADE_START_MS = 3300;
const END_MS = 3700;
const REDUCED_MOTION_END_MS = 2000;

const STYLES = {
  success: {
    title: "Critical Success",
    subtitle: "Natural 20",
    value: 20,
    dark: [92, 52, 10],
    light: [255, 214, 120],
    edge: "#fff0c2",
    ink: "#2b1600",
    glow: "255, 190, 80",
    sparks: ["#fff3cf", "#ffd36b", "#ffb02e", "#ffe9a8"],
  },
  failure: {
    title: "Critical Failure",
    subtitle: "Natural 1",
    value: 1,
    dark: [20, 4, 8],
    light: [172, 30, 38],
    edge: "#ff7a6b",
    ink: "#ffe3dc",
    glow: "220, 30, 40",
    sparks: ["#ff5a3c", "#c9182b", "#7a0f1c", "#ff9a5c"],
  },
};

const FACES = buildIcosahedron();
let dismissCurrent = null;

export function dismissCrit() {
  dismissCurrent?.();
}

/** Plays the full-screen critical animation. Any click or key press skips it. */
export function playCrit(kind) {
  dismissCrit();

  const style = STYLES[kind];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const overlay = document.createElement("div");
  overlay.className = `crit-overlay is-${kind}${reducedMotion ? " is-still" : ""}`;
  overlay.setAttribute("role", "status");
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const text = document.createElement("div");
  text.className = "crit-text";
  const title = document.createElement("strong");
  title.textContent = style.title;
  const subtitle = document.createElement("span");
  subtitle.textContent = style.subtitle;
  text.append(title, subtitle);
  overlay.append(canvas, text);
  document.body.append(overlay);

  const labels = faceLabels(style.value);
  const particles = createParticles(kind, style);
  const shards = FACES.map(() => ({ spin: randomBetween(-7, 7), speed: randomBetween(1.6, 3.2), lift: randomBetween(0.2, 1.6) }));
  const stopSound = playCritSound(kind, reducedMotion ? 0 : LAND_MS / 1000);
  const endMs = reducedMotion ? REDUCED_MOTION_END_MS : END_MS;
  const startedAt = performance.now();
  let frameId = 0;

  const draw = () => {
    const elapsed = reducedMotion ? LAND_MS : performance.now() - startedAt;
    drawFrame(canvas, { kind, style, labels, particles, shards, elapsed, reducedMotion });
    overlay.classList.toggle("has-landed", elapsed >= LAND_MS);
    overlay.classList.toggle("is-leaving", elapsed >= FADE_START_MS);
    if (!reducedMotion) {
      frameId = requestAnimationFrame(draw);
    }
  };

  const dismiss = () => {
    cancelAnimationFrame(frameId);
    window.clearTimeout(endTimer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    overlay.remove();
    stopSound();
    dismissCurrent = null;
  };
  const onKeyDown = (event) => {
    if (event.repeat || ["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  };
  const onResize = () => {
    if (reducedMotion) {
      draw();
    }
  };

  const endTimer = window.setTimeout(dismiss, endMs);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("resize", onResize);
  overlay.addEventListener("click", dismiss);
  dismissCurrent = dismiss;
  draw();
}

function drawFrame(canvas, { kind, style, labels, particles, shards, elapsed, reducedMotion }) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const size = Math.min(width, height) * 0.21;
  const sinceLanding = (elapsed - LAND_MS) / 1000;
  const spin = reducedMotion ? 0 : (1 - clamp(elapsed / LAND_MS)) ** 2.4;
  const shake = sinceLanding >= 0 && !reducedMotion ? Math.exp(-sinceLanding * 7) * size * 0.1 : 0;
  const center = {
    x: width / 2 + Math.sin(elapsed * 0.09) * shake,
    y: height * 0.42 + Math.cos(elapsed * 0.11) * shake - spin * size * 1.4,
  };

  drawGlow(context, center, size, style, sinceLanding);
  if (kind === "success" && sinceLanding >= 0) {
    drawRays(context, center, size, style, sinceLanding);
  }
  if (sinceLanding >= 0 && !reducedMotion) {
    drawShockwave(context, center, size, style, sinceLanding);
  }

  const landedFace = FACES[0];
  const facing = [landedFace.right, landedFace.up, landedFace.normal];
  const rotate = (v) => rotateXYZ(facing.map((axis) => dot(axis, v)), spin * 13, spin * 17, spin * 5);
  const pulse = kind === "success" && sinceLanding >= 0 ? 1 + Math.exp(-sinceLanding * 5) * 0.22 : 1;
  const scale = size * pulse * (1 - spin * 0.55);
  const shatterTime = kind === "failure" && !reducedMotion ? (elapsed - SHATTER_MS) / 1000 : -1;

  if (shatterTime < 0) {
    FACES.forEach((face, i) => drawFace(context, center, scale, face, rotate, labels[i], style));
    if (kind === "failure" && sinceLanding > 0.2) {
      drawCracks(context, center, scale, clamp((sinceLanding - 0.2) / 0.3));
    }
  } else {
    drawShards(context, center, scale, rotate, shards, style, shatterTime);
  }

  const burstTime = kind === "failure" ? shatterTime : sinceLanding;
  if (burstTime >= 0 && !reducedMotion) {
    drawParticles(context, center, size, particles, burstTime);
  }
  if (sinceLanding >= 0 && sinceLanding < 0.25 && !reducedMotion) {
    context.fillStyle = `rgba(${style.glow}, ${0.5 * (1 - sinceLanding / 0.25)})`;
    context.fillRect(0, 0, width, height);
  }
}

function drawFace(context, center, scale, face, rotate, label, style) {
  const normal = rotate(face.normal);
  if (normal[2] <= 0.02) {
    return;
  }

  const points = face.vertices.map((v) => project(center, scale, rotate(v)));
  fillTriangle(context, points, faceColor(normal, style), style.edge);

  // Draw the number in the plane of the face, so it turns with the die.
  const right = rotate(face.right);
  const up = rotate(face.up);
  const middle = project(center, scale, rotate(face.middle));
  const unit = scale / 100;
  context.save();
  context.transform(right[0] * unit, -right[1] * unit, -up[0] * unit, up[1] * unit, middle.x, middle.y);
  context.fillStyle = style.ink;
  context.globalAlpha = clamp(normal[2] * 1.4);
  context.font = "900 34px Georgia, 'Times New Roman', serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label === 6 || label === 9 ? `${label}.` : String(label), 0, 2);
  context.restore();
}

function drawShards(context, center, scale, rotate, shards, style, time) {
  const gravity = 2.6;
  context.save();
  context.globalAlpha = clamp(1.7 - time);
  FACES.map((face, i) => ({ middle: rotate(face.middle), vertices: face.vertices.map(rotate), normal: rotate(face.normal), shard: shards[i] }))
    .sort((a, b) => a.middle[2] - b.middle[2])
    .forEach(({ middle, vertices, normal, shard }) => {
      const travel = shard.speed * (1 - Math.exp(-time * 2.2)) * 0.8;
      const offset = [normal[0] * travel, normal[1] * travel + shard.lift * time - (gravity * time * time) / 2, normal[2] * travel];
      const points = vertices.map((vertex) => {
        const local = vertex.map((value, axis) => (value - middle[axis]) * 0.94);
        const turned = rotateXYZ(local, shard.spin * time, shard.spin * 0.7 * time, shard.spin * 0.4 * time);
        return project(center, scale, turned.map((value, axis) => value + middle[axis] + offset[axis]));
      });
      const turnedNormal = rotateXYZ(normal, shard.spin * time, shard.spin * 0.7 * time, shard.spin * 0.4 * time);
      fillTriangle(context, points, faceColor([turnedNormal[0], turnedNormal[1], Math.abs(turnedNormal[2])], style), style.edge);
    });
  context.restore();
}

function drawCracks(context, center, scale, progress) {
  const cracks = [
    [[0.12, 0.2], [0.05, 0.42], [0.22, 0.7], [0.18, 0.92]],
    [[-0.22, -0.06], [-0.4, -0.22], [-0.62, -0.2], [-0.86, -0.36]],
    [[0.2, -0.14], [0.34, -0.38], [0.56, -0.46], [0.66, -0.64]],
  ];
  context.save();
  context.strokeStyle = "#ffb199";
  context.shadowColor = "#ff2a1a";
  context.shadowBlur = scale * 0.12;
  context.lineWidth = Math.max(1.5, scale * 0.018);
  context.lineJoin = "round";
  for (const crack of cracks) {
    const reach = progress * (crack.length - 1);
    context.beginPath();
    crack.forEach(([x, y], i) => {
      if (i === 0) {
        context.moveTo(center.x + x * scale, center.y - y * scale);
        return;
      }
      const part = clamp(reach - i + 1);
      if (part > 0) {
        const [fromX, fromY] = crack[i - 1];
        context.lineTo(center.x + (fromX + (x - fromX) * part) * scale, center.y - (fromY + (y - fromY) * part) * scale);
      }
    });
    context.stroke();
  }
  context.restore();
}

function drawGlow(context, center, size, style, sinceLanding) {
  const strength = sinceLanding < 0 ? 0.22 : 0.4 + Math.exp(-sinceLanding * 3) * 0.4;
  const gradient = context.createRadialGradient(center.x, center.y, size * 0.3, center.x, center.y, size * 2.8);
  gradient.addColorStop(0, `rgba(${style.glow}, ${strength})`);
  gradient.addColorStop(1, `rgba(${style.glow}, 0)`);
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(center.x, center.y, size * 2.8, 0, Math.PI * 2);
  context.fill();
}

function drawRays(context, center, size, style, time) {
  const rays = 14;
  const length = size * 3.2 * clamp(time / 0.35);
  if (length <= 0) {
    return;
  }
  const gradient = context.createRadialGradient(center.x, center.y, size * 0.6, center.x, center.y, size * 3.2);
  gradient.addColorStop(0, `rgba(${style.glow}, 0.5)`);
  gradient.addColorStop(1, `rgba(${style.glow}, 0)`);
  context.save();
  context.translate(center.x, center.y);
  context.rotate(time * 0.25);
  context.fillStyle = gradient;
  context.translate(-center.x, -center.y);
  for (let i = 0; i < rays; i += 1) {
    const angle = (i / rays) * Math.PI * 2;
    const spread = i % 2 ? 0.05 : 0.1;
    context.beginPath();
    context.moveTo(center.x, center.y);
    context.lineTo(center.x + Math.cos(angle - spread) * length, center.y + Math.sin(angle - spread) * length);
    context.lineTo(center.x + Math.cos(angle + spread) * length, center.y + Math.sin(angle + spread) * length);
    context.fill();
  }
  context.restore();
}

function drawShockwave(context, center, size, style, time) {
  const progress = clamp(time / 0.7);
  if (progress >= 1) {
    return;
  }
  context.strokeStyle = `rgba(${style.glow}, ${(1 - progress) * 0.9})`;
  context.lineWidth = size * 0.14 * (1 - progress) + 1;
  context.beginPath();
  context.arc(center.x, center.y, size * (0.9 + 3 * (1 - (1 - progress) ** 3)), 0, Math.PI * 2);
  context.stroke();
}

function createParticles(kind, style) {
  return Array.from({ length: 110 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = randomBetween(0.8, 4.6);
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === "success" ? 1.1 : 0),
      gravity: kind === "success" ? 1.9 : 2.8,
      radius: randomBetween(0.012, 0.04),
      life: randomBetween(0.8, 2.1),
      color: style.sparks[Math.floor(Math.random() * style.sparks.length)],
    };
  });
}

function drawParticles(context, center, size, particles, time) {
  context.save();
  for (const particle of particles) {
    const left = 1 - time / particle.life;
    if (left <= 0) {
      continue;
    }
    const travel = (1 - Math.exp(-time * 1.8)) / 1.8;
    context.globalAlpha = left;
    context.fillStyle = particle.color;
    context.beginPath();
    context.arc(
      center.x + particle.vx * travel * size,
      center.y + (particle.vy * travel + (particle.gravity * time * time) / 2) * size,
      Math.max(1, particle.radius * size * (0.5 + left / 2)),
      0,
      Math.PI * 2,
    );
    context.fill();
  }
  context.restore();
}

function fillTriangle(context, points, fill, stroke) {
  context.beginPath();
  points.forEach(({ x, y }, i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  context.strokeStyle = stroke;
  context.lineWidth = 1.5;
  context.lineJoin = "round";
  context.stroke();
}

function faceColor(normal, style) {
  const light = clamp(normal[0] * -0.35 + normal[1] * 0.5 + normal[2] * 0.72);
  const mix = style.dark.map((dark, i) => Math.round(dark + (style.light[i] - dark) * light));
  return `rgb(${mix.join(", ")})`;
}

// The first face ends up facing the viewer, so it gets the rolled value.
function faceLabels(value) {
  const others = Array.from({ length: 20 }, (_, i) => i + 1).filter((label) => label !== value);
  return [value, ...others];
}

function buildIcosahedron() {
  const golden = (1 + Math.sqrt(5)) / 2;
  const corners = [];
  for (const a of [-1, 1]) {
    for (const b of [-golden, golden]) {
      corners.push([0, a, b], [a, b, 0], [b, 0, a]);
    }
  }

  const faces = [];
  for (let i = 0; i < 12; i += 1) {
    for (let j = i + 1; j < 12; j += 1) {
      for (let k = j + 1; k < 12; k += 1) {
        const triangle = [corners[i], corners[j], corners[k]];
        const isFace = [[0, 1], [1, 2], [0, 2]].every(([p, q]) => Math.abs(distance(triangle[p], triangle[q]) - 2) < 1e-6);
        if (isFace) {
          const vertices = triangle.map(normalize);
          const middle = [0, 1, 2].map((axis) => (vertices[0][axis] + vertices[1][axis] + vertices[2][axis]) / 3);
          const normal = normalize(middle);
          const up = normalize(vertices[0].map((value, axis) => value - middle[axis]));
          faces.push({ vertices, middle, normal, up, right: cross(up, normal) });
        }
      }
    }
  }
  return faces;
}

function project(center, scale, [x, y]) {
  return { x: center.x + x * scale, y: center.y - y * scale };
}

function rotateXYZ([x, y, z], ax, ay, az) {
  let [cos, sin] = [Math.cos(ax), Math.sin(ax)];
  [y, z] = [y * cos - z * sin, y * sin + z * cos];
  [cos, sin] = [Math.cos(ay), Math.sin(ay)];
  [x, z] = [x * cos + z * sin, z * cos - x * sin];
  [cos, sin] = [Math.cos(az), Math.sin(az)];
  return [x * cos - y * sin, x * sin + y * cos, z];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function normalize(v) {
  const length = Math.hypot(...v);
  return v.map((value) => value / length);
}

function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}
