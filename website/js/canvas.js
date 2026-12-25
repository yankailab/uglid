// The star field and 2D overlays also work without a WebGL renderer.
const tau = Math.PI * 2;

export function resizeCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Keep the small label overlay independent of WebGL compositing. Some
  // accelerated Canvas implementations retain a stale pin on rapid zooms.
  const ctx = canvas.getContext("2d",{willReadFrequently:canvas.id==="markers"});
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function watchStars(canvas) {
  new ResizeObserver(() => drawStars(canvas)).observe(canvas);
}

function drawStars(canvas) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ctx = resizeCanvas(canvas, w, h);
  let seed = 4173;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let s = 0; s < w * h / 680; s++) {
    const x = random() * w, y = random() * h;
    const size = 0.3 + random() ** 7;
    ctx.fillStyle = "rgba(194,224,255," + (0.18 + random() * 0.65) + ")";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
    if (size > 1.22) {
      const flare = ctx.createRadialGradient(x, y, 0, x, y, 6);
      flare.addColorStop(0, "#b4eaff99");
      flare.addColorStop(.3, "#58aeff32");
      flare.addColorStop(1, "#2b9bff00");
      ctx.fillStyle = flare;
      ctx.fillRect(x - 6, y - 6, 12, 12);
    }
  }
}
